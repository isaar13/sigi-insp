/**
 * Schemas de validação do metadata por tipo de registo institucional.
 * Cobre todas as 12 áreas do organograma completo do INSP (para testes e recolha de feedback).
 */
import {z} from 'zod';
import type {WorkspaceCode} from './institutional.js';

const dateOrNull=z.string().date().nullable().optional();
const textOpt=(max=500)=>z.string().trim().max(max).optional().default('');

// ─── SP-13 Conselho Diretivo ─────────────────────────────────────────────────

const aprovacaoSchema=z.object({
  origem:textOpt(),
  despacho_numero:textOpt(80),
  data_despacho:dateOrNull,
  publicado_bo:z.boolean().optional().default(false),
});

const reuniaoSchema=z.object({
  numero_ata:textOpt(40),
  local:textOpt(200),
  modalidade:z.enum(['presencial','remota','mista']).optional(),
  participantes:z.array(z.string().trim().max(120)).optional().default([]),
});

const projetoEstrategicoSchema=z.object({
  objetivo:textOpt(1000),
  prazo_estimado:dateOrNull,
  estado_execucao:z.enum(['planeamento','execucao','suspenso','concluido']).optional().default('planeamento'),
  parceiros:z.array(z.string().trim().max(120)).optional().default([]),
});

// ─── Conselho Consultivo ─────────────────────────────────────────────────────

const sessaoConsultivaSchema=z.object({
  numero_sessao:textOpt(40),
  modalidade:z.enum(['ordinaria','extraordinaria','emergencia']).optional().default('ordinaria'),
  setores_participantes:z.array(z.string().trim().max(120)).optional().default([]),
  abordagem_one_health:z.boolean().optional().default(false),
  local:textOpt(200),
});

const parecerConsultivoSchema=z.object({
  tema:textOpt(200),
  documento_referencia:textOpt(120),
  setores_envolvidos:z.array(z.string().trim().max(120)).optional().default([]),
  acolhimento:z.enum(['em_analise','acolhido','parcial','adiado']).optional().default('em_analise'),
});

// ─── Conselho Científico ─────────────────────────────────────────────────────

const parecerCientificoSchema=z.object({
  protocolo_ref:textOpt(80),
  area_cientifica:textOpt(120),
  codigo_etica_cnecv:textOpt(80),
  avaliadores:z.array(z.string().trim().max(120)).optional().default([]),
  decisao_cientifica:z.enum(['em_avaliacao','aprovado','aprovado_com_reservas','revisao_metodologica','rejeitado']).optional().default('em_avaliacao'),
});

const agendaInvestigacaoSchema=z.object({
  eixo_prioritario:textOpt(200),
  horizonte_temporal:textOpt(40),
  linhas_tematicas:z.array(z.string().trim().max(120)).optional().default([]),
});

// ─── Fiscal Único ────────────────────────────────────────────────────────────

const fiscalizacaoSchema=z.object({
  exercicio:textOpt(40),
  ambito:z.enum(['orcamental','patrimonial','contratacao','recursos_humanos','geral']).optional().default('geral'),
  nivel_risco:z.enum(['baixo','medio','alto','critico']).optional().default('baixo'),
  prazo_regularizacao:dateOrNull,
  estado_cumprimento:z.enum(['pendente','em_curso','regularizado','nao_aplicavel']).optional().default('pendente'),
  referencia_relatorio:textOpt(80),
});

// ─── Gabinete de Secretariado e Assessoria ───────────────────────────────────

const secretariadoSchema=z.object({
  referencia_documento:textOpt(80),
  tipo_ato:z.enum(['parecer_juridico','nota_tecnica','oficio','circular','despacho','agenda']).optional(),
  remetente_destinatario:textOpt(200),
  urgencia:z.enum(['normal','urgente','muito_urgente']).optional().default('normal'),
  classificacao:z.enum(['public','institutional','restricted','confidential']).optional().default('institutional'),
  despacho_associado:textOpt(80),
});

// ─── SP-14 SAF ───────────────────────────────────────────────────────────────

const recursoHumanoSchema=z.object({
  categoria:textOpt(80),
  vinculo:textOpt(80),
  data_admissao:dateOrNull,
  data_cessacao:dateOrNull,
});

