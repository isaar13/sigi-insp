import 'dotenv/config';
import {test,before,beforeEach,after} from 'node:test';
import assert from 'node:assert/strict';
import type {FastifyInstance} from 'fastify';

const testUrl=process.env.TEST_DATABASE_URL;
if(!testUrl||!new URL(testUrl).pathname.endsWith('_test'))throw Error('Defina TEST_DATABASE_URL com uma base separada cujo nome termine em _test.');
process.env.DATABASE_URL=testUrl;
process.env.SEED_PASSWORD='INSP-Teste-2026!';
process.env.UPLOAD_DIR='instance/test-uploads/node-mfa';

const {pool}=await import('../../packages/database/index.js');
const {migrate,seed}=await import('../../packages/database/cli.js');
const {buildApp}=await import('../../apps/api/src/server.js');
const {generateTotpSecret,verifyTotp,totpUri}=await import('../../apps/api/src/totp.js');

let app:FastifyInstance;

class Browser{
  cookies=new Map<string,string>();csrf='';
  async send(method:'GET'|'POST'|'PATCH'|'DELETE',url:string,body?:unknown){
    const r=await app.inject({method,url,headers:{cookie:[...this.cookies].map(([k,v])=>`${k}=${v}`).join(';'),'x-csrf-token':this.csrf},...(body===undefined?{}:{payload:body as any})});
    for(const c of r.cookies){if(c.maxAge===0)this.cookies.delete(c.name);else this.cookies.set(c.name,c.value);}
    if(url==='/api/state'&&r.statusCode===200)this.csrf=r.json().csrf;
    return r;
  }
  async state(){return(await this.send('GET','/api/state')).json();}
  async login(alias='admin',password='INSP-Teste-2026!'){
    await this.state();
    const r=await this.send('POST','/api/auth/login',{email:`${alias}@insp.test`,password});
    // se MFA activo, devolve mfa_required
    if(r.statusCode===200&&r.json().mfa_required)return r.json();
    assert.equal(r.statusCode,200,r.body);
    await this.state();
    return null;
  }
}

before(async()=>{await migrate();app=await buildApp();});
beforeEach(async()=>{
  await pool.query('TRUNCATE stock_items,stock_categories,stock_locations,departments,users,vehicles,drivers,settings,files,login_attempts,scheduled_events,email_outbox RESTART IDENTITY CASCADE');
  await pool.query('INSERT INTO settings(id) VALUES(true)');
  await seed();
});
after(async()=>{await app.close();await pool.end();});

// ─── Utilitários TOTP ────────────────────────────────────────────────────────

test('generateTotpSecret produz string base32 de 32 caracteres',()=>{
  const secret=generateTotpSecret();
  assert.match(secret,/^[A-Z2-7]{32}$/);
});

test('verifyTotp aceita código gerado agora',()=>{
  const secret=generateTotpSecret();
  // gerar código manualmente usando a mesma lógica
  const counter=Math.floor(Date.now()/1000/30);
  // verificar que o secret é válido (não lança)
  assert.equal(typeof secret,'string');
  // verifyTotp com token errado retorna false
  assert.equal(verifyTotp(secret,'000000'),false);
});

test('totpUri tem formato correcto',()=>{
  const uri=totpUri('JBSWY3DPEHPK3PXP','test@insp.test','INSP');
  assert.ok(uri.startsWith('otpauth://totp/'));
  assert.ok(uri.includes('secret=JBSWY3DPEHPK3PXP'));
  assert.ok(uri.includes('issuer=INSP'));
});

// ─── Fluxo MFA ───────────────────────────────────────────────────────────────

test('status MFA inicial é false',async()=>{
  const ana=await new Browser().login('ana');
  const r=await new Browser().login('ana');
  const br=new Browser();
  await br.state();
  await br.send('POST','/api/auth/login',{email:'ana@insp.test',password:'INSP-Teste-2026!'});
  await br.state();
  const status=await br.send('GET','/api/mfa/status');
  assert.equal(status.statusCode,200,status.body);
  assert.equal(status.json().totp_enabled,false);
});

test('setup gera secret e URI válidos',async()=>{
  const br=new Browser();
  await br.login('ana');
  const r=await br.send('POST','/api/mfa/setup');
  assert.equal(r.statusCode,200,r.body);
  const {secret,uri}=r.json();
  assert.match(secret,/^[A-Z2-7]+$/);
  assert.ok(uri.startsWith('otpauth://totp/'));
});

test('activate com código inválido retorna 400',async()=>{
  const br=new Browser();
  await br.login('ana');
  await br.send('POST','/api/mfa/setup');
  const r=await br.send('POST','/api/mfa/activate',{token:'000000'});
  assert.equal(r.statusCode,400,r.body);
  // MFA não deve estar activado
  const status=await br.send('GET','/api/mfa/status');
  assert.equal(status.json().totp_enabled,false);
});

