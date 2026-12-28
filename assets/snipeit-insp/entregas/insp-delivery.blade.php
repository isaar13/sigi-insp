@extends('layouts/default')
@section('title'){{ $delivery['reference'] }} @parent @stop
@section('content')
<div class="box box-default"><div class="box-header with-border"><h2 class="box-title">Entrega conjunta · {{ $delivery['reference'] }}</h2></div><div class="box-body">
<p><strong>Destinatária:</strong> {{ $delivery['recipient_name'] }} · <strong>{{ count($delivery['items']) }} {{ $delivery['item_label']??'tablets' }}</strong></p>
<p><strong>Estado:</strong> {{ ['pending'=>'Pendente de assinatura da destinatária','accepted'=>'Entrega aceite e assinada','declined'=>'Entrega recusada','inconsistent'=>'Requer revisão de TI','partially_returned'=>'Devolução parcial registada','returned'=>'Devolução total registada'][$state] }}</p>
@if($state==='pending')<p>A alocação está registada. A entrega só fica aceite depois de a destinatária conferir os equipamentos e assinar presencialmente.</p>@endif
<p style="display:flex;gap:12px;flex-wrap:wrap;margin:18px 0">
@if($state==='pending')<a class="btn btn-success" href="{{ route('insp.deliveries.sign',$delivery['id']) }}">Recolher assinatura na entrega</a>@endif
<a class="btn btn-primary" target="_blank" rel="noopener" href="{{ route('insp.deliveries.pdf',$delivery['id']) }}">{{ ($signed??false)?'Abrir comprovativo assinado':'Ver prévia do comprovativo' }}</a>
<a class="btn btn-default" href="{{ route('insp.deliveries.index') }}">Todos os comprovativos</a></p>
@if(\App\Support\InspReturn::canAccess())
@php($inspPendingIds=collect($delivery['items'])->filter(function($item)use($delivery){try{return (\App\Support\InspReturn::row('asset',$item['id'])['delivery_id']??null)===$delivery['id'];}catch(\Throwable $e){return false;}})->pluck('id')->all())
@if($inspPendingIds)<p><a class="btn btn-warning" href="{{ route('hardware.bulkcheckin.show',['insp_assets'=>$inspPendingIds]) }}">Devolver pelo formulário habitual</a></p>@endif
@endif
@php($inspDelivery=$delivery)
@include('partials.insp-delivery-summary')
</div></div>
@stop
