import {z} from 'zod';
import type {Module} from './index.js';

export const workspaceCodes=[
 'conselho',
 'consultivo',
 'cientifico',
 'fiscal',
 'secretariado',
 'cooperacao',
 'investigacao',
 'promocao',
 'vigilancia',
 'observatorio',
 'laboratorios',
 'saf',
] as const;
export type WorkspaceCode=typeof workspaceCodes[number];

export const workspaceCatalog:Record<WorkspaceCode,{name:string;group:string;planned:string[]}>={
 conselho:{name:'Conselho Diretivo',group:'Órgãos de Direção',planned:['Aprovações e despachos','Reuniões e deliberações','Projetos estratégicos','Painel executivo']},
 consultivo:{name:'Conselho Consultivo',group:'Órgãos Consultivos e de Controlo',planned:['Sessões multissetoriais','Pareceres estratégicos','Recomendações One Health']},
 cientifico:{name:'Conselho Científico',group:'Órgãos Consultivos e de Controlo',planned:['Avaliação de protocolos','Pareceres científicos','Agenda nacional de investigação']},
 fiscal:{name:'Fiscal Único',group:'Órgãos Consultivos e de Controlo',planned:['Parecer sobre contas','Fiscalização orçamental e patrimonial','Recomendações de auditoria']},
 secretariado:{name:'Gabinete de Secretariado e Assessoria',group:'Gabinetes',planned:['Assessoria jurídica','Notas técnicas e despachos','Expediente da presidência e agenda']},
 cooperacao:{name:'Gabinete de Cooperação e Desenvolvimento Institucional',group:'Gabinetes',planned:['Parceiros institucionais','Acordos e protocolos','Projetos e compromissos']},
 investigacao:{name:'Investigação, Ciência, Inovação e Formação',group:'Serviços Técnicos',planned:['Projetos científicos e investigadores','Protocolos e publicações','Formação, estágios e financiamentos']},
 promocao:{name:'Promoção da Saúde e Comunicação de Risco',group:'Serviços Técnicos',planned:['Literacia e municípios saudáveis','Campanhas e materiais IEC','Comunicação de risco e rumores']},
 vigilancia:{name:'Serviços de Vigilância em Saúde',group:'Serviços Técnicos',planned:['Vigilância epidemiológica e determinantes','COESP e equipas de resposta rápida','Resíduos hospitalares e segurança ambiental']},
 observatorio:{name:'Observatório Nacional de Saúde',group:'Serviços Técnicos',planned:['Indicadores e fontes de dados','Publicações e relatórios','Painéis estatísticos autorizados']},
 laboratorios:{name:'Serviço Laboratório de Saúde Pública',group:'Serviços Técnicos',planned:['6 laboratórios de referência','Controlo de qualidade, EQA e biossegurança','Equipamentos, manutenção e calibração']},
 saf:{name:'Serviço de Administração e Finanças',group:'Administração',planned:['Recursos humanos','Contratos e fornecedores','Acompanhamento administrativo e financeiro']},
};

export interface ModuleGovernanceInfo{
 code:Module;
 portalTag:string;
 ownerArea:WorkspaceCode|'transversal';
 ownerUnit:string;
 coordinationNote?:string;
 scopeLabel:string;
}

