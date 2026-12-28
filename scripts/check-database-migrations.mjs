import 'dotenv/config';
import pg from 'pg';
import {readdir} from 'node:fs/promises';

const client=new pg.Client({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:5000});
try{
 if(!process.env.DATABASE_URL)throw Error('Defina DATABASE_URL antes de iniciar a aplicação.');
 await client.connect();
 const exists=(await client.query("SELECT to_regclass('public.schema_migrations') IS NOT NULL present")).rows[0].present;
 const applied=new Set(exists?(await client.query('SELECT name FROM schema_migrations')).rows.map(row=>row.name):[]);
 const pending=(await readdir('packages/database/migrations')).filter(name=>name.endsWith('.sql')&&!applied.has(name)).sort();
 if(pending.length)throw Error(`A base de dados tem migrações pendentes: ${pending.join(', ')}. Faça backup e execute npm run db:migrate na base correta antes de iniciar. Nenhuma migração foi aplicada automaticamente.`);
 console.log('Estrutura da base de dados atualizada.');
}catch(error){console.error(error.code?'Não foi possível verificar a estrutura da base de dados. Confirme a ligação e execute novamente.':error.message);process.exitCode=1;}
finally{await client.end().catch(()=>{});}
