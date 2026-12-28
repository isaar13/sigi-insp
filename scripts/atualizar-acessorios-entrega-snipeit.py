"""Update existing receipt mounts without replacing the running container or other templates."""
import base64,json,subprocess
from pathlib import Path
folder=Path('assets/snipeit-insp/entregas')
names=['InspDelivery.php','InspDeliveryReceipt.php','insp-delivery-summary.blade.php']
files={name:base64.b64encode((folder/name).read_bytes()).decode() for name in names}
remote=r'''
import base64,json,pathlib,subprocess,tempfile
theme=pathlib.Path('/home/inspadmin/snipeit/insp-theme')
files=json.loads(base64.b64decode('__FILES__'))
backup=pathlib.Path(tempfile.mkdtemp(prefix='before-delivery-accessories-',dir='/home/inspadmin/.snipeit-template-backups'))
original={}
for name,encoded in files.items():
 p=theme/name;original[name]=p.read_bytes();(backup/name).write_bytes(original[name])
 data=base64.b64decode(encoded)
 if not name.endswith('.blade.php'):
  subprocess.run(['docker','exec','-i','snipeit-app-1','php','-l'],input=data,check=True,capture_output=True)
try:
 for name,encoded in files.items():(theme/name).write_bytes(base64.b64decode(encoded))
 subprocess.run(['docker','exec','snipeit-app-1','php','artisan','view:clear'],check=True,capture_output=True)
except BaseException:
 for name,data in original.items():(theme/name).write_bytes(data)
 raise
print(json.dumps({'backup':str(backup),'updated':list(files)}))
'''.replace('__FILES__',base64.b64encode(json.dumps(files).encode()).decode())
r=subprocess.run(['ssh','-o','BatchMode=yes','-o','ConnectTimeout=5','-o','StrictHostKeyChecking=yes','-o','HostKeyAlias=10.72.48.198','inspadmin@10.72.48.223','python3 -'],input=remote,text=True,capture_output=True)
print(r.stdout);print(r.stderr);raise SystemExit(r.returncode)
