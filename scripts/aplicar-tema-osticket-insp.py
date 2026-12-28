"""Apply INSP branding and Portuguese to osTicket with private host backups."""
import base64
import json
from pathlib import Path
import subprocess

root = Path(__file__).resolve().parents[1]
payload = {
    'css': (root / 'assets/osticket-insp/tema-insp.css').read_text(),
    'logo': base64.b64encode((root / 'static/logo-insp.png').read_bytes()).decode(),
    'language': base64.b64encode(Path('/tmp/osticket-pt_PT.phar').read_bytes()).decode(),
}
encoded = base64.b64encode(json.dumps(payload).encode()).decode()
remote = r'''
import base64, datetime, json, os, pathlib, subprocess, tempfile
p=json.loads(base64.b64decode('__PAYLOAD__'))
container='insp-osticket-web-1'
def run(args, data=None):
    r=subprocess.run(['docker','exec']+(['-i'] if data is not None else [])+[container]+args,input=data,capture_output=True,check=True)
    return r.stdout
backupRoot=pathlib.Path('/home/inspadmin/.osticket-branding-backups')
backupRoot.mkdir(mode=0o700,exist_ok=True)
backup=pathlib.Path(tempfile.mkdtemp(prefix='before-insp-'+datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')+'-',dir=backupRoot))
headers=['include/staff/header.inc.php','include/staff/login.header.php','include/client/header.inc.php']
paths=headers+['css/insp-theme.css','include/i18n/pt_PT.phar']
original={}
for name in paths:
    try: original[name]=run(['cat','/var/www/html/'+name])
    except subprocess.CalledProcessError: original[name]=None
    if original[name] is not None:
        dst=backup/name; dst.parent.mkdir(parents=True,exist_ok=True); dst.write_bytes(original[name])
bootstrap=r"""$_SERVER['REMOTE_ADDR']='127.0.0.1'; $_SERVER['REQUEST_METHOD']='GET'; $_SERVER['SCRIPT_NAME']='/insp-cli.php'; define('NOOP_SESSION',true); chdir('/var/www/html'); require 'main.inc.php'; """
inspect=r"""$out=['config'=>[]]; foreach(['system_language','secondary_langs','client_logo_id','staff_logo_id'] as $k) $out['config'][$k]=$cfg->get($k); echo json_encode($out);"""
snapshot=json.loads(run(['php'],('<?php '+bootstrap+inspect).encode()))
snapshot['files']={name:data is not None for name,data in original.items()}
(backup/'settings.json').write_text(json.dumps(snapshot,ensure_ascii=False,indent=2)); os.chmod(backup/'settings.json',0o600)
def write(name,data):
    run(['sh','-c','cat > "$1"','sh','/var/www/html/'+name],data)
try:
    # Parse the official archive before making it available to the application.
    run(['sh','-c','cat > /tmp/insp-pt_PT.phar'],base64.b64decode(p['language']))
    validation=run(['php','-r',r"$p=new Phar('/tmp/insp-pt_PT.phar'); if(count($p)<10) throw new Exception('Invalid language archive'); echo count($p);"])
    if not int(validation): raise RuntimeError('Empty language archive')
    write('include/i18n/pt_PT.phar',base64.b64decode(p['language']))
    write('css/insp-theme.css',p['css'].encode())
    link=b'    <!-- INSP institutional theme -->\n    <link rel="stylesheet" href="<?php echo ROOT_PATH; ?>css/insp-theme.css?v=20261030-1" media="screen">\n'
    for name in headers:
        content=original[name]
        if content is None or b'</head>' not in content: raise RuntimeError('Missing header: '+name)
        if b'<!-- INSP institutional theme -->' not in content:
            write(name,content.replace(b'</head>',link+b'</head>',1))
        run(['php','-l','/var/www/html/'+name])
    logoPayload=base64.b64encode(p['logo'].encode()).decode()
    apply=r"""
if (!Internationalization::getLanguageInfo('pt_PT')) throw new RuntimeException('Portuguese language not detected');
db_query('START TRANSACTION');
try {
    $bytes=base64_decode(base64_decode('__LOGO__'));
    $file=['name'=>'insp-logo.png','type'=>'image/png','key'=>null,'data'=>$bytes,'size'=>strlen($bytes)];
    $logo=AttachmentFile::create($file,'L',true);
    if (!$logo) throw new RuntimeException('Cannot save institutional logo');
    if (!$cfg->updateAll(['system_language'=>'pt_PT','staff_logo_id'=>$logo->getId(),'client_logo_id'=>$logo->getId()])) throw new RuntimeException('Cannot update branding settings');
    TextDomain::configureForUser();
    $translations=['Settings'=>__('Settings'),'Log In'=>__('Log In'),'Tickets'=>__('Tickets')];
    if ($translations['Settings']==='Settings') throw new RuntimeException('Portuguese translation not effective');
    db_query('COMMIT');
    echo json_encode(['language'=>$cfg->getPrimaryLanguage(),'logo_id'=>$logo->getId(),'translations'=>$translations],JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {db_query('ROLLBACK'); throw $e;}
""".replace('__LOGO__',logoPayload)
    result=json.loads(run(['php'],('<?php '+bootstrap+apply).encode()))
    print(json.dumps({'backup':str(backup),**result},ensure_ascii=False))
except Exception as exc:
    for name,data in original.items():
        if data is not None: write(name,data)
        elif name not in headers: run(['php','-r','if (is_file($argv[1])) unlink($argv[1]);','/var/www/html/'+name])
    if isinstance(exc,subprocess.CalledProcessError):
        print(exc.stdout.decode(errors='replace')); print(exc.stderr.decode(errors='replace'))
    raise
'''.replace('__PAYLOAD__', encoded)
result = subprocess.run(
    ['ssh','-o','BatchMode=yes','-o','ConnectTimeout=8','-o','StrictHostKeyChecking=yes','-o','HostKeyAlias=10.72.48.198','inspadmin@10.72.48.223','python3 -'],
    input=remote,text=True,capture_output=True,
)
print(result.stdout.strip())
if result.stderr:
    print(result.stderr.strip())
raise SystemExit(result.returncode)
