@extends('layouts/default')
@section('title')Devoluções INSP @parent @stop
@section('content')
<style nonce="{{ csrf_token() }}">.insp-return-panel{padding:22px}.insp-return-filters{display:flex;gap:12px;flex-wrap:wrap;margin:18px 0}.insp-return-filters>label{flex:1;min-width:180px}.insp-return-table td{vertical-align:middle!important}.insp-return-table .form-control{min-width:110px}.insp-return-table tr.is-selected{background:#eaf5fc!important}.insp-sign-area{border:1px solid #ccdae7;border-radius:10px;background:#f8fafc;padding:16px;max-width:620px}.insp-sign-area canvas{width:100%;height:150px;background:white;touch-action:none;border:1px solid #ccdae7;border-radius:6px}.insp-return-actions{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin:18px 0}.insp-return-state{display:inline-block;padding:4px 10px;border-radius:14px;background:#e6f6ec;color:#18603a}</style>
<div class="box box-default"><div class="box-body insp-return-panel">
<h2 style="color:#153f60;margin-top:0">Registar devolução de artigos</h2>
<p>Selecione apenas os artigos recebidos. Pode devolver toda uma entrega ou parte dela, incluindo equipamentos, acessórios, componentes, licenças e consumíveis não utilizados.</p>
<p>Equipamentos avariados ficam num estado não implementável. Acessórios e componentes com defeito saem do stock disponível através de um ajuste auditado; a receção física fica no comprovativo.</p>
<a href="{{ route('insp.deliveries.index') }}">← Entregas INSP</a>
<form method="get" action="{{ route('insp.returns.index') }}" class="insp-return-filters">
 <label>Pesquisar<input class="form-control" name="q" value="{{ request('q') }}" placeholder="Nome, etiqueta ou responsável"></label>
 <label>Tipo<select class="form-control" name="type"><option value="">Todos</option>@foreach(\App\Support\InspReturn::TYPES as $key=>$label)<option value="{{ $key }}" @selected(request('type')===$key)>{{ $label }}</option>@endforeach</select></label>
 <label>Responsável<select class="form-control" name="responsible"><option value="">Todos</option>@foreach($responsibles as $name)<option value="{{ $name }}" @selected(request('responsible')===$name)>{{ $name }}</option>@endforeach</select></label>
 <label>Por página<select class="form-control" name="per_page">@foreach([25,50,100] as $n)<option value="{{ $n }}" @selected($perPage===$n)>{{ $n }}</option>@endforeach</select></label>
 @if(request('delivery'))<input type="hidden" name="delivery" value="{{ request('delivery') }}">@endif
 <div style="align-self:end;margin-bottom:5px"><button class="btn btn-primary">Aplicar filtros</button> <a class="btn btn-default" href="{{ route('insp.returns.index') }}">Limpar</a></div>
</form>
<p>{{ $filtered }} de {{ $total }} alocações por devolver. Página {{ $page }} de {{ $pages }}. A seleção aplica-se à página atual.</p>
<form method="post" action="{{ route('insp.returns.store') }}" id="insp-return-form">
@csrf
<input type="hidden" name="operation_id" value="{{ $operationId }}">
<div class="insp-return-actions"><button type="button" class="btn btn-default" id="insp-select-visible">Selecionar todos desta página</button><button type="button" class="btn btn-default" id="insp-unselect">Limpar seleção</button><strong id="insp-selected-count" aria-live="polite">0 artigos selecionados</strong></div>
<div class="table-responsive"><table class="table table-striped table-bordered insp-return-table"><thead><tr><th>Recebido</th><th>Tipo / artigo</th><th>Alocado a / responsável</th><th>Quantidade</th><th>Condição recebida</th><th>Estado final do equipamento</th></tr></thead><tbody>
@forelse($rows as $row)
<tr data-return-row data-type="{{ $row['type'] }}">
 <td><input type="checkbox" class="insp-return-check" name="rows[{{ $row['key'] }}][selected]" value="1" aria-label="Devolver {{ $row['name'] }}"><input type="hidden" data-selection-field name="rows[{{ $row['key'] }}][token]" value="{{ $row['token'] }}" disabled></td>
 <td><small>{{ \App\Support\InspReturn::TYPES[$row['type']] }}</small><br><strong>{{ $row['name'] }}</strong>@if($row['tag'])<br>{{ $row['tag'] }}@endif</td>
 <td>{{ $row['target'] }}@if($row['target']!==$row['responsible'])<br><small>{{ $row['responsible'] }}</small>@endif</td>
 <td><input data-selection-field class="form-control" type="number" name="rows[{{ $row['key'] }}][qty]" value="{{ $row['qty'] }}" min="1" max="{{ $row['qty'] }}" step="1" aria-label="Quantidade de {{ $row['name'] }}" disabled></td>
 <td><select data-selection-field class="form-control insp-return-condition" name="rows[{{ $row['key'] }}][condition]" aria-label="Condição de {{ $row['name'] }}" disabled>@if($row['type']==='consumable')<option value="unused">Não utilizado, apto para reposição</option>@elseif($row['type']==='license')<option value="good">Licença libertada</option>@else<option value="good">Bom estado</option><option value="damaged">Com defeito</option><option value="repair">Para reparação</option>@endif</select></td>
 <td>@if($row['type']==='asset')<select data-selection-field class="form-control insp-return-status" name="rows[{{ $row['key'] }}][status_id]" aria-label="Estado final de {{ $row['name'] }}" disabled><option value="">Escolha o estado</option>@foreach($statuses as $status)<option value="{{ $status->id }}" data-deployable="{{ $status->deployable?1:0 }}">{{ $status->name }}</option>@endforeach</select>@elseif($row['type']==='license')Licença devolvida ao inventário.@elseEstado registado no comprovativo.@endif</td>
</tr>
@empty<tr><td colspan="6">Sem alocações por devolver para estes filtros.</td></tr>@endforelse
</tbody></table></div>
<nav class="insp-return-actions" aria-label="Paginação de artigos">@if($page>1)<a class="btn btn-default" href="{{ request()->fullUrlWithQuery(['page'=>$page-1]) }}">← Anterior</a>@endif @if($page<$pages)<a class="btn btn-default" href="{{ request()->fullUrlWithQuery(['page'=>$page+1]) }}">Seguinte →</a>@endif</nav>
<h3>Confirmação da devolução</h3>
<div style="max-width:760px"><label for="insp-return-signer">Nome de quem devolve</label><input class="form-control" name="signer_name" id="insp-return-signer" maxlength="160" required value="{{ old('signer_name',request('responsible')) }}"><label for="insp-return-note" style="margin-top:14px">Observações / faltas / danos</label><textarea class="form-control" name="note" id="insp-return-note" rows="3" maxlength="1000">{{ old('note') }}</textarea></div>
<div class="insp-sign-area" style="margin-top:18px"><label for="insp-return-canvas">Assinatura de quem devolve</label><p>Confira a seleção e as quantidades antes de assinar. Os artigos não selecionados continuam por devolver.</p><canvas id="insp-return-canvas" aria-label="Assinatura de quem devolve"></canvas><button type="button" id="insp-clear-return-signature" class="btn btn-default btn-sm" style="margin-top:10px">Limpar assinatura</button><input type="hidden" name="signature_output" id="insp-return-signature"></div>
<p style="margin-top:18px"><label><input type="checkbox" name="confirmed" value="1" required> Confirmo a conferência física dos artigos selecionados e dos estados registados. Os consumíveis selecionados não foram utilizados.</label></p>
<noscript><p class="alert alert-warning">Ative JavaScript para selecionar os artigos e recolher a assinatura.</p></noscript>
<button class="btn btn-success" type="submit" id="insp-return-submit">Confirmar devolução e guardar comprovativo</button>
</form>
</div></div>
<div class="box box-default"><div class="box-body insp-return-panel"><h3>Histórico de devoluções</h3><div class="table-responsive"><table class="table table-striped"><thead><tr><th>Comprovativo</th><th>Devolvido por</th><th>Data</th><th>Unidades</th><th></th></tr></thead><tbody>@forelse($history as $record)<tr><td>{{ $record['reference'] }}</td><td>{{ $record['signer_name'] }}</td><td>{{ \Carbon\Carbon::parse($record['created_at'])->format('d/m/Y H:i') }}</td><td>{{ array_sum(array_column($record['items'],'returned_qty')) }}</td><td><a class="btn btn-default" href="{{ route('insp.returns.show',$record['id']) }}">Ver comprovativo</a></td></tr>@empty<tr><td colspan="5">Ainda não foram registadas devoluções.</td></tr>@endforelse</tbody></table></div></div></div>
@stop
@section('moar_scripts')
<script nonce="{{ csrf_token() }}">
(function(){
 const form=document.getElementById('insp-return-form'),rows=[...form.querySelectorAll('[data-return-row]')],canvas=document.getElementById('insp-return-canvas');
 const pad=new SignaturePad(canvas,{penColor:'#153f60',backgroundColor:'#ffffff'});
 function resize(){const data=pad.isEmpty()?null:pad.toDataURL(),ratio=Math.min(Math.max(window.devicePixelRatio||1,1),2);canvas.width=Math.min(Math.round(canvas.offsetWidth*ratio),1400);canvas.height=Math.round(150*ratio);canvas.getContext('2d').scale(ratio,ratio);pad.clear();if(data)pad.fromDataURL(data);}
 resize();window.addEventListener('resize',resize);
 function sync(){let count=0;rows.forEach(row=>{const checked=row.querySelector('.insp-return-check').checked;row.classList.toggle('is-selected',checked);if(checked)count++;row.querySelectorAll('[data-selection-field]').forEach(el=>{el.disabled=!checked;el.required=checked&&el.type!=='hidden';});const status=row.querySelector('.insp-return-status');if(status){const bad=['damaged','repair'].includes(row.querySelector('.insp-return-condition').value);[...status.options].forEach(o=>{if(o.value)o.disabled=(o.dataset.deployable==='1')===bad;});if(status.selectedOptions[0]?.disabled)status.value='';}});document.getElementById('insp-selected-count').textContent=count+' artigos selecionados';}
 form.addEventListener('change',sync);document.getElementById('insp-select-visible').onclick=()=>{rows.forEach(row=>row.querySelector('.insp-return-check').checked=true);sync();};document.getElementById('insp-unselect').onclick=()=>{rows.forEach(row=>row.querySelector('.insp-return-check').checked=false);sync();};document.getElementById('insp-clear-return-signature').onclick=()=>pad.clear();
 form.addEventListener('submit',e=>{if(!rows.some(r=>r.querySelector('.insp-return-check').checked)||pad.isEmpty()){e.preventDefault();alert('Selecione os artigos recebidos e recolha a assinatura de quem devolve.');return;}document.getElementById('insp-return-signature').value=pad.toDataURL('image/png');document.getElementById('insp-return-submit').disabled=true;});sync();
})();
</script>
@stop
