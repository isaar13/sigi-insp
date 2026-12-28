"""Publish only the three receipt presentation files; verify stored signed PDF hashes."""
import base64,json,subprocess
from pathlib import Path
files={name:base64.b64encode(Path(path).read_bytes()).decode() for name,path in {
'InspAcceptancePdf.php':'assets/snipeit-insp/InspAcceptancePdf.php',
'InspDeliveryReceipt.php':'assets/snipeit-insp/entregas/InspDeliveryReceipt.php',
'InspNativeWorkflow.php':'assets/snipeit-insp/entregas/InspNativeWorkflow.php'}.items()}
remote=r'''
import base64,json,pathlib,subprocess,tempfile
root=pathlib.Path('/home/inspadmin/snipeit/insp-theme');files=json.loads(base64.b64decode('__FILES__'))
def php(src):
 r=subprocess.run(['docker','exec','--user','docker','-i','snipeit-app-1','php'],input=src.encode(),capture_output=True)
 if r.returncode:raise RuntimeError(r.stderr.decode()+r.stdout.decode()[:1000])
 return r.stdout
bootstrap="<?php chdir('/var/www/html');require 'vendor/autoload.php';$app=require 'bootstrap/app.php';$app->make(Illuminate\\Contracts\\Console\\Kernel::class)->bootstrap();"
hashCode=bootstrap+r"$hashes=[];foreach(App\Models\CheckoutAcceptance::whereNotNull('stored_eula_file')->pluck('stored_eula_file')->unique() as $f){$p='private_uploads/eula-pdfs/'.$f;if(Illuminate\Support\Facades\Storage::exists($p))$hashes[$f]=hash('sha256',Illuminate\Support\Facades\Storage::get($p));}ksort($hashes);echo json_encode($hashes);"
before=php(hashCode);originals={};backup=pathlib.Path(tempfile.mkdtemp(prefix='uniform-receipts-',dir='/home/inspadmin/.snipeit-template-backups'))
for name,encoded in files.items():
 p=root/name
 if not p.exists():raise RuntimeError('Expected existing presentation mount: '+name)
 originals[name]=p.read_bytes();(backup/name).write_bytes(originals[name]);(backup/name).chmod(0o600)
 data=base64.b64decode(encoded);r=subprocess.run(['docker','exec','-i','snipeit-app-1','php','-l'],input=data,capture_output=True)
 if r.returncode:raise RuntimeError(r.stdout.decode()+r.stderr.decode())
try:
 for name,encoded in files.items():(root/name).write_bytes(base64.b64decode(encoded))
 checks=php(bootstrap+r"if(!method_exists(App\Support\InspAcceptancePdf::class,'assetDetails'))throw new RuntimeException('Renderer missing');echo 'ok';")
 after=php(hashCode)
 if before!=after:raise RuntimeError('Stored PDF hashes differ')
 print(json.dumps({'backup':str(backup),'stored_signed_pdfs_unchanged':True,'signed_pdf_files':len(json.loads(before))}))
except BaseException:
 for name,data in originals.items():(root/name).write_bytes(data)
 raise
'''.replace('__FILES__',base64.b64encode(json.dumps(files).encode()).decode())
r=subprocess.run(['ssh','-o','BatchMode=yes','-o','ConnectTimeout=5','-o','StrictHostKeyChecking=yes','-o','HostKeyAlias=10.72.48.198','inspadmin@10.72.48.223','python3 -'],input=remote,text=True,capture_output=True)
print(r.stdout);print(r.stderr);raise SystemExit(r.returncode)
