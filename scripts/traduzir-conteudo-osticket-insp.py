"""Add Portuguese translations for existing welcome pages, preserving originals."""
import json
import subprocess
from datetime import datetime, timezone

ssh = ['ssh','-o','BatchMode=yes','-o','ConnectTimeout=8','-o','StrictHostKeyChecking=yes','-o','HostKeyAlias=10.72.48.198','inspadmin@10.72.48.223']
bootstrap = r"""<?php $_SERVER['REMOTE_ADDR']='127.0.0.1'; $_SERVER['REQUEST_METHOD']='GET'; $_SERVER['SCRIPT_NAME']='/insp-cli.php'; define('NOOP_SESSION',true); chdir('/var/www/html'); require 'main.inc.php'; $pages=['landing'=>$cfg->getLandingPage(),'banner-staff'=>Page::lookupByType('banner-staff')]; """
def php(code):
    diagnostics = r"set_exception_handler(function($e){fwrite(STDERR, get_class($e).': '.$e->getMessage().PHP_EOL); exit(1);});"
    result = subprocess.run(ssh+['docker exec -i insp-osticket-web-1 php'],input=bootstrap+diagnostics+code,text=True,capture_output=True)
    if result.returncode:
        raise RuntimeError(result.stdout + result.stderr)
    return json.loads(result.stdout)

snapshot = php(r"""$out=[]; foreach($pages as $type=>$page) { if (!$page) throw new Exception('Missing page'); $out[$type]=['id'=>$page->getId(),'name'=>$page->getName(),'body'=>$page->getBody(),'translations'=>[]]; foreach($page->getAllTranslations() as $t) $out[$type]['translations'][]=['id'=>$t->id,'lang'=>$t->lang,'text'=>$t->getComplex()]; } echo json_encode($out,JSON_UNESCAPED_UNICODE);""")
backup = '/home/inspadmin/.osticket-branding-backups/content-before-pt-'+datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')+'.json'
subprocess.run(ssh+['umask 077; cat > '+backup],input=json.dumps(snapshot,ensure_ascii=False,indent=2),text=True,check=True)
result = php(r"""
$translations=[
 'landing'=>['name'=>'Bem-vindo ao Centro de Suporte INSP','body'=>'<h1>Bem-vindo ao Centro de Suporte INSP</h1><p>Registe os seus pedidos de apoio técnico e acompanhe a sua resolução. Cada pedido recebe um número único, que permite consultar o estado e o histórico das respostas.</p><p>Para abrir um pedido, indique um endereço de correio eletrónico válido e descreva a situação com o detalhe necessário.</p>'],
 'banner-staff'=>['name'=>'Autenticação necessária','body'=>'']
];
db_query('START TRANSACTION');
try {
 $ids=[];
 foreach($pages as $type=>$page) {
   $exists=false; foreach($page->getAllTranslations() as $t) if($t->lang==='pt_PT') $exists=true;
   if($exists) continue;
   $t=CustomDataTranslation::create(['type'=>'article','object_hash'=>$page->getTranslateTag('name:body'),'lang'=>'pt_PT','text'=>$translations[$type],'revision'=>1,'agent_id'=>1,'updated'=>SqlFunction::NOW()]);
   if(!$t->save()) throw new Exception('Cannot save Portuguese content');
   $ids[$type]=$t->id;
 }
 db_query('COMMIT'); echo json_encode(['translation_ids'=>$ids]);
} catch(Throwable $e) { db_query('ROLLBACK'); throw $e; }
""")
print(json.dumps({'backup':backup,**result},ensure_ascii=False))
