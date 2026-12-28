"""Read/render the real pending delivery using an in-memory session; never submit a signature."""
import base64,json,subprocess
from pathlib import Path
php=r'''<?php
chdir('/var/www/html');require 'vendor/autoload.php';$app=require 'bootstrap/app.php';$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
set_exception_handler(function($e){fwrite(STDERR,get_class($e).': '.$e->getMessage().' line '.$e->getLine().PHP_EOL);exit(1);});
use App\Support\InspDelivery;use App\Http\Controllers\InspDeliveryController;use App\Models\User;
$app->setLocale('pt-PT');$app['view']->share('debug_in_production',false);$app['view']->share('errors',new Illuminate\Support\ViewErrorBag());
$user=User::findOrFail(1);Illuminate\Support\Facades\Auth::setUser($user);
$session=new Illuminate\Session\Store('delivery-preview',new Illuminate\Session\ArraySessionHandler(120));$session->start();$app->instance('session.store',$session);
$request=Illuminate\Http\Request::create('http://10.72.48.223:8000/hardware/insp-entregas','GET');$request->setLaravelSession($session);$request->setUserResolver(fn()=>$user);$app->instance('request',$request);$app['url']->setRequest($request);
$route=$app['router']->getRoutes()->match($request);$route->setContainer($app);$request->setRouteResolver(fn()=>$route);
$delivery=null;foreach(InspDelivery::all() as $d)if($d['reference']==='INSP-ENT-20261103-SM-01')$delivery=$d;if(!$delivery)throw new RuntimeException('Delivery missing');
$controller=new InspDeliveryController();$index=$controller->index()->render();if(!str_contains($index,$delivery['reference']))throw new RuntimeException('Delivery missing from index');$show=$controller->show($delivery['id'])->render();
$redirect=$controller->sign($request,$delivery['id']);
$view=(new App\Http\Controllers\Account\AcceptanceController())->create($request,$delivery['acceptance_ids'][0]);
if(!$view instanceof Illuminate\Contracts\View\View)throw new RuntimeException('Native signing redirected unexpectedly');$html=$view->render();
foreach($delivery['items'] as $item)if(!str_contains($html,$item['tag'])||!str_contains($show,$item['tag']))throw new RuntimeException('Tablet missing from page');
if(substr_count($html,'<canvas')!==1)throw new RuntimeException('Expected one native signature canvas');
if(!str_contains($html,'Sarah Mendes')||!str_contains($html,'Declaro que recebi e conferi os '.count($delivery['items']).' tablets'))throw new RuntimeException('Group confirmation missing');
InspDelivery::validateCurrent($delivery);
foreach($delivery['accessory_kits']??[] as $kit)foreach(['cable','charger'] as $kind)if(!str_contains($html,$kit[$kind.'_label']))throw new RuntimeException('Accessory label missing');
if(InspDelivery::state($delivery)!=='pending')throw new RuntimeException('Acceptance changed');
$pdf=$controller->pdf($delivery['id'])->getContent();
echo json_encode(['web_user'=>'docker','index_rendered'=>true,'status'=>'pending','tablets'=>count($delivery['items']),'single_signature_canvas'=>true,'native_sign_url'=>$redirect->getTargetUrl(),'html'=>base64_encode($html),'show_html'=>base64_encode($show),'pdf'=>base64_encode($pdf)]);
'''
r=subprocess.run(['ssh','-o','BatchMode=yes','-o','ConnectTimeout=5','-o','StrictHostKeyChecking=yes','-o','HostKeyAlias=10.72.48.198','inspadmin@10.72.48.223','docker exec --user docker -i snipeit-app-1 php'],input=php,text=True,capture_output=True)
if r.returncode:
    print(r.stdout[:1000]);print(r.stderr);raise SystemExit(r.returncode)
data=json.loads(r.stdout)
Path('assets/snipeit-insp/entregas/previa-entrega-sarah.pdf').write_bytes(base64.b64decode(data.pop('pdf')))
dest=Path('/tmp/insp-delivery-review');dest.mkdir(mode=0o700,exist_ok=True)
for key in ['html','show_html']:
    p=dest/(key+'.html');p.write_bytes(base64.b64decode(data.pop(key)));p.chmod(0o600)
print(json.dumps(data,ensure_ascii=False))
