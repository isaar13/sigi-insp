/**
 * Testes das novas áreas do organograma completo (12 áreas) e propostas institucionais:
 * - SP-01/SP-13–18: todas as unidades, departamentos, laboratórios e analytics
 * - SP-04.07: alçadas e segregação de funções em Requisições
 * - SP-04.09/08.06: reservas de stock ligadas a requisições e consumo/libertação
 * - SP-06.05/06.06: política de retenção documental e validação de ensaio
 * - SP-11.05: mandatos funcionais com leitura auditada de eventos funcionais
 * - SP-02.08: delegação com alçada máxima
 */
import 'dotenv/config';
import {test,before,beforeEach,after} from 'node:test';
import assert from 'node:assert/strict';
import type {FastifyInstance} from 'fastify';

const testUrl=process.env.TEST_DATABASE_URL;
if(!testUrl||!new URL(testUrl).pathname.endsWith('_test'))throw Error('Defina TEST_DATABASE_URL com uma base separada cujo nome termine em _test.');
process.env.DATABASE_URL=testUrl;
process.env.SEED_PASSWORD='INSP-Teste-2026!';
process.env.UPLOAD_DIR='instance/test-uploads/node-organogram-proposals';

const {pool}=await import('../../packages/database/index.js');
const {migrate,seed}=await import('../../packages/database/cli.js');
const {buildApp}=await import('../../apps/api/src/server.js');

let app:FastifyInstance;

class Browser{
  cookies=new Map<string,string>();csrf='';
  async send(method:'GET'|'POST'|'PATCH'|'PUT'|'DELETE',url:string,body?:unknown){
    const r=await app.inject({method,url,headers:{cookie:[...this.cookies].map(([k,v])=>`${k}=${v}`).join(';'),'x-csrf-token':this.csrf},...(body===undefined?{}:{payload:body as any})});
    for(const c of r.cookies){if(c.maxAge===0)this.cookies.delete(c.name);else this.cookies.set(c.name,c.value);}
    if(url==='/api/state'&&r.statusCode===200)this.csrf=r.json().csrf;
    return r;
  }
  async state(){return(await this.send('GET','/api/state')).json();}
  async login(alias='admin',password='INSP-Teste-2026!'){await this.state();const r=await this.send('POST','/api/auth/login',{email:`${alias}@insp.test`,password});assert.equal(r.statusCode,200,r.body);await this.state();return this;}
}

before(async()=>{await migrate();app=await buildApp();});
beforeEach(async()=>{
  await pool.query('TRUNCATE stock_items,stock_categories,stock_locations,departments,users,vehicles,drivers,settings,files,login_attempts,scheduled_events,email_outbox RESTART IDENTITY CASCADE');
  await pool.query(`UPDATE procurement_governance_rules SET enforce_segregation=false,department_manager_limit=100000,authorizer_limit=500000,board_escalation_threshold=500000,allow_same_user_override_in_test=false WHERE id=true`);
  await pool.query('INSERT INTO settings(id) VALUES(true)');
  for(const [cls,years,basis] of [
    ['confidential',10,'Proposta INSP — processos clínicos/pessoais reservados (sujeita a deliberação/legislação de proteção de dados)'],
    ['institutional',5,'Proposta INSP — expediente e processos administrativos correntes (sujeita a tabela de temporalidade oficial)'],
    ['restricted',7,'Proposta INSP — documentação restrita contratual ou disciplinar (sujeita a aprovação institucional)'],
    ['public',3,'Proposta INSP — documentação pública geral (sujeita a homologação do Secretariado/Arquivo)'],
  ] as const){
    await pool.query(
      `INSERT INTO document_retention_policy(process_type_id,classification,retention_years,legal_basis,notes)
       SELECT NULL,$1,$2,$3,'Proposta para avaliação' WHERE NOT EXISTS (SELECT 1 FROM document_retention_policy WHERE process_type_id IS NULL AND classification=$1)`,
      [cls,years,basis],
    );
  }
  await seed();
});
after(async()=>{await app.close();await pool.end();});

