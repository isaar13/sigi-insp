// Idempotente e exclusivo da base local insp_dev:
// 1) Executa POST /api/institutional/initialize (12 áreas, departamentos e 6 laboratórios)
// 2) Associa admin@insp.test (utilizador de teste/apresentação) e responsáveis às respetivas áreas
// 3) Regista pontos focais em /piloto para todas as 12 áreas
// 4) Valida tipos de processos propostos para ensaio (PROPOSTA-ENSAIO-2026)
// 5) Cria 1 registo de exemplo nas áreas que ainda não tenham registos (para demonstração)
import 'dotenv/config';
import assert from 'node:assert/strict';
import {pool} from '../build/packages/database/index.js';
import {buildApp} from '../build/apps/api/src/server.js';
import {hash,token} from '../build/apps/api/src/security.js';
import {workspaceCodes} from '../build/packages/shared/institutional.js';

const url=new URL(process.env.DATABASE_URL||'');
assert(
 process.platform==='linux'&&['127.0.0.1','localhost'].includes(url.hostname)&&url.port==='55432'&&url.pathname==='/insp_dev',
 'Este procedimento é exclusivo da base local de desenvolvimento insp_dev.'
);

const today=new Date().toISOString().slice(0,10);
const rawSession=token();
const sessionHash=hash(rawSession);
const csrfToken=token();

const app=await buildApp();
let adminId=null;

async function callApi(method,endpoint,payload){
 const headers={cookie:`insp_session=${rawSession}`};
 if(!['GET','HEAD','OPTIONS'].includes(method))headers['x-csrf-token']=csrfToken;
 const response=await app.inject({
  method,
  url:endpoint,
  headers,
  ...(payload===undefined?{}:{payload}),
 });
 const body=response.json();
 if(response.statusCode<200||response.statusCode>=300){
  throw new Error(`${method} ${endpoint} -> ${response.statusCode}: ${JSON.stringify(body)}`);
 }
 return body;
}

