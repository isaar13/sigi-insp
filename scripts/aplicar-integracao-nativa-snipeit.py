"""Deploy thin integrations on reviewed native forms/controllers, retaining every existing receipt."""
import base64,json,subprocess
from pathlib import Path
native=Path('assets/snipeit-insp/native');support=Path('assets/snipeit-insp/entregas')
manifest=json.loads((native/'manifest.json').read_text());files={}
for name,meta in manifest.items():files['native/'+name]={'data':base64.b64encode((native/name).read_bytes()).decode(),**meta}
paths={'InspReceiptVerification.php':'app/Support/InspReceiptVerification.php','InspReceiptVerificationController.php':'app/Http/Controllers/InspReceiptVerificationController.php','insp-receipt-verification.blade.php':'resources/views/hardware/insp-receipt-verification.blade.php','InspNativeWorkflow.php':'app/Support/InspNativeWorkflow.php','InspReturn.php':'app/Support/InspReturn.php','InspReturnController.php':'app/Http/Controllers/InspReturnController.php','InspReturnReceipt.php':'app/Support/InspReturnReceipt.php','InspDelivery.php':'app/Support/InspDelivery.php','InspDeliveryController.php':'app/Http/Controllers/InspDeliveryController.php','InspDeliveryReceipt.php':'app/Support/InspDeliveryReceipt.php','insp-returns-routes.php':'routes/web/insp-returns.php','insp-deliveries-routes.php':'routes/web/insp-deliveries.php','insp-native-return.blade.php':'resources/views/partials/insp-native-return.blade.php','insp-deliveries.blade.php':'resources/views/hardware/insp-deliveries.blade.php','insp-delivery.blade.php':'resources/views/hardware/insp-delivery.blade.php','insp-delivery-summary.blade.php':'resources/views/partials/insp-delivery-summary.blade.php','insp-return.blade.php':'resources/views/hardware/insp-return.blade.php'}
for name,target in paths.items():files['support/'+name]={'data':base64.b64encode((support/name).read_bytes()).decode(),'target':'/var/www/html/'+target}
files['support/InspAcceptancePdf.php']={'data':base64.b64encode(Path('assets/snipeit-insp/InspAcceptancePdf.php').read_bytes()).decode(),'target':'/var/www/html/app/Support/InspAcceptancePdf.php'}
remote=r"""
import base64,hashlib,json,pathlib,re,subprocess,tempfile
root=pathlib.Path('/home/inspadmin/snipeit');theme=root/'insp-theme';container='snipeit-app-1'
def run(args,data=None):return subprocess.run(args,input=data,capture_output=True,check=True,cwd=root).stdout
def exe(args,data=None,web=False):return run(['docker','exec']+(['--user','docker'] if web else [])+(['-i'] if data is not None else [])+[container]+args,data)
signedCheck=r'''<?php chdir('/var/www/html');require 'vendor/autoload.php';$app=require 'bootstrap/app.php';$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();$hashes=[];foreach(App\Models\CheckoutAcceptance::whereNotNull('stored_eula_file')->pluck('stored_eula_file')->unique() as $f){$p='private_uploads/eula-pdfs/'.$f;if(Illuminate\Support\Facades\Storage::exists($p))$hashes[$f]=hash('sha256',Illuminate\Support\Facades\Storage::get($p));}ksort($hashes);echo hash('sha256',json_encode($hashes));'''
signedBefore=exe(['php'],signedCheck.encode(),web=True)
payload=json.loads(base64.b64decode('__FILES__'));compose=root/'docker-compose.yml';oldCompose=compose.read_bytes();config=oldCompose.decode();mounts={m[1]:m[0] for m in re.findall(r'^\s*-\s+\./insp-theme/([^:]+):([^:]+):ro\s*$',config,re.M)}
backup=pathlib.Path(tempfile.mkdtemp(prefix='before-native-workflow-',dir='/home/inspadmin/.snipeit-template-backups'));(backup/'docker-compose.yml').write_bytes(oldCompose);(backup/'docker-compose.yml').chmod(0o600)
files={};targets={};originals={};newMounts=[]
for logical,meta in payload.items():
 target=meta['target'];data=base64.b64decode(meta['data']);name=mounts.get(target,pathlib.Path(logical).name)
 if name in targets and targets[name]!=target:raise RuntimeError('Mount name collision: '+name)
 targets[name]=target
 try:current=exe(['cat',target])
 except subprocess.CalledProcessError:current=None
 expected=meta.get('original_sha256')
 if expected and hashlib.sha256(current or b'').hexdigest() not in [expected]+meta.get('previous_sha256',[]) and current!=data:raise RuntimeError('Native source changed since review: '+target)
 if current is not None:(backup/name).write_bytes(current)
 files[name]=data;originals[name]=(theme/name).read_bytes() if (theme/name).exists() else None
 if not name.endswith('.blade.php'):exe(['php','-l'],data)
 if target not in mounts:newMounts.append('      - ./insp-theme/'+name+':'+target+':ro')
anchor='      - storage:/var/lib/snipeit';assert config.count(anchor)==1
config=config.replace(anchor,anchor+'\n'+'\n'.join(newMounts),1);cmd=['docker','compose','--project-name','snipeit']
try:
 for name,data in files.items():p=theme/name;p.write_bytes(data);p.chmod(0o644)
 compose.write_text(config);run(cmd+['config','--quiet']);run(cmd+['up','-d','--no-deps','--no-build','--pull','never','--force-recreate','app'])
 exe(['php','artisan','view:clear'],web=True);exe(['php','artisan','route:clear'],web=True)
 views=[target[len('/var/www/html/resources/views/'):-len('.blade.php')].replace('/','.') for target in targets.values() if target.startswith('/var/www/html/resources/views/')]
 check=r'''<?php chdir('/var/www/html');require 'vendor/autoload.php';$app=require 'bootstrap/app.php';$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();$views=json_decode(base64_decode('__VIEWS__'),true);foreach($views as $name){$p=$app['view']->getFinder()->find($name);$app['blade.compiler']->setPath($p);$compiled=$app['blade.compiler']->compileString(file_get_contents($p));$temp=tempnam('/tmp','insp-native-lint-');file_put_contents($temp,$compiled);passthru('php -l '.escapeshellarg($temp),$status);unlink($temp);if($status)exit($status);}if(!class_exists(App\Support\InspNativeWorkflow::class))throw new RuntimeException('Native adapter missing');echo route('insp.returns.native-preview');'''.replace('__VIEWS__',base64.b64encode(json.dumps(views).encode()).decode())
 exe(['php'],check.encode(),web=True)
 if exe(['php'],signedCheck.encode(),web=True)!=signedBefore:raise RuntimeError('Stored signed PDFs changed')
except BaseException as error:
 for name,data in originals.items():
  if data is not None:(theme/name).write_bytes(data)
 compose.write_bytes(oldCompose);run(cmd+['up','-d','--no-deps','--no-build','--pull','never','--force-recreate','app'])
 try:exe(['php','artisan','view:clear'],web=True)
 except subprocess.CalledProcessError:pass
 if isinstance(error,subprocess.CalledProcessError):print(error.stdout.decode(errors='replace'));print(error.stderr.decode(errors='replace'))
 raise
print(json.dumps({'backup':str(backup),'files':len(files),'new_mounts':len(newMounts),'stored_signed_pdfs_unchanged':True,'native_checkout':'http://10.72.48.223:8000/hardware/bulkcheckout','native_checkin':'http://10.72.48.223:8000/hardware/bulkcheckin'}))
""".replace('__FILES__',base64.b64encode(json.dumps(files).encode()).decode())
r=subprocess.run(['ssh','-o','BatchMode=yes','-o','ConnectTimeout=5','-o','StrictHostKeyChecking=yes','-o','HostKeyAlias=10.72.48.198','inspadmin@10.72.48.223','python3 -'],input=remote,text=True,capture_output=True)
print(r.stdout);print(r.stderr);raise SystemExit(r.returncode)
