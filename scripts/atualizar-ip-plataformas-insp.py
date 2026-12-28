"""Update application URLs/binding after an authorized host IP change; no network edits."""
import subprocess

remote = r'''
import datetime,json,os,pathlib,subprocess,tempfile,time,urllib.request
old='10.72.48.227'; new='10.72.48.223'
root=pathlib.Path('/home/inspadmin')
backupRoot=root/'.insp-ip-backups';backupRoot.mkdir(mode=0o700,exist_ok=True)
backup=pathlib.Path(tempfile.mkdtemp(prefix='before-'+new+'-'+datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')+'-',dir=backupRoot))
configs={
 'snipeit.env':root/'snipeit/.env',
 'portal.env':root/'insp-transporte-piloto/.env',
 'osticket-compose.yaml':root/'osticket/compose.yaml',
}
original={key:path.read_bytes() for key,path in configs.items()}
for key,data in original.items():
 dest=backup/key;dest.write_bytes(data);dest.chmod(0o600)
def run(args,cwd=None,data=None):
 result=subprocess.run(args,cwd=cwd,input=data,capture_output=True,check=True)
 return result.stdout
projects={}
for folder,container in [('snipeit','snipeit-app-1'),('insp-transporte-piloto','insp-piloto-app-1'),('osticket','insp-osticket-web-1')]:
 details=json.loads(run(['docker','inspect',container]))[0]
 project=details['Config']['Labels'].get('com.docker.compose.project')
 if not project:raise RuntimeError('Cannot identify existing Compose project')
 projects[folder]=project
def compose(folder,files,args):
 cmd=['docker','compose','--project-name',projects[folder]]
 for name in files:cmd+=['-f',name]
 return run(cmd+args,root/folder)
bootstrap=r"""<?php $_SERVER['REMOTE_ADDR']='127.0.0.1';$_SERVER['REQUEST_METHOD']='GET';$_SERVER['SCRIPT_NAME']='/insp-cli.php';define('NOOP_SESSION',true);chdir('/var/www/html');require 'main.inc.php';set_exception_handler(function($e){fwrite(STDERR,$e->getMessage());exit(1);}); """
def osticketPhp(code):
 return run(['docker','exec','-i','insp-osticket-cron-1','php'],data=(bootstrap+code).encode())
previous=json.loads(osticketPhp("echo json_encode(['helpdesk_url'=>$cfg->get('helpdesk_url')]);"))
(backup/'osticket-settings.json').write_text(json.dumps(previous,indent=2));(backup/'osticket-settings.json').chmod(0o600)
expectedOld='http://'+old+':8080/'
expectedNew='http://'+new+':8080/'
if previous['helpdesk_url'] not in [expectedOld,expectedNew]:raise RuntimeError('Unexpected existing osTicket URL')
changed=[];dbChanged=False
try:
 for key,path in configs.items():
  text=original[key].decode()
  if key.endswith('.env'):
   port=':8000' if key=='snipeit.env' else ''
   anchor='APP_URL=http://'+old+port
   target='APP_URL=http://'+new+port
  else:
   anchor=old+':8080:80';target=new+':8080:80'
  if anchor not in text and target not in text:raise RuntimeError('Expected URL/binding missing: '+key)
  if anchor in text:
   if text.count(anchor)!=1:raise RuntimeError('Ambiguous URL/binding: '+key)
   path.write_text(text.replace(anchor,target,1));changed.append(key)
 for folder,files in [('snipeit',['docker-compose.yml']),('insp-transporte-piloto',['compose.yaml','deploy/compose.piloto.yaml']),('osticket',['compose.yaml'])]:
  compose(folder,files,['config','--quiet'])
 if previous['helpdesk_url']!=expectedNew:
  code="if(!$cfg->update('helpdesk_url',"+json.dumps(expectedNew)+"))throw new RuntimeException('Cannot update helpdesk URL');echo 'ok';"
  osticketPhp(code);dbChanged=True
 print(json.dumps({'stage':'backups_and_urls_saved','backup':str(backup),'projects':projects}),flush=True)
 common=['up','-d','--no-deps','--no-build','--pull','never','--force-recreate']
 compose('snipeit',['docker-compose.yml'],common+['app'])
 run(['docker','exec','snipeit-app-1','php','artisan','config:clear'])
 print(json.dumps({'stage':'snipeit_recreated'}),flush=True)
 compose('insp-transporte-piloto',['compose.yaml','deploy/compose.piloto.yaml'],common+['app','worker'])
 compose('insp-transporte-piloto',['compose.yaml','deploy/compose.piloto.yaml'],['exec','-T','proxy','nginx','-t'])
 compose('insp-transporte-piloto',['compose.yaml','deploy/compose.piloto.yaml'],['exec','-T','proxy','nginx','-s','reload'])
 print(json.dumps({'stage':'portal_and_worker_recreated'}),flush=True)
 compose('osticket',['compose.yaml'],common+['web'])
 checks={}
 for label,url in [('portal','http://'+new+'/'),('snipeit','http://'+new+':8000/login'),('osticket','http://'+new+':8080/scp/login.php')]:
  last=''
  for attempt in range(40):
   try:
    with urllib.request.urlopen(url,timeout=3) as response:
     body=response.read()
     if response.status==200 and b'INSP' in body:
      checks[label]={'status':response.status,'url':response.url};break
   except Exception as error:last=str(error)
   time.sleep(1)
  else:raise RuntimeError(label+' did not become ready: '+last)
 result={'backup':str(backup),'new_ip':new,'changed_files':changed,'helpdesk_url':expectedNew,'checks':checks,'network_configuration_unchanged':True}
 (backup/'result.json').write_text(json.dumps(result,indent=2));(backup/'result.json').chmod(0o600)
 print(json.dumps(result),flush=True)
except Exception as error:
 for key in changed:configs[key].write_bytes(original[key])
 if dbChanged:
  try:osticketPhp("$cfg->update('helpdesk_url',"+json.dumps(previous['helpdesk_url'])+");")
  except Exception:pass
 # Restore services whose environment may already have changed. The old
 # osTicket bind cannot start on the new IP, matching its initial stopped state.
 rollback=[]
 if run(['docker','inspect','--format','{{.State.Running}}','insp-osticket-web-1']).decode().strip()=='true':
  run(['docker','stop','insp-osticket-web-1'])
 for folder,files,services in [('snipeit',['docker-compose.yml'],['app']),('insp-transporte-piloto',['compose.yaml','deploy/compose.piloto.yaml'],['app','worker'])]:
  try:compose(folder,files,['up','-d','--no-deps','--no-build','--pull','never','--force-recreate']+services)
  except Exception:rollback.append(folder)
 if isinstance(error,subprocess.CalledProcessError):
  print(error.stdout.decode(errors='replace'));print(error.stderr.decode(errors='replace'))
 print(json.dumps({'rollback_configuration_restored':True,'backup':str(backup),'rollback_service_errors':rollback}),flush=True)
 raise
'''
result=subprocess.run(
    ['ssh','-o','BatchMode=yes','-o','ConnectTimeout=5','-o','StrictHostKeyChecking=yes',
     '-o','HostKeyAlias=10.72.48.198','inspadmin@10.72.48.223','python3 -u -'],
    input=remote,text=True,
)
raise SystemExit(result.returncode)
