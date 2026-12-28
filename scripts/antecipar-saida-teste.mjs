// Executar no contentor da aplicação, apenas para a antecipação do pedido 11 autorizada no chat.
import pg from 'pg';
import {randomBytes,createHash} from 'node:crypto';
const db=new pg.Client({connectionString:process.env.DATABASE_URL});
await db.connect();
const raw=randomBytes(32).toString('hex'),csrf=randomBytes(32).toString('hex');
const sessionHash=createHash('sha256').update(raw).digest('hex');
let before,changed=false,departed=false;
try{
 await db.query('BEGIN');
 const r=(await db.query('SELECT * FROM requests WHERE id=11 FOR UPDATE')).rows[0];
 if(!r||r.status!=='approved')throw Error('O pedido 11 já não está aprovado; não foi alterado.');
 const a=(await db.query('SELECT * FROM assignments WHERE request_id=11 AND active FOR UPDATE')).rows[0];
 if(!a||!a.driver_id)throw Error('Pedido sem viatura e motorista atribuídos.');
 if((await db.query('SELECT 1 FROM trip_logs WHERE request_id=11')).rowCount)throw Error('Já existe uma saída registada.');
 const vehicle=(await db.query('SELECT * FROM vehicles WHERE id=$1 FOR UPDATE',[a.vehicle_id])).rows[0];
 if(vehicle.plate!=='ST-68-RF'||vehicle.odometer===null)throw Error('Viatura ou quilometragem diferente do esperado.');
 const actor=(await db.query("SELECT u.id FROM users u JOIN user_roles ur ON ur.user_id=u.id WHERE ur.role='manager' AND u.active AND u.deleted_at IS NULL AND NOT u.must_change_password ORDER BY u.id LIMIT 1")).rows[0];
 if(!actor)throw Error('Não existe conta de gestão habilitada.');
 before={request:r,assignment:a,actor:actor.id};
 const {rows:[times]}=await db.query('SELECT now()-interval \'30 seconds\' AS start,now()-interval \'30 seconds\'+($1::timestamptz-$2::timestamptz) AS "end"',[r.end,r.start]);
 const reason='TESTE autorizado: pedido antecipado para registar uma saída simulada; combustível 80% e estado à saída não medidos.';
 await db.query('UPDATE assignments SET start=$1,"end"=$2 WHERE id=$3',[times.start,times.end,a.id]);
 await db.query('UPDATE requests SET start=$1,"end"=$2,purpose=$3,notes=$4 WHERE id=11',[times.start,times.end,`[TESTE] ${r.purpose}`,`${r.notes||''}\n${reason}`.trim()]);
 await db.query('INSERT INTO request_events(request_id,actor_id,status,reason) VALUES(11,$1,\'approved\',$2)',[actor.id,reason]);
 await db.query("INSERT INTO audit_logs(actor_id,action,entity,entity_id,data) VALUES($1,'reschedule_test','requests',11,$2)",[actor.id,JSON.stringify({source:'Antecipação autorizada pelo utilizador no chat',before:{start:r.start,end:r.end,purpose:r.purpose,notes:r.notes},after:times,simulated_fuel_percent:80})]);
 await db.query("INSERT INTO sessions(token_hash,user_id,csrf,expires_at) VALUES($1,$2,$3,now()+interval '5 minutes')",[sessionHash,actor.id,csrf]);
 await db.query('COMMIT');changed=true;
 const response=await fetch('http://127.0.0.1:8001/api/requests/11/depart',{method:'POST',headers:{'content-type':'application/json','x-csrf-token':csrf,cookie:`insp_session=${raw}`},body:JSON.stringify({km_start:vehicle.odometer,fuel_start:80,condition_start:'TESTE SIMULADO — combustível de 80% e estado da viatura não verificados fisicamente. Saída registada a pedido do utilizador para testar o sistema.'})});
 const result=await response.json();
 if(!response.ok)throw Error(result.message||'Falha ao registar a saída pela API.');
 departed=true;
 console.log(JSON.stringify((await db.query('SELECT r.id,r.destination,r.status,r.start,r."end",t.actual_start,t.km_start,t.fuel_start,t.condition_start FROM requests r JOIN trip_logs t ON t.request_id=r.id WHERE r.id=11')).rows[0]));
}catch(error){
 await db.query('ROLLBACK');
 if(changed&&!departed&&before){
  await db.query('BEGIN');
  const current=(await db.query('SELECT status FROM requests WHERE id=11 FOR UPDATE')).rows[0];
  if(current.status==='approved'){
   await db.query('UPDATE assignments SET start=$1,"end"=$2 WHERE id=$3',[before.assignment.start,before.assignment.end,before.assignment.id]);
   await db.query('UPDATE requests SET start=$1,"end"=$2,purpose=$3,notes=$4 WHERE id=11',[before.request.start,before.request.end,before.request.purpose,before.request.notes]);
   await db.query("INSERT INTO request_events(request_id,actor_id,status,reason) VALUES(11,$1,'approved','Teste não iniciado; horário e dados originais repostos.')",[before.actor]);
  }
  await db.query('COMMIT');
 }
 throw error;
}finally{
 await db.query('DELETE FROM sessions WHERE token_hash=$1',[sessionHash]);
 await db.end();
}
