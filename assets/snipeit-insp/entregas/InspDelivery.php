<?php
namespace App\Support;

use App\Actions\Acceptances\CreateCheckoutAcceptanceAction;
use App\Models\{Asset,CheckoutAcceptance,Company,Setting,User};
use Illuminate\Support\Facades\{Auth,DB,Gate,Storage};
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/** A delivery groups native acceptance records; it never substitutes their audit trail. */
final class InspDelivery
{
    private static bool $applying = false;
    public static function isApplying(): bool { return self::$applying; }
    private static function path(string $id): string
    {
        abort_unless(Str::isUuid($id), 404);
        return 'private_uploads/insp-deliveries/delivery-'.$id.'.json';
    }
    public static function load(string $id): array
    {
        $path=self::path($id);abort_unless(Storage::exists($path),404);
        $data=json_decode(Storage::get($path),true,512,JSON_THROW_ON_ERROR);
        if(($data['id']??null)!==$id || empty($data['acceptance_ids']) || count($data['items']??[])!==count($data['acceptance_ids']))throw new \RuntimeException('Invalid delivery manifest');
        return $data;
    }
    public static function forAcceptance(CheckoutAcceptance $acceptance): ?array
    {
        $path='private_uploads/insp-deliveries/acceptance-'.(int)$acceptance->id.'.json';
        if(!Storage::exists($path))return null;
        $index=json_decode(Storage::get($path),true,512,JSON_THROW_ON_ERROR);
        $delivery=self::load($index['delivery_id']);
        if(!in_array((int)$acceptance->id,$delivery['acceptance_ids'],true))throw new \RuntimeException('Acceptance outside delivery');
        return $delivery;
    }
    public static function all(): array
    {
        $deliveries=[];
        foreach(Storage::files('private_uploads/insp-deliveries') as $path){
            if(!preg_match('/delivery-([a-f0-9-]{36})\.json$/',$path,$match))continue;
            $delivery=self::load($match[1]);
            try{self::authorize($delivery);$deliveries[]=$delivery;}catch(\Illuminate\Auth\Access\AuthorizationException $e){}
        }
        return array_reverse($deliveries);
    }
    public static function authorize(array $delivery): void
    {
        $user=Auth::user();abort_unless($user instanceof User,403);
        foreach($delivery['items'] as $item){
            $asset=Asset::findOrFail($item['id']);
            if(!Company::isCurrentUserHasAccess($asset))throw new \Illuminate\Auth\Access\AuthorizationException();
            if((int)$user->id!==(int)$delivery['recipient_id'])Gate::authorize('checkout',$asset);
        }
    }
    public static function state(array $delivery): string
    {
        if(class_exists(InspReturn::class)&&($returned=InspReturn::deliveryState($delivery)))return $returned;
        $rows=CheckoutAcceptance::whereIn('id',$delivery['acceptance_ids'])->get();
        if($rows->count()!==count($delivery['acceptance_ids']))return 'inconsistent';
        if($rows->every(fn($r)=>$r->isPending()))return 'pending';
        if($rows->every(fn($r)=>$r->accepted_at!==null))return 'accepted';
        if($rows->every(fn($r)=>$r->declined_at!==null))return 'declined';
        return 'inconsistent';
    }
    public static function validateCurrent(array $delivery): void
    {
        foreach($delivery['items'] as $item){
            $asset=Asset::findOrFail($item['id']);
            if((int)$asset->assigned_to!==(int)$delivery['recipient_id'] || $asset->assigned_type!==User::class || $asset->asset_tag!==$item['tag'] || (int)$asset->model_id!==(int)$item['model_id'] || (string)$asset->getRawOriginal('_snipeit_imei_12')!==(string)$item['imei'] || (isset($delivery['item_label'])&&(string)$asset->serial!==(string)$item['serial'])){
                throw ValidationException::withMessages(['delivery'=>'A alocação ou a identificação de um tablet mudou. Reveja a entrega antes de assinar.']);
            }
        }
        foreach($delivery['accessory_kits']??[] as $tag=>$kit){
            foreach(['cable','charger'] as $kind){
                $accessory=\App\Models\Accessory::findOrFail($kit[$kind.'_id']);
                $checkout=\App\Models\AccessoryCheckout::find($kit[$kind.'_checkout_id']);
                if($kit[$kind.'_label']!==$tag || $accessory->model_number!==$tag || (int)$accessory->qty!==1 || !$checkout || (int)$checkout->accessory_id!==(int)$accessory->id || $checkout->assigned_type!==Asset::class || (int)$checkout->assigned_to!==(int)$kit['asset_id']){
                    throw ValidationException::withMessages(['delivery'=>'A ligação de um cabo ou carregador ao tablet mudou. Reveja a entrega antes de assinar.']);
                }
            }
        }
        foreach($delivery['accessory_items']??[] as $item){$checkout=\App\Models\AccessoryCheckout::find($item['checkout_id']);if(!$checkout||(int)$checkout->accessory_id!==(int)$item['id']||$checkout->assigned_type!==Asset::class||(int)$checkout->assigned_to!==(int)$item['asset_id'])throw ValidationException::withMessages(['delivery'=>'A ligação de um acessório mudou. Reveja o comprovativo antes de assinar.']);}
    }
    public static function terms(array $delivery): array{return array_values(array_unique(array_filter(array_column($delivery['items'],'eula'))));}
    public static function finish(CheckoutAcceptance $source,string $decision,string $signature,?string $eula=null,?string $pdf=null,?string $note=null): bool
    {
        $delivery=self::forAcceptance($source);if(!$delivery)throw new \RuntimeException('Delivery not found');
        self::authorize($delivery);
        if($signature==='' || basename($signature)!==$signature || !Storage::exists('private_uploads/signatures/'.$signature))throw ValidationException::withMessages(['signature_output'=>'A assinatura da destinatária é obrigatória.']);
        if($decision==='accepted' && (!$pdf || basename($pdf)!==$pdf || !Storage::exists('private_uploads/eula-pdfs/'.$pdf)))throw new \RuntimeException('Signed receipt file missing');
        return DB::transaction(function()use($source,$delivery,$decision,$signature,$eula,$pdf,$note){
            Asset::whereIn('id',array_column($delivery['items'],'id'))->orderBy('id')->lockForUpdate()->get();
            $accessoryIds=[];foreach($delivery['accessory_kits']??[] as $kit){$accessoryIds[]=$kit['cable_id'];$accessoryIds[]=$kit['charger_id'];}
            foreach($delivery['accessory_items']??[] as $item)$accessoryIds[]=$item['id'];
            if($accessoryIds)\App\Models\Accessory::whereIn('id',$accessoryIds)->orderBy('id')->lockForUpdate()->get();
            $rows=CheckoutAcceptance::whereIn('id',$delivery['acceptance_ids'])->orderBy('id')->lockForUpdate()->get();
            if($rows->count()!==count($delivery['acceptance_ids']) || !$rows->every(fn($r)=>$r->isPending()))return false;
            self::validateCurrent($delivery);
            foreach($rows as $row)if((int)$row->assigned_to_id!==(int)$delivery['recipient_id'] || $row->checkoutable_type!==Asset::class || !in_array((int)$row->checkoutable_id,array_column($delivery['items'],'id'),true))throw new \RuntimeException('Delivery membership changed');
            self::$applying=true;
            try{
                foreach($rows as $row){
                    $rowEula=$eula;foreach($delivery['items'] as $item)if((int)$item['id']===(int)$row->checkoutable_id&&array_key_exists('eula',$item))$rowEula=$item['eula'];
                    $ok=$decision==='accepted'?$row->accept($signature,$rowEula,$pdf,$note):$row->decline($signature,$note);
                    if(!$ok)throw new \RuntimeException('Delivery already finalized');
                    if((int)$row->id!==(int)$source->id){
                        $event=$decision==='accepted'?new \App\Events\CheckoutAccepted($row):new \App\Events\CheckoutDeclined($row);
                        DB::afterCommit(fn()=>event($event));
                    }
                }
            }finally{self::$applying=false;}
            $source->refresh();return true;
        });
    }
    public static function render(CheckoutAcceptance $acceptance,array $data): string
    {
        $delivery=self::forAcceptance($acceptance);if(!$delivery)throw new \RuntimeException('Delivery not found');
        self::authorize($delivery);self::validateCurrent($delivery);
        if(isset($delivery['item_label']))$data['eula']=implode('<hr />',self::terms($delivery));
        return InspDeliveryReceipt::render($delivery,$data);
    }
    public static function prepare(array $tags,User $recipient,User $operator,string $reference): array
    {
        if(count($tags)!==count(array_unique($tags)) || count($tags)<2)throw new \InvalidArgumentException('Invalid list of equipment');
        if((string)Setting::getSettings()->require_accept_signature!=='1')throw new \RuntimeException('Native signature requirement must be enabled');
        foreach(self::all() as $existing)if($existing['reference']===$reference){
            if((int)$existing['recipient_id']!==(int)$recipient->id || array_column($existing['items'],'tag')!==array_values($tags))throw new \RuntimeException('Delivery reference is already in use');
            return $existing;
        }
        $written=[];
        try{return DB::transaction(function()use($tags,$recipient,$operator,$reference,&$written){
            $assets=Asset::whereIn('asset_tag',$tags)->orderBy('id')->lockForUpdate()->get()->keyBy('asset_tag');
            if($assets->count()!==count($tags))throw new \RuntimeException('Missing tablets');
            foreach($tags as $tag){$asset=$assets[$tag];Gate::authorize('checkout',$asset);if(!$asset->availableForCheckout()||!$asset->canCheckoutTo($recipient))throw new \RuntimeException('Tablet unavailable: '.$tag);}
            $id=(string)Str::uuid();$created=now();$items=[];$acceptances=[];
            foreach($tags as $tag){
                $asset=$assets[$tag];$asset->status_id=8;
                $previousAcceptanceId=(int)CheckoutAcceptance::where('checkoutable_type',Asset::class)->where('checkoutable_id',$asset->id)->max('id');
                if(!$asset->checkOut($recipient,$operator,$created->format('Y-m-d H:i:s'),null,'Entrega conjunta '.$reference.' — aceitação presencial pendente.',$asset->name,null,true))throw new \RuntimeException('Checkout failed: '.$tag);
                $acceptance=CheckoutAcceptance::where('checkoutable_type',Asset::class)->where('checkoutable_id',$asset->id)->where('assigned_to_id',$recipient->id)->where('id','>',$previousAcceptanceId)->pending()->latest('id')->first()??CreateCheckoutAcceptanceAction::run($asset,$recipient);
                $acceptances[]=(int)$acceptance->id;
                $items[]=['id'=>(int)$asset->id,'tag'=>$tag,'model_id'=>(int)$asset->model_id,'model'=>$asset->model?->name,'serial'=>$asset->serial,'imei'=>(string)$asset->getRawOriginal('_snipeit_imei_12')];
            }
            $delivery=['id'=>$id,'reference'=>$reference,'created_at'=>$created->toIso8601String(),'recipient_id'=>(int)$recipient->id,'recipient_name'=>$recipient->display_name,'operator_id'=>(int)$operator->id,'operator_name'=>$operator->display_name,'items'=>$items,'acceptance_ids'=>$acceptances];
            $path=self::path($id);if(!Storage::put($path,json_encode($delivery,JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR)))throw new \RuntimeException('Manifest write failed');$written[]=$path;
            foreach($acceptances as $acceptanceId){$path='private_uploads/insp-deliveries/acceptance-'.$acceptanceId.'.json';if(!Storage::put($path,json_encode(['delivery_id'=>$id],JSON_THROW_ON_ERROR)))throw new \RuntimeException('Delivery index write failed');$written[]=$path;}
            return $delivery;
        });}catch(\Throwable $e){foreach($written as $path)Storage::delete($path);throw $e;}
    }
}
