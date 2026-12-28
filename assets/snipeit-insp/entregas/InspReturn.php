<?php
namespace App\Support;

use App\Models\{Accessory,AccessoryCheckout,Actionlog,Asset,CheckoutAcceptance,Company,Component,ComponentAssignment,Consumable,ConsumableAssignment,License,LicenseSeat,Statuslabel,User};
use Illuminate\Http\Request;
use Illuminate\Support\Facades\{Auth,DB,Gate,Storage,Validator};
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/** Signed returns use native checkin controllers, retaining a separate immutable receipt. */
final class InspReturn
{
    private static bool $applying=false;
    public static function isApplying(): bool{return self::$applying;}
    public const TYPES=['asset'=>'Equipamento','accessory'=>'Acessório','component'=>'Componente','license'=>'Licença','consumable'=>'Consumível não utilizado'];
    public const CONDITIONS=['good'=>'Bom estado','damaged'=>'Com defeito / fora do stock disponível','repair'=>'Para reparação / fora do stock disponível','unused'=>'Não utilizado, apto para reposição'];
    private const ROWS=['asset'=>Asset::class,'accessory'=>AccessoryCheckout::class,'component'=>ComponentAssignment::class,'license'=>LicenseSeat::class,'consumable'=>ConsumableAssignment::class];

