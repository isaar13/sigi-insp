"""Version the native staff-login logo URL so browsers discard the old logo."""
import subprocess

remote = r'''
import datetime, json, pathlib, subprocess, tempfile
container='insp-osticket-web-1'
path='/var/www/html/include/staff/login.tpl.php'
def run(args,data=None):
    return subprocess.run(['docker','exec']+(['-i'] if data is not None else [])+[container]+args,input=data,capture_output=True,check=True).stdout
original=run(['cat',path])
old=b'<img src="logo.php?login" alt="osTicket :: <?php echo __(\'Staff Control Panel\');?>" />'
new=b'<img src="logo.php?login&amp;v=<?php echo (int)$cfg->get(\'staff_logo_id\'); ?>-<?php echo (int)strtotime($cfg->lastModified(\'staff_logo_id\')); ?>" alt="INSP \xc2\xb7 Suporte T\xc3\xa9cnico" />'
if old not in original:
    if new in original:
        print(json.dumps({'already_applied':True})); raise SystemExit(0)
    raise RuntimeError('Unexpected login logo template')
if original.count(old)!=1: raise RuntimeError('Ambiguous login logo template')
backupRoot=pathlib.Path('/home/inspadmin/.osticket-branding-backups')
backupRoot.mkdir(mode=0o700,exist_ok=True)
backup=pathlib.Path(tempfile.mkdtemp(prefix='before-login-logo-'+datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')+'-',dir=backupRoot))
(backup/'login.tpl.php').write_bytes(original)
def write(data): run(['sh','-c','cat > "$1"','sh',path],data)
try:
    write(original.replace(old,new,1))
    run(['php','-l',path])
except Exception:
    write(original)
    raise
print(json.dumps({'backup':str(backup),'file_updated':'include/staff/login.tpl.php'}))
'''
result = subprocess.run(
    ['ssh','-o','BatchMode=yes','-o','ConnectTimeout=8','-o','StrictHostKeyChecking=yes','-o','HostKeyAlias=10.72.48.198','inspadmin@10.72.48.223','python3 -'],
    input=remote,text=True,capture_output=True,
)
print(result.stdout.strip())
if result.stderr:
    print(result.stderr.strip())
raise SystemExit(result.returncode)
