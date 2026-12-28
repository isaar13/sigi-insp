"""Deploy the reviewed PDF renderer as persistent read-only Compose mounts."""
import base64
from pathlib import Path
import subprocess

root = Path(__file__).resolve().parents[1]
encoded = base64.b64encode((root/'assets/snipeit-insp/InspAcceptancePdf.php').read_bytes()).decode()
remote = r"""
import base64, datetime, hashlib, json, os, pathlib, subprocess, tempfile, time, urllib.request
root=pathlib.Path('/home/inspadmin/snipeit')
compose=root/'docker-compose.yml'
container='snipeit-app-1'
helper=base64.b64decode('__HELPER__')
def run(args,data=None):
    return subprocess.run(args,input=data,capture_output=True,check=True,cwd=root).stdout
def execApp(args,data=None):
    return run(['docker','exec']+(['-i'] if data is not None else [])+[container]+args,data)
originalModel=execApp(['cat','/var/www/html/app/Models/CheckoutAcceptance.php'])
originalCompose=compose.read_bytes()
backupRoot=pathlib.Path('/home/inspadmin/.snipeit-template-backups')
backupRoot.mkdir(mode=0o700,exist_ok=True)
backup=pathlib.Path(tempfile.mkdtemp(prefix='before-acceptance-'+datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')+'-',dir=backupRoot))
(backup/'CheckoutAcceptance.php').write_bytes(originalModel)
(backup/'docker-compose.yml').write_bytes(originalCompose)
os.chmod(backup/'docker-compose.yml',0o600)
theme=root/'insp-theme'; theme.mkdir(mode=0o755,exist_ok=True)
for name in ['CheckoutAcceptance.php','InspAcceptancePdf.php']:
    if (theme/name).exists(): (backup/('override-'+name)).write_bytes((theme/name).read_bytes())
model=originalModel.decode()
start=model.index('    public function generateAcceptancePdf(')
end=model.rfind('\n}')
if end<=start or not model[start:end].rstrip().endswith('}'):
    raise RuntimeError('Unexpected acceptance model layout')
method='''    public function generateAcceptancePdf($data, $pdf_filename)
    {
        // INSP presentation override; acceptance/storage logic stays in the controller.
        return \\App\\Support\\InspAcceptancePdf::render($data, $pdf_filename);
    }
'''
patched=(model[:start]+method+model[end:]).encode()
anchor='      - storage:/var/lib/snipeit'
mounts=[
'      - ./insp-theme/CheckoutAcceptance.php:/var/www/html/app/Models/CheckoutAcceptance.php:ro',
'      - ./insp-theme/InspAcceptancePdf.php:/var/www/html/app/Support/InspAcceptancePdf.php:ro',
]
config=originalCompose.decode()
if not all(line in config for line in mounts):
    if any(line in config for line in mounts) or config.count(anchor)!=1:
        raise RuntimeError('Unexpected Compose volume layout')
    config=config.replace(anchor,anchor+'\n'+'\n'.join(mounts),1)
for name,data in [('CheckoutAcceptance.php',patched),('InspAcceptancePdf.php',helper)]:
    target=theme/name; target.write_bytes(data); target.chmod(0o644)
    execApp(['sh','-c','cat > "$1"','sh','/tmp/insp-check-'+name],data)
    execApp(['php','-l','/tmp/insp-check-'+name])
changed=False
try:
    compose.write_text(config); changed=True
    run(['docker','compose','config','--quiet'])
    # Existing image only; recreate the application, preserving the database and storage volumes.
    run(['docker','compose','up','-d','--no-deps','--pull','never','--force-recreate','app'])
    execApp(['php','-r',"$loader=require '/var/www/html/vendor/autoload.php'; if(!class_exists('App\\Support\\InspAcceptancePdf')) throw new Exception('Renderer autoload failed');"])
    ready=False
    for attempt in range(40):
        try:
            with urllib.request.urlopen('http://127.0.0.1:8000/login',timeout=3) as response:
                if response.status==200 and b'INSP' in response.read(): ready=True; break
        except Exception: pass
        time.sleep(1)
    if not ready: raise RuntimeError('Snipe-IT login did not become ready')
except Exception as error:
    if changed:
        compose.write_bytes(originalCompose)
        run(['docker','compose','up','-d','--no-deps','--pull','never','--force-recreate','app'])
    if isinstance(error,subprocess.CalledProcessError):
        print(error.stdout.decode(errors='replace')); print(error.stderr.decode(errors='replace'))
    raise
print(json.dumps({'backup':str(backup),'renderer_sha256':hashlib.sha256(helper).hexdigest(),'persistent_directory':str(theme),'login_ready':ready}))
""".replace('__HELPER__',encoded)
result=subprocess.run(
    ['ssh','-o','BatchMode=yes','-o','ConnectTimeout=8','-o','StrictHostKeyChecking=yes','-o','HostKeyAlias=10.72.48.198','inspadmin@10.72.48.223','python3 -'],
    input=remote,text=True,capture_output=True,
)
print(result.stdout.strip())
if result.stderr:
    print(result.stderr.strip())
raise SystemExit(result.returncode)
