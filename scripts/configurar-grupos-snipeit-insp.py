"""Configure native Snipe-IT groups only. No application overrides or existing user changes."""
import argparse,base64,json,subprocess
from pathlib import Path
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--apply',action='store_true',help='Create missing groups; otherwise verify only')
parser.add_argument('--host',default='10.72.48.52')
parser.add_argument('--config',type=Path)
parser.add_argument('--result',type=Path)
args=parser.parse_args()
config_path=args.config or Path(__file__).resolve().parents[1]/'config/snipeit/fase1-perfis-nativos.json'
config=json.loads(config_path.read_text())
payload=base64.b64encode(json.dumps(config,ensure_ascii=False).encode()).decode()
php=r'''<?php
chdir('/var/www/html');require 'vendor/autoload.php';$app=require 'bootstrap/app.php';$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
use App\Models\{User,Group,Asset};use Illuminate\Support\Facades\{Auth,DB,Gate,Storage};
set_exception_handler(function($e){fwrite(STDERR,get_class($e).': '.$e->getMessage().PHP_EOL);exit(1);});
$config=json_decode(base64_decode('__CONFIG__'),true,512,JSON_THROW_ON_ERROR);$apply=__APPLY__;
$keys=[];foreach(config('permissions')as$section=>$items)foreach($items as$item)if(isset($item['permission']))$keys[]=$item['permission'];$keys=array_values(array_unique($keys));sort($keys);
foreach($config['groups']as$name=>$permissions){$submitted=array_keys($permissions);sort($submitted);if($submitted!==$keys)throw new RuntimeException('Native permission catalog changed; review matrix first');foreach($permissions as$value)if(!in_array($value,[0,1],true))throw new RuntimeException('Invalid permission value');}
$operator=User::findOrFail(1);if(!$operator->isSuperUser())throw new RuntimeException('Existing native superadministrator not found');Auth::setUser($operator);
function fingerprint($collection){return hash('sha256',json_encode($collection,JSON_THROW_ON_ERROR));}
function usersFingerprint(){return fingerprint(User::withTrashed()->orderBy('id')->get()->map(fn($u)=>$u->getRawOriginal())->all());}
function assetsFingerprint(){return fingerprint(Asset::withTrashed()->orderBy('id')->get()->map(fn($a)=>$a->getRawOriginal())->all());}
$beforeUsers=usersFingerprint();$beforeAssets=assetsFingerprint();$beforeLinks=fingerprint(DB::table('users_groups')->orderBy('user_id')->orderBy('group_id')->get()->toArray());$beforeOperator=$operator->getRawOriginal();
config(['session.driver'=>'array']);$session=$app['session']->driver();$session->start();$backup=null;$created=[];$checks=[];
$result=DB::transaction(function()use($app,$config,$apply,$operator,$keys,$session,&$backup,&$created,&$checks,$beforeUsers,$beforeAssets,$beforeLinks){
 $groups=[];
 foreach($config['groups']as$name=>$permissions){
  $g=Group::where('name',$name)->first();
  if(!$g){
   if(!$apply)throw new RuntimeException('Missing native group: '.$name);
   if($backup===null){$dir='private_uploads/insp-config-backups';Storage::makeDirectory($dir);$backup=$dir.'/groups-before-fase1-'.gmdate('Ymd-His').'-'.bin2hex(random_bytes(4)).'.json';$snapshot=['created_at'=>now()->toIso8601String(),'groups'=>Group::orderBy('id')->get()->map(fn($g)=>$g->getRawOriginal())->all(),'memberships'=>DB::table('users_groups')->get()->toArray(),'users_unchanged_sha256'=>$beforeUsers,'assets_unchanged_sha256'=>$beforeAssets];if(!Storage::put($backup,json_encode($snapshot,JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR)))throw new RuntimeException('Group configuration backup failed');if(Storage::disk()->getDriver() instanceof League\Flysystem\Filesystem){$file=Storage::path($backup);if(is_file($file))chmod($file,0600);}}
   $request=Illuminate\Http\Request::create('/groups','POST',['name'=>$name,'permission'=>$permissions,'notes'=>'INSP · Fase 1 revista · configuração nativa de grupos. Ver matriz e roteiro de testes. Sem associação automática de utilizadores.']);$request->setLaravelSession($session);$request->setUserResolver(fn()=>$operator);
   (new App\Http\Controllers\GroupsController())->store($request);$g=Group::where('name',$name)->first();if(!$g)throw new RuntimeException('Native group validation failed: '.$name);$created[]=$name;
  }
  $actual=(array)$g->decodePermissions();ksort($actual);$expected=$permissions;ksort($expected);if($actual!==$expected)throw new RuntimeException('Existing group differs from reviewed matrix; refusing overwrite: '.$name);
  $groups[$name]=$g;
 }
 Illuminate\Support\Facades\Event::fake();Illuminate\Support\Facades\Mail::fake();Illuminate\Support\Facades\Notification::fake();
 $asset=Asset::whereNull('assigned_to')->whereHas('status',fn($q)=>$q->where('deployable',1)->where('archived',0))->firstOrFail();
 foreach($groups as$index=>$g){
  // A test identity for each actual group, without saving users or credentials.
  $u=new User();$u->id=-9000-count($checks);$u->username='teste-nao-persistido';$u->first_name='Teste';$u->activated=1;$u->permissions='{}';$u->setRelation('groups',new Illuminate\Database\Eloquent\Collection([$g]));$u->setRelation('companies',new Illuminate\Database\Eloquent\Collection());Auth::setUser($u);
  foreach($config['groups'][$g->name]as$key=>$value)if((bool)$u->hasAccess($key)!==(bool)$value)throw new RuntimeException('Effective permission mismatch: '.$g->name.' '.$key);
  $isTi=$g->name==='Administrador TI';$isAuditor=$g->name==='Auditor';
  foreach(['view'=>true,'index'=>true,'history'=>true,'create'=>$isTi,'update'=>$isTi,'clone'=>$isTi,'delete'=>$isTi,'checkout'=>$isTi,'checkin'=>$isTi,'audit'=>$isTi||$isAuditor,'files'=>$isTi]as$ability=>$expected)if(Gate::allows($ability,$ability==='index'?Asset::class:$asset)!==$expected)throw new RuntimeException('Native policy mismatch: '.$g->name.' '.$ability);
  $transformed=(new App\Http\Transformers\AssetsTransformer())->transformAsset($asset);$actions=$transformed['available_actions'];foreach(['checkout','checkin','clone','update','delete']as$action)if((bool)$actions[$action]!==$isTi)throw new RuntimeException('Native transformer mismatch: '.$g->name.' '.$action);
  $deniedEndpoints=[];
  if(!$isTi){
   $r=Illuminate\Http\Request::create('/hardware/'.$asset->id.'/edit','GET');$r->setLaravelSession($session);$r->setUserResolver(fn()=>$u);
   foreach(['edit'=>fn()=>(new App\Http\Controllers\Assets\AssetsController())->edit($asset),'delete'=>fn()=>(new App\Http\Controllers\Assets\AssetsController())->destroy($r,$asset),'checkout'=>fn()=>(new App\Http\Controllers\Assets\AssetCheckoutController())->create($r,$asset),'checkin'=>fn()=>(new App\Http\Controllers\Assets\AssetCheckinController())->create($asset)]as$action=>$call){try{$call();throw new RuntimeException('Forbidden endpoint allowed: '.$g->name.' '.$action);}catch(Illuminate\Auth\Access\AuthorizationException $e){$deniedEndpoints[]=$action;}}
  }
  $checks[$g->name]=['group_id'=>$g->id,'configured_permissions'=>count($keys),'enabled_permissions'=>count(array_filter($config['groups'][$g->name],fn($v)=>$v===1)),'native_permissions_verified'=>true,'native_policy_verified'=>true,'native_transformer_verified'=>true,'forbidden_controller_operations_denied'=>$deniedEndpoints,'native_history_access'=>Gate::allows('history',$asset),'native_audit_access'=>Gate::allows('audit',$asset),'server_reports_access'=>Gate::allows('reports.view'),'encrypted_fields_access'=>Gate::allows('assets.view.encrypted_custom_fields'),'superuser'=>$u->isSuperUser(),'persisted_test_account'=>false];
 }
 Auth::setUser($operator);
 if(usersFingerprint()!==$beforeUsers||assetsFingerprint()!==$beforeAssets||fingerprint(DB::table('users_groups')->orderBy('user_id')->orderBy('group_id')->get()->toArray())!==$beforeLinks)throw new RuntimeException('Unrelated user, membership or asset data changed');
 return array_map(fn($g)=>['id'=>$g->id,'name'=>$g->name,'members'=>$g->users()->count()],$groups);
});
Auth::setUser($operator);if(User::findOrFail(1)->getRawOriginal()!==$beforeOperator)throw new RuntimeException('Superadministrator changed');
echo json_encode(['created'=>$created,'groups'=>$result,'checks'=>$checks,'backup'=>$backup,'existing_users_unchanged'=>usersFingerprint()===$beforeUsers,'asset_inventory_unchanged'=>assetsFingerprint()===$beforeAssets,'memberships_unchanged'=>fingerprint(DB::table('users_groups')->orderBy('user_id')->orderBy('group_id')->get()->toArray())===$beforeLinks,'superadministrator_unchanged'=>true,'configuration_only'=>true],JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR);
'''.replace('__CONFIG__',payload).replace('__APPLY__','true'if args.apply else'false')
r=subprocess.run(['ssh','-o','BatchMode=yes','-o','ConnectTimeout=8','-o','StrictHostKeyChecking=yes','inspadmin@'+args.host,'docker exec --user docker -i snipeit-app-1 php'],input=php,text=True,capture_output=True,timeout=120)
if r.returncode:print(r.stdout[:1000]);print(r.stderr);raise SystemExit(r.returncode)
result=json.loads(r.stdout)
if args.result:args.result.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(result,ensure_ascii=False,indent=2))