const contratoSchema=z.object({
  numero_contrato:textOpt(80),
  objeto:textOpt(1000),
  valor:z.number().nonnegative().nullable().optional(),
  data_inicio:dateOrNull,
  data_fim:dateOrNull,
  renovavel:z.boolean().optional().default(false),
  fornecedor:textOpt(200),
});

const fornecedorSchema=z.object({
  nif:textOpt(40),
  pais:textOpt(80),
  contacto:textOpt(200),
  categoria:textOpt(80),
  website:z.string().url().optional().or(z.literal('')).optional().default(''),
});

const acompanhamentoSchema=z.object({
  periodo:textOpt(40),
  rubrica:textOpt(120),
  valor_previsto:z.number().nonnegative().nullable().optional(),
  valor_executado:z.number().nonnegative().nullable().optional(),
  observacoes:textOpt(1000),
});

// ─── SP-15 Investigação, Ciência, Inovação e Formação ────────────────────────

const projetoCientificoSchema=z.object({
  codigo_projeto:textOpt(80),
  financiador:textOpt(200),
  valor_financiamento:z.number().nonnegative().nullable().optional(),
  data_inicio:dateOrNull,
  data_fim:dateOrNull,
  estado_execucao:z.enum(['submetido','aprovado','em_execucao','suspenso','concluido','rejeitado']).optional().default('submetido'),
  area_cientifica:textOpt(120),
  parecer_etica_ref:textOpt(80),
});

const investigadorSchema=z.object({
  categoria:textOpt(80),
  orcid:textOpt(40),
  area_cientifica:textOpt(120),
  instituicao_afiliacao:textOpt(200),
});

const protocoloInvestigacaoSchema=z.object({
  numero_protocolo:textOpt(80),
  entidade_parceira:textOpt(200),
  data_assinatura:dateOrNull,
  data_vigencia:dateOrNull,
  tipo:z.enum(['cooperacao','prestacao_servicos','partilha_dados','outro']).optional(),
});

const publicacaoSchema=z.object({
  doi:textOpt(120),
  revista:textOpt(200),
  autores:z.array(z.string().trim().max(120)).optional().default([]),
  ano_publicacao:z.number().int().min(1900).max(2100).nullable().optional(),
  tipo:z.enum(['artigo','livro','capitulo','relatorio','outro']).optional(),
  acesso_aberto:z.boolean().optional().default(false),
});

const formacaoCursoSchema=z.object({
  programa:z.enum(['fetp','capacitacao_continua','workshop','webinar','estagio','mestrado_doutoramento','outro']).optional().default('capacitacao_continua'),
  modalidade:z.enum(['presencial','online','mista']).optional().default('presencial'),
  carga_horaria:z.number().nonnegative().nullable().optional(),
  vagas_previstas:z.number().int().nonnegative().nullable().optional(),
  participantes_certificados:z.number().int().nonnegative().nullable().optional(),
  entidade_formadora:textOpt(200),
  emite_certificado:z.boolean().optional().default(true),
});

const inovacaoTransferenciaSchema=z.object({
  tipo_inovacao:z.enum(['processo','tecnologia','ferramenta_digital','propriedade_intelectual','diagnostico','outro']).optional(),
  maturidade:z.enum(['ideacao','prototipo','validacao','transferido']).optional().default('ideacao'),
  parceiros:z.array(z.string().trim().max(120)).optional().default([]),
});

const financiamentoSchema=z.object({
  financiador:textOpt(200),
  valor_total:z.number().nonnegative().nullable().optional(),
  moeda:textOpt(10).default('CVE' as const),
  data_inicio:dateOrNull,
  data_fim:dateOrNull,
  rubrica:textOpt(120),
  estado:z.enum(['candidatura','aprovado','em_execucao','encerrado']).optional().default('candidatura'),
});

// ─── Serviço de Promoção da Saúde e Comunicação de Risco ─────────────────────