    public static function canAccess(): bool
    {
        if(!Auth::user())return false;
        foreach([Asset::class,Accessory::class,Component::class,License::class,Consumable::class] as $model)if(Gate::allows('checkin',$model))return true;
        return false;
    }
    public static function authorize(): void {abort_unless(self::canAccess(),403);}
    public static function responsible($target): string
    {
        $seen=[];
        while($target instanceof Asset){if(isset($seen[$target->id]))return 'Alocação circular — requer revisão';$seen[$target->id]=true;$next=$target->assignedTo;if(!$next)return $target->asset_tag.' (em inventário)';$target=$next;}
        return $target instanceof User?$target->display_name:($target?->name??'Destino indisponível');
    }
    private static function fail(string $message): never {throw ValidationException::withMessages(['items'=>$message]);}
    public static function row(string $type,int $id,bool $lock=false): array
    {
        abort_unless(isset(self::ROWS[$type]),404);$class=self::ROWS[$type];$query=$class::query();if($lock)$query->lockForUpdate();$assignment=$query->find($id);if(!$assignment)self::fail('Uma alocação já foi devolvida ou deixou de existir. Atualize a lista.');
        $qty=1;$tag='';$asset=null;
        switch($type){
            case 'asset':$item=$assignment;$asset=$item;$target=$item->assignedTo;$tag=$item->asset_tag;break;
            case 'accessory':$item=$assignment->accessory;$target=$assignment->assignedTo;$tag=$item?->model_number??'';if($target instanceof Asset)$asset=$target;break;
            case 'component':$item=$assignment->component;$asset=Asset::find($assignment->asset_id);$target=$asset;$qty=(int)$assignment->assigned_qty;break;
            case 'license':$item=$assignment->license;$asset=$assignment->asset_id?Asset::find($assignment->asset_id):null;$target=$assignment->assigned_to?User::find($assignment->assigned_to):$asset;$tag='Posto '.$assignment->id;break;
            case 'consumable':$item=$assignment->consumable;$target=$assignment->user;break;
        }
        if(!$item||!$target||$qty<1||($type==='asset'&&!$item->assigned_to))self::fail('Artigo sem alocação válida. Atualize a lista.');
        Gate::authorize('checkin',$item);abort_unless(Company::isCurrentUserHasAccess($item),403);
        if($asset)abort_unless(Company::isCurrentUserHasAccess($asset),403);
        if($type==='consumable')Gate::authorize('update',$item);
        $raw=$assignment->getAttributes();ksort($raw);
        $fingerprint=['type'=>$type,'assignment'=>$raw,'item_updated'=>$item->updated_at?->toIso8601String(),'item_qty'=>$item->qty,'asset'=>$asset?[$asset->id,$asset->assigned_to,$asset->assigned_type,$asset->checkout_counter,$asset->last_checkout]:null];
        $key=$type.'-'.$id;
        $deliveryId=null;
        if($asset&&$asset->assigned_type===User::class&&$asset->last_checkout){$acceptance=CheckoutAcceptance::where('checkoutable_type',Asset::class)->where('checkoutable_id',$asset->id)->where('assigned_to_id',$asset->assigned_to)->where('created_at','>=',\Carbon\Carbon::parse($asset->last_checkout)->subSecond())->latest('id')->first();if($acceptance)$deliveryId=InspDelivery::forAcceptance($acceptance)['id']??null;}
        if(!$deliveryId&&$type==='accessory')foreach(Storage::files('private_uploads/insp-deliveries') as $path){if(!preg_match('/delivery-([a-f0-9-]{36})\.json$/',$path,$match))continue;$d=InspDelivery::load($match[1]);foreach($d['accessory_kits']??[] as $kit)foreach(['cable','charger'] as $kind)if((int)$kit[$kind.'_checkout_id']===$id&&(int)$kit[$kind.'_id']===(int)$item->id)$deliveryId=$d['id'];foreach($d['accessory_items']??[] as $extra)if((int)$extra['checkout_id']===$id&&(int)$extra['id']===(int)$item->id)$deliveryId=$d['id'];}
        return ['key'=>$key,'type'=>$type,'id'=>$id,'item_id'=>(int)$item->id,'name'=>$type==='asset'?($item->name?:$tag):$item->name,'tag'=>$tag,'qty'=>$qty,'target'=>$target instanceof Asset?$target->asset_tag:self::responsible($target),'responsible'=>self::responsible($target),'asset_id'=>$asset?->id,'delivery_id'=>$deliveryId,'checkout_date'=>$assignment->created_at?->format('d/m/Y'),'token'=>hash_hmac('sha256',json_encode($fingerprint,JSON_THROW_ON_ERROR),config('app.key'))];
    }
    public static function outstanding(): array
    {
        self::authorize();$rows=[];
        foreach(self::ROWS as $type=>$class){
            $query=$class::query();
            if($type==='asset')$query->whereNotNull('assigned_to');
            if($type==='license')$query->where(fn($q)=>$q->whereNotNull('assigned_to')->orWhereNotNull('asset_id'));
            if($type==='component')$query->where('assigned_qty','>',0);
            foreach($query->orderBy('id')->cursor() as $record){try{$rows[]=self::row($type,(int)$record->id);}catch(\Illuminate\Auth\Access\AuthorizationException|ValidationException $e){} }
        }
        return $rows;
    }
    public static function receipt(string $id): array
    {
        self::authorize();abort_unless(Str::isUuid($id),404);$record=DB::table('insp_return_receipts')->where('id',$id)->first();abort_unless($record,404);$data=json_decode($record->payload,true,512,JSON_THROW_ON_ERROR);
        foreach($data['items'] as $line){$model=match($line['type']){'asset'=>Asset::class,'accessory'=>Accessory::class,'component'=>Component::class,'license'=>License::class,'consumable'=>Consumable::class};$item=$model::withTrashed()->findOrFail($line['item_id']);Gate::authorize('checkin',$item);abort_unless(Company::isCurrentUserHasAccess($item),403);}
        return $data;
    }
    public static function history(): array
    {
        self::authorize();$result=[];
        foreach(DB::table('insp_return_receipts')->orderByDesc('created_at')->cursor() as $record){try{$result[]=self::receipt($record->id);}catch(\Illuminate\Auth\Access\AuthorizationException|\Symfony\Component\HttpKernel\Exception\HttpException $e){}}
        return $result;
    }
    public static function deliveryState(array $delivery): ?string
    {
        if(!\Illuminate\Support\Facades\Schema::hasTable('insp_return_receipts'))return null;$expected=[];
        foreach($delivery['items'] as $item)$expected[]='asset-'.$item['id'];foreach($delivery['accessory_kits']??[] as $kit)foreach(['cable','charger'] as $kind)$expected[]='accessory-'.$kit[$kind.'_checkout_id'];
        foreach($delivery['accessory_items']??[] as $item)$expected[]='accessory-'.$item['checkout_id'];
        $returned=[];foreach(DB::table('insp_return_receipts')->cursor() as $record){$data=json_decode($record->payload,true,512,JSON_THROW_ON_ERROR);foreach($data['items']??[] as $line)if(($line['delivery_id']??null)===$delivery['id'])$returned[]=$line['key'];}
        $count=count(array_intersect($expected,array_unique($returned)));return $count===0?null:($count===count($expected)?'returned':'partially_returned');
    }
    public static function signature(string $input): string
    {
        if(!str_starts_with($input,'data:image/png;base64,')||strlen($input)>1000000)self::fail('É obrigatória uma assinatura PNG válida.');
        $bytes=base64_decode(substr($input,22),true);$info=$bytes?@getimagesizefromstring($bytes):false;
        if(!$info||$info[2]!==IMAGETYPE_PNG||$info[0]<50||$info[1]<20||$info[0]>2048||$info[1]>1024||$info[0]*$info[1]>1500000)self::fail('A imagem da assinatura é inválida ou demasiado grande.');
        $source=@imagecreatefromstring($bytes);if(!$source)self::fail('Não foi possível ler a assinatura.');$image=imagecreatetruecolor($info[0],$info[1]);$white=imagecolorallocate($image,255,255,255);imagefill($image,0,0,$white);imagecopy($image,$source,0,0,0,0,$info[0],$info[1]);imagedestroy($source);
        $ink=0;for($y=0;$y<$info[1];$y++)for($x=0;$x<$info[0];$x++){ $rgb=imagecolorat($image,$x,$y);if((($rgb>>16)&255)<220&&(($rgb>>8)&255)<220&&($rgb&255)<220)$ink++;}
        if($ink<25){imagedestroy($image);self::fail('O campo de assinatura está vazio.');}
        ob_start();imagepng($image);$normalized=ob_get_clean();imagedestroy($image);return $normalized;
    }
    private static function invoke(string $type,int $id,array $input,bool $bulk=false): void
    {
        $oldRequest=app('request');$session=session()->driver();$sessionBefore=$session->all();$request=$type==='asset'?\App\Http\Requests\AssetCheckinRequest::create('/','POST',$input):Request::create('/','POST',$input);$request->setLaravelSession($session);$request->setUserResolver(fn()=>Auth::user());app()->instance('request',$request);
        $wasApplying=self::$applying;self::$applying=true;
        try{
            if($type==='asset'){$request->setContainer(app());$request->setRedirector(app('redirect'));$request->validateResolved();if($bulk){$request->merge(['selected_assets'=>[$id]]);(new \App\Http\Controllers\Assets\BulkAssetsController())->storeCheckin($request);}else{(new \App\Http\Controllers\Assets\AssetCheckinController())->store($request,$id);}}
            if($type==='accessory')(new \App\Http\Controllers\Accessories\AccessoryCheckinController())->store($request,$id);
            if($type==='component')(new \App\Http\Controllers\Components\ComponentCheckinController())->store($request,$id);
            if($type==='license')(new \App\Http\Controllers\Licenses\LicenseCheckinController())->store($request,$id);
        }finally{self::$applying=$wasApplying;$session->flush();$session->replace($sessionBefore);app()->instance('request',$oldRequest);}
    }
    public static function submit(array $input,array $nativeOptions=[]): array
    {
        self::authorize();
        Validator::make($input,['operation_id'=>'required|uuid','signer_name'=>'required|string|max:160','note'=>'nullable|string|max:1000','signature_output'=>'required|string|max:1000000','confirmed'=>'accepted','selected'=>'required|array|min:1|max:250','selected.*'=>'required|array','selected.*.key'=>'required|string|distinct','selected.*.token'=>'required|string|size:64','selected.*.qty'=>'required|integer|min:1|max:100000','selected.*.condition'=>'required|in:good,damaged,repair,unused','selected.*.status_id'=>'nullable|integer'])->validate();
        $id=$input['operation_id'];if(DB::table('insp_return_receipts')->where('id',$id)->exists())return self::receipt($id);
        $signature=self::signature($input['signature_output']);$written=[];
        try{return DB::transaction(function()use($input,$id,$signature,$nativeOptions,&$written){
            DB::table('insp_return_receipts')->insert(['id'=>$id,'created_by'=>Auth::id(),'created_at'=>now(),'payload'=>'{}']);
            $selected=$input['selected'];usort($selected,fn($a,$b)=>strcmp($a['key'],$b['key']));$assetIds=[];
            foreach($selected as $selection){if(!preg_match('/^(asset|accessory|component|license|consumable)-([1-9][0-9]*)$/',$selection['key'],$m))self::fail('Artigo inválido.');$r=self::row($m[1],(int)$m[2]);if($r['asset_id'])$assetIds[]=$r['asset_id'];}
            Asset::whereIn('id',array_unique($assetIds))->orderBy('id')->lockForUpdate()->get();
            $lines=[];
            foreach($selected as $selection){preg_match('/^([a-z]+)-([0-9]+)$/',$selection['key'],$m);$row=self::row($m[1],(int)$m[2],true);
                if(!hash_equals($row['token'],$selection['token']))self::fail('Uma alocação mudou desde que abriu a página. Atualize a lista antes de confirmar.');
                $model=match($row['type']){'asset'=>Asset::class,'accessory'=>Accessory::class,'component'=>Component::class,'license'=>License::class,'consumable'=>Consumable::class};$item=$model::whereKey($row['item_id'])->lockForUpdate()->firstOrFail();
                $qty=(int)$selection['qty'];if($qty>$row['qty'])self::fail('Quantidade superior à que está alocada.');if($row['type']!=='component'&&$qty!==1)self::fail('Cada linha representa uma unidade.');
                $condition=$selection['condition'];if($row['type']==='consumable'&&$condition!=='unused')self::fail('Só podem regressar ao stock consumíveis não utilizados e em condições de uso.');
                if(in_array($condition,['damaged','repair'])&&$row['type']!=='license')Gate::authorize('update',$item);
                if($row['type']==='asset'){$status=Statuslabel::find($selection['status_id']??null);if(!$status)self::fail('Escolha o estado final de cada equipamento.');if(in_array($condition,['damaged','repair'])&&$status->deployable)self::fail('Um equipamento avariado deve ficar num estado não implementável.');if($condition==='good'&&!$status->deployable)self::fail('Escolha um estado disponível para o equipamento em bom estado.');}
                $row['returned_qty']=$qty;$row['condition']=$condition;$row['status_id']=$row['type']==='asset'?(int)$selection['status_id']:null;$row['status_name']=$row['type']==='asset'?$status->name:null;unset($row['token']);$lines[]=$row;
            }
            $data=['id'=>$id,'reference'=>'INSP-DEV-'.now()->format('Ymd').'-'.strtoupper(substr(str_replace('-','',$id),0,8)),'created_at'=>now()->toIso8601String(),'operator_id'=>(int)Auth::id(),'operator_name'=>Auth::user()->display_name,'signer_name'=>$input['signer_name'],'note'=>$input['note']??'','items'=>$lines,'outstanding_transfers'=>[],'signature_path'=>'private_uploads/insp-returns/'.$id.'.png','pdf_path'=>'private_uploads/insp-returns/'.$id.'.pdf'];
            $returnedAt=now();if(in_array($nativeOptions['kind']??null,['asset','accessory'],true)&&!empty($nativeOptions['request']['checkin_at'])){$returnedAt=\Carbon\Carbon::parse($nativeOptions['request']['checkin_at']);if(($nativeOptions['kind']??null)==='accessory'&&preg_match('/^\d{4}-\d{2}-\d{2}$/',$nativeOptions['request']['checkin_at']))$returnedAt->setTimeFrom(now());}$data['returned_at']=$returnedAt->toIso8601String();
            $keys=array_column($lines,'key');
            // Items not physically returned remain in the original custodian's possession.
            foreach($lines as $line)if($line['type']==='asset'){
                $asset=Asset::findOrFail($line['id']);$target=$asset->assignedTo;
                foreach(AccessoryCheckout::where('assigned_type',Asset::class)->where('assigned_to',$asset->id)->lockForUpdate()->get() as $checkout){
                    if(in_array('accessory-'.$checkout->id,$keys,true))continue;$accessory=$checkout->accessory;Gate::authorize('checkin',$accessory);if(!$target||!$accessory->canCheckoutTo($target))self::fail('Reveja a custódia dos acessórios que não foram devolvidos.');
                    $checkout->assigned_type=$target::class;$checkout->assigned_to=$target->id;$checkout->note='Não recebido na devolução '.$data['reference'].'; mantém-se com o destino original do equipamento.';$checkout->save();
                    $log=new Actionlog();$log->item_type=Accessory::class;$log->item_id=$accessory->id;$log->target_type=$target::class;$log->target_id=$target->id;$log->created_by=Auth::id();$log->note=$checkout->note;$log->logaction('update');$data['outstanding_transfers'][]=['name'=>$accessory->name,'responsible'=>self::responsible($target)];
                }
            }
            // Dependent rows are checked in before their parent equipment.
            usort($lines,fn($a,$b)=>(($a['type']==='asset')<=>($b['type']==='asset'))?:strcmp($a['key'],$b['key']));
            foreach($lines as $line){
                $note=$data['reference'].' · '.self::CONDITIONS[$line['condition']].' · Recebido de '.$data['signer_name'].'. '.$data['note'];$type=$line['type'];$qty=$line['returned_qty'];
                if($type==='consumable'){
                    $assignment=ConsumableAssignment::findOrFail($line['id']);$item=$assignment->consumable;$target=$assignment->user;if(!$assignment->delete())throw new \RuntimeException('Consumable return failed');$item->logCheckin($target,$note);
                    $pending=CheckoutAcceptance::where('checkoutable_type',Consumable::class)->where('checkoutable_id',$item->id)->where('assigned_to_id',$target->id)->pending()->latest('id')->first();if($pending){if(($pending->qty??1)<=1)$pending->delete();else{$pending->qty--; $pending->save();}}
                }else{
                    $asset=$type==='asset'?Asset::findOrFail($line['id']):null;
                    $params=$nativeOptions['request']??[];$params=array_replace($params,['note'=>$note,'notes'=>$note,'checkin_qty'=>$qty,'redirect_option'=>'index']);if($asset){$params['status_id']=$line['status_id'];if(!array_key_exists('name',$params))$params['name']=$asset->name;if(!array_key_exists('requestable',$params))$params['requestable']=$asset->requestable?1:0;}
                    self::invoke($type,$line['id'],$params,(bool)($nativeOptions['bulk']??false));
                    if($type==='asset'&&Asset::findOrFail($line['id'])->assigned_to!==null)throw new \RuntimeException('Equipment checkin failed');
                    if($type==='accessory'&&AccessoryCheckout::find($line['id']))throw new \RuntimeException('Accessory checkin failed');
                    if($type==='component'){$remaining=ComponentAssignment::find($line['id']);if((int)($remaining?->assigned_qty??0)!==$line['qty']-$qty)throw new \RuntimeException('Component checkin failed');}
                    if($type==='license'){$seat=LicenseSeat::findOrFail($line['id']);if($seat->assigned_to!==null||$seat->asset_id!==null)throw new \RuntimeException('License checkin failed');}
                    if(in_array($line['condition'],['damaged','repair'])&&in_array($type,['accessory','component'])){
                        $class=$type==='accessory'?Accessory::class:Component::class;$item=$class::findOrFail($line['item_id']);$item->adjustQuantity(-$qty,$note.' Unidade(s) segregada(s), fora do stock disponível. Reposição após reparação por ajuste de quantidade.');
                    }
                }
            }
            $pdf=InspReturnReceipt::render($data,$signature);
            foreach([$data['signature_path']=>$signature,$data['pdf_path']=>$pdf] as $path=>$bytes){if(Storage::exists($path))throw new \RuntimeException('Receipt file already exists');$written[]=$path;if(!Storage::put($path,$bytes))throw new \RuntimeException('Receipt write failed');}
            DB::table('insp_return_receipts')->where('id',$id)->update(['payload'=>json_encode($data,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR)]);
            return $data;
        });}catch(\Throwable $e){foreach($written as $path)Storage::delete($path);if($e instanceof \Illuminate\Database\QueryException&&DB::table('insp_return_receipts')->where('id',$id)->exists())return self::receipt($id);throw $e;}
    }
}
