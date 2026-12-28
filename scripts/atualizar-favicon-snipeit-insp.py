"""Set the native favicon setting to the INSP logo, with a private backup."""
import base64, hashlib, subprocess
from pathlib import Path
icon=Path('assets/snipeit-insp/insp-favicon.ico').read_bytes()
name='insp-favicon-'+hashlib.sha256(icon).hexdigest()[:12]+'.ico'
php=r'''<?php
chdir('/var/www/html');require 'vendor/autoload.php';$app=require 'bootstrap/app.php';$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
set_exception_handler(function($e){fwrite(STDERR,$e->getMessage().PHP_EOL);exit(1);});
$bytes=base64_decode('__DATA__',true);$name='__NAME__';$disk=Illuminate\Support\Facades\Storage::disk('public');
$result=Illuminate\Support\Facades\DB::transaction(function()use($disk,$bytes,$name){
 $setting=App\Models\Setting::query()->lockForUpdate()->firstOrFail();
 if(!array_key_exists('favicon',$setting->getAttributes()))throw new RuntimeException('Missing native favicon setting');
 $dir='/var/lib/snipeit/branding-backups';if(!is_dir($dir)&&!mkdir($dir,0700,true))throw new RuntimeException('Cannot create backup directory');
 $backup=$dir.'/before-favicon-'.gmdate('Ymd\THis\Z').'-'.bin2hex(random_bytes(3)).'.json';
 if(file_put_contents($backup,json_encode(['setting_id'=>$setting->id,'favicon'=>$setting->getRawOriginal('favicon'),'new_favicon'=>$name],JSON_THROW_ON_ERROR),LOCK_EX)===false)throw new RuntimeException('Cannot save backup');chmod($backup,0600);
 if($disk->exists($name)&&hash('sha256',$disk->get($name))!==hash('sha256',$bytes))throw new RuntimeException('Filename conflict');
 if(!$disk->put($name,$bytes))throw new RuntimeException('Cannot publish icon');
 $setting->favicon=$name;if(!$setting->save())throw new RuntimeException('Cannot update favicon');$setting->refresh();
 if($setting->favicon!==$name||hash('sha256',$disk->get($name))!==hash('sha256',$bytes))throw new RuntimeException('Verification failed');
 return ['favicon_url'=>$disk->url($name),'sha256'=>hash('sha256',$bytes),'backup'=>$backup];
});echo json_encode($result,JSON_UNESCAPED_SLASHES).PHP_EOL;
'''.replace('__DATA__',base64.b64encode(icon).decode()).replace('__NAME__',name)
r=subprocess.run(['ssh','-o','BatchMode=yes','-o','ConnectTimeout=5','-o','StrictHostKeyChecking=yes','-o','HostKeyAlias=10.72.48.198','inspadmin@10.72.48.223','docker exec -i snipeit-app-1 php'],input=php,text=True,capture_output=True)
print(r.stdout);print(r.stderr);raise SystemExit(r.returncode)
