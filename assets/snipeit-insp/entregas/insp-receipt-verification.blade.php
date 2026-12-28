<!doctype html>
<html lang="pt"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>INSP · Verificar comprovativo</title>
<style>body{margin:0;background:#f5f8fc;color:#203b52;font:16px/1.6 system-ui,sans-serif}main{max-width:680px;margin:48px auto;padding:32px;background:white;border:1px solid #d7e2ec;border-top:5px solid #087fba;border-radius:12px}h1{font-size:25px;color:#153f60}h2{font-size:19px}.state{padding:12px 16px;background:#e4f7ee;color:#14643c;border-radius:8px}.bad{background:#fff0ef;color:#a62623}code{display:block;overflow-wrap:anywhere;padding:12px;background:#f5f8fc;font-size:13px}label{display:block;font-weight:600}input{display:block;margin:12px 0;max-width:100%}button{background:#087fba;color:white;border:0;border-radius:7px;padding:12px 20px;font:inherit;cursor:pointer}small{color:#52647a}@media(max-width:750px){main{margin:16px;padding:22px}}</style></head><body><main>
<strong>INSP · Instituto Nacional de Saúde Pública Cabo Verde</strong>
<h1>Verificação do comprovativo de entrega</h1>
<p class="state">Comprovativo assinado registado no INSP</p>
<p><strong>Referência:</strong> {{ $reference }}<br><strong>Aceitação registada em:</strong> {{ $acceptedAt }}</p>
<p>O QR code identifica o registo. Para confirmar que o conteúdo não foi alterado, compare o seu ficheiro PDF com o original guardado no Snipe-IT.</p>
<h2>Comparar o ficheiro PDF</h2>
@if ($matches === true)<p class="state" role="status">O PDF corresponde exatamente ao original guardado no INSP.</p>@elseif ($matches === false)<p class="state bad" role="alert">O PDF não corresponde ao original guardado no INSP.</p>@endif
@if ($errors->any())<p class="state bad">Selecione um PDF válido até 20 MB.</p>@endif
<form method="post" enctype="multipart/form-data">@csrf<label for="receipt">Comprovativo em PDF</label><input id="receipt" type="file" name="receipt" accept="application/pdf,.pdf" required><button type="submit">Verificar ficheiro</button></form>
<p><small>O ficheiro enviado serve apenas para comparação e não é guardado no inventário.</small></p>
<h2>Identificador do original · SHA-256</h2><code>{{ $hash }}</code>
<p><small>A consulta não apresenta dados pessoais nem permite descarregar o comprovativo.</small></p>
</main></body></html>
