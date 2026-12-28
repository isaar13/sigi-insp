<?php
namespace App\Http\Controllers;

use App\Models\CheckoutAcceptance;
use App\Support\{InspDelivery,InspReceiptVerification};
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;

final class InspReceiptVerificationController extends Controller
{
    public function show(Request $request,int $id)
    {
        // Explicit check as well as route middleware, including the full signed query.
        abort_unless($request->hasValidSignature(),403);
        $row=CheckoutAcceptance::findOrFail($id);
        $filename=(string)$row->stored_eula_file;
        abort_unless($row->accepted_at&&!$row->declined_at&&$filename!==''&&basename($filename)===$filename,404);
        abort_unless(hash_equals(InspReceiptVerification::documentToken($filename),(string)$request->query('document')),404);
        $path='private_uploads/eula-pdfs/'.$filename;abort_unless(Storage::exists($path),404);
        $hash=hash('sha256',Storage::get($path));$matches=null;
        if($request->isMethod('post')){
            $request->validate(['receipt'=>'required|file|max:20480']);
            $file=$request->file('receipt');
            abort_unless($file&&$file->isValid(),422);
            $handle=fopen($file->getRealPath(),'rb');$magic=fread($handle,5);fclose($handle);
            abort_unless($magic==='%PDF-',422);
            $matches=hash_equals($hash,hash_file('sha256',$file->getRealPath()));
        }
        $delivery=InspDelivery::forAcceptance($row);
        // No names, emails, equipment identifiers, signatures or public PDF download.
        return response()->view('hardware.insp-receipt-verification',[
            'reference'=>$delivery['reference']??'INSP-ACE-'.$row->id,
            'acceptedAt'=>$row->accepted_at->format('d/m/Y H:i'),
            'hash'=>$hash,'matches'=>$matches,
        ])->header('Cache-Control','private, no-store')->header('X-Robots-Tag','noindex, nofollow')->header('Referrer-Policy','no-referrer')->header('X-Content-Type-Options','nosniff');
    }
}
