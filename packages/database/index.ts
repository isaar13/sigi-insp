import 'dotenv/config';
import pg from 'pg';
import type {Module} from '../shared/index.js';
pg.types.setTypeParser(1082,value=>value);
pg.types.setTypeParser(1700,value=>Number(value));
export const pool = new pg.Pool({connectionString:process.env.DATABASE_URL, max:10,options:'-c timezone=Atlantic/Cape_Verde'});
export type DB = Pick<pg.PoolClient,'query'>;
export async function transaction<T>(work:(db:pg.PoolClient)=>Promise<T>):Promise<T>{const db=await pool.connect();try{await db.query('BEGIN');const result=await work(db);await db.query('COMMIT');return result;}catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}}
export async function audit(db:DB,actor:number|null,action:string,entity:string,id:number|null,data:unknown={}){
 const module=entity.startsWith('stock_')?'stocks':entity.startsWith('process_')?'processes':entity.startsWith('procurement_')?'procurement':entity.startsWith('task')?'tasks':['vehicles','drivers','requests','assignments','maintenance','fuel','files','settings','vehicle_documents','trip_logs','vehicle_blocks'].includes(entity)?'transport':null;
 await db.query('INSERT INTO audit_logs(actor_id,action,entity,entity_id,data,module) VALUES($1,$2,$3,$4,$5,$6)',[actor,action,entity,id,JSON.stringify(data),module]);
}
export async function notify(db:DB,userId:number,title:string,body:string,module:Module='transport'){
 const inserted=await db.query('INSERT INTO notifications(user_id,title,body,module) SELECT id,$2,$3,$4 FROM users WHERE id=$1 AND active AND deleted_at IS NULL AND $4=ANY(modules) RETURNING id',[userId,title,body,module]);
 if(inserted.rowCount)await db.query('INSERT INTO email_outbox(recipient,subject,body,module,user_id) SELECT email,$2,$3,$4,id FROM users WHERE id=$1 AND active AND deleted_at IS NULL AND $4=ANY(modules)',[userId,title,body,module]);
}
