"""Install general signed returns, using the existing Snipe-IT Docker project and private storage."""
import base64,json,subprocess
from pathlib import Path
folder=Path('assets/snipeit-insp/entregas')
names=['InspReturn.php','InspReturnReceipt.php','InspReturnController.php','insp-returns-routes.php','insp-returns.blade.php','insp-return.blade.php','InspDelivery.php','InspDeliveryController.php','insp-deliveries.blade.php','insp-delivery.blade.php']
files={name:base64.b64encode((folder/name).read_bytes()).decode() for name in names}
remote=r"""
import base64,json,pathlib,subprocess,tempfile
root=pathlib.Path('/home/inspadmin/snipeit');theme=root/'insp-theme';container='snipeit-app-1'
def run(args,data=None):return subprocess.run(args,input=data,capture_output=True,check=True,cwd=root).stdout
def exe(args,data=None,web=False):return run(['docker','exec']+(['--user','docker'] if web else [])+(['-i'] if data is not None else [])+[container]+args,data)
files={k:base64.b64decode(v) for k,v in json.loads(base64.b64decode('__FILES__')).items()}
paths={'InspReturn.php':'/var/www/html/app/Support/InspReturn.php','InspReturnReceipt.php':'/var/www/html/app/Support/InspReturnReceipt.php','InspReturnController.php':'/var/www/html/app/Http/Controllers/InspReturnController.php','insp-returns-routes.php':'/var/www/html/routes/web/insp-returns.php','insp-returns.blade.php':'/var/www/html/resources/views/hardware/insp-returns.blade.php','insp-return.blade.php':'/var/www/html/resources/views/hardware/insp-return.blade.php','InspDelivery.php':'/var/www/html/app/Support/InspDelivery.php','InspDeliveryController.php':'/var/www/html/app/Http/Controllers/InspDeliveryController.php','insp-deliveries.blade.php':'/var/www/html/resources/views/hardware/insp-deliveries.blade.php','insp-delivery.blade.php':'/var/www/html/resources/views/hardware/insp-delivery.blade.php'}
routes=exe(['cat','/var/www/html/routes/web/hardware.php']).decode();anchor="require __DIR__.'/insp-deliveries.php';";assert routes.count(anchor)==1
if "require __DIR__.'/insp-returns.php';" not in routes:routes=routes.replace(anchor,"require __DIR__.'/insp-returns.php';\n"+anchor)
files['hardware-routes.php']=routes.encode();paths['hardware-routes.php']='/var/www/html/routes/web/hardware.php'
layout=exe(['cat','/var/www/html/resources/views/layouts/default.blade.php']).decode()
if 'insp-returns-sidenav' not in layout:
 anchor='<li id="insp-deliveries-sidenav">';assert layout.count(anchor)==1
 layout=layout.replace(anchor,"@if(\\App\\Support\\InspReturn::canAccess())<li id=\"insp-returns-sidenav\"><a href=\"{{ route('insp.returns.index') }}\"><x-icon type=\"assets\" class=\"fa-fw\" /><span>Devoluções INSP</span></a></li>@endif\n                                    "+anchor)
files['default.blade.php']=layout.encode();paths['default.blade.php']='/var/www/html/resources/views/layouts/default.blade.php'
backup=pathlib.Path(tempfile.mkdtemp(prefix='before-general-returns-',dir='/home/inspadmin/.snipeit-template-backups'));compose=root/'docker-compose.yml';oldCompose=compose.read_bytes();(backup/'docker-compose.yml').write_bytes(oldCompose);(backup/'docker-compose.yml').chmod(0o600);originals={}
for name,data in files.items():
 p=theme/name;originals[name]=p.read_bytes() if p.exists() else None
 if p.exists():(backup/name).write_bytes(originals[name])
 if not name.endswith('.blade.php'):exe(['php','-l'],data)
config=oldCompose.decode();anchor='      - storage:/var/lib/snipeit';assert config.count(anchor)==1
mounts=[]
for name,target in paths.items():
 line='      - ./insp-theme/'+name+':'+target+':ro'
 if line not in config:mounts.append(line)
config=config.replace(anchor,anchor+'\n'+'\n'.join(mounts),1)
cmd=['docker','compose','--project-name','snipeit']
try:
 for name,data in files.items():p=theme/name;p.write_bytes(data);p.chmod(0o644)
 compose.write_text(config);run(cmd+['config','--quiet']);run(cmd+['up','-d','--no-deps','--no-build','--pull','never','--force-recreate','app'])
 schema=r'''<?php chdir('/var/www/html');require 'vendor/autoload.php';$app=require 'bootstrap/app.php';$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();if(!Illuminate\Support\Facades\Schema::hasTable('insp_return_receipts'))Illuminate\Support\Facades\Schema::create('insp_return_receipts',function($t){$t->uuid('id')->primary();$t->unsignedInteger('created_by')->index();$t->timestamp('created_at')->index();$t->longText('payload');});echo 'Return receipt table ready';'''
 exe(['php'],schema.encode(),web=True);exe(['php','artisan','view:clear'],web=True);exe(['php','artisan','route:clear'],web=True)
 check=r'''<?php chdir('/var/www/html');require 'vendor/autoload.php';$app=require 'bootstrap/app.php';$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();foreach(['hardware.insp-returns','hardware.insp-return','hardware.insp-deliveries','hardware.insp-delivery','layouts.default'] as $name){$p=$app['view']->getFinder()->find($name);$app['blade.compiler']->compile($p);passthru('php -l '.escapeshellarg($app['blade.compiler']->getCompiledPath($p)),$status);if($status)exit($status);}echo route('insp.returns.index');'''
 exe(['php'],check.encode(),web=True)
except BaseException as error:
 for name,data in originals.items():
  if data is not None:(theme/name).write_bytes(data)
 compose.write_bytes(oldCompose);run(cmd+['up','-d','--no-deps','--no-build','--pull','never','--force-recreate','app'])
 if isinstance(error,subprocess.CalledProcessError):print(error.stdout.decode(errors='replace'));print(error.stderr.decode(errors='replace'))
 raise
print(json.dumps({'backup':str(backup),'new_mounts':len(mounts),'url':'http://10.72.48.223:8000/hardware/insp-devolucoes'}))
""".replace('__FILES__',base64.b64encode(json.dumps(files).encode()).decode())
r=subprocess.run(['ssh','-o','BatchMode=yes','-o','ConnectTimeout=5','-o','StrictHostKeyChecking=yes','-o','HostKeyAlias=10.72.48.198','inspadmin@10.72.48.223','python3 -'],input=remote,text=True,capture_output=True)
print(r.stdout);print(r.stderr);raise SystemExit(r.returncode)
