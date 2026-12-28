"""Publish only CSS/header cache version, with a private reversible backup."""
import base64
import json
from pathlib import Path
import subprocess

css = (Path(__file__).resolve().parents[1] / 'assets/osticket-insp/tema-insp.css').read_bytes()
payload = base64.b64encode(css).decode()
remote = r'''
import base64, datetime, hashlib, json, pathlib, re, subprocess, tempfile
css=base64.b64decode('__CSS__')
version=hashlib.sha256(css).hexdigest()[:12]
container='insp-osticket-web-1'
def run(args,data=None):
    result=subprocess.run(['docker','exec']+(['-i'] if data is not None else [])+[container]+args,input=data,capture_output=True,check=True)
    return result.stdout
def write(path,data):
    run(['sh','-c','cat > "$1"','sh','/var/www/html/'+path],data)
paths=['css/insp-theme.css','include/staff/header.inc.php','include/staff/login.header.php','include/client/header.inc.php']
original={path:run(['cat','/var/www/html/'+path]) for path in paths}
backupRoot=pathlib.Path('/home/inspadmin/.osticket-branding-backups')
backupRoot.mkdir(mode=0o700,exist_ok=True)
backup=pathlib.Path(tempfile.mkdtemp(prefix='before-css-'+datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')+'-',dir=backupRoot))
for path,data in original.items():
    dest=backup/path; dest.parent.mkdir(parents=True,exist_ok=True); dest.write_bytes(data)
updated={'css/insp-theme.css':css}
for path in paths[1:]:
    content,count=re.subn(rb'insp-theme\.css\?v=[^"\s]+',b'insp-theme.css?v='+version.encode(),original[path])
    if count!=1: raise RuntimeError('Unexpected theme link in '+path)
    updated[path]=content
try:
    for path,data in updated.items(): write(path,data)
    for path in paths[1:]: run(['php','-l','/var/www/html/'+path])
    if run(['cat','/var/www/html/css/insp-theme.css'])!=css: raise RuntimeError('Published CSS does not match')
except Exception:
    for path,data in original.items(): write(path,data)
    raise
print(json.dumps({'backup':str(backup),'css_version':version,'files_updated':len(updated)}))
'''.replace('__CSS__', payload)
result = subprocess.run(
    ['ssh','-o','BatchMode=yes','-o','ConnectTimeout=8','-o','StrictHostKeyChecking=yes','-o','HostKeyAlias=10.72.48.198','inspadmin@10.72.48.223','python3 -'],
    input=remote,text=True,capture_output=True,
)
print(result.stdout.strip())
if result.stderr:
    print(result.stderr.strip())
raise SystemExit(result.returncode)
