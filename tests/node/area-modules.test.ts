/**
 * Testes dos módulos de área SP-13 a SP-18.
 * Verifica validação de metadata por tipo, isolamento de acesso e casos negativos.
 */
import 'dotenv/config';
import {test,before,beforeEach,after,describe} from 'node:test';
import assert from 'node:assert/strict';
import type {FastifyInstance} from 'fastify';

const testUrl=process.env.TEST_DATABASE_URL;
if(!testUrl||!new URL(testUrl).pathname.endsWith('_test'))throw Error('Defina TEST_DATABASE_URL com uma base separada cujo nome termine em _test.');
process.env.DATABASE_URL=testUrl;
process.env.SEED_PASSWORD='INSP-Teste-2026!';
process.env.UPLOAD_DIR='instance/test-uploads/node-area-modules';

const {pool}=await import('../../packages/database/index.js');
const {migrate,seed}=await import('../../packages/database/cli.js');
const {buildApp}=await import('../../apps/api/src/server.js');

let app:FastifyInstance;

class Browser{
  cookies=new Map<string,string>();csrf='';
  async send(method:'GET'|'POST'|'PATCH'|'DELETE',url:string,body?:unknown){
    const r=await app.inject({method,url,headers:{cookie:[...this.cookies].map(([k,v])=>`${k}=${v}`).join(';'),'x-csrf-token':this.csrf},...(body===undefined?{}:{payload:body as any})});
    for(const c of r.cookies){if(c.maxAge===0)this.cookies.delete(c.name);else this.cookies.set(c.name,c.value);}
    if(url==='/api/state'&&r.statusCode===200)this.csrf=r.json().csrf;
    return r;
  }
  async state(){return(await this.send('GET','/api/state')).json();}
  async login(alias='admin',password='INSP-Teste-2026!'){await this.state();const r=await this.send('POST','/api/auth/login',{email:`${alias}@insp.test`,password});assert.equal(r.statusCode,200,r.body);await this.state();return this;}
}

/** Inicializa os workspaces institucionais e cria vínculo para um utilizador numa área */
async function setupAreaUser(alias:string,area:string,adminBrowser:Browser){
  // garantir que os workspaces existem
  await adminBrowser.send('POST','/api/institutional/initialize',{});
  // obter unidade da área
  const unit=(await pool.query(
    `SELECT w.unit_id FROM institutional_workspaces w WHERE w.code=$1 AND w.active`,[area]
  )).rows[0];
  if(!unit)throw new Error(`Área ${area} sem unidade ativa após initialize`);
  const userId=(await pool.query('SELECT id FROM users WHERE email=$1',[`${alias}@insp.test`])).rows[0].id;
  const today=new Date().toISOString().slice(0,10);
  const r=await adminBrowser.send('POST','/api/institutional/memberships',{
    user_id:userId,unit_id:unit.unit_id,
    responsibility:'Membro de teste',justification:'Vínculo para ensaio de área (10 caracteres min)',
    valid_from:today,valid_until:null,
  });
  if(r.statusCode!==200)throw new Error(`Falha ao criar vínculo: ${r.body}`);
  return new Browser().login(alias);
}

const baseRecord=(type:string,meta:Record<string,unknown>={})=>({
  record_type:type,title:`Registo de teste — ${type}`,
  description:'Descrição do registo de teste',status:'active',
  responsible_id:null,unit_id:null,start_date:null,end_date:null,
  metadata:meta,
});

before(async()=>{await migrate();app=await buildApp();});
beforeEach(async()=>{
  await pool.query('TRUNCATE stock_items,stock_categories,stock_locations,departments,users,vehicles,drivers,settings,files,login_attempts,scheduled_events,email_outbox RESTART IDENTITY CASCADE');
  await pool.query('INSERT INTO settings(id) VALUES(true)');
  await seed();
});
after(async()=>{await app.close();await pool.end();});

// ─── SP-13 Conselho Diretivo ─────────────────────────────────────────────────

