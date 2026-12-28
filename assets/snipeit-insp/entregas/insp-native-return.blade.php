<div class="col-md-12 clearfix" id="insp-native-return" style="padding:16px;border-top:1px solid #d7e2ec;margin-top:16px" data-type="{{ $inspReturnType }}">
 <label><input type="checkbox" name="insp_signed_return" id="insp-native-signed" value="1" checked> Guardar comprovativo INSP com assinatura nesta devolução</label>
 <div id="insp-native-return-fields">
  <p>Confira os artigos recebidos e recolha a assinatura para guardar o comprovativo. Marque apenas os acessórios recebidos; os restantes continuam por devolver.</p>
  <p id="insp-native-return-status" role="status">A carregar os artigos selecionados…</p>
  <div class="table-responsive"><table class="table table-striped table-bordered"><thead><tr><th>Recebido</th><th>Artigo</th><th>Condição</th></tr></thead><tbody id="insp-native-return-rows"></tbody></table></div>
  <div class="form-group"><label for="insp-native-signer">Nome de quem devolve</label><input data-insp-return-field class="form-control" name="insp_return_signer" id="insp-native-signer" maxlength="160" value="{{ old('insp_return_signer') }}" required></div>
  <p>O estado, a localização, a data, as notas e as quantidades indicados no formulário acima serão respeitados.</p>
  <div style="max-width:540px;padding:12px;background:#f6f8fb;border:1px solid #d7e2ec;border-radius:8px"><label for="insp-native-signature-canvas">Assinatura de quem devolve</label><canvas id="insp-native-signature-canvas" aria-label="Assinatura de quem devolve" style="width:100%;height:130px;background:#fff;border:1px solid #ccdae7;touch-action:none"></canvas><button type="button" class="btn btn-default btn-sm" id="insp-native-clear-signature">Limpar assinatura</button></div>
  <p style="margin-top:14px"><label><input data-insp-return-field type="checkbox" name="insp_return_confirmed" value="1" required> Confirmei os artigos recebidos e os estados registados nesta devolução.</label></p>
  <input data-insp-return-field type="hidden" name="insp_return_operation" value="{{ (string)\Illuminate\Support\Str::uuid() }}">
  <input data-insp-return-field type="hidden" name="insp_return_signature" id="insp-native-signature-value">
 </div>
