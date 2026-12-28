"""Provision a minimal native read account; transfer its token directly into local .env."""
import json,subprocess
from pathlib import Path
php=r'''<?php
chdir('/var/www/html');require 'vendor/autoload.php';$app=require 'bootstrap/app.php';$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
set_exception_handler(function($e){fwrite(STDERR,get_class($e).': '.$e->getMessage().PHP_EOL);exit(1);});
$result=Illuminate\Support\Facades\DB::transaction(function(){
 $username='insp-portal-consulta';
 if(App\Models\User::withTrashed()->where('username',$username)->exists())throw new RuntimeException('Technical account already exists; review before issuing another token');
 $snapshot=App\Models\Asset::withoutGlobalScopes()->orderBy('id')->get()->toJson();$fingerprint=hash('sha256',$snapshot);
 $dir='/var/lib/snipeit/branding-backups';if(!is_dir($dir)&&!mkdir($dir,0700,true))throw new RuntimeException('Backup directory unavailable');
 $backup=$dir.'/portal-api-'.gmdate('Ymd\THis\Z').'-'.bin2hex(random_bytes(3)).'.json';
 $permissions=[];foreach(config('permissions') as $section)foreach($section as $permission)if(isset($permission['permission']))$permissions[$permission['permission']]=-1;
 $permissions['admin']=-1;$permissions['superuser']=-1;$permissions['assets.view']=1;$permissions['users.view']=1;
 $user=new App\Models\User();$user->first_name='SIGI-INSP';$user->last_name='Consulta API';$user->username=$username;$user->password=bcrypt(bin2hex(random_bytes(32)));$user->activated=1;$user->locale='pt-PT';$user->created_by=1;$user->notes='Conta técnica da integração de consulta do portal local INSP. Sem permissões de alteração.';$user->permissions=json_encode($permissions);
 if(!$user->save())throw new RuntimeException('Technical account validation failed: '.$user->getErrors());
 Illuminate\Support\Facades\Auth::setUser($user);
 foreach(['assets.create','assets.edit','assets.delete','assets.checkout','assets.checkin','users.create','users.edit','admin','superuser'] as $permission)if($user->hasAccess($permission))throw new RuntimeException('Unexpected write permission');
 if(!$user->hasAccess('assets.view')||!$user->hasAccess('users.view'))throw new RuntimeException('Missing read permissions');
 Laravel\Passport\Passport::personalAccessTokensExpireIn(now()->addDays(90));
 $issued=$user->createToken('Portal local INSP — consulta');
 if(hash('sha256',App\Models\Asset::withoutGlobalScopes()->orderBy('id')->get()->toJson())!==$fingerprint)throw new RuntimeException('Inventory changed');
 $metadata=['username'=>$username,'user_id'=>$user->id,'token_id'=>$issued->token->id,'expires_at'=>(string)$issued->token->expires_at,'allowed_permissions'=>['assets.view','users.view'],'assets_sha256'=>$fingerprint];
 if(file_put_contents($backup,json_encode($metadata,JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE),LOCK_EX)===false)throw new RuntimeException('Cannot save integration metadata');chmod($backup,0600);
 return ['token'=>$issued->accessToken,'username'=>$username,'user_id'=>$user->id,'expires_at'=>(string)$issued->token->expires_at,'backup'=>$backup,'assets_unchanged'=>true];
});echo json_encode($result,JSON_UNESCAPED_SLASHES).PHP_EOL;
'''
env=Path('.env')
lines=env.read_text().splitlines()
if any(line.startswith('SNIPEIT_READ_TOKEN=') and line.partition('=')[2].strip() for line in lines):
 raise SystemExit('Local API token already configured; review before replacing')
r=subprocess.run(['ssh','-o','BatchMode=yes','-o','ConnectTimeout=5','-o','StrictHostKeyChecking=yes','-o','HostKeyAlias=10.72.48.198','inspadmin@10.72.48.223','docker exec -i snipeit-app-1 php'],input=php,text=True,capture_output=True)
if r.returncode:
 print(r.stderr.strip());raise SystemExit(r.returncode)
try:
 data=json.loads(r.stdout);token=data.pop('token')
 if not isinstance(token,str) or len(token)<50 or '\n' in token:raise ValueError('Invalid API token')
 lines=[line for line in lines if not line.startswith('SNIPEIT_READ_TOKEN=')]
 env.write_text('\n'.join(lines)+'\nSNIPEIT_READ_TOKEN='+token+'\n');env.chmod(0o600)
except Exception:
 raise SystemExit('Token transfer failed; inspect the technical account before retrying. No secret output displayed.')
print(json.dumps(data,ensure_ascii=False))
