"""Publish consolidated handover receipts in Snipe-IT, preserving native signature validation."""
import base64,json,subprocess
from pathlib import Path
root=Path('assets/snipeit-insp/entregas')
files={p.name:base64.b64encode(p.read_bytes()).decode() for p in root.iterdir() if p.suffix=='.php'}
remote=r"""
import base64,datetime,json,pathlib,subprocess,tempfile
root=pathlib.Path('/home/inspadmin/snipeit');theme=root/'insp-theme';container='snipeit-app-1'
def run(args,data=None):return subprocess.run(args,input=data,capture_output=True,check=True,cwd=root).stdout
def exe(args,data=None):return run(['docker','exec']+(['-i'] if data is not None else [])+[container]+args,data)
files={k:base64.b64decode(v) for k,v in json.loads(base64.b64decode('__FILES__')).items()}
paths={
'InspDelivery.php':'/var/www/html/app/Support/InspDelivery.php',
'InspDeliveryReceipt.php':'/var/www/html/app/Support/InspDeliveryReceipt.php',
'InspDeliveryController.php':'/var/www/html/app/Http/Controllers/InspDeliveryController.php',
'insp-deliveries-routes.php':'/var/www/html/routes/web/insp-deliveries.php',
'insp-delivery-summary.blade.php':'/var/www/html/resources/views/partials/insp-delivery-summary.blade.php',
'insp-deliveries.blade.php':'/var/www/html/resources/views/hardware/insp-deliveries.blade.php',
'insp-delivery.blade.php':'/var/www/html/resources/views/hardware/insp-delivery.blade.php',
}
model=exe(['cat','/var/www/html/app/Models/CheckoutAcceptance.php']).decode()
view=exe(['cat','/var/www/html/resources/views/account/accept/create.blade.php']).decode()
routes=exe(['cat','/var/www/html/routes/web/hardware.php']).decode()
layout=exe(['cat','/var/www/html/resources/views/layouts/default.blade.php']).decode()
if 'InspDelivery::finish' in model:raise RuntimeError('Consolidated deliveries already installed; review before replacing')
anchor='    public function accept($signature_filename, $eula = null, $filename = null, $note = null): bool\n    {'
assert model.count(anchor)==1
model=model.replace(anchor,anchor+r'''
        if (!\App\Support\InspDelivery::isApplying() && \App\Support\InspDelivery::forAcceptance($this)) {
            return \App\Support\InspDelivery::finish($this, 'accepted', $signature_filename, $eula, $filename, $note);
        }
''',1)
anchor='    public function decline($signature_filename, $note = null): bool\n    {'
assert model.count(anchor)==1
model=model.replace(anchor,anchor+r'''
        if (!\App\Support\InspDelivery::isApplying() && \App\Support\InspDelivery::forAcceptance($this)) {
            return \App\Support\InspDelivery::finish($this, 'declined', $signature_filename, null, null, $note);
        }
''',1)
anchor='        return \\App\\Support\\InspAcceptancePdf::render($data, $pdf_filename);'
assert model.count(anchor)==1
model=model.replace(anchor,r'''        if (\App\Support\InspDelivery::forAcceptance($this)) {
            return \App\Support\InspDelivery::render($this, $data);
        }
'''+anchor,1)
view=r'''@php
    $inspDelivery=\App\Support\InspDelivery::forAcceptance($acceptance);
    if ($inspDelivery) \App\Support\InspDelivery::authorize($inspDelivery);
@endphp
'''+view
view=view.replace("{{trans('general.accept', ['asset' => $acceptance->checkoutable->display_name])}}", "{{ $inspDelivery ? 'Assinatura da entrega · '.$inspDelivery['reference'] : trans('general.accept', ['asset' => $acceptance->checkoutable->display_name]) }}",1)
view=view.replace('{{ $acceptance->checkoutable->display_name }}',"{{ $inspDelivery ? 'Entrega de '.count($inspDelivery['items']).' tablets a '.$inspDelivery['recipient_name'] : $acceptance->checkoutable->display_name }}",1)
view=view.replace('@if (($acceptance->checkoutable) && ($acceptance->checkoutable->serial))','@if (!$inspDelivery && ($acceptance->checkoutable) && ($acceptance->checkoutable->serial))',1)
anchor='                    @if ($acceptance->checkoutable->getEula())'
assert view.count(anchor)==1
view=view.replace(anchor,"                    @include('partials.insp-delivery-summary')\n"+anchor,1)
anchor="                                @if ($acceptance->qty)\n                                    {{trans_choice('general.i_accept_with_count', $acceptance->qty)}}"
assert view.count(anchor)==1
view=view.replace(anchor,"                                @if ($inspDelivery)\n                                    Declaro que recebi e conferi os {{ count($inspDelivery['items']) }} tablets desta entrega.\n                                @elseif ($acceptance->qty)\n                                    {{trans_choice('general.i_accept_with_count', $acceptance->qty)}}",1)
anchor="                                @if ($acceptance->qty)\n                                    {{trans_choice('general.i_decline_with_count', $acceptance->qty)}}"
assert view.count(anchor)==1
view=view.replace(anchor,"                                @if ($inspDelivery)\n                                    Não aceito a entrega conjunta destes {{ count($inspDelivery['items']) }} tablets.\n                                @elseif ($acceptance->qty)\n                                    {{trans_choice('general.i_decline_with_count', $acceptance->qty)}}",1)
view=view.replace('checked="checked" aria-label="send_copy"','@if (!$inspDelivery) checked="checked" @endif aria-label="send_copy"',1)
view=view.replace("{{ trans_choice('general.i_accept_item', $acceptance->qty ?? 1) }}", "{{ $inspDelivery ? 'Confirmar entrega dos '.count($inspDelivery['items']).' tablets' : trans_choice('general.i_accept_item', $acceptance->qty ?? 1) }}")
view=view.replace("{{ trans_choice('general.i_decline_item', $acceptance->qty ?? 1) }}", "{{ $inspDelivery ? 'Recusar a entrega conjunta' : trans_choice('general.i_decline_item', $acceptance->qty ?? 1) }}")
view=view.replace('alert("Please provide signature first.");','alert("A destinatária deve assinar antes de confirmar a entrega.");',1)
anchor='Route::group('
assert routes.count(anchor)>=1
routes=routes.replace(anchor,"require __DIR__.'/insp-deliveries.php';\n\n"+anchor,1)
anchor="                                    {{-- INSP equipment types; links reset the status filter. --}}"
assert layout.count(anchor)==1
layout=layout.replace(anchor,'''                                    <li id="insp-deliveries-sidenav"><a href="{{ route('insp.deliveries.index') }}"><x-icon type="assets" class="fa-fw" /><span>Entregas INSP</span></a></li>
'''+anchor,1)
files.update({'CheckoutAcceptance.php':model.encode(),'acceptance-create.blade.php':view.encode(),'hardware-routes.php':routes.encode(),'default.blade.php':layout.encode()})
paths.update({'CheckoutAcceptance.php':'/var/www/html/app/Models/CheckoutAcceptance.php','acceptance-create.blade.php':'/var/www/html/resources/views/account/accept/create.blade.php','hardware-routes.php':'/var/www/html/routes/web/hardware.php','default.blade.php':'/var/www/html/resources/views/layouts/default.blade.php'})
compose=root/'docker-compose.yml';oldCompose=compose.read_bytes()
backupRoot=pathlib.Path('/home/inspadmin/.snipeit-template-backups');backupRoot.mkdir(mode=0o700,exist_ok=True)
backup=pathlib.Path(tempfile.mkdtemp(prefix='before-consolidated-delivery-'+datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')+'-',dir=backupRoot))
(backup/'docker-compose.yml').write_bytes(oldCompose);(backup/'docker-compose.yml').chmod(0o600)
originals={}
for name,data in files.items():
 p=theme/name
 if p.exists():originals[name]=p.read_bytes();(backup/name).write_bytes(originals[name])
 else:originals[name]=None
 exe(['sh','-c','cat > "$1"','sh','/tmp/insp-validate-'+name],data)
 if not name.endswith('.blade.php'):exe(['php','-l','/tmp/insp-validate-'+name])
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
 exe(['php','artisan','view:clear']);exe(['php','artisan','route:clear'])
 check=r'''<?php chdir('/var/www/html');require 'vendor/autoload.php';$app=require 'bootstrap/app.php';$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();foreach(['account.accept.create','partials.insp-delivery-summary','hardware.insp-deliveries','hardware.insp-delivery'] as $name){$path=$app['view']->getFinder()->find($name);$app['blade.compiler']->compile($path);$compiled=$app['blade.compiler']->getCompiledPath($path);passthru('php -l '.escapeshellarg($compiled),$status);if($status)exit($status);}if(!class_exists(App\Support\InspDelivery::class)||!class_exists(App\Support\InspDeliveryReceipt::class))throw new Exception('Autoload failed');echo route('insp.deliveries.index');'''
 exe(['php'],check.encode())
except Exception as error:
 for name,data in originals.items():
  if data is not None:(theme/name).write_bytes(data)
 compose.write_bytes(oldCompose);run(cmd+['up','-d','--no-deps','--no-build','--pull','never','--force-recreate','app'])
 if isinstance(error,subprocess.CalledProcessError):print(error.stdout.decode(errors='replace'));print(error.stderr.decode(errors='replace'))
 raise
print(json.dumps({'backup':str(backup),'files':len(files),'new_mounts':len(mounts)}))
""".replace('__FILES__',base64.b64encode(json.dumps(files).encode()).decode())
r=subprocess.run(['ssh','-o','BatchMode=yes','-o','ConnectTimeout=5','-o','StrictHostKeyChecking=yes','-o','HostKeyAlias=10.72.48.198','inspadmin@10.72.48.223','python3 -'],input=remote,text=True,capture_output=True)
print(r.stdout);print(r.stderr);raise SystemExit(r.returncode)
