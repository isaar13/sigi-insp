/**
 * Rotas MFA TOTP. SP-02.09.
 *
 * Fluxo de activação:
 *   1. POST /api/mfa/setup     → gera secret, devolve URI para QR code (não activa ainda)
 *   2. POST /api/mfa/activate  → confirma com código TOTP → activa MFA
 *
 * Fluxo de verificação no login:
 *   - auth-routes.ts checa se totp_enabled e pede código antes de criar sessão
 *
 * Desactivação:
 *   DELETE /api/mfa            → confirma com código TOTP ou palavra-passe → desactiva
 *
 * Consulta:
 *   GET /api/mfa/status        → devolve estado MFA da conta própria
 */
import type {FastifyInstance} from 'fastify';
import {z} from 'zod';
import {pool,transaction,audit} from '../../../packages/database/index.js';
import {requireUser,fail} from './security.js';
import {generateTotpSecret,verifyTotp,totpUri} from './totp.js';
import {verifyPassword} from './security.js';

export async function mfaRoutes(app:FastifyInstance){

  /** GET /api/mfa/status — estado MFA da conta própria */
  app.get('/api/mfa/status',async request=>{
    const user=requireUser(request);
    const row=(await pool.query('SELECT totp_enabled,totp_enabled_at FROM users WHERE id=$1',[user.id])).rows[0];
    return {totp_enabled:row?.totp_enabled??false,totp_enabled_at:row?.totp_enabled_at??null};
  });

  /** POST /api/mfa/setup — gera e guarda secret provisório (não activa) */
  app.post('/api/mfa/setup',async request=>{
    const user=requireUser(request);
    const secret=generateTotpSecret();
    // guardar provisoriamente (totp_enabled mantém-se false até activate)
    await pool.query('UPDATE users SET totp_secret=$1 WHERE id=$2',[secret,user.id]);
    await audit(pool,user.id,'mfa.setup','users',user.id,{});
    return {
      secret,
      uri:totpUri(secret,user.email),
      instructions:'Leia o QR code com a sua aplicação de autenticação (Google Authenticator, Aegis, Authy) e confirme com o código gerado.',
    };
  });

  /** POST /api/mfa/activate — confirma TOTP e activa MFA */
  app.post('/api/mfa/activate',async request=>{
    const user=requireUser(request);
    const {token}=z.object({token:z.string().length(6,'O código deve ter 6 dígitos.').regex(/^\d+$/)}).parse(request.body);
    await transaction(async db=>{
      const row=(await db.query('SELECT totp_secret,totp_enabled FROM users WHERE id=$1 FOR UPDATE',[user.id])).rows[0];
      if(!row?.totp_secret)fail(400,'Configure primeiro o MFA com POST /api/mfa/setup.');
      if(row.totp_enabled)fail(409,'O MFA já está activado nesta conta.');
      if(!verifyTotp(row.totp_secret,token))fail(400,'Código inválido. Certifique-se de que o relógio está sincronizado e tente novamente.');
      await db.query('UPDATE users SET totp_enabled=true,totp_enabled_at=now() WHERE id=$1',[user.id]);
      await audit(db,user.id,'mfa.activate','users',user.id,{});
    });
    return {message:'MFA activado com sucesso. A partir do próximo início de sessão será pedido o código.'};
  });

  /** DELETE /api/mfa — desactiva MFA (requer código TOTP ou palavra-passe) */
  app.delete('/api/mfa',async request=>{
    const user=requireUser(request);
    const body=z.object({
      token:z.string().length(6).regex(/^\d+$/).optional(),
      password:z.string().min(1).optional(),
    }).refine(b=>b.token||b.password,{message:'Forneça o código TOTP ou a palavra-passe para desactivar o MFA.'}).parse(request.body);
    await transaction(async db=>{
      const row=(await db.query('SELECT totp_secret,totp_enabled,password_hash FROM users WHERE id=$1 FOR UPDATE',[user.id])).rows[0];
      if(!row?.totp_enabled)fail(409,'O MFA não está activado nesta conta.');
      if(body.token){
        if(!verifyTotp(row.totp_secret,body.token))fail(400,'Código TOTP inválido.');
      }else if(body.password){
        if(!await verifyPassword(body.password,row.password_hash))fail(400,'Palavra-passe incorreta.');
      }
      await db.query('UPDATE users SET totp_enabled=false,totp_secret=NULL,totp_enabled_at=NULL WHERE id=$1',[user.id]);
      await audit(db,user.id,'mfa.deactivate','users',user.id,{});
    });
    return {message:'MFA desactivado. A conta voltará a usar apenas a palavra-passe.'};
  });
}