test('initialize cria todas as 12 áreas do organograma e os 6 laboratórios específicos',async()=>{
  const admin=await new Browser().login();
  const init=await admin.send('POST','/api/institutional/initialize',{});
  assert.equal(init.statusCode,200,init.body);
  const cfg=(await admin.send('GET','/api/institutional/configuration')).json();
  assert.equal(cfg.workspaces.length,12);
  const unitNames=new Set(cfg.units.map((u:any)=>u.name));
  for(const expected of [
    'Conselho Diretivo','Conselho Consultivo','Conselho Científico','Fiscal Único',
    'Gabinete de Secretariado e Assessoria','Gabinete de Cooperação e Desenvolvimento Institucional',
    'Serviço de Promoção da Saúde e Comunicação de Risco',
    'Departamento Governação, Literacia em Saúde e Promoção da Saúde',
    'Departamento Prevenção e Comunicação de Risco',
    'Serviço de Vigilância em Saúde',
    'Centro de Operações de Emergências em Saúde Pública',
    'Gestão dos Resíduos Hospitalares e Segurança Ambiental',
    'Observatório Nacional de Saúde',
    'Laboratório de Entomologia Médica e Ambiental',
    'Laboratório de Controlo de Qualidade de Água e de Alimentos',
    'Laboratório de Virologia','Laboratório de Parasitologia','Laboratório de Microbiologia',
    'Laboratório de Sequenciação Genómica e Bioinformática',
  ]){
    assert.ok(unitNames.has(expected),`Unidade em falta: ${expected}`);
  }
});

test('novas áreas do organograma criam registos com schemas e analytics próprios',async()=>{
  const admin=await new Browser().login();
  await admin.send('POST','/api/institutional/initialize',{});
  const cfg=(await admin.send('GET','/api/institutional/configuration')).json();
  const ana=await new Browser().login('ana');
  const anaId=(await ana.state()).user.id;
  const today=(await pool.query('SELECT CURRENT_DATE d')).rows[0].d;

  for(const [code,record_type,metadata] of [
    ['consultivo','sessão consultiva',{numero_sessao:'CC-01/2026',modalidade:'ordinaria',abordagem_one_health:true,setores_participantes:['Saúde','Ambiente']}],
    ['cientifico','parecer científico',{protocolo_ref:'PROT-01',decisao_cientifica:'aprovado',avaliadores:['Dr. Teste']}],
    ['fiscal','parecer sobre contas',{exercicio:'2026',ambito:'orcamental',nivel_risco:'medio',estado_cumprimento:'pendente'}],
    ['secretariado','nota técnica',{referencia_documento:'NT-01/2026',tipo_ato:'nota_tecnica',urgencia:'urgente',classificacao:'institutional'}],
    ['promocao','campanha de promoção',{departamento_spsc:'literacia_governacao',publico_alvo:'Escolas',alcance_estimado:1200,abordagem_one_health:true}],
    ['vigilancia','ativação COESP',{nivel_ativacao_coesp:'nivel_1_alerta',comandante_incidente:'Ponto Focal',sitrep_numero:'SR-01'}],
    ['investigacao','formação / curso',{programa:'fetp',modalidade:'presencial',carga_horaria:40,participantes_certificados:18}],
    ['laboratorios','controlo de qualidade externo (EQA)',{laboratorio:'virologia',programa_eqa:'WHO-EQA',resultado_desempenho:'satisfatorio'}],
  ] as const){
    const ws=cfg.workspaces.find((w:any)=>w.code===code);
    await admin.send('POST','/api/institutional/memberships',{user_id:anaId,unit_id:ws.unit_id,responsibility:'Ponto focal de ensaio',justification:'Vínculo de teste do organograma completo',valid_from:today,valid_until:null});
    const created=await ana.send('POST',`/api/institutional/workspaces/${code}/records`,{record_type,title:`Registo ${code}`,status:'active',metadata});
    assert.equal(created.statusCode,200,`${code}: ${created.body}`);
    const analytics=await ana.send('GET',`/api/institutional/workspaces/${code}/analytics`);
    assert.equal(analytics.statusCode,200,analytics.body);
  }
});

