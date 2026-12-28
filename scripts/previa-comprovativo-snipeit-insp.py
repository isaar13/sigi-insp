"""Render synthetic PDFs using the server's real TCPDF, without saving records."""
import base64
import hashlib
import json
from pathlib import Path
import subprocess
import sys

root = Path(__file__).resolve().parents[1]
source = (root/'assets/snipeit-insp/InspAcceptancePdf.php').read_bytes()
payload = base64.b64encode(source).decode()
published = '--published' in sys.argv
php = r'''<?php
chdir('/var/www/html'); require 'vendor/autoload.php'; $app=require 'bootstrap/app.php'; $app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
set_exception_handler(function($e){fwrite(STDERR,get_class($e).': '.$e->getMessage().PHP_EOL);exit(1);});
$app->setLocale('pt-PT');
__LOAD_RENDERER__
if(!extension_loaded('gd')) throw new RuntimeException('GD needed for synthetic signature fixture');
$image=imagecreatetruecolor(640,160); $white=imagecolorallocate($image,255,255,255); $ink=imagecolorallocate($image,30,40,50); imagefill($image,0,0,$white);
imagestring($image,5,80,70,'ASSINATURA DE DEMONSTRACAO',$ink);
ob_start();imagepng($image);$signature=base64_encode(ob_get_clean());imagedestroy($image);
$data=[
 'preview'=>true,'item_tag'=>'DEMO-INSP-001','item_name'=>'Computador portátil de demonstração','item_model'=>'Modelo de demonstração','item_serial'=>'DEMO-12345','item_status'=>'Em uso / Atribuído',
 'company_name'=>'Instituto Nacional de Saúde Pública','assigned_to'=>'Utilizador de demonstração','employee_num'=>'DEMO-01','email'=>'demonstracao@example.invalid',
 'site_name'=>'INSP · Gestão de Património','logo'=>null,'signature'=>$signature,'qty'=>1,'custom_fields'=>[['label'=>'Serviço / unidade','value'=>'Unidade de demonstração']],
 'check_out_date'=>'30/10/2026 15:45','accepted_date'=>'30/10/2026 15:49','eula'=>'<p>Termos de aceitação de demonstração. O texto configurado no Snipe-IT será apresentado nesta secção, com a sua formatação original.</p>',
 'note'=>'Documento de demonstração do novo layout institucional.'
];
$fixtures=['previa-comprovativo'=>$data];
$none=$data; $none['signature']=null; $none['eula']=''; $none['note']=null; $fixtures['verificacao-sem-assinatura']=$none;
$long=$data; $long['assigned_to']='Utilizador de demonstração com um nome extenso para verificar a composição e a quebra de linhas';
$long['item_name']='Equipamento de demonstração com descrição extensa, identificação complementar e vários detalhes técnicos para validar a apresentação dos dados';
$long['custom_fields'][]=['label'=>'Campo especial & caracteres','value'=>'A&B <conteúdo literal> "INSP"'];
$long['eula']='<h2>Termos de demonstração</h2>';
for($i=1;$i<=75;$i++) $long['eula'].='<p><b>Cláusula de demonstração '.$i.'.</b> Este texto serve apenas para verificar a paginação e a preservação dos termos originais. Não estabelece condições de utilização nem substitui os termos configurados na aplicação.</p>';
$long['eula'].='<p>FIM-DOS-TERMOS-DE-DEMONSTRACAO</p>';
$fixtures['verificacao-multiplas-paginas']=$long;
$results=[];
foreach($fixtures as $name=>$fixture){
 $bytes=__RENDER__;
 if(!str_starts_with($bytes,'%PDF-')) throw new RuntimeException('Invalid PDF output');
 $results[$name]=base64_encode($bytes);
}
$invalid=$data;$invalid['signature']='not-a-valid-signature';$invalidRejected=false;
try { __INVALID_RENDER__; } catch(RuntimeException $e) { $invalidRejected=true; }
if(!$invalidRejected) throw new RuntimeException('Invalid signature not rejected');
echo json_encode(['pdfs'=>$results,'invalid_signature_rejected'=>$invalidRejected]);
'''
if published:
    php = php.replace('__LOAD_RENDERER__', '')
    php = php.replace('__RENDER__', "(new App\\Models\\CheckoutAcceptance())->generateAcceptancePdf($fixture,$name.'.pdf')")
    php = php.replace('__INVALID_RENDER__', "(new App\\Models\\CheckoutAcceptance())->generateAcceptancePdf($invalid,'invalid.pdf')")
else:
    name = '/tmp/insp-acceptance-preview-'+hashlib.sha256(source).hexdigest()[:12]+'.php'
    php = php.replace('__LOAD_RENDERER__', "file_put_contents('"+name+"',base64_decode('"+payload+"')); require '"+name+"';")
    php = php.replace('__RENDER__', "App\\Support\\InspAcceptancePdf::render($fixture,$name.'.pdf')")
    php = php.replace('__INVALID_RENDER__', "App\\Support\\InspAcceptancePdf::render($invalid,'invalid.pdf')")
result = subprocess.run(
    ['ssh','-o','BatchMode=yes','-o','ConnectTimeout=8','-o','StrictHostKeyChecking=yes','-o','HostKeyAlias=10.72.48.198','inspadmin@10.72.48.223','docker exec -i snipeit-app-1 php'],
    input=php,text=True,capture_output=True,
)
if result.returncode:
    print(result.stdout[:2000]); print(result.stderr); raise SystemExit(result.returncode)
data = json.loads(result.stdout)
destination=root/'assets/snipeit-insp'
for name,encoded in data['pdfs'].items():
    (destination/(name+'.pdf')).write_bytes(base64.b64decode(encoded))
print(json.dumps({'pdfs':list(data['pdfs']),'invalid_signature_rejected':data['invalid_signature_rejected'],'published_renderer':published}))