describe('SP-13 Conselho Diretivo',()=>{
  test('criar aprovação com metadata válido',async()=>{
    const admin=await new Browser().login();
    const user=await setupAreaUser('ana','conselho',admin);
    const r=await (await user).send('POST','/api/institutional/workspaces/conselho/records',
      baseRecord('aprovação',{origem:'PRO-000001',despacho_numero:'D-001/2026',publicado_bo:false}));
    assert.equal(r.statusCode,200,r.body);
    const row=r.json();
    assert.equal(row.record_type,'aprovação');
    assert.equal(row.metadata.despacho_numero,'D-001/2026');
  });

  test('criar reunião com participantes',async()=>{
    const admin=await new Browser().login();
    const user=await setupAreaUser('ana','conselho',admin);
    const r=await (await user).send('POST','/api/institutional/workspaces/conselho/records',
      baseRecord('reunião',{numero_ata:'ATA-001/2026',local:'Sala do Conselho',modalidade:'presencial',participantes:['Membro A','Membro B']}));
    assert.equal(r.statusCode,200,r.body);
    assert.deepEqual(r.json().metadata.participantes,['Membro A','Membro B']);
  });

  test('criar projeto estratégico com estado de execução',async()=>{
    const admin=await new Browser().login();
    const user=await setupAreaUser('ana','conselho',admin);
    const r=await (await user).send('POST','/api/institutional/workspaces/conselho/records',
      baseRecord('projeto estratégico',{objetivo:'Reforço da vigilância epidemiológica',estado_execucao:'planeamento'}));
    assert.equal(r.statusCode,200,r.body);
    assert.equal(r.json().metadata.estado_execucao,'planeamento');
  });

  test('estado_execucao inválido retorna 400',async()=>{
    const admin=await new Browser().login();
    const user=await setupAreaUser('ana','conselho',admin);
    const r=await (await user).send('POST','/api/institutional/workspaces/conselho/records',
      baseRecord('projeto estratégico',{estado_execucao:'invalido'}));
    assert.equal(r.statusCode,400,r.body);
  });
});

// ─── SP-14 SAF ───────────────────────────────────────────────────────────────

describe('SP-14 SAF',()=>{
  test('criar contrato com campos estruturados',async()=>{
    const admin=await new Browser().login();
    const user=await setupAreaUser('ana','saf',admin);
    const r=await (await user).send('POST','/api/institutional/workspaces/saf/records',
      baseRecord('contrato',{numero_contrato:'CT-001/2026',objeto:'Fornecimento de reagentes',valor:150000,data_inicio:'2026-01-01',data_fim:'2026-12-31',renovavel:true,fornecedor:'Fornecedor Lda'}));
    assert.equal(r.statusCode,200,r.body);
    assert.equal(r.json().metadata.numero_contrato,'CT-001/2026');
    assert.equal(r.json().metadata.renovavel,true);
  });

  test('criar fornecedor com NIF e contacto',async()=>{
    const admin=await new Browser().login();
    const user=await setupAreaUser('ana','saf',admin);
    const r=await (await user).send('POST','/api/institutional/workspaces/saf/records',
      baseRecord('fornecedor',{nif:'CV-123456789',pais:'Cabo Verde',contacto:'+238 261 00 00',categoria:'Reagentes laboratoriais'}));
    assert.equal(r.statusCode,200,r.body);
    assert.equal(r.json().metadata.nif,'CV-123456789');
  });

  test('website inválido retorna 400',async()=>{
    const admin=await new Browser().login();
    const user=await setupAreaUser('ana','saf',admin);
    const r=await (await user).send('POST','/api/institutional/workspaces/saf/records',
      baseRecord('fornecedor',{website:'nao-e-url'}));
    assert.equal(r.statusCode,400,r.body);
  });

  test('criar acompanhamento financeiro com valores',async()=>{
    const admin=await new Browser().login();
    const user=await setupAreaUser('ana','saf',admin);
    const r=await (await user).send('POST','/api/institutional/workspaces/saf/records',
      baseRecord('acompanhamento financeiro',{periodo:'2026-Q1',rubrica:'Despesas correntes',valor_previsto:500000,valor_executado:320000}));
    assert.equal(r.statusCode,200,r.body);
    assert.equal(r.json().metadata.valor_previsto,500000);
  });
});

