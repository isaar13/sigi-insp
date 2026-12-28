/**
 * Validação SMTP e conetores externos. SP-11.08, SP-19.12.
 *
 * GET /api/admin/smtp/check   — testar ligação SMTP sem enviar email
 * POST /api/admin/smtp/test   — enviar email de teste para o admin
 * GET /api/admin/connectors   — estado de todos os conetores externos
 */
import type {FastifyInstance} from 'fastify';
import {z} from 'zod';
import {requireRoles} from './security.js';
import {externalPlatforms} from './integrations.js';

const defaults={
  async queueTestEmail(user:{id:number;name:string;email:string}){
    const {pool}=await import('../../../packages/database/index.js');
    await pool.query(
      `INSERT INTO email_outbox(user_id,module,recipient,subject,body,next_attempt_at)
       VALUES($1,NULL,$2,$3,$4,now())`,
      [user.id,user.email,
       'INSP Portal — Teste SMTP',
       `Este é um email de teste enviado pelo portal INSP em ${new Date().toLocaleString('pt-PT')}.\n\nSMTP: ${process.env.SMTP_HOST}:${process.env.SMTP_PORT||587}\nEnviado por: ${user.name} (${user.email})\n\nSe recebeu este email, a configuração SMTP está correcta.`
      ],
    );
  },
};

export async function smtpCheckRoutes(app:FastifyInstance,overrides:Partial<typeof defaults>={}){
  const service={...defaults,...overrides};

  /** GET /api/admin/smtp/check — verificar ligação SMTP */
  app.get('/api/admin/smtp/check',async request=>{
    requireRoles(request,'admin');
    const host=process.env.SMTP_HOST;
    if(!host)return {status:'not_configured',message:'SMTP_HOST não está definido no ambiente.'};

    const port=Number(process.env.SMTP_PORT||587);
    const secure=process.env.SMTP_SECURE==='1';
    const user=process.env.SMTP_USER;
    const from=process.env.SMTP_FROM||'INSP Portal <portal@insp.cv>';

    // Verificar conectividade TCP sem autenticar
    const t0=Date.now();
    try{
      await new Promise<void>((resolve,reject)=>{
        import('node:net').then(({createConnection})=>{
          const sock=createConnection({host,port,timeout:8000});
          sock.on('connect',()=>{sock.destroy();resolve();});
          sock.on('error',reject);
          sock.on('timeout',()=>{sock.destroy();reject(new Error('Timeout'));});
        });
      });
      const latency=Date.now()-t0;
      return {
        status:'reachable',
        host,port,secure,
        auth_configured:!!user,
        from,
        latency_ms:latency,
        message:`SMTP acessível em ${host}:${port} (${latency}ms). ${user?'Autenticação configurada.':'Sem autenticação.'}`,
      };
    }catch(e){
      return {
        status:'unreachable',
        host,port,
        message:`Não foi possível ligar ao SMTP ${host}:${port}: ${e instanceof Error?e.message:'erro desconhecido'}. Verifique SMTP_HOST e SMTP_PORT.`,
      };
    }
  });

  /** POST /api/admin/smtp/test — enviar email de teste */
  app.post('/api/admin/smtp/test',async request=>{
    const actor=requireRoles(request,'admin');
    z.object({}).strict().parse(request.body??{});
    if(!process.env.SMTP_HOST)
      throw Object.assign(new Error('SMTP não configurado.'),{statusCode:400});

    await service.queueTestEmail(actor);
    return {message:'Email de teste colocado na fila da sua caixa institucional. Será enviado na próxima execução do worker (máx. 60 segundos).'};
  });

  /** GET /api/admin/connectors — estado de todos os conetores externos. SP-19.12. */
  app.get('/api/admin/connectors',async request=>{
    requireRoles(request,'admin');
    const env=process.env;
    const platforms=externalPlatforms(env);
    const checks=await Promise.allSettled([
      // Snipe-IT
      (async()=>{
        if(!platforms.patrimonio.configured)return {name:'Snipe-IT (Património)',status:'not_configured',url:platforms.patrimonio.url,message:'Token de leitura não configurado.'};
        const t0=Date.now();
        const r=await fetch(platforms.patrimonio.url+'/api/v1/hardware?limit=1',{headers:{Authorization:`Bearer ${env.SNIPEIT_READ_TOKEN!}`,Accept:'application/json'},signal:AbortSignal.timeout(8000)});
        return {name:'Snipe-IT (Património)',status:r.ok?'ok':'error',url:platforms.patrimonio.url,latency_ms:Date.now()-t0,http_status:r.status,message:r.ok?'Ligação estabelecida.':`HTTP ${r.status}`};
      })(),
      // osTicket
      (async()=>{
        if(!platforms.suporte.configured)return {name:'osTicket (Suporte)',status:'not_configured',url:platforms.suporte.url,message:'Chave API não configurada.'};
        const t0=Date.now();
        const r=await fetch(platforms.suporte.url+'/api/http.php',{signal:AbortSignal.timeout(8000)});
        return {name:'osTicket (Suporte)',status:r.status<500?'ok':'error',url:platforms.suporte.url,latency_ms:Date.now()-t0,http_status:r.status,message:r.status<500?'Ligação estabelecida.':`HTTP ${r.status}`};
      })(),
    ]);
    const results=checks.map((r,i)=>r.status==='fulfilled'?r.value:{
      name:i===0?'Snipe-IT (Património)':'osTicket (Suporte)',
      status:'unreachable',
      message:r.reason instanceof Error?r.reason.message:'Timeout ou sem resposta.',
    });
    // SMTP
    const smtpConfigured=!!env.SMTP_HOST;
    results.push({
      name:'SMTP (Email)',
      status:smtpConfigured?'configured':'not_configured',
      message:smtpConfigured?`${env.SMTP_HOST}:${env.SMTP_PORT||587}${env.SMTP_USER?` (auth: ${env.SMTP_USER})`:''}. Use GET /api/admin/smtp/check para testar.`:'SMTP_HOST não definido.',
    } as any);
    const overall=results.every(r=>r.status==='ok'||r.status==='configured')?'ok':results.some(r=>r.status==='unreachable'||r.status==='error')?'degraded':'partial';
    return {overall,connectors:results,checked_at:new Date().toISOString()};
  });
}