const promocaoCampanhaSchema=z.object({
  departamento_spsc:z.enum(['literacia_governacao','prevencao_comunicacao']).optional().default('literacia_governacao'),
  publico_alvo:textOpt(200),
  canais:z.array(z.string().trim().max(80)).optional().default([]),
  ilha_municipio:textOpt(120),
  alcance_estimado:z.number().int().nonnegative().nullable().optional(),
  parceiros_multissetoriais:z.array(z.string().trim().max(120)).optional().default([]),
  abordagem_one_health:z.boolean().optional().default(false),
});

const comunicacaoRiscoSchema=z.object({
  evento_ou_ameaca:textOpt(200),
  nivel_risco:z.enum(['baixo','moderado','elevado','critico']).optional().default('moderado'),
  canais_divulgacao:z.array(z.string().trim().max(80)).optional().default([]),
  rumor_ou_desinformacao:textOpt(500),
  estado_resposta:z.enum(['monitorizado','esclarecido','campanha_ativa','encerrado']).optional().default('monitorizado'),
});

// ─── Serviços de Vigilância em Saúde (SVS) ───────────────────────────────────

const vigilanciaEventoSchema=z.object({
  unidade_svs:z.enum(['determinantes_riscos','coesp','residuos_ambientais']).optional().default('determinantes_riscos'),
  agravo_ou_risco:textOpt(200),
  ilha_municipio:textOpt(120),
  nivel_alerta:z.enum(['vigilancia','alerta','emergencia','encerrado']).optional().default('vigilancia'),
  casos_agregados:z.number().int().nonnegative().nullable().optional(),
  notificacao_rsi_ihr:z.boolean().optional().default(false),
  boletim_numero:textOpt(60),
});

const coespOperacaoSchema=z.object({
  nivel_ativacao_coesp:z.enum(['prontidao','nivel_1_alerta','nivel_2_parcial','nivel_3_plena','desativado']).optional().default('prontidao'),
  comandante_incidente:textOpt(120),
  equipa_resposta_rapida:z.array(z.string().trim().max(120)).optional().default([]),
  sitrep_numero:textOpt(40),
  ilha_municipio:textOpt(120),
  data_aar:dateOrNull,
});

const residuosAmbientalSchema=z.object({
  estabelecimento_saude:textOpt(200),
  ilha_municipio:textOpt(120),
  categoria_residuo:z.enum(['infeccioso','cortoperfurante','quimico','farmaceutico','comum','misto']).optional().default('infeccioso'),
  conformidade:z.enum(['conforme','nao_conforme_parcial','nao_conforme']).optional().default('conforme'),
  acao_corretiva:textOpt(500),
  prazo_correcao:dateOrNull,
});

// ─── SP-16 Laboratórios (SLSP — 6 laboratórios) ───────────────────────────────

const unidadeLaboratorialSchema=z.object({
  codigo_unidade:textOpt(40),
  area_tematica:textOpt(120),
  responsavel_tecnico:textOpt(120),
  acreditada:z.boolean().optional().default(false),
  norma_acreditacao:textOpt(80),
});

const equipamentoLabSchema=z.object({
  numero_serie:textOpt(80),
  fabricante:textOpt(120),
  modelo:textOpt(120),
  data_aquisicao:dateOrNull,
  data_proxima_calibracao:dateOrNull,
  asset_id:textOpt(40),
  localizacao:textOpt(200),
});

const manutencaoCalibracaoSchema=z.object({
  equipamento_ref:textOpt(80),
  tipo:z.enum(['manutencao_preventiva','manutencao_corretiva','calibracao','verificacao','outro']).optional(),
  data_realizada:dateOrNull,
  proxima_data:dateOrNull,
  entidade_executora:textOpt(200),
  certificado_numero:textOpt(80),
  resultado:z.enum(['conforme','nao_conforme','pendente']).optional().default('pendente'),
});

const eqaLabSchema=z.object({
  laboratorio:z.enum(['entomologia','agua_alimentos','virologia','parasitologia','microbiologia','sequenciacao']).optional(),
  programa_eqa:textOpt(200),
  entidade_organizadora:textOpt(200),
  ciclo_ronda:textOpt(60),
  resultado_desempenho:z.enum(['satisfatorio','questionavel','insatisfatorio','pendente']).optional().default('pendente'),
  acao_corretiva:textOpt(500),
});

