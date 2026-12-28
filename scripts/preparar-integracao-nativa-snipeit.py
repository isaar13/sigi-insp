"""Patch the reviewed installed native files, preserving their forms and operations."""
import hashlib,json,re
from pathlib import Path
source=Path('/tmp/insp-native-integration');dest=Path('assets/snipeit-insp/native');dest.mkdir(exist_ok=True)
manifest={}
def write(relative,name,text):
    original=(source/relative).read_bytes();(dest/name).write_text(text)
    manifest[name]={'target':'/var/www/html/'+relative,'original_sha256':hashlib.sha256(original).hexdigest()}
def inject(text,method,code):
    pattern=r'(    public function '+method+r'\([^\n]*(?:\n[^\{]*)?\)[^\n]*\n    \{\n)'
    matches=list(re.finditer(pattern,text))
    if len(matches)!=1:raise RuntimeError('Unexpected method '+method)
    m=matches[0];return text[:m.end()]+code+text[m.end():]
rel='app/Http/Controllers/Assets/BulkAssetsController.php';s=(source/rel).read_text()
s=inject(s,'storeCheckout',"        // INSP native workflow: one receipt for the native bulk checkout.\n        if (!\\App\\Support\\InspNativeWorkflow::isCheckingOut() && $request->boolean('insp_group_receipt') && $request->input('checkout_to_type') === 'user') {\n            return \\App\\Support\\InspNativeWorkflow::bulkCheckout($request);\n        }\n")
s=inject(s,'storeCheckin',"        // INSP native workflow: keep the existing bulk checkin fields and operations.\n        if (!\\App\\Support\\InspReturn::isApplying() && $request->boolean('insp_signed_return')) {\n            return \\App\\Support\\InspNativeWorkflow::returnItems($request, 'asset', (array) $request->input('selected_assets', []), true);\n        }\n")
s=inject(s,'showCheckin',"        \\App\\Support\\InspNativeWorkflow::selection(request());\n")
anchor="$asset->name, null);";assert s.count(anchor)==1;s=s.replace(anchor,"$asset->name, null, $request->boolean('insp_group_receipt') && $target instanceof User);")
pattern=r'                CheckoutablesCheckedOutInBulk::dispatch\([\s\S]*?\n                \);';m=re.search(pattern,s);assert m
s=s[:m.start()]+"                if (! ($request->boolean('insp_group_receipt') && $target instanceof User)) {\n"+m.group()+"\n                }"+s[m.end():]
write(rel,'BulkAssetsController.php',s)
for relative,name,kind,arg in [
 ('app/Http/Controllers/Assets/AssetCheckinController.php','AssetCheckinController.php','asset','$assetId'),
 ('app/Http/Controllers/Accessories/AccessoryCheckinController.php','AccessoryCheckinController.php','accessory','$accessoryCheckoutId'),
 ('app/Http/Controllers/Components/ComponentCheckinController.php','ComponentCheckinController.php','component','$component_asset_id'),
 ('app/Http/Controllers/Licenses/LicenseCheckinController.php','LicenseCheckinController.php','license','$seatId')]:
 s=(source/relative).read_text();s=inject(s,'store',"        // INSP native workflow: signature and receipt on the existing checkin form.\n        if (!\\App\\Support\\InspReturn::isApplying() && $request->boolean('insp_signed_return')) {\n            return \\App\\Support\\InspNativeWorkflow::returnItems($request, '"+kind+"', [(int) "+arg+"]);\n        }\n");write(relative,name,s)
for relative,name,kind,ids in [
 ('resources/views/hardware/checkin.blade.php','native-hardware-checkin.blade.php','asset','[$asset->id]'),
 ('resources/views/hardware/bulk-checkin.blade.php','native-bulk-checkin.blade.php','asset','[]'),
 ('resources/views/accessories/checkin.blade.php','native-accessory-checkin.blade.php','accessory','[$checkoutLog->id]'),
 ('resources/views/components/checkin.blade.php','native-component-checkin.blade.php','component','[$component_assets->id]'),
 ('resources/views/licenses/checkin.blade.php','native-license-checkin.blade.php','license','[$licenseSeat->id]')]:
 s=(source/relative).read_text();anchor='<x-slot:customfooter>';assert s.count(anchor)==1;s=s.replace(anchor,"@include('partials.insp-native-return', ['inspReturnType'=>'"+kind+"', 'inspReturnIds'=>"+ids+"])\n\n                    "+anchor,1);write(relative,name,s)
