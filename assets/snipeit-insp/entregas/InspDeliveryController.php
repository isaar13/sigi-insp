<?php
namespace App\Http\Controllers;
use App\Models\CheckoutAcceptance;
use App\Support\{InspDelivery,InspDeliveryReceipt};
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;

final class InspDeliveryController extends Controller
{
    public function index(){
        $individual=[];foreach(CheckoutAcceptance::whereNotNull('accepted_at')->whereNotNull('stored_eula_file')->latest('id')->get() as $row){$item=$row->checkoutable;if(!$item||InspDelivery::forAcceptance($row))continue;if(!\App\Models\Company::isCurrentUserHasAccess($item))continue;if((int)auth()->id()!==(int)$row->assigned_to_id&&!\Illuminate\Support\Facades\Gate::allows('checkout',$item))continue;$individual[]=$row;}
        return view('hardware.insp-deliveries',['deliveries'=>InspDelivery::all(),'returnReceipts'=>\App\Support\InspReturn::canAccess()?\App\Support\InspReturn::history():[],'individual'=>$individual]);
    }
    public function nativePdf(int $id){$row=CheckoutAcceptance::findOrFail($id);$item=$row->checkoutable;abort_unless($item&&$row->accepted_at&&$row->stored_eula_file,404);abort_unless(\App\Models\Company::isCurrentUserHasAccess($item),403);if((int)auth()->id()!==(int)$row->assigned_to_id)\Illuminate\Support\Facades\Gate::authorize('checkout',$item);abort_unless(basename($row->stored_eula_file)===$row->stored_eula_file,404);return response(Storage::get('private_uploads/eula-pdfs/'.$row->stored_eula_file))->header('Content-Type','application/pdf')->header('Content-Disposition','inline; filename="comprovativo-'.$id.'.pdf"')->header('Cache-Control','private, no-store');}
    public function show(string $id){$delivery=InspDelivery::load($id);InspDelivery::authorize($delivery);$first=CheckoutAcceptance::find($delivery['acceptance_ids'][0]);return view('hardware.insp-delivery',['delivery'=>$delivery,'state'=>InspDelivery::state($delivery),'signed'=>(bool)($first?->accepted_at&&$first?->stored_eula_file)]);}
    public function sign(Request $request,string $id){
        $delivery=InspDelivery::load($id);InspDelivery::authorize($delivery);
        if(InspDelivery::state($delivery)!=='pending')return redirect()->route('insp.deliveries.show',$id)->with('warning','Esta entrega já foi finalizada ou requer revisão.');
        InspDelivery::validateCurrent($delivery);
        $first=CheckoutAcceptance::findOrFail($delivery['acceptance_ids'][0]);
        session(['sign_in_place_acceptance_id'=>$first->id,'sign_in_place_item_id'=>$first->checkoutable_id,'sign_in_place_resource_type'=>'Assets','redirect_option'=>'index']);
        return redirect()->route('account.accept.item',$first->id);
    }
    public function pdf(string $id){
        $delivery=InspDelivery::load($id);InspDelivery::authorize($delivery);
        $first=CheckoutAcceptance::find($delivery['acceptance_ids'][0]);
        if($first?->accepted_at && $first->stored_eula_file){
            abort_unless(basename($first->stored_eula_file)===$first->stored_eula_file,404);
            $bytes=Storage::get('private_uploads/eula-pdfs/'.$first->stored_eula_file);
        }else{
            $bytes=InspDeliveryReceipt::render($delivery,['preview'=>true,'assigned_to'=>$delivery['recipient_name'],'check_out_date'=>\Carbon\Carbon::parse($delivery['created_at'])->format('d/m/Y H:i'),'accepted_date'=>'Pendente de assinatura','eula'=>isset($delivery['item_label'])?implode('<hr />',InspDelivery::terms($delivery)):'']);
        }
        return response($bytes)->header('Content-Type','application/pdf')->header('Content-Disposition','inline; filename="'.$delivery['reference'].'.pdf"')->header('Cache-Control','private, no-store');
    }
}