export const moduleGovernance:Record<Module,ModuleGovernanceInfo>={
 transport:{
  code:'transport',
  portalTag:'01 / MOBILIDADE',
  ownerArea:'saf',
  ownerUnit:'SAF · DGAFP',
  scopeLabel:'Uso transversal a todo o INSP',
 },
 tasks:{
  code:'tasks',
  portalTag:'02 / ACOMPANHAMENTO',
  ownerArea:'conselho',
  ownerUnit:'Conselho Diretivo',
  coordinationNote:'Execução descentralizada nos serviços, departamentos e laboratórios',
  scopeLabel:'Supervisão do Conselho Diretivo com uso transversal',
 },
 stocks:{
  code:'stocks',
  portalTag:'03 / MATERIAIS',
  ownerArea:'saf',
  ownerUnit:'SAF · DGAFP (armazém central)',
  coordinationNote:'SLSP (6 Laboratórios) e SVS/COESP por local',
  scopeLabel:'Controlo por armazém e laboratório',
 },
 procurement:{
  code:'procurement',
  portalTag:'04 / AQUISIÇÕES',
  ownerArea:'saf',
  ownerUnit:'SAF · DGAFP',
  coordinationNote:'Conselho Diretivo acima da alçada e parecer da área',
  scopeLabel:'Requisições transversais de bens e serviços',
 },
 processes:{
  code:'processes',
  portalTag:'05 / EXPEDIENTE',
  ownerArea:'secretariado',
  ownerUnit:'Secretariado (Presidência) + SAF · DGAFP',
  coordinationNote:'DGAFP (expediente geral e arquivo) · Férias e ausências ficam em «O meu trabalho» e gestão de RH em «SAF · DGRH»',
  scopeLabel:'Protocolo, correspondência e requerimentos administrativos',
 },
 patrimonio:{
  code:'patrimonio',
  portalTag:'06 / EQUIPAMENTOS',
  ownerArea:'saf',
  ownerUnit:'SAF · DGAFP',
  coordinationNote:'SLSP (equipamentos científicos e calibrações)',
  scopeLabel:'Inventário patrimonial e afetação por unidade',
 },
 suporte:{
  code:'suporte',
  portalTag:'07 / ASSISTÊNCIA',
  ownerArea:'saf',
  ownerUnit:'SAF · DGAFP (TIC / Suporte)',
  scopeLabel:'Assistência técnica transversal',
 },
};

export interface WorkspaceAppLink{
 label:string;
 page?:string;
 module?:Module;
 integrationOnly?:boolean;
}