</div>
<script nonce="{{ csrf_token() }}">
document.addEventListener('DOMContentLoaded',function(){
 const panel=document.getElementById('insp-native-return'),form=panel.closest('form'),toggle=document.getElementById('insp-native-signed'),fields=document.getElementById('insp-native-return-fields'),body=document.getElementById('insp-native-return-rows'),status=document.getElementById('insp-native-return-status'),signer=document.getElementById('insp-native-signer'),canvas=document.getElementById('insp-native-signature-canvas'),output=document.getElementById('insp-native-signature-value');
 const type=@json($inspReturnType),fixedIds=@json(array_values(array_map('intval',$inspReturnIds??[]))),endpoint=@json(route('insp.returns.native-preview'));
 let ready=false,controller=null,timer=null,pad=null;
 if(typeof SignaturePad==='function'){pad=new SignaturePad(canvas,{penColor:'#153f60',backgroundColor:'#ffffff'});}else{status.textContent='Não foi possível carregar a assinatura. Atualize a página antes de confirmar.';}
 function resize(){if(!pad||!toggle.checked)return;const image=pad.isEmpty()?null:pad.toDataURL(),ratio=Math.min(Math.max(window.devicePixelRatio||1,1),2);canvas.width=Math.min(Math.round(canvas.offsetWidth*ratio),1400);canvas.height=Math.round(130*ratio);canvas.getContext('2d').scale(ratio,ratio);pad.clear();if(image)pad.fromDataURL(image);}
 function ids(){if(fixedIds.length)return fixedIds;const select=form.querySelector('[name="selected_assets[]"],[name="selected_assets"]');return select?[...select.selectedOptions].map(o=>Number(o.value)).filter(n=>Number.isInteger(n)&&n>0):[];}
 function hidden(name,value){const input=document.createElement('input');input.type='hidden';input.name=name;input.value=value;input.dataset.inspReturnField='1';return input;}
 function sync(){fields.hidden=!toggle.checked;panel.querySelectorAll('[data-insp-return-field]').forEach(el=>el.disabled=!toggle.checked);if(toggle.checked)resize();}
 async function load(){ready=false;const selection=ids();if(controller)controller.abort();body.replaceChildren();if(pad)pad.clear();output.value='';if(!selection.length){status.textContent='Selecione os artigos no campo habitual acima.';return;}controller=new AbortController();status.textContent='A carregar os artigos selecionados…';const url=new URL(endpoint);url.searchParams.set('type',type);selection.forEach(id=>url.searchParams.append('ids[]',String(id)));
  try{const response=await fetch(url,{credentials:'same-origin',headers:{Accept:'application/json'},signal:controller.signal});const data=await response.json();if(!response.ok)throw new Error(data.message||'Não foi possível conferir as alocações.');
   for(const row of data.rows){const tr=document.createElement('tr');tr.dataset.inspNativeKey=row.key;const choice=document.createElement('td'),name=document.createElement('td'),condition=document.createElement('td');name.textContent=row.name+(row.tag?' · '+row.tag:'');const base='insp_return_rows['+row.key+']';choice.append(hidden(base+'[token]',row.token));
    if(row.primary){const label=document.createElement('span');label.textContent='Selecionado acima';choice.append(label,hidden(base+'[selected]','1'));}else{const check=document.createElement('input');check.type='checkbox';check.name=base+'[selected]';check.value='1';check.dataset.inspReturnField='1';check.setAttribute('aria-label','Recebido: '+row.name);choice.append(check);}
    if(row.type==='asset'){condition.textContent='Usa o estado escolhido acima.';}else if(row.type==='license'){condition.textContent='Licença libertada';choice.append(hidden(base+'[condition]','good'));}else{const select=document.createElement('select');select.className='form-control';select.name=base+'[condition]';select.dataset.inspReturnField='1';select.setAttribute('aria-label','Condição: '+row.name);for(const [value,label] of [['good','Bom estado'],['damaged','Com defeito'],['repair','Para reparação']]){const option=document.createElement('option');option.value=value;option.textContent=label;select.append(option);}condition.append(select);}tr.append(choice,name,condition);body.append(tr);
   }
   const names=[...new Set(data.rows.filter(r=>r.primary).map(r=>r.responsible))];if(!signer.value&&names.length===1)signer.value=names[0];status.textContent=data.rows.length+' artigos para conferir. Só os recebidos entram no comprovativo.';ready=true;sync();
  }catch(error){if(error.name!=='AbortError'){status.textContent=error.message+' Atualize a seleção ou recarregue o formulário.';}}
 }
 function schedule(){ready=false;clearTimeout(timer);timer=setTimeout(load,100);}
 if(!fixedIds.length){form.addEventListener('change',e=>{if(e.target.matches('[name="selected_assets[]"],[name="selected_assets"]'))schedule();});if(window.jQuery)jQuery(form).on('change','[name="selected_assets[]"],[name="selected_assets"]',schedule);}
 toggle.addEventListener('change',sync);document.getElementById('insp-native-clear-signature').onclick=()=>{if(pad)pad.clear();output.value='';};window.addEventListener('resize',resize);
 body.addEventListener('change',function(){if(pad)pad.clear();output.value='';});
 form.addEventListener('submit',function(event){if(!toggle.checked)return;if(!ready||!pad||pad.isEmpty()){event.preventDefault();event.stopImmediatePropagation();alert(!ready?'Aguarde o carregamento dos artigos e confira a seleção.':'Recolha a assinatura de quem devolve antes de confirmar.');return;}output.disabled=false;output.value=pad.toDataURL('image/png');},true);
 sync();load();
});
</script>
