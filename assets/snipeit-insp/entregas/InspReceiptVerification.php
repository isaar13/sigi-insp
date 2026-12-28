<?php
namespace App\Support;

use App\Models\CheckoutAcceptance;
use Illuminate\Support\Facades\URL;
use Illuminate\Validation\ValidationException;

/** QR points to the finalized native acceptance, never a second receipt registry. */
final class InspReceiptVerification
{
    public static function documentToken(string $filename): string
    {
        return hash_hmac('sha256',$filename,(string)config('app.key'));
    }
    public static function url(CheckoutAcceptance $acceptance,string $filename): string
    {
        return URL::signedRoute('insp.receipts.verify',['id'=>$acceptance->id,'document'=>self::documentToken($filename)]);
    }
    public static function signature(string $uri): string
    {
        $encoded=str_contains($uri,',')?explode(',',$uri,2)[1]:$uri;
        $bytes=base64_decode($encoded,true);$size=$bytes!==false?@getimagesizefromstring($bytes):false;
        if(!$size||$size[0]<1||$size[1]<1||$size[0]>2000||$size[1]>2000||($size['mime']??'')!=='image/png')throw ValidationException::withMessages(['insp_sender_signature'=>'A assinatura de quem entrega deve ser uma imagem PNG válida.']);
        if(!function_exists('imagecreatefromstring'))throw ValidationException::withMessages(['insp_sender_signature'=>'Não foi possível processar a assinatura.']);
        $source=@imagecreatefromstring($bytes);
        if(!$source)throw ValidationException::withMessages(['insp_sender_signature'=>'Assinatura inválida.']);
        $image=imagecreatetruecolor($size[0],$size[1]);$white=imagecolorallocate($image,255,255,255);imagefill($image,0,0,$white);imagecopy($image,$source,0,0,0,0,$size[0],$size[1]);
        ob_start();imagepng($image);$png=ob_get_clean();imagedestroy($source);imagedestroy($image);
        return base64_encode($png);
    }
}