// ─── SP-15 Investigação ──────────────────────────────────────────────────────

describe('SP-15 Investigação',()=>{
  test('criar projeto científico com estado',async()=>{
    const admin=await new Browser().login();
    const user=await setupAreaUser('ana','investigacao',admin);
    const r=await (await user).send('POST','/api/institutional/workspaces/investigacao/records',
      baseRecord('projeto científico',{codigo_projeto:'INSP-2026-001',financiador:'FCT',valor_financiamento:200000,estado_execucao:'aprovado',area_cientifica:'Epidemiologia'}));
    assert.equal(r.statusCode,200,r.body);
    assert.equal(r.json().metadata.estado_execucao,'aprovado');
  });

  test('estado_execucao inválido retorna 400',async()=>{
    const admin=await new Browser().login();
    const user=await setupAreaUser('ana','investigacao',admin);
    const r=await (await user).send('POST','/api/institutional/workspaces/investigacao/records',
      baseRecord('projeto científico',{estado_execucao:'nao_existe'}));
    assert.equal(r.statusCode,400,r.body);
  });

  test('criar publicação com autores e DOI',async()=>{
    const admin=await new Browser().login();
    const user=await setupAreaUser('ana','investigacao',admin);
    const r=await (await user).send('POST','/api/institutional/workspaces/investigacao/records',
      baseRecord('publicação',{doi:'10.1234/teste.2026',revista:'Revista de Saúde Pública',autores:['Silva, J.','Monteiro, L.'],ano_publicacao:2026,tipo:'artigo',acesso_aberto:true}));
    assert.equal(r.statusCode,200,r.body);
    assert.equal(r.json().metadata.acesso_aberto,true);
    assert.equal(r.json().metadata.tipo,'artigo');
  });

  test('criar financiamento com estado candidatura',async()=>{
    const admin=await new Browser().login();
    const user=await setupAreaUser('ana','investigacao',admin);
    const r=await (await user).send('POST','/api/institutional/workspaces/investigacao/records',
      baseRecord('financiamento',{financiador:'União Europeia',valor_total:800000,moeda:'EUR',estado:'candidatura'}));
    assert.equal(r.statusCode,200,r.body);
    assert.equal(r.json().metadata.estado,'candidatura');
  });
});

// ─── SP-16 Laboratórios ──────────────────────────────────────────────────────

describe('SP-16 Laboratórios',()=>{
  test('criar equipamento com número de série',async()=>{
    const admin=await new Browser().login();
    const user=await setupAreaUser('ana','laboratorios',admin);
    const r=await (await user).send('POST','/api/institutional/workspaces/laboratorios/records',
      baseRecord('equipamento',{numero_serie:'SN-2026-001',fabricante:'Thermo Fisher',modelo:'Centrifuge X',data_proxima_calibracao:'2027-01-01',localizacao:'Lab A'}));
    assert.equal(r.statusCode,200,r.body);
    assert.equal(r.json().metadata.fabricante,'Thermo Fisher');
  });

  test('criar registo de calibração com resultado',async()=>{
    const admin=await new Browser().login();
    const user=await setupAreaUser('ana','laboratorios',admin);
    const r=await (await user).send('POST','/api/institutional/workspaces/laboratorios/records',
      baseRecord('calibração',{equipamento_ref:'SN-2026-001',tipo:'calibracao',data_realizada:'2026-01-15',resultado:'conforme',certificado_numero:'CERT-001/2026'}));
    assert.equal(r.statusCode,200,r.body);
    assert.equal(r.json().metadata.resultado,'conforme');
  });

  test('resultado inválido retorna 400',async()=>{
    const admin=await new Browser().login();
    const user=await setupAreaUser('ana','laboratorios',admin);
    const r=await (await user).send('POST','/api/institutional/workspaces/laboratorios/records',
      baseRecord('calibração',{resultado:'ok_nao_mapeado'}));
    assert.equal(r.statusCode,400,r.body);
  });

  test('criar unidade laboratorial acreditada',async()=>{
    const admin=await new Browser().login();
    const user=await setupAreaUser('ana','laboratorios',admin);
    const r=await (await user).send('POST','/api/institutional/workspaces/laboratorios/records',
      baseRecord('unidade laboratorial',{codigo_unidade:'UL-MIC',area_tematica:'Microbiologia',acreditada:true,norma_acreditacao:'ISO 15189'}));
    assert.equal(r.statusCode,200,r.body);
    assert.equal(r.json().metadata.acreditada,true);
  });
});

