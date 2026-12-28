import 'dotenv/config';
import {randomBytes} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';

export function browserDatabaseUrl(){
 const value=process.env.TEST_DATABASE_URL;
 if(!value)throw Error('Defina TEST_DATABASE_URL para uma base separada terminada em _test.');
 let url:URL,name:string;
 try{url=new URL(value);name=decodeURIComponent(url.pathname.slice(1));}catch{throw Error('URL de testes inválida; confirme TEST_DATABASE_URL.');}
 if(!['postgres:','postgresql:'].includes(url.protocol)||!name.endsWith('_test'))throw Error('Base de testes inválida; nenhum dado foi alterado.');
 return value;
}
export async function browserDatabase(){
 const target=browserDatabaseUrl();process.env.DATABASE_URL=target;
 const {pool}=await import('../../packages/database/index.js');
 if(pool.options.connectionString!==target)throw Error('A ligação carregada não corresponde à base de testes.');
 const actual=(await pool.query('SELECT current_database() name')).rows[0].name;
 if(actual!==decodeURIComponent(new URL(target).pathname.slice(1)))throw Error('A base ligada não corresponde ao destino de testes.');
 return pool;
}

// Obtém os catálogos das migrações, sem reutilizar fluxos alterados por testes antigos.
// O esquema auxiliar só existe nesta transação, que é sempre revertida.
export async function captureBrowserCatalogs(){
 const pool=await browserDatabase(),db=await pool.connect(),schema='browser_catalog_'+randomBytes(8).toString('hex');
 try{
  await db.query('BEGIN');await db.query(`CREATE SCHEMA "${schema}"`);
  await db.query(`SET LOCAL search_path TO "${schema}",public`);
  for(const name of (await readdir('packages/database/migrations')).filter(n=>n.endsWith('.sql')).sort()){
   const sql=await readFile('packages/database/migrations/'+name,'utf8');
   if(/\bpublic\s*\./i.test(sql))throw Error('A migração usa esquema público explícito; rever o catálogo de testes antes de executar.');
   await db.query(sql);
  }
  return JSON.stringify({process_types:(await db.query('SELECT * FROM process_types ORDER BY id')).rows,procurement_workflows:(await db.query('SELECT * FROM procurement_workflows ORDER BY request_type')).rows});
 }finally{await db.query('ROLLBACK');db.release();}
}
export async function resetBrowserDatabase(){
 const pool=await browserDatabase(),raw=process.env.INSP_BROWSER_CATALOGS;
 if(!raw)throw Error('Execute os testes pelo Playwright para preparar os catálogos isolados.');
 const catalogs=JSON.parse(raw);
 if(!Array.isArray(catalogs.process_types)||!catalogs.process_types.length||!Array.isArray(catalogs.procurement_workflows)||catalogs.procurement_workflows.length!==2)throw Error('Catálogos de testes inválidos.');
 const db=await pool.connect();
 try{
  await db.query('BEGIN');
  await db.query('TRUNCATE stock_items,stock_categories,stock_locations,departments,users,vehicles,drivers,settings,files,login_attempts,scheduled_events,email_outbox,process_types,procurement_workflows RESTART IDENTITY CASCADE');
  await db.query('INSERT INTO settings(id) VALUES(true)');
  await db.query('INSERT INTO process_types SELECT * FROM json_populate_recordset(NULL::process_types,$1::json)',[JSON.stringify(catalogs.process_types)]);
  await db.query("SELECT setval(pg_get_serial_sequence('process_types','id'),max(id),true) FROM process_types");
  await db.query('INSERT INTO procurement_workflows SELECT * FROM json_populate_recordset(NULL::procurement_workflows,$1::json)',[JSON.stringify(catalogs.procurement_workflows)]);
  await db.query('COMMIT');
 }catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
 process.env.SEED_PASSWORD='INSP-Teste-2026!';
 const {seed}=await import('../../packages/database/cli.js');await seed();
}