test('SP-04.07 alçadas e segregação de funções bloqueiam dupla validação quando ativadas',async()=>{
  await pool.query("UPDATE users SET modules=ARRAY['transport','tasks','stocks','procurement','processes']");
  const admin=await new Browser().login();
  const ana=await new Browser().login('ana'),joao=await new Browser().login('joao');
  const joaoId=(await joao.state()).user.id;
  const deptId=(await ana.state()).user.department_id;
  assert.equal((await admin.send('POST','/api/procurement/grants',{user_id:joaoId,role:'department_manager',department_id:deptId,justification:'Chefia de ensaio para teste de segregação'})).statusCode,200);
  assert.equal((await admin.send('POST','/api/procurement/grants',{user_id:joaoId,role:'administrative',justification:'Análise administrativa de ensaio'})).statusCode,200);
  assert.equal((await admin.send('POST','/api/procurement/grants',{user_id:joaoId,role:'finance',justification:'Análise financeira de ensaio'})).statusCode,200);

  // Ativar modo estrito de segregação e alçada
  const gov=await admin.send('PUT','/api/procurement/governance',{enforce_segregation:true,department_manager_limit:100000,authorizer_limit:500000,board_escalation_threshold:500000,require_stock_check_for_goods:true,allow_same_user_override_in_test:false,proposal_reference:'Teste SP-04.07'});
  assert.equal(gov.statusCode,200,gov.body);

  const draft=await ana.send('POST','/api/procurement/requisitions',{request_type:'services',title:'Serviço acima da alçada',justification:'Necessidade de teste',priority:'normal',estimated_value:600000,items:[{description:'Auditoria externa',specifications:'',quantity:1,unit:'serviço',estimated_unit_value:600000}]});
  assert.equal(draft.statusCode,200,draft.body);
  const reqId=draft.json().id;
  assert.equal((await ana.send('POST',`/api/procurement/requisitions/${reqId}/submit`,{version:1})).statusCode,200);
  const dRes=await joao.send('GET',`/api/procurement/requisitions/${reqId}`);
  assert.equal(dRes.statusCode,200,dRes.body);
  let d=dRes.json();
  assert.ok(d.governance_alerts.length>=1,'Deve alertar sobre valor acima da alçada');
  // Avançar validation -> administrative_review
  assert.equal((await joao.send('POST',`/api/procurement/requisitions/${reqId}/transition`,{version:d.requisition.version,decision:'advance',note:'Validado pelo serviço'})).statusCode,200);
  // Avançar administrative_review -> financial_review
  d=(await joao.send('GET',`/api/procurement/requisitions/${reqId}`)).json();
  assert.equal((await joao.send('POST',`/api/procurement/requisitions/${reqId}/transition`,{version:d.requisition.version,decision:'advance',note:'Validado administrativo'})).statusCode,200);
  // Tentar avançar financial_review com o MESMO utilizador joao deve retornar 403 (segregação!)
  d=(await joao.send('GET',`/api/procurement/requisitions/${reqId}`)).json();
  assert.equal((await joao.send('POST',`/api/procurement/requisitions/${reqId}/record`,{field:'budget_reference',value:'CAB-01',version:d.requisition.version})).statusCode,200);
  d=(await joao.send('GET',`/api/procurement/requisitions/${reqId}`)).json();
  const blocked=await joao.send('POST',`/api/procurement/requisitions/${reqId}/transition`,{version:d.requisition.version,decision:'advance',note:'Tentativa de dupla validação'});
  assert.equal(blocked.statusCode,403,blocked.body);
});

test('SP-04.09 / SP-08.06 reservas de stock e consumo ligado à requisição',async()=>{
  await pool.query("UPDATE users SET modules=ARRAY['transport','tasks','stocks','procurement','processes']");
  const admin2=await new Browser().login();
  const adminUser=(await admin2.state()).user;
  const catId=(await pool.query('SELECT id FROM stock_categories LIMIT 1')).rows[0].id;
  const locRes=await admin2.send('POST','/api/stocks/locations',{name:'Armazém Central Teste',department_id:adminUser.department_id,active:true});
  assert.equal(locRes.statusCode,200,locRes.body);
  const itemRes=await admin2.send('POST','/api/stocks/items',{code:'LAB-R01',name:'Reagente PCR',category_id:catId,unit:'frasco',minimum:2,track_lots:true,expiry_required:false,notes:'',active:true});
  assert.equal(itemRes.statusCode,200,itemRes.body);
  const movRes=await admin2.send('POST','/api/stocks/movements',{kind:'entry',item_id:itemRes.json().id,location_id:locRes.json().id,lot_number:'L100',expiry:null,quantity:10,reason:'Entrada inicial de teste'});
  assert.equal(movRes.statusCode,200,movRes.body);
  const batchId=(await pool.query('SELECT id FROM stock_batches LIMIT 1')).rows[0].id;

  const req=await admin2.send('POST','/api/procurement/requisitions',{request_type:'goods',title:'Pedido de reagentes',justification:'Ensaio',priority:'normal',estimated_value:5000,items:[{description:'Reagente PCR',specifications:'',quantity:4,unit:'frasco',estimated_unit_value:1250}]});
  assert.equal(req.statusCode,200,req.body);
  const reqId=req.json().id;
  // Reservar 4 unidades
  const res=await admin2.send('POST',`/api/procurement/requisitions/${reqId}/stock-reservations`,{batch_id:batchId,quantity:4,notes:'Reserva de teste'});
  assert.equal(res.statusCode,200,res.body);
  // Tentar reservar mais 7 (excede disponível 6) -> 409
  const over=await admin2.send('POST',`/api/procurement/requisitions/${reqId}/stock-reservations`,{batch_id:batchId,quantity:7,notes:'Excesso'});
  assert.equal(over.statusCode,409);
  // Consumir reserva -> cria stock_movement com origin_requisition_id
  const consume=await admin2.send('POST',`/api/stock-reservations/${res.json().reservation.id}/consume`,{recipient:'Laboratório de Virologia',reason:'Entrega da requisição'});
  assert.equal(consume.statusCode,200,consume.body);
  const movs=(await admin2.send('GET',`/api/stocks/movements/by-requisition/${reqId}`)).json();
  assert.equal(movs.movements.length,1);
  assert.equal(Number(movs.movements[0].quantity),4);
});

