<?php
namespace App\Http\Controllers;
use App\Models\Statuslabel;
use App\Support\InspReturn;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;

final class InspReturnController extends Controller
{
    public function nativePreview(Request $request){return \App\Support\InspNativeWorkflow::preview($request);}
    public function index(Request $request){
        InspReturn::authorize();$all=collect(InspReturn::outstanding());$search=mb_strtolower(trim((string)$request->query('q','')));$type=(string)$request->query('type','');$responsible=(string)$request->query('responsible','');$delivery=(string)$request->query('delivery','');
        $filtered=$all->filter(fn($r)=>(!$type||$r['type']===$type)&&(!$responsible||$r['responsible']===$responsible)&&(!$delivery||$r['delivery_id']===$delivery)&&(!$search||str_contains(mb_strtolower($r['name'].' '.$r['tag'].' '.$r['target'].' '.$r['responsible']),$search)))->values();
        $per=(int)$request->query('per_page',100);if(!in_array($per,[25,50,100],true))$per=100;$page=max(1,min((int)$request->query('page',1),(int)max(1,ceil($filtered->count()/$per))));$rows=$filtered->slice(($page-1)*$per,$per)->values();
        return view('hardware.insp-returns',['rows'=>$rows,'total'=>$all->count(),'filtered'=>$filtered->count(),'responsibles'=>$all->pluck('responsible')->unique()->sort()->values(),'page'=>$page,'perPage'=>$per,'pages'=>max(1,ceil($filtered->count()/$per)),'statuses'=>Statuslabel::orderBy('name')->get(),'history'=>InspReturn::history(),'operationId'=>(string)\Illuminate\Support\Str::uuid()]);
    }
    public function store(Request $request){
        InspReturn::authorize();$input=$request->only(['operation_id','signer_name','note','signature_output','confirmed']);$selected=[];
        foreach((array)$request->input('rows',[]) as $key=>$row)if(is_array($row)&&($row['selected']??null)==='1')$selected[]=['key'=>$key,'token'=>$row['token']??'','qty'=>$row['qty']??null,'condition'=>$row['condition']??null,'status_id'=>$row['status_id']??null];$input['selected']=$selected;
        try{$receipt=InspReturn::submit($input);}catch(\Illuminate\Validation\ValidationException $e){return back()->withErrors($e->errors())->withInput($request->except(['signature_output','rows']));}
        return redirect()->route('insp.returns.show',$receipt['id'])->with('success','Devolução registada. O comprovativo assinado ficou guardado e os artigos recebidos foram atualizados.');
    }
    public function show(string $id){return view('hardware.insp-return',['receipt'=>InspReturn::receipt($id)]);}
    public function pdf(string $id){$r=InspReturn::receipt($id);return response(Storage::get($r['pdf_path']))->header('Content-Type','application/pdf')->header('Content-Disposition','inline; filename="'.$r['reference'].'.pdf"')->header('Cache-Control','private, no-store');}
}