// ─── SP-17 Observatório ──────────────────────────────────────────────────────

describe('SP-17 Observatório',()=>{
  test('criar indicador com fórmula e periodicidade',async()=>{
    const admin=await new Browser().login();
    const user=await setupAreaUser('ana','observatorio',admin);
    const r=await (await user).send('POST','/api/institutional/workspaces/observatorio/records',
      baseRecord('indicador',{codigo_indicador:'IND-001',formula:'(casos/populacao)*100000',unidade:'por 100 000 hab.',periodicidade:'anual',fonte_primaria:'Notificação obrigatória',dimensao:'morbilidade'}));
    assert.equal(r.statusCode,200,r.body);
    assert.equal(r.json().metadata.periodicidade,'anual');
  });

  test('periodicidade inválida retorna 400',async()=>{
    const admin=await new Browser().login();
    const user=await setupAreaUser('ana','observatorio',admin);
    const r=await (await user).send('POST','/api/institutional/workspaces/observatorio/records',
      baseRecord('indicador',{periodicidade:'diaria'}));
    assert.equal(r.statusCode,400,r.body);
  });

  test('criar fonte de dados com estado ativa',async()=>{
    const admin=await new Browser().login();
    const user=await setupAreaUser('ana','observatorio',admin);
    const r=await (await user).send('POST','/api/institutional/workspaces/observatorio/records',
      baseRecord('fonte de dados',{entidade_produtora:'Ministério da Saúde',periodicidade_entrega:'mensal',formato:'CSV',estado:'ativa'}));
    assert.equal(r.statusCode,200,r.body);
    assert.equal(r.json().metadata.estado,'ativa');
  });

  test('criar painel estatístico com audiência',async()=>{
    const admin=await new Browser().login();
    const user=await setupAreaUser('ana','observatorio',admin);
    const r=await (await user).send('POST','/api/institutional/workspaces/observatorio/records',
      baseRecord('painel estatístico',{indicadores_ref:['IND-001','IND-002'],periodo_referencia:'2026',audiencia:'publico'}));
    assert.equal(r.statusCode,200,r.body);
    assert.deepEqual(r.json().metadata.indicadores_ref,['IND-001','IND-002']);
  });
});

// ─── SP-18 Cooperação ────────────────────────────────────────────────────────

