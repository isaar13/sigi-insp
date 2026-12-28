// Associar ilustrações geradas, preservando os ficheiros originais e a referência na auditoria.
import pg from 'pg';
import {randomUUID} from 'node:crypto';
import {mkdir,writeFile,unlink} from 'node:fs/promises';
import path from 'node:path';
const plate=process.argv[1];
if(!['ST-22-UT','ST-68-RF','ST-22-MA'].includes(plate))throw Error('Matrícula fora da frota real.');
const chunks=[];for await(const chunk of process.stdin)chunks.push(chunk);
const buffer=Buffer.concat(chunks);
if(buffer.length>8*1024*1024||!buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))throw Error('Ilustração PNG inválida.');
const name=randomUUID();
const dir=process.env.UPLOAD_DIR||'/app/instance/uploads';
await mkdir(dir,{recursive:true});
const target=path.join(dir,name);
const db=new pg.Client({connectionString:process.env.DATABASE_URL});
await db.connect();
try{
 await db.query('BEGIN');
 const vehicle=(await db.query('SELECT id,photo_id FROM vehicles WHERE plate=$1 AND deleted_at IS NULL FOR UPDATE',[plate])).rows[0];
 if(!vehicle)throw Error('Viatura inexistente.');
 const admin=(await db.query("SELECT u.id FROM users u JOIN user_roles r ON r.user_id=u.id WHERE r.role='admin' AND u.active AND u.deleted_at IS NULL ORDER BY u.id LIMIT 1")).rows[0];
 if(!admin)throw Error('Administrador inexistente.');
 await writeFile(target,buffer,{flag:'wx',mode:0o600});
 const file=(await db.query("INSERT INTO files(stored_name,original_name,mime,size,uploaded_by) VALUES($1,$2,'image/png',$3,$4) RETURNING id",[name,`${plate}-ilustracao.png`,buffer.length,admin.id])).rows[0];
 await db.query('UPDATE vehicles SET photo_id=$1 WHERE id=$2',[file.id,vehicle.id]);
 await db.query("INSERT INTO audit_logs(action,entity,entity_id,data) VALUES('photo','vehicles',$1,$2)",[vehicle.id,JSON.stringify({file_id:file.id,previous_photo_id:vehicle.photo_id,source:'Imagem ilustrativa criada com imagegen; original preservado'})]);
 await db.query('COMMIT');
 console.log(`Ilustração associada: ${plate}`);
}catch(error){await db.query('ROLLBACK');await unlink(target).catch(()=>{});throw error;}
finally{await db.end();}