const operacaoEspecificaLabSchema=z.object({
  laboratorio:z.enum(['entomologia','agua_alimentos','virologia','parasitologia','microbiologia','sequenciacao']).optional(),
  ilha_municipio:textOpt(120),
  parametro_ou_agente:textOpt(200),
  amostras_agregadas:z.number().int().nonnegative().nullable().optional(),
  nao_conformes_agregadas:z.number().int().nonnegative().nullable().optional(),
  nivel_biosseguranca:z.enum(['bsl1','bsl2','bsl3','campo']).optional(),
  observacoes_tecnicas:textOpt(1000),
});

// ─── SP-17 Observatório ──────────────────────────────────────────────────────

const indicadorSchema=z.object({
  codigo_indicador:textOpt(40),
  formula:textOpt(500),
  unidade:textOpt(80),
  periodicidade:z.enum(['mensal','trimestral','semestral','anual','outro']).optional(),
  fonte_primaria:textOpt(200),
  meta:textOpt(80),
  dimensao:textOpt(120),
});

const fonteDadosSchema=z.object({
  entidade_produtora:textOpt(200),
  periodicidade_entrega:z.enum(['mensal','trimestral','semestral','anual','outro']).optional(),
  formato:textOpt(80),
  url_acesso:z.string().url().optional().or(z.literal('')).optional().default(''),
  ultima_atualizacao:dateOrNull,
  estado:z.enum(['ativa','inativa','em_negociacao']).optional().default('ativa'),
});

const painelEstatisticoSchema=z.object({
  indicadores_ref:z.array(z.string().trim().max(40)).optional().default([]),
  periodo_referencia:textOpt(40),
  audiencia:z.enum(['interno','publico','restrito']).optional().default('interno'),
  url_painel:z.string().url().optional().or(z.literal('')).optional().default(''),
});

// ─── SP-18 Cooperação ────────────────────────────────────────────────────────

const parceiroSchema=z.object({
  pais:textOpt(80),
  tipo_entidade:z.enum(['governo','ong','organizacao_internacional','universidade','empresa','outro']).optional(),
  contacto_principal:textOpt(200),
  email:z.string().email().optional().or(z.literal('')).optional().default(''),
  website:z.string().url().optional().or(z.literal('')).optional().default(''),
  areas_cooperacao:z.array(z.string().trim().max(80)).optional().default([]),
});

const acordoProtocoloSchema=z.object({
  numero_referencia:textOpt(80),
  tipo:z.enum(['acordo_quadro','protocolo','memorando','contrato','outro']).optional(),
  data_assinatura:dateOrNull,
  data_entrada_vigor:dateOrNull,
  data_vigencia:dateOrNull,
  renovavel:z.boolean().optional().default(false),
  parceiro_ref:textOpt(200),
});

const projetoCooperacaoSchema=z.object({
  codigo_projeto:textOpt(80),
  financiador:textOpt(200),
  valor:z.number().nonnegative().nullable().optional(),
  data_inicio:dateOrNull,
  data_fim:dateOrNull,
  estado:z.enum(['identificacao','formulacao','execucao','encerrado','suspenso']).optional().default('identificacao'),
  parceiros:z.array(z.string().trim().max(120)).optional().default([]),
});

const compromissoAtividadeSchema=z.object({
  tipo:z.enum(['missao','evento','reuniao','formacao','visita','outro']).optional(),
  local:textOpt(200),
  pais:textOpt(80),
  data_inicio:dateOrNull,
  data_fim:dateOrNull,
  participantes_insp:z.array(z.string().trim().max(120)).optional().default([]),
  custo_estimado:z.number().nonnegative().nullable().optional(),
});

// ─── Mapa global tipo → schema ────────────────────────────────────────────────