describe('SP-18 Cooperação',()=>{
  test('criar parceiro com tipo e áreas de cooperação',async()=>{
    const admin=await new Browser().login();
    const user=await setupAreaUser('ana','cooperacao',admin);
    const r=await (await user).send('POST','/api/institutional/workspaces/cooperacao/records',
      baseRecord('parceiro',{pais:'Portugal',tipo_entidade:'universidade',contacto_principal:'Prof. Silva',areas_cooperacao:['saúde pública','epidemiologia']}));
    assert.equal(r.statusCode,200,r.body);
    assert.equal(r.json().metadata.tipo_entidade,'universidade');
  });

  test('tipo_entidade inválido retorna 400',async()=>{
    const admin=await new Browser().login();
    const user=await setupAreaUser('ana','cooperacao',admin);
    const r=await (await user).send('POST','/api/institutional/workspaces/cooperacao/records',
      baseRecord('parceiro',{tipo_entidade:'estado'}));
    assert.equal(r.statusCode,400,r.body);
  });

  test('criar acordo com tipo e vigência',async()=>{
    const admin=await new Browser().login();
    const user=await setupAreaUser('ana','cooperacao',admin);
    const r=await (await user).send('POST','/api/institutional/workspaces/cooperacao/records',
      baseRecord('acordo',{numero_referencia:'AC-001/2026',tipo:'memorando',data_assinatura:'2026-01-15',data_vigencia:'2028-01-14',renovavel:false}));
    assert.equal(r.statusCode,200,r.body);
    assert.equal(r.json().metadata.tipo,'memorando');
  });

  test('criar projeto de cooperação com estado',async()=>{
    const admin=await new Browser().login();
    const user=await setupAreaUser('ana','cooperacao',admin);
    const r=await (await user).send('POST','/api/institutional/workspaces/cooperacao/records',
      baseRecord('projeto de cooperação',{codigo_projeto:'COOP-2026-001',financiador:'OMS',valor:120000,estado:'formulacao',parceiros:['OMS','ECDC']}));
    assert.equal(r.statusCode,200,r.body);
    assert.equal(r.json().metadata.estado,'formulacao');
  });
});

// ─── Isolamento de acesso entre áreas ────────────────────────────────────────

describe('Isolamento de acesso',()=>{
  test('utilizador sem vínculo não acede a registos de área',async()=>{
    const admin=await new Browser().login();
    await admin.send('POST','/api/institutional/initialize',{});
    // ana não tem vínculo em nenhuma área
    const ana=await new Browser().login('ana');
    const r=await ana.send('GET','/api/institutional/workspaces/conselho/records');
    // área sem vínculo retorna 404 (área inexistente ou sem vínculo em vigor)
    assert.ok([403,404].includes(r.statusCode),`esperado 403 ou 404, obtido ${r.statusCode}: ${r.body}`);
  });

  test('utilizador com vínculo numa área não acede a outra',async()=>{
    const admin=await new Browser().login();
    await setupAreaUser('ana','conselho',admin);
    const ana=await new Browser().login('ana');
    const rConselho=await ana.send('GET','/api/institutional/workspaces/conselho/records');
    assert.equal(rConselho.statusCode,200,'deve aceder à área vinculada');
    const rSaf=await ana.send('GET','/api/institutional/workspaces/saf/records');
    // área sem vínculo retorna 404 (área inexistente ou sem vínculo em vigor)
    assert.ok([403,404].includes(rSaf.statusCode),`esperado 403 ou 404, obtido ${rSaf.statusCode}`);
  });

  test('tipo de registo inválido para a área retorna 400',async()=>{
    const admin=await new Browser().login();
    const user=await setupAreaUser('ana','conselho',admin);
    const r=await (await user).send('POST','/api/institutional/workspaces/conselho/records',
      baseRecord('indicador',{})); // 'indicador' é do observatório
    assert.equal(r.statusCode,400,r.body);
  });

  test('metadata é validado na edição',async()=>{
    const admin=await new Browser().login();
    const user=await setupAreaUser('ana','conselho',admin);
    const created=await (await user).send('POST','/api/institutional/workspaces/conselho/records',
      baseRecord('projeto estratégico',{estado_execucao:'planeamento'}));
    assert.equal(created.statusCode,200,created.body);
    const {id,version}=created.json();
    // tentar actualizar com estado inválido
    const r=await (await user).send('PATCH',`/api/institutional/workspaces/conselho/records/${id}`,
      {expected_version:version,metadata:{estado_execucao:'invalido'}});
    assert.equal(r.statusCode,400,r.body);
  });
});
