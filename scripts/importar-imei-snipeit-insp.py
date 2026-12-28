"""Import an explicit tablet/IMEI mapping with native models and private backup."""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import subprocess

parser=argparse.ArgumentParser()
parser.add_argument('mapping_file',type=Path)
parser.add_argument('--apply',action='store_true')
args=parser.parse_args()
rows=json.loads(args.mapping_file.read_text())
assert [row['asset_tag'] for row in rows]==[f'TAB-INSP-{i:02}' for i in range(1,31)]
values=[row['imei'] for row in rows if row['imei']]
assert len(values)==29 and rows[4]['imei'] is None
assert all(len(value.replace('/',''))==15 and value.replace('/','').isdigit() for value in values)
assert len({value.replace('/','') for value in values})==29
warnings=[]
for row in rows:
    if not row['imei']: continue
    digits=[int(c) for c in row['imei'].replace('/','')]
    if sum((2*n-9 if n>4 else 2*n) if i%2 else n for i,n in enumerate(digits))%10:
        warnings.append(row['asset_tag'])
if not args.apply:
    print(json.dumps({'valid_mapping':True,'with_imei':29,'blank':['TAB-INSP-05'],'checksum_review':warnings}))
    raise SystemExit(0)
payload=base64.b64encode(json.dumps({'rows':rows,'checksum_review':warnings},ensure_ascii=False).encode()).decode()
php=r'''<?php
chdir('/var/www/html');require 'vendor/autoload.php';$app=require 'bootstrap/app.php';$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
set_exception_handler(function($e){fwrite(STDERR,get_class($e).': '.$e->getMessage().PHP_EOL);exit(1);});
$input=json_decode(base64_decode('__PAYLOAD__'),true,512,JSON_THROW_ON_ERROR);
$rows=$input['rows'];$tags=array_column($rows,'asset_tag');
$actor=App\Models\User::findOrFail(1);
Illuminate\Support\Facades\Auth::setUser($actor); // In-memory attribution; no HTTP login/session.
$assets=App\Models\Asset::whereIn('asset_tag',$tags)->orderBy('asset_tag')->get();
if($assets->count()!==30 || $assets->pluck('asset_tag')->all()!==$tags) throw new RuntimeException('Missing or duplicated tablet labels');
$manufacturer=App\Models\Manufacturer::where('name','SAMSUNG')->sole();
$category=App\Models\Category::where('name','Tablets')->where('category_type','asset')->sole();
$osField=App\Models\CustomField::where('name','Sistema Operativo')->sole();
if($osField->field_encrypted || !$osField->db_column) throw new RuntimeException('Unexpected OS field');
$osColumn=$osField->db_column;
$imeiField=App\Models\CustomField::whereRaw('LOWER(name) = ?', ['imei'])->get();
if($imeiField->count()>1) throw new RuntimeException('Ambiguous IMEI field');
$imeiField=$imeiField->first();
if($imeiField && ($imeiField->field_encrypted || $imeiField->format!=='ANY')) throw new RuntimeException('Unexpected existing IMEI field');
$imeiColumn=$imeiField?->db_column;
foreach($rows as $row){
 $asset=$assets->firstWhere('asset_tag',$row['asset_tag']);
 // The user explicitly approved correcting these tablets to Samsung Android.
 // Preserve any previous OS value in the snapshot, then update this field too.
 if($row['imei']!==null && $imeiColumn && $asset->{$imeiColumn}!==null && $asset->{$imeiColumn}!=='' && $asset->{$imeiColumn}!==$row['imei']) throw new RuntimeException('Existing IMEI conflicts for '.$row['asset_tag']);
}
$snapshot=['created_at'=>gmdate('c'),'request'=>$input,'assets'=>[],'models'=>[],'imei_field'=>$imeiField?->getAttributes(),'fieldsets'=>App\Models\CustomFieldset::all()->map->getAttributes()->all()];
foreach($assets as $a) $snapshot['assets'][(string)$a->id]=$a->getRawOriginal();
foreach(App\Models\AssetModel::all() as $m) $snapshot['models'][(string)$m->id]=$m->getRawOriginal();
$directory='/var/lib/snipeit/import-backups';if(!is_dir($directory)&&!mkdir($directory,0700,true)) throw new RuntimeException('Cannot create backup directory');
$backup=$directory.'/tablets-imei-'.gmdate('Ymd\THis\Z').'-'.bin2hex(random_bytes(3)).'.json';
if(file_put_contents($backup,json_encode($snapshot,JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR),LOCK_EX)===false) throw new RuntimeException('Backup failed');
chmod($backup,0600);
if(json_decode(file_get_contents($backup),true,512,JSON_THROW_ON_ERROR)!==$snapshot) throw new RuntimeException('Backup verification failed');
// Native custom-field creation adds the nullable assets column via DDL.
// Keep it outside the data transaction because MariaDB DDL implicitly commits.
if(!$imeiField){
 $imeiField=new App\Models\CustomField();
 foreach(['name'=>'IMEI','element'=>'text','format'=>'ANY','field_encrypted'=>false,'auto_add_to_fieldsets'=>false,'show_in_listview'=>true,'show_in_requestable_list'=>false,'show_in_email'=>false,'display_in_user_view'=>true,'is_unique'=>false,'help_text'=>'Identificação do dispositivo; guardar conforme a etiqueta ou o equipamento.'] as $key=>$value) $imeiField->{$key}=$value;
 if(!$imeiField->save()) throw new RuntimeException('Cannot create IMEI field: '.$imeiField->getErrors());
 $imeiField->refresh();
}
$imeiColumn=$imeiField->db_column;
if(!$imeiColumn || !Illuminate\Support\Facades\Schema::hasColumn('assets',$imeiColumn)) throw new RuntimeException('IMEI storage column missing');
$result=Illuminate\Support\Facades\DB::transaction(function() use($rows,$tags,$assets,$snapshot,$manufacturer,$category,$osField,$osColumn,$imeiField,$imeiColumn,$actor){
 $allBefore=App\Models\Asset::withTrashed()->orderBy('id')->lockForUpdate()->get()->keyBy('id');
 $targetIds=$assets->pluck('id')->all();
 foreach($targetIds as $id){
   $current=$allBefore[$id]->getRawOriginal();$saved=$snapshot['assets'][(string)$id];
   unset($current[$imeiColumn],$saved[$imeiColumn]);
   if($current!==$saved) throw new RuntimeException('Tablet changed after snapshot: '.$id);
 }
 $fieldset=App\Models\CustomFieldset::where('name','Tablets Samsung Android INSP')->first();
 if(!$fieldset){$fieldset=new App\Models\CustomFieldset();$fieldset->name='Tablets Samsung Android INSP';$fieldset->created_by=$actor->id;if(!$fieldset->save())throw new RuntimeException('Cannot create tablet fieldset: '.$fieldset->getErrors());}
 $fieldset->fields()->syncWithoutDetaching([$osField->id=>['required'=>false,'order'=>0],$imeiField->id=>['required'=>false,'order'=>1]]);
 $model=App\Models\AssetModel::where('name','Tablet Samsung Android')->first();
 if($model && ((int)$model->manufacturer_id!==(int)$manufacturer->id || (int)$model->category_id!==(int)$category->id || (int)$model->fieldset_id!==(int)$fieldset->id)) throw new RuntimeException('Existing tablet model conflicts');
 if(!$model){
   $model=new App\Models\AssetModel();$model->name='Tablet Samsung Android';$model->manufacturer_id=$manufacturer->id;$model->category_id=$category->id;$model->fieldset_id=$fieldset->id;$model->created_by=$actor->id;
   if(!$model->save())throw new RuntimeException('Cannot create tablet model: '.$model->getErrors());
 }
 $updated=[];
 foreach($rows as $row){
   $id=$assets->firstWhere('asset_tag',$row['asset_tag'])->id;
   $asset=App\Models\Asset::findOrFail($id);
   $asset->model_id=$model->id;$asset->{$osColumn}='Android';
   if($row['imei']!==null) $asset->{$imeiColumn}=$row['imei'];
   if($asset->isDirty()){
     if(!$asset->save())throw new RuntimeException('Cannot update '.$row['asset_tag'].': '.$asset->getErrors());
     $updated[]=$row['asset_tag'];
   }
 }
 $allAfter=App\Models\Asset::withTrashed()->orderBy('id')->get()->keyBy('id');
 if($allBefore->keys()->all()!==$allAfter->keys()->all())throw new RuntimeException('Asset membership changed');
 foreach($allBefore as $id=>$before){
   $left=$before->getRawOriginal();$right=$allAfter[$id]->getRawOriginal();
   if(in_array($id,$targetIds,true))foreach(['model_id',$osColumn,$imeiColumn,'updated_at'] as $key){unset($left[$key],$right[$key]);}
   if($left!==$right)throw new RuntimeException('Unrelated asset data changed: '.$id);
 }
 foreach($rows as $row){
   // Historical soft-deleted assets may reuse the same tag. Verify by the
   // active asset ID resolved before the update, not by a historical tag.
   $activeId=$assets->firstWhere('asset_tag',$row['asset_tag'])->id;
   $asset=$allAfter[$activeId];
   if((int)$asset->model_id!==(int)$model->id || $asset->{$osColumn}!=='Android')throw new RuntimeException('Tablet model/OS verification failed: '.json_encode(['tag'=>$row['asset_tag'],'model_id'=>$asset->model_id,'expected_model'=>$model->id,'os'=>$asset->{$osColumn},'raw_os'=>$asset->getRawOriginal($osColumn)]));
   $expected=$row['imei']??($snapshot['assets'][(string)$asset->id][$imeiColumn]??null);
   if($asset->{$imeiColumn}!==$expected)throw new RuntimeException('IMEI verification failed for '.$row['asset_tag']);
 }
 foreach($snapshot['models'] as $id=>$before){if(App\Models\AssetModel::findOrFail($id)->getRawOriginal()!==$before)throw new RuntimeException('Existing model changed: '.$id);}
 return ['updated_count'=>count($updated),'updated_tags'=>$updated,'tablets_model_id'=>$model->id,'fieldset_id'=>$fieldset->id,'imei_field_id'=>$imeiField->id,'imei_column'=>$imeiColumn,'imei_values_verified'=>29,'blank_preserved'=>['TAB-INSP-05'],'other_assets_preserved'=>$allBefore->count()-30];
});
$result['backup']=$backup;$result['checksum_review']=$input['checksum_review'];
file_put_contents($backup.'.result.json',json_encode($result,JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR),LOCK_EX);chmod($backup.'.result.json',0600);
echo json_encode($result,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES)."\n";
'''.replace('__PAYLOAD__',payload)
result=subprocess.run(
    ['ssh','-o','BatchMode=yes','-o','ConnectTimeout=8','-o','StrictHostKeyChecking=yes','-o','HostKeyAlias=10.72.48.198','inspadmin@10.72.48.223','docker exec -i snipeit-app-1 php'],
    input=php,text=True,capture_output=True,
)
print(result.stdout.strip())
if result.stderr: print(result.stderr.strip())
raise SystemExit(result.returncode)