export const workspaceApps:Record<WorkspaceCode,{summary:string;subunits:string[];apps:WorkspaceAppLink[]}>={
 saf:{
  summary:'Administração, Finanças, Stocks, Frota, Património e RH',
  subunits:['DGAFP · Adm., Financeira e Patrimonial','DGRH · Recursos Humanos'],
  apps:[
   {label:'Requisições (DGAFP)',module:'procurement',page:'procurementdashboard'},
   {label:'Stocks (DGAFP)',module:'stocks',page:'stockdashboard'},
   {label:'Transportes (DGAFP)',module:'transport',page:'dashboard'},
   {label:'Recursos Humanos (DGRH)',module:'processes',page:'processhr'},
   {label:'Património',module:'patrimonio',page:'patrimonio',integrationOnly:true},
   {label:'Suporte TIC',module:'suporte',page:'suporte',integrationOnly:true},
  ],
 },
 secretariado:{
  summary:'Expediente da Presidência, Assessoria Jurídica e Despachos',
  subunits:['Gabinete de Secretariado e Assessoria'],
  apps:[{label:'Expediente e Processos',module:'processes',page:'processdashboard'}],
 },
 laboratorios:{
  summary:'6 Laboratórios de Referência, EQA e Equipamentos',
  subunits:['Entomologia','Água e Alimentos','Virologia','Parasitologia','Microbiologia','Sequenciação Genómica'],
  apps:[
   {label:'Stocks (Reagentes)',module:'stocks',page:'stockdashboard'},
   {label:'Património (Equipamentos)',module:'patrimonio',page:'patrimonio',integrationOnly:true},
   {label:'Requisições SLSP',module:'procurement',page:'procurementdashboard'},
   {label:'Tarefas SLSP',module:'tasks',page:'taskdashboard'},
  ],
 },
 vigilancia:{
  summary:'Vigilância Epidemiológica, Emergências e Resíduos',
  subunits:['Vigilância e Determinantes','COESP','Resíduos Hospitalares'],
  apps:[
   {label:'Tarefas SVS',module:'tasks',page:'taskdashboard'},
   {label:'Transportes (Saídas)',module:'transport',page:'requests'},
   {label:'Stocks (Kits/EPIs)',module:'stocks',page:'stockdashboard'},
  ],
 },
 observatorio:{
  summary:'Indicadores, Fontes de Dados e Painéis Estatísticos',
  subunits:['Observatório Nacional de Saúde'],
  apps:[{label:'Tarefas ONS',module:'tasks',page:'taskdashboard'}],
 },
 investigacao:{
  summary:'Investigação, Ciência, Inovação e Formação (FETP)',
  subunits:['Investigação, Ciência e Inovação','Formação e Capacitação em Saúde Pública'],
  apps:[
   {label:'Tarefas SICIF',module:'tasks',page:'taskdashboard'},
   {label:'Requisições',module:'procurement',page:'procurementdashboard'},
  ],
 },
 promocao:{
  summary:'Governação, Literacia e Comunicação de Risco',
  subunits:['Governação e Literacia em Saúde','Prevenção e Comunicação de Risco'],
  apps:[
   {label:'Stocks (Materiais IEC)',module:'stocks',page:'stockdashboard'},
   {label:'Processos',module:'processes',page:'processdashboard'},
   {label:'Tarefas SPSCR',module:'tasks',page:'taskdashboard'},
  ],
 },
 cooperacao:{
  summary:'Parceiros Internacionais, Acordos e Projetos',
  subunits:['Gabinete de Cooperação e Desenvolvimento Institucional'],
  apps:[
   {label:'Tarefas GCDI',module:'tasks',page:'taskdashboard'},
   {label:'Transportes (Missões)',module:'transport',page:'requests'},
  ],
 },
 conselho:{
  summary:'Direção Estratégica, Gestão de Tarefas, Deliberações e Painel Executivo',
  subunits:['Conselho Diretivo'],
  apps:[
   {label:'Gestão de Tarefas (Conselho)',module:'tasks',page:'taskdashboard'},
   {label:'Autorização em Requisições',module:'procurement',page:'procurementdashboard'},
   {label:'Decisão em Processos',module:'processes',page:'processdashboard'},
  ],
 },
 consultivo:{
  summary:'Sessões Multissetoriais e Pareceres One Health',
  subunits:['Conselho Consultivo'],
  apps:[{label:'Tarefas',module:'tasks',page:'taskdashboard'}],
 },
 cientifico:{
  summary:'Avaliação de Protocolos, Agenda Científica e Ética',
  subunits:['Conselho Científico'],
  apps:[{label:'Processos (Parecer)',module:'processes',page:'processdashboard'},{label:'Tarefas',module:'tasks',page:'taskdashboard'}],
 },
 fiscal:{
  summary:'Pareceres sobre Contas e Fiscalização Patrimonial',
  subunits:['Fiscal Único'],
  apps:[{label:'Auditoria',page:'audit'}],
 },
};

export const unitKinds={board:'Órgão',office:'Gabinete',service:'Serviço',department:'Departamento',laboratory:'Laboratório',other:'Outra unidade'} as const;
export const membershipSchema=z.object({user_id:z.number().int().positive(),unit_id:z.number().int().positive(),responsibility:z.string().trim().min(3).max(160),justification:z.string().trim().min(10).max(1000),valid_from:z.string().date(),valid_until:z.string().date().nullable()}).strict().refine(v=>!v.valid_until||v.valid_until>=v.valid_from,{message:'A vigência final deve ser igual ou posterior à inicial.',path:['valid_until']});
export const membershipRevokeSchema=z.object({reason:z.string().trim().min(10).max(1000)}).strict();
export const institutionalUnitSchema=z.object({name:z.string().trim().min(2).max(140),kind:z.enum(['board','office','service','department','laboratory','other']),parent_id:z.number().int().positive().nullable(),department_id:z.number().int().positive().nullable(),active:z.boolean(),valid_from:z.string().date().nullable(),valid_until:z.string().date().nullable()}).strict().refine(v=>!v.valid_from||!v.valid_until||v.valid_until>=v.valid_from,{message:'Vigência inválida.',path:['valid_until']});
export interface InstitutionalWorkspace {code:WorkspaceCode;name:string;unit_id:number;unit:string;modules:Module[]}