try{
 const admin=(await pool.query(
  `SELECT u.id FROM users u JOIN user_roles r ON r.user_id=u.id
   WHERE u.email='admin@insp.test' AND r.role='admin' AND u.active AND u.deleted_at IS NULL LIMIT 1`
 )).rows[0];
 assert(admin,'Utilizador admin@insp.test não encontrado na insp_dev.');
 adminId=admin.id;

 await pool.query(
  `INSERT INTO sessions(token_hash,user_id,csrf,expires_at)
   VALUES($1,$2,$3,now()+interval '15 minutes')`,
  [sessionHash,adminId,csrfToken]
 );

 // 1) Preparar todas as áreas do organograma
 const initRes=await callApi('POST','/api/institutional/initialize');

 // Consultar configuração e utilizadores ativos
 const config=await callApi('GET','/api/institutional/configuration');
 const users=(await pool.query('SELECT id,name,email,active FROM users WHERE active=true AND deleted_at IS NULL ORDER BY id')).rows;
 const byEmail=new Map(users.map(u=>[u.email.toLowerCase(),u]));
 const workspaceUnitByCode=new Map(config.workspaces.map(w=>[w.code,w.unit_id]));
 const unitByName=new Map(config.units.map(u=>[u.name,u]));

 const hasMembership=(userId,unitId)=>config.memberships.some(
  m=>m.user_id===userId&&m.unit_id===unitId&&m.revoked_at===null&&(m.valid_until===null||String(m.valid_until).slice(0,10)>=today)
 );

 async function ensureMembership(userId,unitId,responsibility,justification){
  if(!userId||!unitId)return false;
  if(hasMembership(userId,unitId))return false;
  await callApi('POST','/api/institutional/memberships',{
   user_id:userId,
   unit_id:unitId,
   responsibility,
   justification,
   valid_from:today,
   valid_until:null,
  });
  config.memberships.push({user_id:userId,unit_id:unitId,revoked_at:null,valid_until:null});
  return true;
 }

 const createdMemberships=[];

 // 2a) Dar acesso de teste/apresentação ao Administrador INSP (admin@insp.test) nas 12 áreas
 for(const code of workspaceCodes){
  const unitId=workspaceUnitByCode.get(code);
  const unit=config.units.find(u=>u.id===unitId);
  if(code==='laboratorios'){
   // Se admin já tem um laboratório filho ou SLSP, garantir SLSP para visão completa da área
   const added=await ensureMembership(
    adminId,
    unitId,
    'Administrador de testes e validação institucional (SLSP)',
    'Acesso de apresentação e recolha de feedback nas 12 áreas do organograma INSP.'
   );
   if(added)createdMemberships.push({email:'admin@insp.test',area:code,unit:unit?.name});
  }else{
   const added=await ensureMembership(
    adminId,
    unitId,
    `Validação e apresentação institucional (${code})`,
    'Acesso de apresentação e recolha de feedback nas 12 áreas do organograma INSP.'
   );
   if(added)createdMemberships.push({email:'admin@insp.test',area:code,unit:unit?.name});
  }
 }

 // 2b) Associar responsáveis/utilizadores existentes na insp_dev às respetivas áreas do organograma
 const plannedAssignments=[
  {email:'wilson.c.correia@insp.gov.cv',code:'investigacao',resp:'Diretor do Serviço de Investigação, Ciência, Inovação e Formação'},
  {email:'catarina.veiga@gov.cv',code:'promocao',resp:'Diretora do Serviço de Promoção da Saúde e Comunicação de Risco'},
  {email:'ngibo.fernandes@govcv.gov.cv',code:'vigilancia',resp:'Diretora do Serviço de Vigilância em Saúde'},
  {email:'ngibo.fernandes@govcv.gov.cv',code:'observatorio',resp:'Coordenação do Observatório Nacional de Saúde (SVS)'},
  {email:'silvania.leal@insp.gov.cv',code:'laboratorios',resp:'Diretora do Serviço de Laboratórios de Saúde Pública'},
  {email:'regina.rodrigues@insp.gov.cv',code:'cooperacao',resp:'Responsável do Gabinete de Cooperação e Desenvolvimento Institucional'},
  {email:'sandra.h.brito@insp.gov.cv',code:'saf',resp:'Responsável provisória pelo Serviço de Administração e Finanças'},
  {email:'jailson.slopes@insp.gov.cv',code:'conselho',resp:'Vogal do Conselho Diretivo'},
 ];

 for(const item of plannedAssignments){
  const user=byEmail.get(item.email);
  const unitId=workspaceUnitByCode.get(item.code);
  const unit=config.units.find(u=>u.id===unitId);
  if(!user||!unitId)continue;
  const added=await ensureMembership(
   user.id,
   unitId,
   item.resp,
   'Vínculo organizacional conforme Deliberação n.º 18/CD-INSP/2026 e organograma INSP.'
  );
  if(added)createdMemberships.push({email:user.email,area:item.code,unit:unit?.name});
 }

 // 3) Registar pontos focais em /piloto para todas as 12 áreas
 const focalPlan=[
  {code:'conselho',email:'sandra.h.brito@insp.gov.cv',role:'focal_point',notes:'Presidência do Conselho Diretivo — recolha de feedback estratégico'},
  {code:'conselho',email:'admin@insp.test',role:'validator',notes:'Administrador de testes para demonstração da área'},
  {code:'consultivo',email:'admin@insp.test',role:'focal_point',notes:'Ponto focal de ensaio — Conselho Consultivo (aguarda nomeação formal)'},
  {code:'consultivo',email:'sandra.h.brito@insp.gov.cv',role:'validator',notes:'Validação institucional de atas e recomendações multissetoriais'},
  {code:'cientifico',email:'wilson.c.correia@insp.gov.cv',role:'validator',notes:'Articulação técnica SICIF ↔ Conselho Científico'},
  {code:'cientifico',email:'admin@insp.test',role:'focal_point',notes:'Ponto focal de ensaio — Conselho Científico'},
  {code:'fiscal',email:'admin@insp.test',role:'focal_point',notes:'Ponto focal de ensaio — Fiscal Único (pareceres e fiscalização)'},
  {code:'fiscal',email:'sandra.h.brito@insp.gov.cv',role:'observer',notes:'Acompanhamento de recomendações de auditoria'},
  {code:'secretariado',email:'elisabete.lima@insp.gov.cv',role:'validator',notes:'Validação de expediente e agenda da Presidência'},
  {code:'secretariado',email:'admin@insp.test',role:'focal_point',notes:'Ponto focal de ensaio — Gabinete de Secretariado e Assessoria'},
  {code:'cooperacao',email:'regina.rodrigues@insp.gov.cv',role:'focal_point',notes:'GCDI — validação de parceiros, acordos e projetos de cooperação'},
  {code:'investigacao',email:'wilson.c.correia@insp.gov.cv',role:'focal_point',notes:'SICIF — validação de I&D, formação e estágios'},
  {code:'promocao',email:'catarina.veiga@gov.cv',role:'focal_point',notes:'SPSCR — validação de literacia, campanhas e comunicação de risco'},
  {code:'vigilancia',email:'ngibo.fernandes@govcv.gov.cv',role:'focal_point',notes:'SVS — validação de vigilância, COESP e resíduos hospitalares'},
  {code:'observatorio',email:'ngibo.fernandes@govcv.gov.cv',role:'focal_point',notes:'Observatório Nacional de Saúde — indicadores e fontes de dados'},
  {code:'laboratorios',email:'silvania.leal@insp.gov.cv',role:'focal_point',notes:'SLSP — validação dos 6 laboratórios, equipamentos e EQA'},
  {code:'saf',email:'ana.barros@insp.gov.cv',role:'focal_point',notes:'SAF / Património e Stocks — validação administrativa e compras'},
  {code:'saf',email:'veronica.broges@insp.go.cv',role:'focal_point',notes:'SAF / Recursos Humanos — validação de mapas de pessoal e licenças'},
  {code:'saf',email:'sandra.h.brito@insp.gov.cv',role:'validator',notes:'Responsável provisória do SAF'},
 ];

 const savedFocals=[];
 for(const fp of focalPlan){
  const user=byEmail.get(fp.email);
  if(!user)continue;
  await callApi('POST','/api/pilot/focal-points',{
   workspace_code:fp.code,
   user_id:user.id,
   role:fp.role,
   notes:fp.notes,
  });
  savedFocals.push({workspace:fp.code,email:user.email,role:fp.role});
 }

 // 4) Validar tipos de processos propostos para ensaio em /processos
 const validatedTypes=await callApi('POST','/api/processes/types/validate-proposals',{
  validation_reference:'PROPOSTA-ENSAIO-2026',
 });

 // 5) Seed 1 registo de demonstração apenas em áreas que atualmente tenham 0 registos ativos
 const sampleRecords={
  conselho:{
   record_type:'deliberação',
   title:'[Proposta] Plano de Teste das 12 Áreas do Organograma INSP',
   description:'Registo de demonstração para apresentação do Conselho Diretivo e recolha de feedback institucional.',
   status:'active',
   unit_name:'Conselho Diretivo',
   start_date:today,
   metadata:{origem:'Conselho Diretivo',despacho_numero:'PROP-01/CD-INSP/2026',data_despacho:today,publicado_bo:false},
  },
  consultivo:{
   record_type:'sessão consultiva',
   title:'[Proposta] 1.ª Sessão Consultiva Multissetorial One Health',
   description:'Exemplo de registo para validar campos de participação intersetorial e acolhimento de pareceres.',
   status:'scheduled',
   unit_name:'Conselho Consultivo',
   start_date:today,
   metadata:{numero_sessao:'SC-01/2026',modalidade:'ordinaria',abordagem_one_health:true,setores_participantes:['Saúde','Agricultura e Ambiente','Proteção Civil'],local:'Sala de Conferências do INSP'},
  },
  cientifico:{
   record_type:'parecer científico',
   title:'[Proposta] Avaliação Científica — Protocolo de Vigilância Arboviroses',
   description:'Registo de exemplo para testar avaliação metodológica e articulação ética com a CNECV.',
   status:'active',
   unit_name:'Conselho Científico',
   start_date:today,
   metadata:{protocolo_ref:'PROT-CC-2026-01',area_cientifica:'Entomologia e Arboviroses',codigo_etica_cnecv:'CNECV-ENSAIO-2026',avaliadores:['Conselho Científico INSP'],decisao_cientifica:'em_avaliacao'},
  },
  fiscal:{
   record_type:'verificação patrimonial',
   title:'[Proposta] Verificação Orçamental e Patrimonial — Ciclo Piloto',
   description:'Registo de ensaio para validar pareceres do Fiscal Único, prazos de regularização e auditoria.',
   status:'active',
   unit_name:'Fiscal Único',
   start_date:today,
   metadata:{exercicio:'2026',ambito:'patrimonial',nivel_risco:'baixo',estado_cumprimento:'em_curso',referencia_relatorio:'FU-ENSAIO-2026/01'},
  },
  secretariado:{
   record_type:'nota técnica',
   title:'[Proposta] Circuito de Despacho e Assessoria Jurídica da Presidência',
   description:'Exemplo para testar classificação documental, urgência e encaminhamento de expediente.',
   status:'active',
   unit_name:'Gabinete de Secretariado e Assessoria',
   start_date:today,
   metadata:{referencia_documento:'GSA-NT-01/2026',tipo_ato:'nota_tecnica',remetente_destinatario:'Conselho Diretivo',urgencia:'normal',classificacao:'institutional',despacho_associado:'PROP-01/CD-INSP/2026'},
  },
  cooperacao:{
   record_type:'projeto de cooperação',
   title:'[Proposta] Cooperação Técnica CPLP / IANPHI — Capacitação Laboratorial',
   description:'Exemplo para testar registo de parceiros internacionais, acordos e contrapartida institucional.',
   status:'active',
   unit_name:'Gabinete de Cooperação e Desenvolvimento Institucional',
   start_date:today,
   metadata:{codigo_projeto:'GCDI-2026-01',financiador:'Rede IANPHI / Parceiros',ponto_focal_externo:'Coordenação Internacional',estado_execucao:'execucao'},
  },
  investigacao:{
   record_type:'projeto científico',
   title:'[Proposta] Estudo de Seroprevalência e Capacitação em Saúde Pública',
   description:'Exemplo para validar os campos de I&D, formação em serviço e estágios no SICIF.',
   status:'active',
   unit_name:'Departamento de Desenvolvimento da Investigação, Ciência e Inovação',
   start_date:today,
   metadata:{codigo:'SICIF-2026-01',area_cientifica:'Epidemiologia Aplicada',aprovacao_etica:'Pendente CNECV',departamento:'investigacao'},
  },
  promocao:{
   record_type:'campanha de promoção',
   title:'[Proposta] Campanha Nacional de Literacia em Saúde e Prevenção de Dengue',
   description:'Registo de exemplo para testar campanhas IEC, municípios saudáveis e comunicação de risco.',
   status:'active',
   unit_name:'Serviço de Promoção da Saúde e Comunicação de Risco',
   start_date:today,
   metadata:{departamento_spsc:'literacia_governacao',publico_alvo:'Comunidades urbanas e escolas',canal_difusao:'Rádio, Redes Sociais e Cartazes',municipios_abrangidos:['Praia','Mindelo','Santa Catarina']},
  },
  vigilancia:{
   record_type:'ativação COESP',
   title:'[Proposta] Prontidão COESP e Monitorização de Resíduos Hospitalares',
   description:'Exemplo para validar eventos epidemiológicos, ativações COESP e segurança ambiental.',
   status:'active',
   unit_name:'Centro de Operações de Emergências em Saúde Pública',
   start_date:today,
   metadata:{nivel_ativacao_coesp:'prontidao',comandante_incidente:'Ngibo Mubeta Fernandes',equipa_resposta_rapida:['SVS','SLSP','COESP'],sitrep_numero:'SITREP-ENSAIO-01',ilha_municipio:'Nacional (Cabo Verde)'},
  },
  observatorio:{
   record_type:'indicador',
   title:'[Proposta] Painel de Indicadores Prioritários de Saúde Pública (ONSP)',
   description:'Exemplo para validar metadados de indicadores, periodicidade e fontes institucionais.',
   status:'active',
   unit_name:'Observatório Nacional de Saúde',
   start_date:today,
   metadata:{codigo_indicador:'ONSP-IND-01',periodicidade:'mensal',fonte_primaria:'SVS / SLSP',dimensao:'Vigilância Epidemiológica'},
  },
  laboratorios:{
   record_type:'controlo de qualidade externo (EQA)',
   title:'[Proposta] Painel de Avaliação Externa da Qualidade (SLSP — 6 Laboratórios)',
   description:'Exemplo para validar rastreio dos 6 laboratórios, calibrações e painéis EQA.',
   status:'active',
   unit_name:'Laboratório de Microbiologia',
   start_date:today,
   metadata:{laboratorio:'microbiologia',programa_eqa:'OMS / UK NEQAS (ensaio)',entidade_organizadora:'OMS / OOAS',ciclo_ronda:'2026-R1',resultado_desempenho:'pendente'},
  },
  saf:{
   record_type:'acompanhamento administrativo',
   title:'[Proposta] Plano de Gestão RH, Compras e Património — Ensaio SAF',
   description:'Exemplo para validar acompanhamento de recursos humanos e execução financeira/patrimonial.',
   status:'active',
   unit_name:'Departamento de Gestão Administrativa, Financeira e Patrimonial',
   start_date:today,
   metadata:{periodo:'2026',rubrica:'Gestão Administrativa e Patrimonial',observacoes:'Em validação na apresentação institucional.'},
  },
 };

 const seededRecords=[];
 for(const code of workspaceCodes){
  const existing=await callApi('GET',`/api/institutional/workspaces/${code}/records`);
  if(Array.isArray(existing.records)&&existing.records.length===0){
   const sample=sampleRecords[code];
   const targetUnit=unitByName.get(sample.unit_name)?.id??workspaceUnitByCode.get(code)??null;
   const created=await callApi('POST',`/api/institutional/workspaces/${code}/records`,{
    record_type:sample.record_type,
    title:sample.title,
    description:sample.description,
    status:sample.status,
    unit_id:targetUnit,
    start_date:sample.start_date,
    metadata:sample.metadata,
   });
   seededRecords.push({workspace:code,id:created.id,title:sample.title});
  }
 }

  // 5b) Alinhar acessos de teste aos módulos partilhados (DGAFP, DGRH, SAF, SLSP e admin de testes)
  const moduleAlignments=[
   {email:'ana.barros@insp.gov.cv',modules:['transport','tasks','stocks','procurement','processes','patrimonio'],stockRole:'manager',reason:'DGAFP (SAF): gestão de transportes, stocks centrais, requisições, património e expediente geral'},
   {email:'veronica.broges@insp.go.cv',modules:['transport','tasks','processes','procurement'],stockRole:null,reason:'DGRH (SAF): processos de pessoal, férias/ausências e tarefas do departamento'},
   {email:'sandra.h.brito@insp.gov.cv',modules:['processes','tasks','transport','stocks','procurement','patrimonio'],stockRole:null,reason:'Presidência / SAF provisória: supervisão de aquisições, processos, stocks e património'},
   {email:'silvania.leal@insp.gov.cv',modules:['tasks','stocks','procurement','patrimonio'],stockRole:null,reason:'SLSP: articulação em requisições laboratoriais, reagentes e equipamentos científicos'},
  ];

  const updatedModuleUsers=[];
  for(const cfgUser of moduleAlignments){
   const u=(await pool.query('SELECT id,modules,stock_role FROM users WHERE email=$1 AND active=true AND deleted_at IS NULL',[cfgUser.email])).rows[0];
   if(!u)continue;
   const nextModules=[...new Set([...(u.modules||[]),...cfgUser.modules])];
   const nextStockRole=cfgUser.stockRole??u.stock_role;
   const changed=nextModules.length!==(u.modules||[]).length||nextStockRole!==u.stock_role;
   if(changed){
    await pool.query('UPDATE users SET modules=$2::text[],stock_role=$3 WHERE id=$1',[u.id,nextModules,nextStockRole]);
    await pool.query('INSERT INTO audit_logs(actor_id,action,entity,entity_id,data) VALUES($1,$2,$3,$4,$5)',[adminId,'align_department_modules','users',u.id,JSON.stringify({modules:nextModules,stock_role:nextStockRole,reason:cfgUser.reason})]);
    updatedModuleUsers.push({email:cfgUser.email,modules:nextModules,stock_role:nextStockRole});
   }
  }

  const existingProcGrants=(await pool.query('SELECT user_id,role,department_id FROM procurement_grants WHERE revoked_at IS NULL')).rows;
  const slspDept=(await pool.query("SELECT id FROM departments WHERE name='Serviço de Laboratórios de Saúde Pública' LIMIT 1")).rows[0];
  const procGrantPlan=[
   {email:'ana.barros@insp.gov.cv',role:'administrative',department_id:null,justification:'DGAFP (SAF): análise administrativa de requisições de bens e serviços'},
   {email:'ana.barros@insp.gov.cv',role:'procurement',department_id:null,justification:'DGAFP (SAF): condução da aquisição de bens e serviços'},
   {email:'ana.barros@insp.gov.cv',role:'receiver',department_id:null,justification:'DGAFP (SAF): receção e conferência de bens e serviços'},
   {email:'sandra.h.brito@insp.gov.cv',role:'finance',department_id:null,justification:'SAF provisória: verificação financeira e cabimentação de requisições'},
   {email:'sandra.h.brito@insp.gov.cv',role:'authorizer',department_id:null,justification:'Conselho Diretivo / SAF: autorização interna de requisições'},
   {email:'silvania.leal@insp.gov.cv',role:'department_manager',department_id:slspDept?.id??null,justification:'Direção SLSP: validação técnica de requisições dos 6 laboratórios'},
   {email:'admin@insp.test',role:'administrative',department_id:null,justification:'Conta de demonstração: validação administrativa em requisições'},
   {email:'admin@insp.test',role:'authorizer',department_id:null,justification:'Conta de demonstração: autorização interna em requisições'},
   {email:'admin@insp.test',role:'procurement',department_id:null,justification:'Conta de demonstração: etapa de aquisição em requisições'},
   {email:'admin@insp.test',role:'receiver',department_id:null,justification:'Conta de demonstração: receção de requisições'},
  ];

  const createdProcGrants=[];
  for(const g of procGrantPlan){
   if(g.role==='department_manager'&&!g.department_id)continue;
   const u=(await pool.query('SELECT id FROM users WHERE email=$1 AND active=true AND deleted_at IS NULL',[g.email])).rows[0];
   if(!u)continue;
   const exists=existingProcGrants.some(eg=>eg.user_id===u.id&&eg.role===g.role&&(eg.department_id??null)===(g.department_id??null));
   if(exists)continue;
   await callApi('POST','/api/procurement/grants',{
    user_id:u.id,
    role:g.role,
    department_id:g.department_id,
    justification:g.justification,
    valid_from:today,
    valid_until:null,
   });
   existingProcGrants.push({user_id:u.id,role:g.role,department_id:g.department_id});
   createdProcGrants.push({email:g.email,role:g.role,department_id:g.department_id});
  }

  const finalConfig=await callApi('GET','/api/institutional/configuration');
  const pilotStatus=await callApi('GET','/api/pilot/status');

  console.log(JSON.stringify({
   initialize_message:initRes.message,
   workspaces_count:finalConfig.workspaces.length,
   units_count:finalConfig.units.length,
   laboratories_count:finalConfig.units.filter(u=>u.kind==='laboratory').length,
   created_memberships:createdMemberships,
   focal_points_count:pilotStatus.focal_points.length,
   focal_workspaces_covered:new Set(pilotStatus.focal_points.map(f=>f.workspace_code)).size,
   validated_process_types:validatedTypes,
   seeded_demo_records:seededRecords,
   updated_module_users:updatedModuleUsers,
   created_procurement_grants:createdProcGrants,
  },null,2));
}finally{
 await pool.query('DELETE FROM sessions WHERE token_hash=$1',[sessionHash]).catch(()=>{});
 await app.close().catch(()=>{});
 await pool.end().catch(()=>{});
}