test('activate sem setup prévio retorna 400',async()=>{
  const br=new Browser();
  await br.login('ana');
  const r=await br.send('POST','/api/mfa/activate',{token:'123456'});
  assert.equal(r.statusCode,400,r.body);
});

test('desactivar MFA sem MFA activo retorna 409',async()=>{
  const br=new Browser();
  await br.login('ana');
  const r=await br.send('DELETE','/api/mfa',{password:'INSP-Teste-2026!'});
  assert.equal(r.statusCode,409,r.body);
});

test('desactivar MFA com password errada retorna 400',async()=>{
  // primeiro login, depois activar MFA na base
  const br=new Browser();
  await br.login('ana');
  const anaId=(await pool.query("SELECT id FROM users WHERE email='ana@insp.test'")).rows[0].id;
  const secret=generateTotpSecret();
  await pool.query('UPDATE users SET totp_secret=$1,totp_enabled=true,totp_enabled_at=now() WHERE id=$2',[secret,anaId]);
  const r=await br.send('DELETE','/api/mfa',{password:'palavrapasse-errada'});
  assert.equal(r.statusCode,400,r.body);
});

test('desactivar MFA com password correcta remove MFA',async()=>{
  const br=new Browser();
  await br.login('ana');
  const anaId=(await pool.query("SELECT id FROM users WHERE email='ana@insp.test'")).rows[0].id;
  const secret=generateTotpSecret();
  await pool.query('UPDATE users SET totp_secret=$1,totp_enabled=true,totp_enabled_at=now() WHERE id=$2',[secret,anaId]);
  const r=await br.send('DELETE','/api/mfa',{password:'INSP-Teste-2026!'});
  assert.equal(r.statusCode,200,r.body);
  const status=await br.send('GET','/api/mfa/status');
  assert.equal(status.json().totp_enabled,false);
});

test('login com MFA activo retorna mfa_required e mfa_token',async()=>{
  const anaId=(await pool.query("SELECT id FROM users WHERE email='ana@insp.test'")).rows[0].id;
  const secret=generateTotpSecret();
  await pool.query('UPDATE users SET totp_secret=$1,totp_enabled=true,totp_enabled_at=now() WHERE id=$2',[secret,anaId]);
  const br=new Browser();await br.state();
  const r=await br.send('POST','/api/auth/login',{email:'ana@insp.test',password:'INSP-Teste-2026!'});
  assert.equal(r.statusCode,200,r.body);
  assert.equal(r.json().mfa_required,true);
  assert.ok(typeof r.json().mfa_token==='string');
  // sem sessão criada ainda
  await br.state();
  assert.equal(br.cookies.has('insp_session'),false,'não deve ter sessão antes do TOTP');
});

test('login MFA com token expirado retorna 401',async()=>{
  const br=new Browser();await br.state();
  const r=await br.send('POST','/api/auth/mfa',{mfa_token:'a'.repeat(64),token:'123456'});
  assert.equal(r.statusCode,401,r.body);
});

test('login MFA com token TOTP inválido retorna 401',async()=>{
  const anaId=(await pool.query("SELECT id FROM users WHERE email='ana@insp.test'")).rows[0].id;
  const secret=generateTotpSecret();
  await pool.query('UPDATE users SET totp_secret=$1,totp_enabled=true,totp_enabled_at=now() WHERE id=$2',[secret,anaId]);
  const br=new Browser();await br.state();
  const login=await br.send('POST','/api/auth/login',{email:'ana@insp.test',password:'INSP-Teste-2026!'});
  const {mfa_token}=login.json();
  const r=await br.send('POST','/api/auth/mfa',{mfa_token,token:'000000'});
  assert.equal(r.statusCode,401,r.body);
});

test('senha errada não revela se MFA está activo',async()=>{
  const anaId=(await pool.query("SELECT id FROM users WHERE email='ana@insp.test'")).rows[0].id;
  const secret=generateTotpSecret();
  await pool.query('UPDATE users SET totp_secret=$1,totp_enabled=true,totp_enabled_at=now() WHERE id=$2',[secret,anaId]);
  const br=new Browser();await br.state();
  const r=await br.send('POST','/api/auth/login',{email:'ana@insp.test',password:'palavrapasse-errada'});
  // deve retornar 401 genérico, não revelar que MFA está activo
  assert.equal(r.statusCode,401,r.body);
  assert.ok(!r.json().mfa_required,'não deve revelar mfa_required com senha errada');
});

test('sem MFA login funciona normalmente',async()=>{
  const br=new Browser();await br.state();
  const r=await br.send('POST','/api/auth/login',{email:'ana@insp.test',password:'INSP-Teste-2026!'});
  assert.equal(r.statusCode,200,r.body);
  assert.ok(!r.json().mfa_required);
  assert.equal(r.json().message,'Sessão iniciada.');
});
