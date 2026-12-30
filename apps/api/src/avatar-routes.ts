import type {FastifyInstance,FastifyRequest} from 'fastify';
import {mkdir,readFile,unlink,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {z} from 'zod';
import {pool,transaction,audit} from '../../../packages/database/index.js';
import {requireUser,requireRoles,fail,token} from './security.js';
import {uploadDir} from './fleet-routes.js';

const MAX_BYTES=2*1024*1024; // 2 MB

function detectImageMime(buf:Buffer):string|null{
  if(buf.length>=3&&buf[0]===0xff&&buf[1]===0xd8&&buf[2]===0xff)return 'image/jpeg';
  if(buf.length>=8&&buf[0]===0x89&&buf[1]===0x50&&buf[2]===0x4e&&buf[3]===0x47&&buf[4]===0x0d&&buf[5]===0x0a&&buf[6]===0x1a&&buf[7]===0x0a)return 'image/png';
  if(buf.length>=12&&buf.subarray(0,4).toString('ascii')==='RIFF'&&buf.subarray(8,12).toString('ascii')==='WEBP')return 'image/webp';
  return null;
}

async function saveAvatar(req:FastifyRequest,targetUserId:number,actorId:number){
  const part=await req.file();
  if(!part)fail(400,'Selecione uma imagem JPG, JPEG, PNG ou WebP.');
  const bytes=await part.toBuffer();
  if(bytes.length>MAX_BYTES)fail(400,'A imagem não pode exceder 2 MB.');
  const mime=detectImageMime(bytes);
  if(!mime)fail(400,'Formato de imagem inválido. Utilize JPG, JPEG, PNG ou WebP.');
  const stored=token();
  const dir=path.join(uploadDir(),'avatars');
  await mkdir(dir,{recursive:true,mode:0o700});
  await writeFile(path.join(dir,stored),bytes,{flag:'wx',mode:0o600});
  let prev:string|null=null;
  try{
    await transaction(async db=>{
      const old=(await db.query('SELECT avatar_stored_name FROM users WHERE id=$1 AND deleted_at IS NULL FOR UPDATE',[targetUserId])).rows[0];
      if(!old)fail(404,'Utilizador inexistente.');
      prev=old.avatar_stored_name;
      await db.query('UPDATE users SET avatar_stored_name=$1,avatar_mime=$2,avatar_updated_at=now() WHERE id=$3',[stored,mime,targetUserId]);
      await audit(db,actorId,'avatar_updated','users',targetUserId,{mime,size:bytes.length});
    });
  }catch(e){await unlink(path.join(dir,stored)).catch(()=>{});throw e;}
  if(prev)await unlink(path.join(dir,prev)).catch(()=>{});
  return {message:'Fotografia de perfil atualizada com sucesso.'};
}

async function removeAvatar(targetUserId:number,actorId:number){
  let prev:string|null=null;
  await transaction(async db=>{
    const old=(await db.query('SELECT avatar_stored_name FROM users WHERE id=$1 AND deleted_at IS NULL FOR UPDATE',[targetUserId])).rows[0];
    if(!old)fail(404,'Utilizador inexistente.');
    prev=old.avatar_stored_name;
    await db.query('UPDATE users SET avatar_stored_name=NULL,avatar_mime=NULL,avatar_updated_at=NULL WHERE id=$1',[targetUserId]);
    await audit(db,actorId,'avatar_removed','users',targetUserId,{});
  });
  if(prev)await unlink(path.join(uploadDir(),'avatars',prev)).catch(()=>{});
  return {message:'Fotografia de perfil removida. Avatar padrão reposto.'};
}

export async function avatarRoutes(app:FastifyInstance){
  // Próprio utilizador
  app.post('/api/account/avatar',async r=>{
    const actor=requireUser(r);
    return saveAvatar(r,actor.id,actor.id);
  });
  app.delete('/api/account/avatar',async r=>{
    const actor=requireUser(r);
    return removeAvatar(actor.id,actor.id);
  });

  // Administrador para outro utilizador
  app.post('/api/users/:id/avatar',async r=>{
    const actor=requireRoles(r,'admin');
    const id=z.coerce.number().int().positive().parse((r.params as {id:string}).id);
    return saveAvatar(r,id,actor.id);
  });
  app.delete('/api/users/:id/avatar',async r=>{
    const actor=requireRoles(r,'admin');
    const id=z.coerce.number().int().positive().parse((r.params as {id:string}).id);
    return removeAvatar(id,actor.id);
  });

  // Leitura protegida (apenas utilizadores autenticados)
  app.get('/api/users/:id/avatar',async(r,reply)=>{
    requireUser(r);
    const id=z.coerce.number().int().positive().parse((r.params as {id:string}).id);
    const row=(await pool.query('SELECT avatar_stored_name,avatar_mime FROM users WHERE id=$1 AND deleted_at IS NULL',[id])).rows[0];
    if(!row||!row.avatar_stored_name)return reply.code(404).send();
    try{
      const data=await readFile(path.join(uploadDir(),'avatars',row.avatar_stored_name));
      return reply
        .type(row.avatar_mime||'image/webp')
        .header('Content-Security-Policy',"default-src 'none'; img-src 'self'")
        .header('Cache-Control','private, max-age=300')
        .send(data);
    }catch{
      return reply.code(404).send();
    }
  });
}
