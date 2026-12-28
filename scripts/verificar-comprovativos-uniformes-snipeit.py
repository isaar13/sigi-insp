"""Render both adapters with fictitious data, without writing any inventory records."""
import base64,json,subprocess
from pathlib import Path
sources=[base64.b64encode(Path(p).read_bytes()).decode() for p in ['assets/snipeit-insp/InspAcceptancePdf.php','assets/snipeit-insp/entregas/InspDeliveryReceipt.php']]
php=r'''<?php
chdir('/var/www/html');require 'vendor/autoload.php';$app=require 'bootstrap/app.php';$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
set_exception_handler(function($e){fwrite(STDERR,$e->getMessage().PHP_EOL.$e->getTraceAsString());exit(1);});
foreach(json_decode(base64_decode('__SOURCES__'),true) as $encoded){$temp=tempnam('/tmp','insp-uniform-');file_put_contents($temp,base64_decode($encoded));require $temp;unlink($temp);}
$image=imagecreatetruecolor(640,160);$bg=imagecolorallocate($image,255,255,255);$ink=imagecolorallocate($image,30,40,50);imagefill($image,0,0,$bg);imagestring($image,5,70,70,'ASSINATURA DE DEMONSTRACAO',$ink);ob_start();imagepng($image);$sig=base64_encode(ob_get_clean());imagedestroy($image);
$data=['preview'=>true,'demonstration'=>true,'item_tag'=>'DEMO-01','item_name'=>'Tablet de demonstração','item_model'=>'Samsung Android','item_serial'=>'SERIE-DEMO-01','item_imei'=>'IMEI-DEMO-01','item_status'=>'Em uso / Atribuído','company_name'=>'Instituto Nacional de Saúde Pública','assigned_to'=>'Destinatário de demonstração','email'=>'demo@example.invalid','employee_num'=>'DEMO-01','operator_name'=>'Operador de demonstração','check_out_date'=>'2026-11-04 10:30:00','accepted_date'=>'2026-11-04 10:35:00','signature'=>$sig,'sender_signature'=>$sig,'sender_name'=>'Entregador de demonstração','verification_url'=>'http://10.72.48.223:8000/comprovativos/verificar/0?demonstracao=1','custom_fields'=>[['label'=>'Serviço','value'=>'A&B <literal>']],'accessories'=>[['asset_tag'=>'DEMO-01','name'=>'Carregador de demonstração','label'=>'DEMO-01','qty'=>1]],'note'=>'Observação de demonstração','eula'=>'<p>Termos de aceitação de demonstração.</p>'];
$single=App\Support\InspAcceptancePdf::render($data,'individual.pdf');
$d=['reference'=>'DEMO-CONJUNTO','created_at'=>$data['check_out_date'],'recipient_name'=>$data['assigned_to'],'recipient_email'=>$data['email'],'employee_num'=>$data['employee_num'],'operator_name'=>$data['operator_name'],'items'=>[],'accessory_items'=>[]];
for($i=1;$i<=24;$i++){$tag=sprintf('DEMO-%02d',$i);$d['items'][]=['tag'=>$tag,'name'=>'Tablet de demonstração','model'=>'Samsung Android','serial'=>'SERIE-'.$tag,'imei'=>'IMEI-'.$tag,'status'=>$data['item_status'],'company'=>$data['company_name'],'custom_fields'=>$data['custom_fields']];foreach(['Cabo','Carregador'] as $name)$d['accessory_items'][]=['asset_tag'=>$tag,'name'=>$name,'label'=>$tag,'qty'=>1];}
$group=App\Support\InspDeliveryReceipt::render($d,$data);
$bad=$data;$bad['signature']='invalid';$rejected=false;try{App\Support\InspAcceptancePdf::render($bad,'invalid.pdf');}catch(RuntimeException $e){$rejected=true;}if(!$rejected)throw new RuntimeException('Invalid signature accepted');
echo json_encode(['individual'=>base64_encode($single),'conjunto'=>base64_encode($group),'invalid_signature_rejected'=>$rejected]);
'''.replace('__SOURCES__',base64.b64encode(json.dumps(sources).encode()).decode())
r=subprocess.run(['ssh','-o','BatchMode=yes','-o','ConnectTimeout=5','-o','StrictHostKeyChecking=yes','-o','HostKeyAlias=10.72.48.198','inspadmin@10.72.48.223','docker exec --user docker -i snipeit-app-1 php'],input=php,text=True,capture_output=True)
if r.returncode:print(r.stderr);print(r.stdout[:1000]);raise SystemExit(r.returncode)
data=json.loads(r.stdout)
for name in ['individual','conjunto']:
 p=Path('assets/snipeit-insp/entregas/previa-uniforme-'+name+'.pdf');p.write_bytes(base64.b64decode(data[name]));text=subprocess.check_output(['pdftotext','-layout',str(p),'-'],text=True)
 for required in ['Comprovativo de entrega','Destinatário','Identificação dos equipamentos entregues','Acessórios entregues','Declaração de receção','Aceitação do destinatário','IMEI-DEMO-01','SERIE-','demo@example.invalid','Data da aceitação','A&B <literal>','Assinatura de quem entrega','Entregador de demonstração','Validar autenticidade','Instituto Nacional de Saúde Pública Cabo Verde']:
  if required not in text:raise RuntimeError(name+': missing '+required)
 info=subprocess.check_output(['pdfinfo',str(p)],text=True);print(name+': '+next(line for line in info.splitlines() if line.startswith('Pages:')))
print('Both formats contain the same sections and identification fields; invalid signature rejected.')