rel='resources/views/hardware/bulk-checkout.blade.php';s=(source/rel).read_text();anchor='<x-slot:customfooter>';assert s.count(anchor)==1
block='''<div class="col-md-12" id="insp-native-group-proof" style="padding:16px;background:#eaf3fa;margin-bottom:16px">
                        <input type="hidden" name="insp_group_receipt" value="0">
                        <label><input type="checkbox" name="insp_group_receipt" id="insp-group-receipt" value="1" @checked((bool)old('insp_group_receipt',true))> Um comprovativo INSP e uma assinatura para todos os equipamentos</label>
                        <p>Ao alocar a um utilizador, será aberta a assinatura presencial do conjunto. As alocações e o histórico continuam a ser registados pelo Snipe-IT.</p>
                        <input type="hidden" name="insp_checkout_operation" value="{{ (string)\\Illuminate\\Support\\Str::uuid() }}">
                    </div>
                    <script nonce="{{ csrf_token() }}">document.addEventListener('DOMContentLoaded',function(){const box=document.getElementById('insp-group-receipt'),form=box.closest('form');function sync(){const selected=form.querySelector('[name="checkout_to_type"]:checked');box.disabled=!!selected&&selected.value!=='user';}form.addEventListener('change',sync);if(window.jQuery)jQuery(form).on('change','[name="checkout_to_type"]',sync);sync();});</script>
                    '''
s=s.replace(anchor,block+anchor);write(rel,'native-bulk-checkout.blade.php',s)
rel='resources/views/hardware/checkout.blade.php';s=(source/rel).read_text();anchor="@section('content')";assert s.count(anchor)==1
s=s.replace(anchor,anchor+"\n<p><a href=\"{{ route('hardware.bulkcheckout.show') }}\">Alocar vários equipamentos à mesma pessoa</a> · <a href=\"{{ route('insp.deliveries.index') }}\">Comprovativos</a></p>");write(rel,'native-hardware-checkout.blade.php',s)
rel='resources/views/hardware/index.blade.php';s=(source/rel).read_text();anchor="@section('content')";assert s.count(anchor)==1
s=s.replace(anchor,anchor+"\n<p id=\"insp-native-workflow-help\">Para vários equipamentos, marque as caixas da lista e escolha <strong>Alocar</strong> ou <strong>Devolver</strong> no menu de ações. <a href=\"{{ route('insp.deliveries.index') }}\">Consultar comprovativos</a></p>");write(rel,'native-hardware-index.blade.php',s)
rel='resources/views/layouts/default.blade.php';s=(source/rel).read_text()
s=re.sub(r'^.*<li id="insp-returns-sidenav">.*\n','',s,flags=re.M)
s=s.replace('<span>Entregas INSP</span>','<span>Comprovativos</span>');assert 'insp-returns-sidenav' not in s
write(rel,'default.blade.php',s)
rel='resources/views/account/accept/create.blade.php';s=(source/rel).read_text()
s=s.replace(".count($inspDelivery['items']).' tablets", ".count($inspDelivery['items']).' '.($inspDelivery['item_label']??'tablets')")
# The title concatenation needs its following ' a ' literal retained.
s=s.replace("($inspDelivery['item_label']??'tablets') a '","($inspDelivery['item_label']??'tablets').' a '")
s=s.replace("{{ count($inspDelivery['items']) }} tablets", "{{ count($inspDelivery['items']) }} {{ $inspDelivery['item_label']??'tablets' }}")
s=s.replace("($inspDelivery['item_label']??'tablets')'", "($inspDelivery['item_label']??'tablets')")
s=s.replace("@if ($acceptance->checkoutable->getEula())","@if ((!$inspDelivery || !isset($inspDelivery['item_label'])) && $acceptance->checkoutable->getEula())")
write(rel,'acceptance-create.blade.php',s)
(dest/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
print('Ficheiros nativos preparados:',len(manifest))