export const areaMetadataSchemas:Record<WorkspaceCode,Record<string,z.ZodTypeAny>>={
  conselho:{
    'aprovação':aprovacaoSchema,'despacho':aprovacaoSchema,'deliberação':aprovacaoSchema,
    'reunião':reuniaoSchema,'projeto estratégico':projetoEstrategicoSchema,
  },
  consultivo:{
    'sessão consultiva':sessaoConsultivaSchema,
    'parecer estratégico':parecerConsultivoSchema,
    'recomendação multissetorial':parecerConsultivoSchema,
  },
  cientifico:{
    'reunião científica':reuniaoSchema,
    'parecer científico':parecerCientificoSchema,
    'agenda de investigação':agendaInvestigacaoSchema,
    'avaliação científica':parecerCientificoSchema,
  },
  fiscal:{
    'parecer sobre contas':fiscalizacaoSchema,
    'relatório de fiscalização':fiscalizacaoSchema,
    'recomendação de auditoria':fiscalizacaoSchema,
    'verificação patrimonial':fiscalizacaoSchema,
  },
  secretariado:{
    'parecer jurídico':secretariadoSchema,
    'nota técnica':secretariadoSchema,
    'expediente da presidência':secretariadoSchema,
    'circular interna':secretariadoSchema,
    'agenda institucional':reuniaoSchema,
  },
  saf:{
    'recurso humano':recursoHumanoSchema,'contrato':contratoSchema,'fornecedor':fornecedorSchema,
    'acompanhamento administrativo':acompanhamentoSchema,'acompanhamento financeiro':acompanhamentoSchema,
  },
  investigacao:{
    'projeto científico':projetoCientificoSchema,'investigador':investigadorSchema,
    'protocolo':protocoloInvestigacaoSchema,'publicação':publicacaoSchema,
    'formação / curso':formacaoCursoSchema,'estágio / orientação':formacaoCursoSchema,
    'inovação / transferência':inovacaoTransferenciaSchema,
    'atividade':compromissoAtividadeSchema,'financiamento':financiamentoSchema,
  },
  promocao:{
    'campanha de promoção':promocaoCampanhaSchema,
    'material educativo IEC':promocaoCampanhaSchema,
    'ação de literacia':promocaoCampanhaSchema,
    'plano de comunicação de risco':comunicacaoRiscoSchema,
    'comunicado / alerta público':comunicacaoRiscoSchema,
    'monitorização de rumores':comunicacaoRiscoSchema,
    'rede / município saudável':promocaoCampanhaSchema,
  },
  vigilancia:{
    'evento / alerta epidemiológico':vigilanciaEventoSchema,
    'investigação de surto':vigilanciaEventoSchema,
    'boletim epidemiológico':vigilanciaEventoSchema,
    'ativação COESP':coespOperacaoSchema,
    'equipa de resposta rápida':coespOperacaoSchema,
    'exercício de simulação / AAR':coespOperacaoSchema,
    'inspeção de resíduos hospitalares':residuosAmbientalSchema,
    'ocorrência ambiental / biossegurança':residuosAmbientalSchema,
  },
  laboratorios:{
    'unidade laboratorial':unidadeLaboratorialSchema,'reagente':equipamentoLabSchema,
    'consumível':equipamentoLabSchema,'equipamento':equipamentoLabSchema,
    'manutenção':manutencaoCalibracaoSchema,'calibração':manutencaoCalibracaoSchema,
    'controlo de qualidade externo (EQA)':eqaLabSchema,
    'vigilância entomológica':operacaoEspecificaLabSchema,
    'análise água e alimentos':operacaoEspecificaLabSchema,
    'sequenciação genómica':operacaoEspecificaLabSchema,
    'biossegurança / incidente':operacaoEspecificaLabSchema,
    'relatório de atividade':acompanhamentoSchema,
  },
  observatorio:{
    'indicador':indicadorSchema,'fonte de dados':fonteDadosSchema,
    'relatório':acompanhamentoSchema,'publicação':publicacaoSchema,
    'painel estatístico':painelEstatisticoSchema,
  },
  cooperacao:{
    'parceiro':parceiroSchema,'acordo':acordoProtocoloSchema,'protocolo':acordoProtocoloSchema,
    'projeto de cooperação':projetoCooperacaoSchema,
    'compromisso':compromissoAtividadeSchema,'atividade':compromissoAtividadeSchema,
  },
};

export function validateAreaMetadata(
  code:WorkspaceCode,
  recordType:string,
  metadata:Record<string,unknown>,
):Record<string,unknown>{
  const schema=areaMetadataSchemas[code]?.[recordType];
  if(!schema)return metadata;
  const parsed=schema.parse(metadata) as Record<string,unknown>;
  return {...metadata,...parsed};
}
