"""Allocate the authorized 23 tablets, leaving native acceptance pending for Sarah."""
import json, subprocess
from pathlib import Path

php = r'''<?php
chdir('/var/www/html');require 'vendor/autoload.php';$app=require 'bootstrap/app.php';$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
set_exception_handler(function($e){fwrite(STDERR,get_class($e).': '.$e->getMessage().PHP_EOL);exit(1);});
use App\Models\{Asset,CheckoutAcceptance,User};use App\Support\InspDelivery;use Illuminate\Support\Facades\{Auth,DB,Storage};
$operator=User::findOrFail(1);$recipient=User::findOrFail(75);Auth::setUser($operator);app()->setLocale('pt-PT');
if($recipient->display_name!=='Sarah Mendes')throw new RuntimeException('Recipient differs');
$numbers=[18,16,17,14,19,22,23,24,26,6,13,9,12,7,10,27,28,8,29,21,4,3,11];$tags=array_map(fn($n)=>'TAB-INSP-'.str_pad((string)$n,2,'0',STR_PAD_LEFT),$numbers);
$reference='INSP-ENT-20261103-SM-01';$existing=null;foreach(InspDelivery::all() as $d)if($d['reference']===$reference)$existing=$d;
$delivery=null;$backup=null;DB::beginTransaction();
try{
 $assets=Asset::whereIn('asset_tag',$tags)->orderBy('id')->lockForUpdate()->get();
 if($assets->count()!==23)throw new RuntimeException('Expected 23 tablets');
 foreach($assets as $asset)if((int)$asset->model_id!==24)throw new RuntimeException('Unexpected model: '.$asset->asset_tag);
 $beforeOther=hash('sha256',Asset::withoutGlobalScopes()->whereNotIn('id',$assets->modelKeys())->orderBy('id')->get()->toJson());
 if(!$existing){
  $backup='private_uploads/insp-delivery-backups/entrega-sarah-'.gmdate('Ymd-His').'-'.bin2hex(random_bytes(4)).'.json';
  if(!Storage::put($backup,json_encode(['reference'=>$reference,'created_at'=>now()->toIso8601String(),'assets'=>$assets->map(fn($a)=>$a->getAttributes())->all(),'acceptances'=>CheckoutAcceptance::where('checkoutable_type',Asset::class)->whereIn('checkoutable_id',$assets->modelKeys())->get()->map(fn($a)=>$a->getAttributes())->all()],JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR)))throw new RuntimeException('Backup failed');
  chmod(Storage::path($backup),0600);
 }
 $delivery=InspDelivery::prepare($tags,$recipient,$operator,$reference);InspDelivery::validateCurrent($delivery);
 if(InspDelivery::state($delivery)!=='pending')throw new RuntimeException('Acceptance must remain pending');
 foreach($delivery['items'] as $i=>$item){
  $asset=Asset::findOrFail($item['id']);$row=CheckoutAcceptance::findOrFail($delivery['acceptance_ids'][$i]);
  if((int)$asset->status_id!==8 || !$row->isPending() || $row->signature_filename || $row->stored_eula_file || (int)$row->checkoutable_id!==$asset->id || (int)$row->assigned_to_id!==75 || InspDelivery::forAcceptance($row)['id']!==$delivery['id'])throw new RuntimeException('Allocation invariant failed');
 }
 if(hash('sha256',Asset::withoutGlobalScopes()->whereNotIn('id',$assets->modelKeys())->orderBy('id')->get()->toJson())!==$beforeOther)throw new RuntimeException('Other assets changed');
 DB::commit();
}catch(Throwable $e){DB::rollBack();if($delivery&&!$existing){Storage::delete('private_uploads/insp-deliveries/delivery-'.$delivery['id'].'.json');foreach($delivery['acceptance_ids'] as $id)Storage::delete('private_uploads/insp-deliveries/acceptance-'.$id.'.json');}throw $e;}
$url='http://10.72.48.223:8000/hardware/insp-entregas/'.$delivery['id'];echo json_encode(['delivery_id'=>$delivery['id'],'reference'=>$reference,'recipient'=>'Sarah Mendes','count'=>count($delivery['items']),'status'=>InspDelivery::state($delivery),'url'=>$url,'sign_url'=>$url.'/assinar','pdf_url'=>$url.'/pdf','backup'=>$backup,'tags'=>$tags],JSON_PRETTY_PRINT|JSON_UNESCAPED_SLASHES);
'''
r = subprocess.run(['ssh','-o','BatchMode=yes','-o','ConnectTimeout=5','-o','StrictHostKeyChecking=yes','-o','HostKeyAlias=10.72.48.198','inspadmin@10.72.48.223','docker exec --user docker -i snipeit-app-1 php'],input=php,text=True,capture_output=True)
if r.returncode:
    print(r.stderr)
    print(r.stdout)
    raise SystemExit(r.returncode)
data=json.loads(r.stdout)
Path('assets/snipeit-insp/entregas/entrega-sarah.json').write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(data,ensure_ascii=False,indent=2))
