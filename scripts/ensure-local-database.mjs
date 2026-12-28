import 'dotenv/config';
import pg from 'pg';
import {readFile,access} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import path from 'node:path';

const run=promisify(execFile);
async function probe(){
 const client=new pg.Client({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:2000,query_timeout:2000});
 try{await client.connect();await client.query('SELECT 1');}finally{await client.end().catch(()=>{});}
}

async function main(){
 // Apenas a instância Linux de desenvolvimento já existente neste projeto.
 // Bases externas, Docker e outras portas continuam sob a gestão habitual.
 if(!process.env.DATABASE_URL)throw Error('Defina DATABASE_URL no ficheiro .env antes de iniciar a aplicação.');
 let url;try{url=new URL(process.env.DATABASE_URL);}catch{throw Error('Verifique o formato de DATABASE_URL no ficheiro .env.');}
 if(process.platform!=='linux'||url.hostname!=='127.0.0.1'||url.port!=='55432')return;
 try{await probe();console.log('Base de dados local disponível.');return;}
 catch(error){if(error.code!=='ECONNREFUSED')throw Error('Não foi possível ligar à base local. Verifique a configuração; os dados não foram alterados.');}

 const directory=path.resolve('instance/postgres'),log=path.resolve('instance/postgres.log');
 let version;try{version=(await readFile(path.join(directory,'PG_VERSION'),'utf8')).trim();}catch{throw Error('A instância local não existe em instance/postgres. Consulte o arranque no README.md.');}
 if(!/^\d{1,2}$/.test(version))throw Error('Não foi possível identificar a versão da instância local.');
 const executable=`/usr/lib/postgresql/${version}/bin/pg_ctl`;
 try{await access(executable);}catch{throw Error(`Instale as ferramentas PostgreSQL ${version} para iniciar a instância existente.`);}
 console.log('A iniciar a base de dados local existente…');
 let startError;
 try{await run(executable,['-D',directory,'-l',log,'-o','-h 127.0.0.1 -p 55432 -k /tmp','-w','-t','15','start'],{timeout:20000});}
 catch(error){startError=error;}
 // Outro arranque simultâneo pode já ter iniciado a mesma instância.
 try{await probe();}catch{throw Error(startError?'Não foi possível iniciar a base local. Consulte instance/postgres.log.':'A base local iniciou, mas a ligação falhou. Verifique DATABASE_URL.');}
 console.log('Base de dados local disponível.');
}

main().catch(error=>{console.error(error.message);process.exitCode=1;});
