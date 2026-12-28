"""Register 24 labelled cables and chargers, linked natively to their tablets; signature stays pending."""
import argparse,json,subprocess
from pathlib import Path
parser=argparse.ArgumentParser();parser.add_argument('--apply',action='store_true');args=parser.parse_args()
php=r'''<?php
chdir('/var/www/html');require 'vendor/autoload.php';$app=require 'bootstrap/app.php';$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
set_exception_handler(function($e){fwrite(STDERR,get_class($e).': '.$e->getMessage().' line '.$e->getLine().PHP_EOL);exit(1);});
use App\Models\{Asset,Accessory,AccessoryCheckout,Category,CheckoutAcceptance,User};use App\Support\InspDelivery;use Illuminate\Support\Facades\{Auth,DB,Event,Gate,Storage};
$apply=__APPLY__;$operator=User::findOrFail(1);$recipient=User::findOrFail(75);Auth::setUser($operator);app()->setLocale('pt-PT');if(!$apply)Event::fake();
$id='77dd57e1-b069-45b0-9f34-87e6dc98fcd3';$path='private_uploads/insp-deliveries/delivery-'.$id.'.json';$original=Storage::get($path);$d=InspDelivery::load($id);InspDelivery::authorize($d);
if(InspDelivery::state($d)!=='pending')throw new RuntimeException('Delivery is no longer pending; signed records must remain unchanged');
if(count($d['items'])===24 && count($d['accessory_kits']??[])===24){InspDelivery::validateCurrent($d);echo json_encode(['existing'=>true,'count'=>24,'cables'=>24,'chargers'=>24,'status'=>'pending']);exit;}
if(count($d['items'])!==23 || !empty($d['accessory_kits']))throw new RuntimeException('Unexpected delivery version');
$backup=null;$indexPath=null;$manifestWritten=false;DB::beginTransaction();
try{
 $ids=array_column($d['items'],'id');$tablet=Asset::where('asset_tag','TAB-INSP-25')->firstOrFail();$ids[]=$tablet->id;
 Asset::whereIn('id',$ids)->orderBy('id')->lockForUpdate()->get();CheckoutAcceptance::whereIn('id',$d['acceptance_ids'])->orderBy('id')->lockForUpdate()->get();
 if(Storage::get($path)!==$original || InspDelivery::state($d)!=='pending')throw new RuntimeException('Delivery changed concurrently');InspDelivery::validateCurrent($d);
 $beforeOther=hash('sha256',Asset::withoutGlobalScopes()->whereNotIn('id',$ids)->orderBy('id')->get()->toJson());
 Gate::authorize('checkout',$tablet);if((int)$tablet->model_id!==24||!$tablet->availableForCheckout()||!$tablet->canCheckoutTo($recipient))throw new RuntimeException('Tablet 25 unavailable');
 if($apply){$backup='private_uploads/insp-delivery-backups/kit-tablets-sarah-'.gmdate('Ymd-His').'-'.bin2hex(random_bytes(4)).'.json';if(!Storage::put($backup,json_encode(['manifest'=>json_decode($original,true),'tablet25'=>$tablet->getAttributes(),'accessories'=>Accessory::all()->map(fn($a)=>$a->getAttributes())->all()],JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR)))throw new RuntimeException('Backup failed');chmod(Storage::path($backup),0600);}
 $previous=(int)CheckoutAcceptance::where('checkoutable_type',Asset::class)->where('checkoutable_id',$tablet->id)->max('id');$tablet->status_id=8;
 if(!$tablet->checkOut($recipient,$operator,now()->format('Y-m-d H:i:s'),null,'Complemento da entrega '.$d['reference'].' — aceitação presencial pendente.',$tablet->name,null,true))throw new RuntimeException('Tablet checkout failed');
 $acceptance=CheckoutAcceptance::where('checkoutable_type',Asset::class)->where('checkoutable_id',$tablet->id)->where('assigned_to_id',75)->where('id','>',$previous)->pending()->latest('id')->first()??App\Actions\Acceptances\CreateCheckoutAcceptanceAction::run($tablet,$recipient);
 $d['items'][]=['id'=>(int)$tablet->id,'tag'=>$tablet->asset_tag,'model_id'=>(int)$tablet->model_id,'model'=>$tablet->model->name,'serial'=>$tablet->serial,'imei'=>(string)$tablet->getRawOriginal('_snipeit_imei_12')];$d['acceptance_ids'][]=(int)$acceptance->id;
 $category=Category::where('category_type','accessory')->where('name','Acessórios de tablets')->first();
 if(!$category){$category=new Category();$category->name='Acessórios de tablets';$category->category_type='accessory';$category->require_acceptance=0;$category->use_default_eula=0;$category->checkin_email=0;$category->created_by=$operator->id;if(!$category->save())throw new RuntimeException('Category validation: '.$category->getErrors());}
 $d['accessory_kits']=[];
 foreach($d['items'] as $item){
  $asset=Asset::findOrFail($item['id']);$kit=['asset_id'=>$asset->id];
  foreach(['cable'=>'Cabo','charger'=>'Carregador'] as $kind=>$label){
   $name=$label.' de tablet · '.$item['tag'];if(Accessory::where('name',$name)->exists())throw new RuntimeException('Existing accessory needs review: '.$name);
   $accessory=new Accessory();$accessory->name=$name;$accessory->model_number=$item['tag'];$accessory->category_id=$category->id;$accessory->company_id=$asset->company_id;$accessory->qty=1;$accessory->requestable=0;$accessory->created_by=$operator->id;
   $note='Etiqueta '.$item['tag'].'; acessório do tablet '.$item['tag'].'. Entrega '.$d['reference'].' a Sarah Mendes; aceitação pendente no comprovativo conjunto.';$accessory->notes=$note;
   Gate::authorize('create',Accessory::class);if(!$accessory->save())throw new RuntimeException('Accessory validation: '.$accessory->getErrors());$accessory->logCreate($note);Gate::authorize('checkout',$accessory);
   if(!$accessory->canCheckoutTo($asset)||$accessory->numRemaining()!==1)throw new RuntimeException('Accessory unavailable for its tablet');
   $checkout=new AccessoryCheckout(['accessory_id'=>$accessory->id,'assigned_to'=>$asset->id,'assigned_type'=>Asset::class,'note'=>$note]);$checkout->created_by=$operator->id;if(!$checkout->save())throw new RuntimeException('Accessory checkout failed');
   event(new App\Events\CheckoutableCheckedOut($accessory,$asset,$operator,$note,[],1,true));
   $kit[$kind.'_id']=(int)$accessory->id;$kit[$kind.'_checkout_id']=(int)$checkout->id;$kit[$kind.'_label']=$item['tag'];
  }
  $d['accessory_kits'][$item['tag']]=$kit;
 }
 $d['updated_at']=now()->toIso8601String();InspDelivery::validateCurrent($d);
 if(InspDelivery::state($d)!=='pending'||count($d['items'])!==24||count($d['accessory_kits'])!==24)throw new RuntimeException('Delivery counts or state invalid');
 if(hash('sha256',Asset::withoutGlobalScopes()->whereNotIn('id',$ids)->orderBy('id')->get()->toJson())!==$beforeOther)throw new RuntimeException('Other assets changed');
 if(!$apply){
  $firstKit=reset($d['accessory_kits']);$c=AccessoryCheckout::findOrFail($firstKit['cable_checkout_id']);$c->assigned_to=1;$c->save();$blocked=false;try{InspDelivery::validateCurrent($d);}catch(Illuminate\Validation\ValidationException $expected){$blocked=true;}if(!$blocked)throw new RuntimeException('Changed accessory assignment not blocked');
  DB::rollBack();echo json_encode(['dry_run'=>true,'tablets'=>24,'cables'=>24,'chargers'=>24,'accessory_assignment_change_blocked'=>true,'database_changes_rolled_back'=>true]);exit;
 }
 $indexPath='private_uploads/insp-deliveries/acceptance-'.$acceptance->id.'.json';if(Storage::exists($indexPath))throw new RuntimeException('Acceptance index already exists');
 if(!Storage::put($indexPath,json_encode(['delivery_id'=>$id],JSON_THROW_ON_ERROR)))throw new RuntimeException('Index write failed');
 $manifestWritten=true;if(!Storage::put($path,json_encode($d,JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR)))throw new RuntimeException('Manifest write failed');
 DB::commit();
}catch(Throwable $e){DB::rollBack();if($manifestWritten)Storage::put($path,$original);if($indexPath)Storage::delete($indexPath);throw $e;}
echo json_encode(['delivery_id'=>$id,'reference'=>$d['reference'],'count'=>24,'cables'=>24,'chargers'=>24,'category_id'=>$category->id,'accessory_ids'=>array_merge(array_column($d['accessory_kits'],'cable_id'),array_column($d['accessory_kits'],'charger_id')),'status'=>'pending','backup'=>$backup,'tags'=>array_column($d['items'],'tag')],JSON_PRETTY_PRINT|JSON_UNESCAPED_SLASHES);
'''.replace('__APPLY__','true' if args.apply else 'false')
r=subprocess.run(['ssh','-o','BatchMode=yes','-o','ConnectTimeout=5','-o','StrictHostKeyChecking=yes','-o','HostKeyAlias=10.72.48.198','inspadmin@10.72.48.223','docker exec --user docker -i snipeit-app-1 php'],input=php,text=True,capture_output=True)
if r.returncode:print(r.stdout[:2000]);print(r.stderr);raise SystemExit(r.returncode)
data=json.loads(r.stdout)
if args.apply and not data.get('existing'):
 p=Path('assets/snipeit-insp/entregas/entrega-sarah.json');current=json.loads(p.read_text());current.update(data);p.write_text(json.dumps(current,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(data,ensure_ascii=False,indent=2))
