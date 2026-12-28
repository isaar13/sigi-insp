"""Exercise grouped acceptance with synthetic records inside a rollback; never sign for Sarah."""
import json,subprocess
php=r'''<?php
chdir('/var/www/html');require 'vendor/autoload.php';$app=require 'bootstrap/app.php';$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
set_exception_handler(function($e){fwrite(STDERR,get_class($e).': '.$e->getMessage().' line '.$e->getLine().PHP_EOL);exit(1);});
use App\Models\{Asset,CheckoutAcceptance,User};use App\Support\{InspDelivery,InspDeliveryReceipt};use Illuminate\Support\Facades\{Auth,DB,Event,Storage};
$operator=User::findOrFail(1);Auth::setUser($operator);Event::fake();$written=[];$delivery=null;$result=[];
$before=hash('sha256',Asset::withoutGlobalScopes()->orderBy('id')->get()->toJson());
DB::beginTransaction();
try{
 $stamp=substr(str_replace('-','',(string)Illuminate\Support\Str::uuid()),0,12);
 $person=new User();$person->first_name='DEMONSTRAÇÃO';$person->last_name='Entrega sintética';$person->username='test-delivery-'.$stamp;$person->password=bcrypt(bin2hex(random_bytes(16)));$person->activated=0;if(!$person->save())throw new RuntimeException('Synthetic user validation: '.$person->getErrors());
 $tags=[];for($i=1;$i<=2;$i++){
  $asset=Asset::findOrFail(260)->replicate();$asset->asset_tag='TEST-ENT-'.$stamp.'-'.$i;$asset->name='Equipamento de demonstração';$asset->serial=null;$asset->assigned_to=null;$asset->assigned_type=null;$asset->status_id=2;$asset->last_checkout=null;$asset->checkout_counter=0;$asset->_snipeit_imei_12='DEMONSTRACAO-'.$i;if(!$asset->save())throw new RuntimeException('Synthetic asset validation: '.$asset->getErrors());$tags[]=$asset->asset_tag;
 }
 $delivery=InspDelivery::prepare($tags,$person,$operator,'TESTE-ENTREGA-'.$stamp);
 if(InspDelivery::state($delivery)!=='pending')throw new RuntimeException('New delivery should remain pending');
 $again=InspDelivery::prepare($tags,$person,$operator,$delivery['reference']);if($again['id']!==$delivery['id'])throw new RuntimeException('Duplicate delivery');
 $first=CheckoutAcceptance::findOrFail($delivery['acceptance_ids'][0]);
 try{$first->accept('',null,null);throw new RuntimeException('Missing signature accepted');}catch(Illuminate\Validation\ValidationException $expected){$result['signature_required']=true;}
 $image=imagecreatetruecolor(600,120);$white=imagecolorallocate($image,255,255,255);imagefill($image,0,0,$white);$ink=imagecolorallocate($image,30,50,70);imagestring($image,5,25,48,'DEMONSTRACAO - NAO E UMA ASSINATURA REAL',$ink);ob_start();imagepng($image);$signature=ob_get_clean();imagedestroy($image);
 $sig='test-delivery-'.$stamp.'.png';$pdf='test-delivery-'.$stamp.'.pdf';
 Storage::put('private_uploads/signatures/'.$sig,$signature);$written[]='private_uploads/signatures/'.$sig;
 $bytes=InspDeliveryReceipt::render($delivery,['preview'=>true,'signature'=>base64_encode($signature),'check_out_date'=>'03/11/2026','accepted_date'=>'DEMONSTRAÇÃO']);if(substr($bytes,0,5)!=='%PDF-')throw new RuntimeException('Receipt invalid');Storage::put('private_uploads/eula-pdfs/'.$pdf,$bytes);$written[]='private_uploads/eula-pdfs/'.$pdf;
 $second=Asset::findOrFail($delivery['items'][1]['id']);$second->assigned_to=$operator->id;$second->save();
 try{$first->accept($sig,null,$pdf);throw new RuntimeException('Changed assignment accepted');}catch(Illuminate\Validation\ValidationException $expected){$result['assignment_change_blocked']=true;}
 $second->assigned_to=$person->id;$second->save();
 if(!$first->accept($sig,null,$pdf,'DEMONSTRAÇÃO'))throw new RuntimeException('Group acceptance failed');
 $rows=CheckoutAcceptance::whereIn('id',$delivery['acceptance_ids'])->get();
 if(!$rows->every(fn($r)=>$r->accepted_at!==null&&$r->signature_filename===$sig&&$r->stored_eula_file===$pdf))throw new RuntimeException('Group did not share signature and PDF');
 if($first->accept($sig,null,$pdf))throw new RuntimeException('Duplicate acceptance succeeded');
 $result+=['one_signature_and_pdf'=>true,'all_members_accepted'=>true,'duplicate_acceptance_blocked'=>true];
 Auth::setUser(User::findOrFail(76));
 try{InspDelivery::authorize($delivery);throw new RuntimeException('Read-only account accessed signing');}catch(Illuminate\Auth\Access\AuthorizationException $expected){$result['read_only_account_denied']=true;}
 Auth::setUser($operator);
}finally{
 DB::rollBack();
 if($delivery){$written[]='private_uploads/insp-deliveries/delivery-'.$delivery['id'].'.json';foreach($delivery['acceptance_ids'] as $id)$written[]='private_uploads/insp-deliveries/acceptance-'.$id.'.json';}
 foreach($written as $path)Storage::delete($path);
}
if(hash('sha256',Asset::withoutGlobalScopes()->orderBy('id')->get()->toJson())!==$before)throw new RuntimeException('Real inventory changed during test');
$result['real_inventory_unchanged']=true;echo json_encode($result,JSON_UNESCAPED_SLASHES);
'''
r=subprocess.run(['ssh','-o','BatchMode=yes','-o','ConnectTimeout=5','-o','StrictHostKeyChecking=yes','-o','HostKeyAlias=10.72.48.198','inspadmin@10.72.48.223','docker exec --user docker -i snipeit-app-1 php'],input=php,text=True,capture_output=True)
print(r.stdout);print(r.stderr);raise SystemExit(r.returncode)