export const institutionalRecordTypes:Record<WorkspaceCode,string[]>={
 conselho:['aprovação','despacho','deliberação','reunião','projeto estratégico'],
 consultivo:['sessão consultiva','parecer estratégico','recomendação multissetorial'],
 cientifico:['reunião científica','parecer científico','agenda de investigação','avaliação científica'],
 fiscal:['parecer sobre contas','relatório de fiscalização','recomendação de auditoria','verificação patrimonial'],
 secretariado:['parecer jurídico','nota técnica','expediente da presidência','circular interna','agenda institucional'],
 cooperacao:['parceiro','acordo','protocolo','projeto de cooperação','compromisso','atividade'],
 investigacao:['projeto científico','investigador','protocolo','publicação','formação / curso','estágio / orientação','inovação / transferência','atividade','financiamento'],
 promocao:['campanha de promoção','material educativo IEC','ação de literacia','plano de comunicação de risco','comunicado / alerta público','monitorização de rumores','rede / município saudável'],
 vigilancia:['evento / alerta epidemiológico','investigação de surto','boletim epidemiológico','ativação COESP','equipa de resposta rápida','exercício de simulação / AAR','inspeção de resíduos hospitalares','ocorrência ambiental / biossegurança'],
 observatorio:['indicador','fonte de dados','relatório','publicação','painel estatístico'],
 laboratorios:['unidade laboratorial','reagente','consumível','equipamento','manutenção','calibração','controlo de qualidade externo (EQA)','vigilância entomológica','análise água e alimentos','sequenciação genómica','biossegurança / incidente','relatório de atividade'],
 saf:['recurso humano','contrato','fornecedor','acompanhamento administrativo','acompanhamento financeiro'],
};

export interface InstitutionalAreaRecord {
 id:number;version:number;workspace_code:WorkspaceCode;record_type:string;title:string;description:string|null;status:string;
 responsible_id:number|null;responsible:string|null;unit_id:number|null;unit:string|null;
 start_date:string|null;end_date:string|null;metadata:Record<string,unknown>;created_at:string;updated_at:string;
 created_by:number|null;updated_by:number|null;created_by_name:string|null;updated_by_name:string|null;deleted_at:string|null;
}
export interface InstitutionalAreaRecordHistory {
 id:number;action:string;actor:string|null;created_at:string;data:Record<string,unknown>;
}
export interface InstitutionalAreaRecordDetail {
 record:InstitutionalAreaRecord;history:InstitutionalAreaRecordHistory[];
}
export interface InstitutionalOriginUnit {id:number;name:string;department_id:number|null}
export const membershipStates={active:'Vigente',scheduled:'Programado',expired:'Terminado',revoked:'Revogado',unavailable:'Suspenso'} as const;
export interface InstitutionalReviewUnit {
 id:number;name:string;parent_id:number|null;parent_name:string|null;department_id:number|null;department:string|null;
 active:boolean;effective:boolean;area_codes:WorkspaceCode[];task_grants:number|null;open_tasks:number|null;
}
export interface InstitutionalReviewMembership {
 id:number;user_id:number;person:string;unit_id:number;unit:string;responsibility:string;
 valid_from:string;valid_until:string|null;state:keyof typeof membershipStates;reason:string;area_codes:WorkspaceCode[];
}
export interface InstitutionalReview {
 generated_at:string;today:string;
 areas:{code:WorkspaceCode;name:string;unit_id:number|null;status:'missing'|'inactive'|'unavailable'|'ready';members:number}[];
 units:InstitutionalReviewUnit[];memberships:InstitutionalReviewMembership[];
 findings:{code:'area_missing'|'area_unavailable'|'area_without_members'|'unit_without_department'|'unit_outside_area'|'unit_unavailable'|'duplicate_name';subject:string;detail:string;unit_id:number|null}[];
}
export interface PrivilegeReviewAccount {
 user_id:number;name:string;email:string;active:boolean;roles:string[];modules:string[];
 stock_role:string;integration_role:string;institutional_memberships:number;
 task_grants:string[];procurement_grants:string[];process_grants:string[];
 risks:string[];
}
export interface PrivilegeReview {
 generated_at:string;today:string;accounts:PrivilegeReviewAccount[];
 summary:{admins:number;board:number;stock_managers:number;integration_admins:number;privileged_procurement:number;privileged_process:number};
 recommendations:{code:string;subject:string;detail:string}[];
}