test('SP-06.05/06 e SP-11.05 retenção documental, validação de ensaio e mandatos funcionais',async()=>{
  await pool.query("UPDATE users SET modules=ARRAY['transport','tasks','stocks','procurement','processes']");
  const admin2=await new Browser().login();
  const ana=await new Browser().login('ana');
  const anaId=(await ana.state()).user.id;

  // Validar circuitos propostos para ensaio e ajustar política de retenção
  const val=await admin2.send('POST','/api/processes/types/validate-proposals',{reference:'PROPOSTA-2026'});
  assert.equal(val.statusCode,200,val.body);
  const polRes=await admin2.send('GET','/api/processes/retention-policies');
  assert.equal(polRes.statusCode,200,polRes.body);
  const policies=polRes.json();
  assert.ok(policies.policies.length>=4);
  const upd=await admin2.send('PUT',`/api/processes/retention-policies/${policies.policies[0].id}`,{retention_years:12,legal_basis:'Proposta INSP 2026',notes:'Ajustado em teste'});
  assert.equal(upd.statusCode,200,upd.body);

  // Mandato funcional para ana consultar auditoria completa
  assert.equal((await ana.send('GET','/api/audit')).statusCode,403);
  const today=(await pool.query('SELECT CURRENT_DATE d')).rows[0].d;
  const grant=await admin2.send('POST','/api/institutional/mandates',{user_id:anaId,mandate_type:'auditoria_funcional',scope_code:null,justification:'Mandato de auditoria funcional para testes institucionais',valid_from:today,valid_until:null});
  assert.equal(grant.statusCode,200,grant.body);
  const auditRes=await ana.send('GET','/api/audit?entity=process_types');
  assert.equal(auditRes.statusCode,200,auditRes.body);
  assert.ok(auditRes.json().entries.length>=1);
  // Revogar mandato -> volta a 403
  await admin2.send('POST',`/api/institutional/mandates/${grant.json().mandate.id}/revoke`,{reason:'Fim da verificação funcional'});
  assert.equal((await ana.send('GET','/api/audit')).statusCode,403);
});

test('moduleGovernance mapeia todos os 7 módulos partilhados do Portal para áreas válidas do organograma',async()=>{
  const {modules}=await import('../../packages/shared/index.js');
  const {moduleGovernance,workspaceApps,workspaceCodes}=await import('../../packages/shared/institutional.js');
  const validAreas=new Set<string>(['transversal',...workspaceCodes]);
  for(const mod of modules){
    const gov=moduleGovernance[mod];
    assert.ok(gov,`Falta tutela para módulo ${mod}`);
    assert.ok(validAreas.has(gov.ownerArea),`ownerArea inválido em ${mod}: ${gov.ownerArea}`);
    assert.ok(gov.ownerUnit.length>=5,`ownerUnit curto em ${mod}`);
    assert.ok(gov.portalTag.length>=5,`portalTag curto em ${mod}`);
  }
  for(const code of workspaceCodes){
    const info=workspaceApps[code];
    assert.ok(info,`Falta workspaceApps para ${code}`);
    assert.ok(info.subunits.length>=1,`Faltam subunidades em ${code}`);
  }
  assert.equal(moduleGovernance.transport.ownerArea,'saf');
  assert.equal(moduleGovernance.stocks.ownerArea,'saf');
  assert.equal(moduleGovernance.procurement.ownerArea,'saf');
  assert.equal(moduleGovernance.patrimonio.ownerArea,'saf');
  assert.equal(moduleGovernance.suporte.ownerArea,'saf');
  assert.equal(moduleGovernance.processes.ownerArea,'secretariado');
  assert.equal(moduleGovernance.tasks.ownerArea,'conselho');
});

