@if ($inspDelivery)
<div class="col-md-12" style="padding:12px 15px">
    <div style="padding:16px;background:#eaf3fa;border:1px solid #d7e2ec;border-radius:8px;color:#153f60;margin-bottom:16px">
        <strong>Comprovativo único · {{ count($inspDelivery['items']) }} {{ $inspDelivery['item_label']??'tablets' }} · {{ $inspDelivery['reference'] }}</strong>
        <p style="margin:8px 0 0">Destinatária: <strong>{{ $inspDelivery['recipient_name'] }}</strong>. A assinatura deve ser feita pela destinatária, presencialmente, depois de conferir todos os equipamentos abaixo. A confirmação aplica-se à lista completa.</p>
        <p style="margin:8px 0 0"><a href="{{ route('insp.deliveries.pdf',$inspDelivery['id']) }}" target="_blank" rel="noopener">Ver prévia do comprovativo INSP</a></p>
    </div>
    @if(!empty($inspDelivery['accessory_kits']))<p><strong>{{ count($inspDelivery['accessory_kits']) }} cabos e {{ count($inspDelivery['accessory_kits']) }} carregadores.</strong> Cada acessório leva a mesma etiqueta do respetivo tablet. A assinatura confirma também a receção destes acessórios.</p>@endif
    <div class="table-responsive"><table class="table table-striped table-bordered"><thead><tr><th>N.º</th><th>Etiqueta</th><th>{{ isset($inspDelivery['item_label'])?'N.º de série / IMEI':'IMEI' }}</th><th>Modelo</th>@if(!empty($inspDelivery['accessory_kits']))<th>Cabo · etiqueta</th><th>Carregador · etiqueta</th>@endif</tr></thead><tbody>
    @foreach ($inspDelivery['items'] as $index => $tablet)
        <tr><td>{{ $index+1 }}</td><td><strong>{{ $tablet['tag'] }}</strong></td><td>{{ $tablet['imei'] ?: (isset($inspDelivery['item_label'])?($tablet['serial']?:'—'):'Por indicar') }}</td><td>{{ $tablet['model'] }}</td>@if(!empty($inspDelivery['accessory_kits']))<td>1 · {{ $inspDelivery['accessory_kits'][$tablet['tag']]['cable_label'] }}</td><td>1 · {{ $inspDelivery['accessory_kits'][$tablet['tag']]['charger_label'] }}</td>@endif</tr>
    @endforeach
    </tbody></table></div>
@if(!empty($inspDelivery['checkout_note']))<p><strong>Notas da alocação:</strong> {{ $inspDelivery['checkout_note'] }}</p>@endif
@if(!empty($inspDelivery['accessory_items']))<h4>Acessórios associados</h4><div class="table-responsive"><table class="table table-striped table-bordered"><thead><tr><th>Equipamento</th><th>Acessório</th><th>Quantidade</th></tr></thead><tbody>@foreach($inspDelivery['accessory_items'] as $item)<tr><td>{{ $item['asset_tag'] }}</td><td>{{ $item['name'] }}</td><td>1</td></tr>@endforeach</tbody></table></div>@endif
@if(isset($inspDelivery['item_label']))@foreach(\App\Support\InspDelivery::terms($inspDelivery) as $term)<div style="padding:12px;margin:10px 0;background:#f6f8fb">{!! $term !!}</div>@endforeach @endif
</div>
@endif
