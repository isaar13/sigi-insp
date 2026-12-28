import {spawn} from 'node:child_process';

// Only prepared SELECTs are executed in the existing osTicket deployment.
export function supportReadScript(input:{email:string;scope:'mine'|'inventory';id?:number;offset?:number}){
 const payload=Buffer.from(JSON.stringify(input)).toString('base64');
 const php=String.raw`<?php
chdir('/var/www/html');define('INCLUDE_DIR',getcwd().'/include/');require 'include/ost-config.php';
mysqli_report(MYSQLI_REPORT_ERROR|MYSQLI_REPORT_STRICT);
set_exception_handler(function($e){fwrite(STDERR,'Support read unavailable code='.$e->getCode().' line='.$e->getLine());exit(1);});
$db=new mysqli(DBHOST,DBUSER,DBPASS,DBNAME);$db->set_charset('utf8mb4');$p=TABLE_PREFIX;
if(!preg_match('/^[a-zA-Z0-9_]+$/',$p))throw new Exception('Invalid prefix');
$input=json_decode(base64_decode('${payload}'),true);$email=$input['email'];$all=$input['scope']==='inventory';$id=$input['id']??null;
$owner=$all?'':' AND EXISTS (SELECT 1 FROM '.$p.'user_email ue WHERE ue.user_id=t.user_id AND LOWER(ue.address)=LOWER(?))';
$base=' FROM '.$p.'ticket t JOIN '.$p.'ticket__cdata c ON c.ticket_id=t.ticket_id JOIN '.$p.'ticket_status s ON s.id=t.status_id JOIN '.$p.'user u ON u.id=t.user_id';
if($id===null){
 $st=$db->prepare('SELECT t.ticket_id,t.number,c.subject,s.name status,t.created,t.updated,u.name requester'.$base.' WHERE 1=1'.$owner.' ORDER BY t.created DESC LIMIT 500');
 if(!$all)$st->bind_param('s',$email);$st->execute();$rows=[];
 foreach($st->get_result() as $r)$rows[]=['id'=>(int)$r['ticket_id'],'number'=>(string)$r['number'],'subject'=>$r['subject'],'status'=>$r['status'],'created'=>$r['created'],'updated'=>$r['updated'],'requester'=>$r['requester'],'url'=>''];
 echo json_encode(['tickets'=>$rows,'total'=>count($rows)]);exit;
}
$st=$db->prepare('SELECT t.ticket_id'.$base.' WHERE t.ticket_id=?'.$owner);
if($all)$st->bind_param('i',$id);else $st->bind_param('is',$id,$email);$st->execute();
if(!$st->get_result()->fetch_assoc()){echo json_encode(['denied'=>true]);exit;}
$offset=max(0,(int)($input['offset']??0));
// Messages and public replies are visible to requesters. Internal notes are reserved for TI.
$types=$all?"('M','R','N')":"('M','R')";
$entries='SELECT e.id,e.created date,CASE e.type WHEN \'M\' THEN \'Mensagem\' WHEN \'R\' THEN \'Resposta de TI\' ELSE \'Nota interna\' END action,e.poster actor,e.body,e.type=\'N\' internal FROM '.$p.'thread_entry e JOIN '.$p.'thread th ON th.id=e.thread_id WHERE th.object_type=\'T\' AND th.object_id=? AND (e.flags & 4)=0 AND e.type IN '.$types;
// Never expose assignment details or internal event payloads to a requester.
$events='SELECT ev.id,ev.timestamp date,evn.name action,\'\' actor,\'\' body,0 internal FROM '.$p.'thread_event ev JOIN '.$p.'thread th ON th.id=ev.thread_id JOIN '.$p.'event evn ON evn.id=ev.event_id WHERE th.object_type=\'T\' AND th.object_id=? AND ev.annulled=0 AND evn.name IN (\'created\',\'closed\',\'reopened\')';
$union='('.$entries.') UNION ALL ('.$events.')';
$st=$db->prepare('SELECT COUNT(*) total FROM ('.$union.') h');$st->bind_param('ii',$id,$id);$st->execute();$total=(int)$st->get_result()->fetch_assoc()['total'];
$st=$db->prepare('SELECT * FROM ('.$union.') h ORDER BY date DESC,id DESC LIMIT 50 OFFSET ?');$st->bind_param('iii',$id,$id,$offset);$st->execute();$history=[];
$labels=['created'=>'Pedido criado','closed'=>'Pedido fechado','reopened'=>'Pedido reaberto'];
foreach($st->get_result() as $r){$body=preg_replace('/<(script|style)\\b[^>]*>.*?<\\/\\1>/is','',$r['body']);$body=preg_replace('/<(br|\\/p|\\/div)\\b[^>]*>/i',chr(10),$body);$history[]=['id'=>(int)$r['id'],'date'=>$r['date'],'action'=>$labels[$r['action']]??$r['action'],'actor'=>$r['actor'],'body'=>trim(html_entity_decode(strip_tags($body),ENT_QUOTES|ENT_HTML5,'UTF-8')),'internal'=>(bool)$r['internal']];}
echo json_encode(['entries'=>$history,'total'=>$total,'offset'=>$offset]);
`;
 return php;
}
export async function readSupport(input:Parameters<typeof supportReadScript>[0]){
 const php=supportReadScript(input);
 const stdout=await new Promise<string>((resolve,reject)=>{
  const child=spawn('ssh',['-o','BatchMode=yes','-o','ConnectTimeout=8','-o','StrictHostKeyChecking=yes','-o','HostKeyAlias=10.72.48.52','inspadmin@10.72.48.52','docker','exec','-i','insp-osticket-web-1','php'],{stdio:['pipe','pipe','pipe']});
  let out='';const timer=setTimeout(()=>child.kill(),12000);
  child.stdout.on('data',chunk=>{out+=chunk;if(out.length>4*1024*1024)child.kill();});child.stderr.resume();child.stdin.on('error',()=>{});
  child.on('error',()=>{clearTimeout(timer);reject(Error('Support read unavailable'));});child.on('close',code=>{clearTimeout(timer);code===0?resolve(out):reject(Error('Support read unavailable'));});child.stdin.end(php);
 });
 return JSON.parse(stdout.trim());
}