test('workspace devolve subunidades (departamentos/laboratórios) e filtra registos e exportação por unit_id',async()=>{
  const admin=await new Browser().login();
  await admin.send('POST','/api/institutional/initialize',{});
  const cfg=(await admin.send('GET','/api/institutional/configuration')).json();
  const slsp=cfg.workspaces.find((w:any)=>w.code==='laboratorios');
  const micro=cfg.units.find((u:any)=>u.name==='Laboratório de Microbiologia');
  const viro=cfg.units.find((u:any)=>u.name==='Laboratório de Virologia');
  assert.ok(micro&&viro);
  const adminId=(await admin.state()).user.id;
  const today=(await pool.query('SELECT CURRENT_DATE d')).rows[0].d;
  await admin.send('POST','/api/institutional/memberships',{user_id:adminId,unit_id:slsp.unit_id,responsibility:'Teste subunidades',justification:'Validação de separadores por laboratório',valid_from:today,valid_until:null});
  await admin.send('POST','/api/institutional/workspaces/laboratorios/records',{record_type:'unidade laboratorial',title:'Ensaio Microbiologia',status:'active',unit_id:micro.id,metadata:{codigo_unidade:'MICRO'}});
  await admin.send('POST','/api/institutional/workspaces/laboratorios/records',{record_type:'unidade laboratorial',title:'Ensaio Virologia',status:'active',unit_id:viro.id,metadata:{codigo_unidade:'VIRO'}});
  const ws=(await admin.send('GET','/api/institutional/workspaces/laboratorios')).json();
  assert.equal(ws.subunits.length,6);
  const microSub=ws.subunits.find((s:any)=>s.id===micro.id);
  assert.equal(microSub.record_count,1);
  const filtered=(await admin.send('GET',`/api/institutional/workspaces/laboratorios/records?unit_id=${micro.id}`)).json();
  assert.equal(filtered.total,1);
  assert.equal(filtered.records[0].title,'Ensaio Microbiologia');
  const exported=await admin.send('GET',`/api/institutional/workspaces/laboratorios/records/export?format=json&unit_id=${viro.id}`);
  assert.equal(exported.statusCode,200);
  assert.equal(exported.json().total,1);
  assert.equal(exported.json().records[0].title,'Ensaio Virologia');
});

test('operations do cockpit SAF devolve filas autorizadas e isola módulos e confidencialidade',async()=>{
  const admin=await new Browser().login();
  await admin.send('POST','/api/institutional/initialize',{});
  const cfg=(await admin.send('GET','/api/institutional/configuration')).json();
  const saf=cfg.workspaces.find((w:any)=>w.code==='saf');
  const today=(await pool.query('SELECT CURRENT_DATE d')).rows[0].d;

  // Ana tem apenas transport/tasks no seed por omissão -> sem procurement/stocks/processes
  const ana=await new Browser().login('ana');
  const anaId=(await ana.state()).user.id;
  const adminId=(await admin.state()).user.id;
  await admin.send('POST','/api/institutional/memberships',{user_id:anaId,unit_id:saf.unit_id,responsibility:'Teste SAF',justification:'Verificação de isolamento do cockpit SAF',valid_from:today,valid_until:null});
  await admin.send('POST','/api/institutional/memberships',{user_id:adminId,unit_id:saf.unit_id,responsibility:'Admin SAF',justification:'Verificação completa do cockpit SAF',valid_from:today,valid_until:null});

  const anaOps=await ana.send('GET','/api/institutional/workspaces/saf/operations');
  assert.equal(anaOps.statusCode,200,anaOps.body);
  assert.equal(anaOps.json().procurement.enabled,false);
  assert.equal(anaOps.json().stocks.enabled,false);
  assert.equal(anaOps.json().processes.enabled,false);
  assert.equal(anaOps.json().transport.enabled,true);

  await pool.query("UPDATE users SET modules=ARRAY['transport','tasks','stocks','procurement','processes'] WHERE email='admin@insp.test'");
  const adminOps=await admin.send('GET','/api/institutional/workspaces/saf/operations');
  assert.equal(adminOps.statusCode,200,adminOps.body);
  assert.equal(adminOps.json().procurement.enabled,true);
  assert.equal(adminOps.json().stocks.enabled,true);
  assert.equal(adminOps.json().processes.enabled,true);
  assert.equal(adminOps.json().tasks.enabled,true);
});
