<?php
namespace App\Support;

use App\Models\{AccessoryCheckout,Asset,CheckoutAcceptance,Statuslabel,User};
use Illuminate\Http\Request;
use Illuminate\Support\Facades\{Auth,DB,Gate,Storage,Validator};
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/** Thin adapters for the existing checkout/checkin forms, not a second allocation engine. */
final class InspNativeWorkflow
{
    private static bool $checkoutRunning=false;
    public static function isCheckingOut(): bool{return self::$checkoutRunning;}
    public static function selection(Request $request): void
    {
        if(!$request->has('insp_assets'))return;
        $data=Validator::make($request->query(),['insp_assets'=>'required|array|min:1|max:100','insp_assets.*'=>'required|integer|min:1|distinct'])->validate();
        $ids=$data['insp_assets'];foreach(Asset::whereIn('id',$ids)->get() as $asset)Gate::authorize('checkin',$asset);
        session()->flashInput(['selected_assets'=>$ids]);
    }
    public static function rows(string $type,array $ids): array
    {
        $rows=[];$seen=[];
        foreach($ids as $id){$row=InspReturn::row($type,(int)$id);$row['primary']=true;$rows[]=$row;$seen[$row['key']]=true;}
        if($type==='asset')foreach(AccessoryCheckout::where('assigned_type',Asset::class)->whereIn('assigned_to',$ids)->orderBy('id')->get() as $checkout){
            try{$row=InspReturn::row('accessory',(int)$checkout->id);}catch(\Illuminate\Auth\Access\AuthorizationException $e){continue;}
            if(!isset($seen[$row['key']])){$row['primary']=false;$rows[]=$row;$seen[$row['key']]=true;}
        }
        return $rows;
    }
    public static function preview(Request $request)
    {
        InspReturn::authorize();$data=Validator::make($request->query(),['type'=>'required|in:asset,accessory,component,license','ids'=>'required|array|min:1|max:100','ids.*'=>'required|integer|min:1|distinct'])->validate();
        return response()->json(['rows'=>self::rows($data['type'],$data['ids'])])->header('Cache-Control','private, no-store');
    }
    public static function returnItems(Request $request,string $type,array $ids,bool $bulk=false)
    {
        try{return self::performReturn($request,$type,$ids,$bulk);}catch(ValidationException $e){return back()->withErrors($e->errors())->withInput($request->except(['insp_return_signature','insp_return_rows']));}
    }
    private static function performReturn(Request $request,string $type,array $ids,bool $bulk=false)
    {
        InspReturn::authorize();$data=Validator::make($request->all(),['insp_return_operation'=>'required|uuid','insp_return_signer'=>'required|string|max:160','insp_return_signature'=>'required|string|max:1000000','insp_return_confirmed'=>'accepted','insp_return_rows'=>'required|array|max:250','checkin_at'=>'nullable|date'])->validate();
        $id=$data['insp_return_operation'];if(DB::table('insp_return_receipts')->where('id',$id)->exists()){InspReturn::receipt($id);return redirect()->route('insp.returns.show',$id);}
        if(!$ids)throw ValidationException::withMessages(['selected_assets'=>'Selecione os artigos a devolver.']);
        $allowed=collect(self::rows($type,$ids))->keyBy('key');$selected=[];$posted=$data['insp_return_rows'];
        foreach($allowed as $key=>$row){
            if(!$row['primary']&&(($posted[$key]['selected']??null)!=='1'))continue;
            if(!isset($posted[$key]['token']))throw ValidationException::withMessages(['insp_return_rows'=>'A lista de artigos mudou. Aguarde o carregamento e confira novamente antes de assinar.']);
            $condition=$posted[$key]['condition']??'good';$statusId=null;
            if($row['type']==='asset'){$status=Statuslabel::find($request->input('status_id')?:Asset::findOrFail($row['id'])->status_id);if(!$status)throw ValidationException::withMessages(['status_id'=>'Escolha o estado em que os equipamentos regressam ao inventário.']);$statusId=$status->id;$condition=$status->deployable?'good':(str_contains(mb_strtolower($status->name),'repar')?'repair':'damaged');}
            if($row['type']==='license')$condition='good';
            $selected[]=['key'=>$key,'token'=>$posted[$key]['token'],'qty'=>$row['type']==='component'?$request->input('checkin_qty'):1,'condition'=>$condition,'status_id'=>$statusId];
        }
        foreach($posted as $key=>$row)if(($row['selected']??null)==='1'&&!$allowed->has($key))throw ValidationException::withMessages(['insp_return_rows'=>'Um artigo selecionado já não pertence a esta devolução. Atualize o formulário.']);
        $input=['operation_id'=>$id,'signer_name'=>$data['insp_return_signer'],'signature_output'=>$data['insp_return_signature'],'confirmed'=>$data['insp_return_confirmed'],'note'=>$request->input('note',$request->input('notes','')),'selected'=>$selected];
        $native=$request->except(['insp_return_signature','insp_return_rows']);if($type==='asset'&&!$bulk){$native['name']=$request->input('name');$native['requestable']=$request->boolean('requestable')?1:0;}
        $receipt=InspReturn::submit($input,['request'=>$native,'bulk'=>$bulk,'kind'=>$type]);
        return redirect()->route('insp.returns.show',$receipt['id'])->with('success','Devolução registada pelo fluxo habitual. O comprovativo assinado ficou guardado.');
    }
    public static function bulkCheckout(\App\Http\Requests\AssetCheckoutRequest $request)
    {
        Gate::authorize('checkout',Asset::class);$id=Validator::make($request->all(),['insp_checkout_operation'=>'required|uuid'])->validate()['insp_checkout_operation'];
        try{return \Illuminate\Support\Facades\Cache::lock('insp-native-checkout-'.$id,120)->block(5,fn()=>self::performBulkCheckout($request));}catch(\Illuminate\Contracts\Cache\LockTimeoutException $e){throw ValidationException::withMessages(['selected_assets'=>'Esta alocação está a ser concluída. Aguarde e atualize a página.']);}
    }
    private static function performBulkCheckout(\App\Http\Requests\AssetCheckoutRequest $request)
    {
        Gate::authorize('checkout',Asset::class);
        $valid=Validator::make($request->all(),['insp_checkout_operation'=>'required|uuid','selected_assets'=>'required|array|min:1|max:100','selected_assets.*'=>'required|integer|min:1|distinct'])->validate();$id=$valid['insp_checkout_operation'];
        $path='private_uploads/insp-deliveries/delivery-'.$id.'.json';
        if(Storage::exists($path)){$d=InspDelivery::load($id);InspDelivery::authorize($d);if((int)$d['recipient_id']!==(int)$request->input('assigned_user')||array_column($d['items'],'id')!==array_map('intval',$valid['selected_assets']))throw ValidationException::withMessages(['selected_assets'=>'Este comprovativo já pertence a outra seleção. Atualize o formulário.']);return redirect()->route('insp.deliveries.sign',$id);}
        $recipient=User::findOrFail($request->input('assigned_user'));$written=[];$session=session()->driver();$before=$session->all();
        try{$delivery=DB::transaction(function()use($request,$valid,$id,$recipient,&$written){
            $assets=Asset::whereIn('id',$valid['selected_assets'])->orderBy('id')->lockForUpdate()->get()->keyBy('id');
            if($assets->count()!==count($valid['selected_assets']))throw ValidationException::withMessages(['selected_assets'=>'Um equipamento já não está acessível.']);$previous=[];
            foreach($assets as $asset){Gate::authorize('checkout',$asset);if(!$asset->availableForCheckout()||!$asset->canCheckoutTo($recipient))throw ValidationException::withMessages(['selected_assets'=>'Equipamento indisponível para esta pessoa: '.$asset->asset_tag]);$previous[$asset->id]=(int)CheckoutAcceptance::where('checkoutable_type',Asset::class)->where('checkoutable_id',$asset->id)->max('id');}
            self::$checkoutRunning=true;
            try{(new \App\Http\Controllers\Assets\BulkAssetsController())->storeCheckout($request);}finally{self::$checkoutRunning=false;}
            $items=[];$acceptances=[];
            foreach($valid['selected_assets'] as $assetId){$asset=Asset::findOrFail($assetId);if((int)$asset->assigned_to!==(int)$recipient->id||$asset->assigned_type!==User::class)throw ValidationException::withMessages(['selected_assets'=>'A alocação não foi concluída para todos os equipamentos. Não foi guardada uma alocação parcial.']);
                $acceptance=CheckoutAcceptance::where('checkoutable_type',Asset::class)->where('checkoutable_id',$asset->id)->where('assigned_to_id',$recipient->id)->where('id','>',$previous[$asset->id])->pending()->latest('id')->first()??\App\Actions\Acceptances\CreateCheckoutAcceptanceAction::run($asset,$recipient);
                $items[]=['id'=>(int)$asset->id,'tag'=>$asset->asset_tag,'model_id'=>(int)$asset->model_id,'model'=>$asset->model?->name,'serial'=>$asset->serial,'imei'=>(string)$asset->getRawOriginal('_snipeit_imei_12'),'eula'=>$asset->getEula(),...InspAcceptancePdf::assetDetails($asset)];$acceptances[]=(int)$acceptance->id;
            }
            $d=['id'=>$id,'reference'=>'INSP-ENT-'.now()->format('Ymd').'-'.strtoupper(substr(str_replace('-','',$id),0,8)),'created_at'=>now()->toIso8601String(),'recipient_id'=>(int)$recipient->id,'recipient_name'=>$recipient->display_name,'recipient_email'=>$recipient->email,'employee_num'=>$recipient->employee_num,'operator_id'=>(int)Auth::id(),'operator_name'=>Auth::user()->display_name,'item_label'=>'equipamentos','source'=>'native_bulk_checkout','items'=>$items,'acceptance_ids'=>$acceptances];
            $d['created_at']=\Carbon\Carbon::parse(Asset::findOrFail($items[0]['id'])->last_checkout)->toIso8601String();$d['registered_at']=now()->toIso8601String();$d['expected_checkin']=$request->input('expected_checkin');$d['checkout_note']=$request->input('note');$d['accessory_items']=[];
            foreach(AccessoryCheckout::where('assigned_type',Asset::class)->whereIn('assigned_to',array_column($items,'id'))->orderBy('id')->get() as $checkout){$accessory=$checkout->accessory;if(!$accessory||!\App\Models\Company::isCurrentUserHasAccess($accessory))throw new \Illuminate\Auth\Access\AuthorizationException();$d['accessory_items'][]=['id'=>(int)$accessory->id,'checkout_id'=>(int)$checkout->id,'asset_id'=>(int)$checkout->assigned_to,'asset_tag'=>Asset::findOrFail($checkout->assigned_to)->asset_tag,'name'=>$accessory->name,'label'=>$accessory->model_number];}
            $path='private_uploads/insp-deliveries/delivery-'.$id.'.json';$written[]=$path;if(!Storage::put($path,json_encode($d,JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR)))throw new \RuntimeException('Receipt manifest write failed');
            foreach($acceptances as $acceptanceId){$index='private_uploads/insp-deliveries/acceptance-'.$acceptanceId.'.json';if(Storage::exists($index))throw new \RuntimeException('Acceptance index exists');$written[]=$index;if(!Storage::put($index,json_encode(['delivery_id'=>$id],JSON_THROW_ON_ERROR)))throw new \RuntimeException('Acceptance index write failed');}
            return $d;
        });}catch(\Throwable $e){foreach($written as $file)Storage::delete($file);$session->flush();$session->replace($before);throw $e;}
        $session->flush();$session->replace($before);return redirect()->route('insp.deliveries.sign',$delivery['id'])->with('success','Equipamentos alocados. Recolha uma assinatura para o comprovativo conjunto.');
    }
}
