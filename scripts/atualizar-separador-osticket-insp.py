"""Set INSP browser titles and favicons with private backups of changed files."""
import base64
import json
from pathlib import Path
import subprocess

root = Path(__file__).resolve().parents[1]
files = {f'images/{name}': base64.b64encode((root/'assets/osticket-insp'/name).read_bytes()).decode()
         for name in ['insp-favicon.svg','insp-favicon-16x16.png','insp-favicon-32x32.png']}
encoded = base64.b64encode(json.dumps(files).encode()).decode()
remote = r'''
import base64, datetime, hashlib, json, pathlib, subprocess, tempfile
icons={name:base64.b64decode(data) for name,data in json.loads(base64.b64decode('__FILES__')).items()}
container='insp-osticket-web-1'
def run(args,data=None):
    return subprocess.run(['docker','exec']+(['-i'] if data is not None else [])+[container]+args,input=data,capture_output=True,check=True).stdout
def write(path,data):
    run(['sh','-c','cat > "$1"','sh','/var/www/html/'+path],data)
headers=['include/staff/header.inc.php','include/staff/login.header.php','include/client/header.inc.php']
original={name:run(['cat','/var/www/html/'+name]) for name in headers}
for name in icons:
    exists=run(['php','-r','echo is_file($argv[1]) ? "yes" : "no";','/var/www/html/'+name])==b'yes'
    original[name]=run(['cat','/var/www/html/'+name]) if exists else None
backupRoot=pathlib.Path('/home/inspadmin/.osticket-branding-backups')
backupRoot.mkdir(mode=0o700,exist_ok=True)
backup=pathlib.Path(tempfile.mkdtemp(prefix='before-tab-'+datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')+'-',dir=backupRoot))
for name,data in original.items():
    if data is not None:
        dest=backup/name; dest.parent.mkdir(parents=True,exist_ok=True); dest.write_bytes(data)
(backup/'files.json').write_text(json.dumps({name:data is not None for name,data in original.items()},indent=2))
updated=dict(icons)
staff=original[headers[0]].decode()
anchor="    ? $title : ('osTicket :: '.__('Staff Control Panel'));"
normalizer="""
// INSP browser title, shared by full-page and PJAX navigation.
$title = str_ireplace('osTicket', 'INSP', $title);
if (stripos($title, 'INSP') !== 0) $title = 'INSP · '.$title;
"""
if '// INSP browser title' not in staff:
    if staff.count(anchor)!=1: raise RuntimeError('Unexpected staff title definition')
    staff=staff.replace(anchor,anchor+'\n'+normalizer,1)
pjax="<title><?php echo ($ost && ($title=$ost->getPageTitle()))?$title:'osTicket :: '.__('Staff Control Panel'); ?></title>"
if pjax in staff:
    staff=staff.replace(pjax,'<title><?php echo Format::htmlchars($title); ?></title>',1)
elif staff.count('<title><?php echo Format::htmlchars($title); ?></title>')!=2:
    raise RuntimeError('Unexpected PJAX title')
updated[headers[0]]=staff.encode()
login=original[headers[1]].decode()
login=login.replace("<title>osTicket :: <?php echo __('Agent Login'); ?></title>","<title>INSP · <?php echo __('Agent Login'); ?></title>")
if '<title>INSP' not in login: raise RuntimeError('Unexpected login title')
updated[headers[1]]=login.encode()
updated[headers[2]]=original[headers[2]]
version=hashlib.sha256(icons['images/insp-favicon-32x32.png']).hexdigest()[:12]
for name in headers:
    data=updated[name].decode()
    for size in [16,32]:
        data=data.replace('images/oscar-favicon-'+str(size)+'x'+str(size)+'.png','images/insp-favicon-'+str(size)+'x'+str(size)+'.png?v='+version)
    if 'oscar-favicon-' in data: raise RuntimeError('Old favicon still referenced')
    if '<!-- INSP browser icon -->' not in data:
        svg='    <!-- INSP browser icon -->\n    <link rel="icon" type="image/svg+xml" href="<?php echo ROOT_PATH ?>images/insp-favicon.svg?v='+version+'" sizes="any" />\n'
        data=data.replace('</head>',svg+'</head>',1)
    updated[name]=data.encode()
try:
    for name,data in updated.items(): write(name,data)
    for name in headers: run(['php','-l','/var/www/html/'+name])
except Exception:
    for name,data in original.items():
        if data is not None: write(name,data)
        else: run(['php','-r','if(is_file($argv[1])) unlink($argv[1]);','/var/www/html/'+name])
    raise
print(json.dumps({'backup':str(backup),'favicon_version':version,'files_updated':len(updated)}))
'''.replace('__FILES__',encoded)
result = subprocess.run(
    ['ssh','-o','BatchMode=yes','-o','ConnectTimeout=8','-o','StrictHostKeyChecking=yes','-o','HostKeyAlias=10.72.48.198','inspadmin@10.72.48.223','python3 -'],
    input=remote,text=True,capture_output=True,
)
print(result.stdout.strip())
if result.stderr:
    print(result.stderr.strip())
raise SystemExit(result.returncode)
