"""Render an unsigned consolidated receipt from the real tablet identifiers; no checkout writes."""
import base64,json,subprocess
from pathlib import Path
php=r'''<?php chdir('/var/www/html');require 'vendor/autoload.php';$app=require 'bootstrap/app.php';$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
Illuminate\Support\Facades\Auth::setUser(App\Models\User::findOrFail(1));$delivery=App\Support\InspDelivery::load('77dd57e1-b069-45b0-9f34-87e6dc98fcd3');App\Support\InspDelivery::authorize($delivery);App\Support\InspDelivery::validateCurrent($delivery);if(App\Support\InspDelivery::state($delivery)!=='pending')throw new RuntimeException('Delivery is no longer pending');$items=$delivery['items'];
$pdf=App\Support\InspDeliveryReceipt::render($delivery,['preview'=>true,'accepted_date'=>'Pendente de assinatura']);echo json_encode(['pdf'=>base64_encode($pdf),'tags'=>array_column($items,'tag')]);
'''
r=subprocess.run(['ssh','-o','BatchMode=yes','-o','ConnectTimeout=5','-o','StrictHostKeyChecking=yes','-o','HostKeyAlias=10.72.48.198','inspadmin@10.72.48.223','docker exec --user docker -i snipeit-app-1 php'],input=php,text=True,capture_output=True)
if r.returncode:print(r.stderr);raise SystemExit(r.returncode)
data=json.loads(r.stdout);dest=Path('assets/snipeit-insp/entregas/previa-entrega-sarah.pdf');dest.write_bytes(base64.b64decode(data['pdf']));print(json.dumps({'pdf':str(dest),'tablets':len(data['tags'])}))
