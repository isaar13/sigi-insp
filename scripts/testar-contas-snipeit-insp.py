"""Valida contas temporárias existentes; revoga-as no finally. Não altera ativos."""
import argparse, base64, json, os, secrets, subprocess, tempfile
from pathlib import Path

p = argparse.ArgumentParser(description=__doc__)
p.add_argument('--host', default='10.72.48.52')
p.add_argument('--reuse-run', required=True, help='Identificador do registo remoto de contas temporárias')
p.add_argument('--browser-script', type=Path, default=Path(__file__).with_suffix('.mjs'))
p.add_argument('--result', type=Path, required=True)
a = p.parse_args()
if not a.reuse_run.isalnum():
    p.error('Identificador inválido')
bootstrap = r'''<?php
chdir('/var/www/html');require 'vendor/autoload.php';$app=require 'bootstrap/app.php';$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
use App\Models\{User,Asset,Group};use Illuminate\Support\Facades\{DB,Storage,Hash};
set_exception_handler(function($e){fwrite(STDERR,get_class($e).': '.$e->getMessage().PHP_EOL);exit(1);});
$input=json_decode(base64_decode('__PAYLOAD__'),true,512,JSON_THROW_ON_ERROR);
$path='private_uploads/insp-config-backups/role-browser-'.$input['run'].'.json';
$ledger=json_decode(Storage::get($path),true,512,JSON_THROW_ON_ERROR);
$accounts=$ledger['accounts'];$ids=array_column($accounts,'id');
$sortedIds=$ids;sort($sortedIds);if($sortedIds!==[95,96,97])throw new RuntimeException('Contas temporárias inválidas');
foreach($accounts as $row){$u=User::findOrFail($row['id']);if($u->username!==$row['username']||!str_starts_with($u->username,'teste-insp-')||$u->groups->pluck('id')->all()!==[$row['group_id']])throw new RuntimeException('Identidade ou grupo inesperado');}
function fp($v){return hash('sha256',json_encode($v,JSON_THROW_ON_ERROR));}
function snapshot($ids){return ['users'=>fp(User::withTrashed()->whereNotIn('id',$ids)->orderBy('id')->get()->map(fn($x)=>$x->getRawOriginal())->all()),'assets'=>fp(Asset::withTrashed()->orderBy('id')->get()->map(fn($x)=>$x->getRawOriginal())->all()),'superadministrator'=>fp(User::findOrFail(1)->getRawOriginal()),'memberships'=>fp(DB::table('users_groups')->orderBy('user_id')->orderBy('group_id')->get()->toArray()),'groups'=>fp(Group::orderBy('id')->get()->map(fn($x)=>$x->getRawOriginal())->all())];}
$snapshotPath=$path.'.revalidation';
'''
prepare = r'''
foreach($accounts as $row)if(User::findOrFail($row['id'])->activated)throw new RuntimeException('Conta de teste já ativa; executar revogação primeiro');
Storage::put($snapshotPath,json_encode(snapshot($ids),JSON_THROW_ON_ERROR));
DB::transaction(function()use(&$accounts,$input){foreach($accounts as &$row){$u=User::findOrFail($row['id']);$u->permissions='{}';$u->password=Hash::make($input['passwords'][(string)$u->id]);$u->activated=1;$u->remember_token=null;$u->saveOrFail();$row['password']=$input['passwords'][(string)$u->id];}});
$asset=Asset::whereNull('assigned_to')->whereHas('status',fn($q)=>$q->where('deployable',1)->where('archived',0))->firstOrFail();
echo json_encode(['accounts'=>$accounts,'asset_id'=>$asset->id]);
'''
cleanup = r'''
$denied=[];foreach(config('permissions')as$items)foreach($items as$item)if(isset($item['permission']))$denied[$item['permission']]=-1;
$result=[];DB::transaction(function()use($accounts,$denied,&$result){foreach($accounts as$row){$u=User::findOrFail($row['id']);$u->activated=0;$u->permissions=json_encode($denied);$u->password=Hash::make(bin2hex(random_bytes(32)));$u->remember_token=null;$u->saveOrFail();$u=User::findOrFail($u->id);$result[]=['id'=>$u->id,'role'=>$row['role'],'active'=>(bool)$u->activated,'effective_admin'=>$u->hasAccess('admin'),'effective_superuser'=>$u->isSuperUser(),'effective_assets_view'=>$u->hasAccess('assets.view')];}});
$before=json_decode(Storage::get($snapshotPath),true,512,JSON_THROW_ON_ERROR);$after=snapshot($ids);$unchanged=[];foreach($before as$key=>$value)$unchanged[$key]=$value===$after[$key];
$out=['accounts'=>$result,'passwords_rotated'=>true,'remember_tokens_cleared'=>true,'unchanged'=>$unchanged];
$ledger['revalidation_cleanup']=$out;$ledger['revalidated_at']=now()->toIso8601String();Storage::put($path,json_encode($ledger,JSON_PRETTY_PRINT|JSON_THROW_ON_ERROR));echo json_encode($out);
if(in_array(false,$unchanged,true))exit(2);
'''

def remote(code, payload):
    source=(bootstrap+code).replace('__PAYLOAD__',base64.b64encode(json.dumps(payload).encode()).decode())
    r=subprocess.run(['ssh','-o','BatchMode=yes','-o','ConnectTimeout=8','-o','StrictHostKeyChecking=yes','inspadmin@'+a.host,'docker exec --user docker -i snipeit-app-1 php'],input=source,text=True,capture_output=True,timeout=45)
    if r.returncode:
        raise RuntimeError('Verificação remota falhou: '+r.stderr[:500])
    return json.loads(r.stdout)

result={'date':'2026-11-23','host':a.host,'run':a.reuse_run,'passed':False}
fixture=None
try:
    # IDs apenas do ensaio previamente registado; nunca reutilizar contas operacionais.
    credentials=remote(prepare,{'run':a.reuse_run,'passwords':{str(i):secrets.token_urlsafe(32) for i in [95,96,97]}})
    credentials['base']='http://'+a.host+':8000'
    with tempfile.NamedTemporaryFile(mode='w',prefix='insp-roles-',suffix='.json',delete=False) as f:
        fixture=Path(f.name);os.chmod(f.name,0o600);json.dump(credentials,f)
    run=subprocess.run(['node',str(a.browser_script),str(fixture)],text=True,capture_output=True,timeout=240)
    if run.returncode:
        result['browser_error']=run.stderr[-2200:]
    else:
        result['browser']=json.loads(run.stdout);result['passed']=True
except Exception as e:
    result['error']=str(e)
finally:
    try:
        result['cleanup']=remote(cleanup,{'run':a.reuse_run})
        if not all(result['cleanup']['unchanged'].values()):result['passed']=False
        if any(x['active'] or x['effective_admin'] or x['effective_superuser'] or x['effective_assets_view'] for x in result['cleanup']['accounts']):result['passed']=False
    except Exception as e:
        result['passed']=False;result['cleanup_error']=str(e)
    if fixture:fixture.unlink(missing_ok=True)
    a.result.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps(result,ensure_ascii=False,indent=2))
raise SystemExit(0 if result['passed'] else 1)
