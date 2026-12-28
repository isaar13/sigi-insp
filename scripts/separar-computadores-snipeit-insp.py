"""Correct computer categories using inventory evidence, without guessing chassis type."""
import base64
import csv
import json
from pathlib import Path
import subprocess

source=Path('/home/isaacr/Documents/Chat/INSP_Snipe-IT_Ativos_Rascunho.csv')
with source.open(encoding='utf-8-sig',newline='') as stream:
    tags=sorted({r['Asset Tag'] for r in csv.DictReader(stream) if r['Category']=='Computadores'})
payload=base64.b64encode(json.dumps(tags).encode()).decode()
php=r'''<?php
chdir('/var/www/html');require 'vendor/autoload.php';$app=require 'bootstrap/app.php';$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
set_exception_handler(function($e){fwrite(STDERR,$e->getMessage().PHP_EOL);exit(1);});
Illuminate\Support\Facades\Auth::setUser(App\Models\User::findOrFail(1));
$tags=json_decode(base64_decode('__TAGS__'),true);
$result=Illuminate\Support\Facades\DB::transaction(function()use($tags){
 $all=App\Models\Asset::withTrashed()->orderBy('id')->lockForUpdate()->get()->keyBy('id');
 $targets=App\Models\Asset::whereIn('asset_tag',$tags)->whereHas('model.category',fn($q)=>$q->where('name','UPS'))->get();
 if($targets->count()!==46)throw new RuntimeException('Expected 46 computers incorrectly classified as UPS; found '.$targets->count());
 if($targets->pluck('model_id')->unique()->all()!==[18])throw new RuntimeException('Unexpected source model');
 $snapshot=['created_at'=>gmdate('c'),'targets'=>$targets->pluck('id')->all(),'assets'=>[],'models'=>App\Models\AssetModel::all()->map->getRawOriginal()->all(),'categories'=>App\Models\Category::all()->map->getRawOriginal()->all()];
 foreach($all as $id=>$asset)$snapshot['assets'][(string)$id]=$asset->getRawOriginal();
 $dir='/var/lib/snipeit/import-backups';if(!is_dir($dir))mkdir($dir,0700,true);
 $backup=$dir.'/computer-categories-'.gmdate('Ymd\THis\Z').'-'.bin2hex(random_bytes(3)).'.json';
 if(file_put_contents($backup,json_encode($snapshot,JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR),LOCK_EX)===false)throw new RuntimeException('Backup failed');chmod($backup,0600);
 if(json_decode(file_get_contents($backup),true,512,JSON_THROW_ON_ERROR)!==$snapshot)throw new RuntimeException('Backup verification failed');
 $original=App\Models\AssetModel::findOrFail(18);
 $category=App\Models\Category::where('name','Computadores — tipo por confirmar')->where('category_type','asset')->first();
 if(!$category){$category=$original->category->replicate();$category->name='Computadores — tipo por confirmar';$category->created_by=1;if(!$category->save())throw new RuntimeException('Cannot save category: '.$category->getErrors());}
 $model=App\Models\AssetModel::where('name','Computador — tipo por confirmar')->first();
 if($model && (int)$model->category_id!==(int)$category->id)throw new RuntimeException('Conflicting computer model');
 if(!$model){$model=$original->replicate();$model->name='Computador — tipo por confirmar';$model->model_number=null;$model->category_id=$category->id;$model->created_by=1;if(!$model->save())throw new RuntimeException('Cannot save computer model: '.$model->getErrors());}
 foreach($targets as $asset){$asset->model_id=$model->id;if(!$asset->save())throw new RuntimeException('Cannot update computer: '.$asset->asset_tag);}
 $after=App\Models\Asset::withTrashed()->orderBy('id')->get()->keyBy('id');$ids=$targets->pluck('id')->all();
 if($all->keys()->all()!==$after->keys()->all())throw new RuntimeException('Asset membership changed');
 foreach($all as $id=>$before){$left=$before->getRawOriginal();$right=$after[$id]->getRawOriginal();if(in_array($id,$ids,true))foreach(['model_id','updated_at'] as $key){unset($left[$key],$right[$key]);}if($left!==$right)throw new RuntimeException('Unrelated asset changes detected: '.$id);}
 if(App\Models\AssetModel::findOrFail(18)->getRawOriginal()!==$original->getRawOriginal())throw new RuntimeException('Shared model changed');
 return ['backup'=>$backup,'moved_computers'=>$targets->count(),'pending_category_id'=>$category->id,'new_model_id'=>$model->id,'tablets'=>App\Models\Asset::InCategory([3])->count(),'computers'=>App\Models\Asset::InCategory([2,$category->id])->count(),'confirmed_desktops'=>App\Models\Asset::InCategory([2])->count(),'laptops'=>App\Models\Asset::InCategory([5])->count()];
});
echo json_encode($result,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES).PHP_EOL;
'''.replace('__TAGS__',payload)
result=subprocess.run(['ssh','-o','BatchMode=yes','-o','ConnectTimeout=5','-o','StrictHostKeyChecking=yes','-o','HostKeyAlias=10.72.48.198','inspadmin@10.72.48.223','docker exec -i snipeit-app-1 php'],input=php,text=True,capture_output=True)
print(result.stdout.strip())
if result.stderr:print(result.stderr.strip())
raise SystemExit(result.returncode)
