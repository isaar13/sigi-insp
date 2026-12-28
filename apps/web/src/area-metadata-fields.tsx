/**
 * Campos dinâmicos de metadata por tipo de registo institucional.
 * Renderiza os campos específicos de cada área conforme o tipo seleccionado.
 * SP-13 a SP-18.
 */
import React from 'react';
import type {WorkspaceCode} from '../../../packages/shared/institutional.js';
import {DateField as UnifiedDateField} from './date-time-field.js';

type Meta = Record<string, unknown>;

// ─── Componentes de campo reutilizáveis ──────────────────────────────────────

function TextField({label,name,value,onChange,maxLength=200,required=false,hint}:{label:string;name:string;value:string;onChange:(v:string)=>void;maxLength?:number;required?:boolean;hint?:string}){
  return (
    <label>{label}
      <input type="text" name={name} value={value} maxLength={maxLength} required={required}
        onChange={e=>onChange(e.target.value)}/>
      {hint&&<span className="hint">{hint}</span>}
    </label>
  );
}

function TextArea({label,name,value,onChange,maxLength=1000}:{label:string;name:string;value:string;onChange:(v:string)=>void;maxLength?:number}){
  return (
    <label className="full">{label}
      <textarea name={name} value={value} maxLength={maxLength} rows={2}
        onChange={e=>onChange(e.target.value)}/>
    </label>
  );
}

function DateField({label,name,value,onChange}:{label:string;name:string;value:string;onChange:(v:string)=>void}){
  return <UnifiedDateField label={label} name={name} value={value} onChange={onChange}/>;
}

function SelectField({label,name,value,onChange,options}:{label:string;name:string;value:string;onChange:(v:string)=>void;options:{value:string;label:string}[]}){
  return (
    <label>{label}
      <select name={name} value={value} onChange={e=>onChange(e.target.value)}>
        <option value="">— Selecione —</option>
        {options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}

function NumberField({label,name,value,onChange,min=0}:{label:string;name:string;value:string;onChange:(v:string)=>void;min?:number}){
  return (
    <label>{label}
      <input type="number" name={name} value={value} min={min} step="0.01"
        onChange={e=>onChange(e.target.value)}/>
    </label>
  );
}

function CheckField({label,name,checked,onChange}:{label:string;name:string;checked:boolean;onChange:(v:boolean)=>void}){
  return (
    <label className="checkbox-label">
      <input type="checkbox" name={name} checked={checked} onChange={e=>onChange(e.target.checked)}/>
      {label}
    </label>
  );
}

function TagsField({label,name,value,onChange,hint}:{label:string;name:string;value:string;onChange:(v:string)=>void;hint?:string}){
  return (
    <label className="full">{label}
      <input type="text" name={name} value={value} maxLength={500}
        onChange={e=>onChange(e.target.value)}
        placeholder="Separe com vírgulas"/>
      {hint&&<span className="hint">{hint||'Separe múltiplos valores com vírgulas.'}</span>}
    </label>
  );
}

// Converter array ↔ string separada por vírgulas
const arr2str=(v:unknown)=>Array.isArray(v)?v.join(', '):String(v??'');
const str2arr=(v:string)=>v.split(',').map(s=>s.trim()).filter(Boolean);
const str=(v:unknown)=>String(v??'');
const bool=(v:unknown)=>v===true||v==='true';
const num=(v:unknown)=>v===''||v===null||v===undefined?null:Number(v);

// ─── SP-13 Conselho Diretivo ─────────────────────────────────────────────────

function AprovacaoFields({meta,set}:{meta:Meta;set:(m:Meta)=>void}){
  return <>
    <TextField label="Número de despacho" name="despacho_numero" value={str(meta.despacho_numero)} onChange={v=>set({...meta,despacho_numero:v})} maxLength={80}/>
    <DateField label="Data do despacho" name="data_despacho" value={str(meta.data_despacho)} onChange={v=>set({...meta,data_despacho:v||null})}/>
    <TextField label="Processo ou módulo de origem" name="origem" value={str(meta.origem)} onChange={v=>set({...meta,origem:v})}/>
    <CheckField label="Publicado no Boletim Oficial" name="publicado_bo" checked={bool(meta.publicado_bo)} onChange={v=>set({...meta,publicado_bo:v})}/>
  </>;
}

function ReuniaoFields({meta,set}:{meta:Meta;set:(m:Meta)=>void}){
  return <>
    <TextField label="Número da ata" name="numero_ata" value={str(meta.numero_ata)} onChange={v=>set({...meta,numero_ata:v})} maxLength={40}/>
    <TextField label="Local" name="local" value={str(meta.local)} onChange={v=>set({...meta,local:v})} maxLength={200}/>
    <SelectField label="Modalidade" name="modalidade" value={str(meta.modalidade)} onChange={v=>set({...meta,modalidade:v})}
      options={[{value:'presencial',label:'Presencial'},{value:'remota',label:'Remota'},{value:'mista',label:'Mista'}]}/>
    <TagsField label="Participantes" name="participantes" value={arr2str(meta.participantes)} onChange={v=>set({...meta,participantes:str2arr(v)})} hint="Separe com vírgulas."/>
  </>;
}

function ProjetoEstrategicoFields({meta,set}:{meta:Meta;set:(m:Meta)=>void}){
  return <>
    <TextArea label="Objetivo" name="objetivo" value={str(meta.objetivo)} onChange={v=>set({...meta,objetivo:v})}/>
    <DateField label="Prazo estimado" name="prazo_estimado" value={str(meta.prazo_estimado)} onChange={v=>set({...meta,prazo_estimado:v||null})}/>
    <SelectField label="Estado de execução" name="estado_execucao" value={str(meta.estado_execucao)||'planeamento'} onChange={v=>set({...meta,estado_execucao:v})}
      options={[{value:'planeamento',label:'Planeamento'},{value:'execucao',label:'Em execução'},{value:'suspenso',label:'Suspenso'},{value:'concluido',label:'Concluído'}]}/>
    <TagsField label="Parceiros" name="parceiros" value={arr2str(meta.parceiros)} onChange={v=>set({...meta,parceiros:str2arr(v)})}/>
  </>;
}

// ─── SP-14 SAF ───────────────────────────────────────────────────────────────

function RecursoHumanoFields({meta,set}:{meta:Meta;set:(m:Meta)=>void}){
  return <>
    <TextField label="Categoria funcional" name="categoria" value={str(meta.categoria)} onChange={v=>set({...meta,categoria:v})} maxLength={80}/>
    <TextField label="Tipo de vínculo" name="vinculo" value={str(meta.vinculo)} onChange={v=>set({...meta,vinculo:v})} maxLength={80} hint="Ex: Contrato a termo, Nomeação"/>
    <DateField label="Data de admissão" name="data_admissao" value={str(meta.data_admissao)} onChange={v=>set({...meta,data_admissao:v||null})}/>
    <DateField label="Data de cessação" name="data_cessacao" value={str(meta.data_cessacao)} onChange={v=>set({...meta,data_cessacao:v||null})}/>
  </>;
}

function ContratoFields({meta,set}:{meta:Meta;set:(m:Meta)=>void}){
  return <>
    <TextField label="Número do contrato" name="numero_contrato" value={str(meta.numero_contrato)} onChange={v=>set({...meta,numero_contrato:v})} maxLength={80}/>
    <TextField label="Fornecedor / entidade" name="fornecedor" value={str(meta.fornecedor)} onChange={v=>set({...meta,fornecedor:v})} maxLength={200}/>
    <TextArea label="Objeto do contrato" name="objeto" value={str(meta.objeto)} onChange={v=>set({...meta,objeto:v})}/>
    <NumberField label="Valor (CVE)" name="valor" value={str(meta.valor??'')} onChange={v=>set({...meta,valor:num(v)})}/>
    <DateField label="Data de início" name="data_inicio" value={str(meta.data_inicio)} onChange={v=>set({...meta,data_inicio:v||null})}/>
    <DateField label="Data de fim" name="data_fim" value={str(meta.data_fim)} onChange={v=>set({...meta,data_fim:v||null})}/>
    <CheckField label="Renovável" name="renovavel" checked={bool(meta.renovavel)} onChange={v=>set({...meta,renovavel:v})}/>
  </>;
}

function FornecedorFields({meta,set}:{meta:Meta;set:(m:Meta)=>void}){
  return <>
    <TextField label="NIF / identificação fiscal" name="nif" value={str(meta.nif)} onChange={v=>set({...meta,nif:v})} maxLength={40}/>
    <TextField label="País" name="pais" value={str(meta.pais)} onChange={v=>set({...meta,pais:v})} maxLength={80}/>
    <TextField label="Contacto principal" name="contacto" value={str(meta.contacto)} onChange={v=>set({...meta,contacto:v})} maxLength={200}/>
    <TextField label="Categoria" name="categoria" value={str(meta.categoria)} onChange={v=>set({...meta,categoria:v})} maxLength={80}/>
    <TextField label="Website" name="website" value={str(meta.website)} onChange={v=>set({...meta,website:v})} hint="URL completo (https://…)"/>
  </>;
}

function AcompanhamentoFields({meta,set}:{meta:Meta;set:(m:Meta)=>void}){
  return <>
    <TextField label="Período" name="periodo" value={str(meta.periodo)} onChange={v=>set({...meta,periodo:v})} maxLength={40} hint="Ex: 2026-Q1, 2026"/>
    <TextField label="Rubrica" name="rubrica" value={str(meta.rubrica)} onChange={v=>set({...meta,rubrica:v})} maxLength={120}/>
    <NumberField label="Valor previsto (CVE)" name="valor_previsto" value={str(meta.valor_previsto??'')} onChange={v=>set({...meta,valor_previsto:num(v)})}/>
    <NumberField label="Valor executado (CVE)" name="valor_executado" value={str(meta.valor_executado??'')} onChange={v=>set({...meta,valor_executado:num(v)})}/>
    <TextArea label="Observações" name="observacoes" value={str(meta.observacoes)} onChange={v=>set({...meta,observacoes:v})}/>
  </>;
}

// ─── SP-15 Investigação ──────────────────────────────────────────────────────

function ProjetoCientificoFields({meta,set}:{meta:Meta;set:(m:Meta)=>void}){
  return <>
    <TextField label="Código do projeto" name="codigo_projeto" value={str(meta.codigo_projeto)} onChange={v=>set({...meta,codigo_projeto:v})} maxLength={80}/>
    <TextField label="Financiador" name="financiador" value={str(meta.financiador)} onChange={v=>set({...meta,financiador:v})} maxLength={200}/>
    <NumberField label="Valor do financiamento (CVE)" name="valor_financiamento" value={str(meta.valor_financiamento??'')} onChange={v=>set({...meta,valor_financiamento:num(v)})}/>
    <TextField label="Área científica" name="area_cientifica" value={str(meta.area_cientifica)} onChange={v=>set({...meta,area_cientifica:v})} maxLength={120}/>
    <DateField label="Data de início" name="data_inicio" value={str(meta.data_inicio)} onChange={v=>set({...meta,data_inicio:v||null})}/>
    <DateField label="Data de fim" name="data_fim" value={str(meta.data_fim)} onChange={v=>set({...meta,data_fim:v||null})}/>
    <SelectField label="Estado de execução" name="estado_execucao" value={str(meta.estado_execucao)||'submetido'} onChange={v=>set({...meta,estado_execucao:v})}
      options={[{value:'submetido',label:'Submetido'},{value:'aprovado',label:'Aprovado'},{value:'em_execucao',label:'Em execução'},{value:'suspenso',label:'Suspenso'},{value:'concluido',label:'Concluído'},{value:'rejeitado',label:'Rejeitado'}]}/>
  </>;
}

function InvestigadorFields({meta,set}:{meta:Meta;set:(m:Meta)=>void}){
  return <>
    <TextField label="Categoria" name="categoria" value={str(meta.categoria)} onChange={v=>set({...meta,categoria:v})} maxLength={80}/>
    <TextField label="ORCID" name="orcid" value={str(meta.orcid)} onChange={v=>set({...meta,orcid:v})} maxLength={40} hint="Ex: 0000-0001-2345-6789"/>
    <TextField label="Área científica" name="area_cientifica" value={str(meta.area_cientifica)} onChange={v=>set({...meta,area_cientifica:v})} maxLength={120}/>
    <TextField label="Instituição de afiliação" name="instituicao_afiliacao" value={str(meta.instituicao_afiliacao)} onChange={v=>set({...meta,instituicao_afiliacao:v})} maxLength={200}/>
  </>;
}

function PublicacaoFields({meta,set}:{meta:Meta;set:(m:Meta)=>void}){
  return <>
    <TextField label="DOI" name="doi" value={str(meta.doi)} onChange={v=>set({...meta,doi:v})} maxLength={120} hint="Ex: 10.1234/exemplo"/>
    <TextField label="Revista / editora" name="revista" value={str(meta.revista)} onChange={v=>set({...meta,revista:v})} maxLength={200}/>
    <TagsField label="Autores" name="autores" value={arr2str(meta.autores)} onChange={v=>set({...meta,autores:str2arr(v)})} hint="Separe com vírgulas. Ex: Silva, J., Monteiro, L."/>
    <NumberField label="Ano de publicação" name="ano_publicacao" value={str(meta.ano_publicacao??'')} onChange={v=>set({...meta,ano_publicacao:v?Number(v):null})} min={1900}/>
    <SelectField label="Tipo" name="tipo" value={str(meta.tipo)} onChange={v=>set({...meta,tipo:v})}
      options={[{value:'artigo',label:'Artigo'},{value:'livro',label:'Livro'},{value:'capitulo',label:'Capítulo'},{value:'relatorio',label:'Relatório'},{value:'outro',label:'Outro'}]}/>
    <CheckField label="Acesso aberto" name="acesso_aberto" checked={bool(meta.acesso_aberto)} onChange={v=>set({...meta,acesso_aberto:v})}/>
  </>;
}

function FinanciamentoFields({meta,set}:{meta:Meta;set:(m:Meta)=>void}){
  return <>
    <TextField label="Financiador" name="financiador" value={str(meta.financiador)} onChange={v=>set({...meta,financiador:v})} maxLength={200}/>
    <NumberField label="Valor total" name="valor_total" value={str(meta.valor_total??'')} onChange={v=>set({...meta,valor_total:num(v)})}/>
    <TextField label="Moeda" name="moeda" value={str(meta.moeda)||'CVE'} onChange={v=>set({...meta,moeda:v})} maxLength={10}/>
    <TextField label="Rubrica" name="rubrica" value={str(meta.rubrica)} onChange={v=>set({...meta,rubrica:v})} maxLength={120}/>
    <DateField label="Data de início" name="data_inicio" value={str(meta.data_inicio)} onChange={v=>set({...meta,data_inicio:v||null})}/>
    <DateField label="Data de fim" name="data_fim" value={str(meta.data_fim)} onChange={v=>set({...meta,data_fim:v||null})}/>
    <SelectField label="Estado" name="estado" value={str(meta.estado)||'candidatura'} onChange={v=>set({...meta,estado:v})}
      options={[{value:'candidatura',label:'Candidatura'},{value:'aprovado',label:'Aprovado'},{value:'em_execucao',label:'Em execução'},{value:'encerrado',label:'Encerrado'}]}/>
  </>;
}

function AtividadeFields({meta,set}:{meta:Meta;set:(m:Meta)=>void}){
  return <>
    <SelectField label="Tipo" name="tipo" value={str(meta.tipo)} onChange={v=>set({...meta,tipo:v})}
      options={[{value:'missao',label:'Missão'},{value:'evento',label:'Evento'},{value:'reuniao',label:'Reunião'},{value:'formacao',label:'Formação'},{value:'visita',label:'Visita'},{value:'outro',label:'Outro'}]}/>
    <TextField label="Local" name="local" value={str(meta.local)} onChange={v=>set({...meta,local:v})} maxLength={200}/>
    <TextField label="País" name="pais" value={str(meta.pais)} onChange={v=>set({...meta,pais:v})} maxLength={80}/>
    <DateField label="Data de início" name="data_inicio" value={str(meta.data_inicio)} onChange={v=>set({...meta,data_inicio:v||null})}/>
    <DateField label="Data de fim" name="data_fim" value={str(meta.data_fim)} onChange={v=>set({...meta,data_fim:v||null})}/>
    <TagsField label="Participantes INSP" name="participantes_insp" value={arr2str(meta.participantes_insp)} onChange={v=>set({...meta,participantes_insp:str2arr(v)})}/>
    <NumberField label="Custo estimado (CVE)" name="custo_estimado" value={str(meta.custo_estimado??'')} onChange={v=>set({...meta,custo_estimado:num(v)})}/>
  </>;
}

// ─── SP-16 Laboratórios ──────────────────────────────────────────────────────

function UnidadeLabFields({meta,set}:{meta:Meta;set:(m:Meta)=>void}){
  return <>
    <TextField label="Código da unidade" name="codigo_unidade" value={str(meta.codigo_unidade)} onChange={v=>set({...meta,codigo_unidade:v})} maxLength={40}/>
    <TextField label="Área temática" name="area_tematica" value={str(meta.area_tematica)} onChange={v=>set({...meta,area_tematica:v})} maxLength={120}/>
    <TextField label="Responsável técnico" name="responsavel_tecnico" value={str(meta.responsavel_tecnico)} onChange={v=>set({...meta,responsavel_tecnico:v})} maxLength={120}/>
    <CheckField label="Acreditada" name="acreditada" checked={bool(meta.acreditada)} onChange={v=>set({...meta,acreditada:v})}/>
    <TextField label="Norma de acreditação" name="norma_acreditacao" value={str(meta.norma_acreditacao)} onChange={v=>set({...meta,norma_acreditacao:v})} maxLength={80} hint="Ex: ISO 15189, ISO 17025"/>
  </>;
}

function EquipamentoFields({meta,set}:{meta:Meta;set:(m:Meta)=>void}){
  return <>
    <TextField label="Número de série" name="numero_serie" value={str(meta.numero_serie)} onChange={v=>set({...meta,numero_serie:v})} maxLength={80}/>
    <TextField label="Fabricante" name="fabricante" value={str(meta.fabricante)} onChange={v=>set({...meta,fabricante:v})} maxLength={120}/>
    <TextField label="Modelo" name="modelo" value={str(meta.modelo)} onChange={v=>set({...meta,modelo:v})} maxLength={120}/>
    <TextField label="Referência Snipe-IT (asset ID)" name="asset_id" value={str(meta.asset_id)} onChange={v=>set({...meta,asset_id:v})} maxLength={40} hint="ID do ativo no sistema patrimonial"/>
    <TextField label="Localização" name="localizacao" value={str(meta.localizacao)} onChange={v=>set({...meta,localizacao:v})} maxLength={200}/>
    <DateField label="Data de aquisição" name="data_aquisicao" value={str(meta.data_aquisicao)} onChange={v=>set({...meta,data_aquisicao:v||null})}/>
    <DateField label="Próxima calibração" name="data_proxima_calibracao" value={str(meta.data_proxima_calibracao)} onChange={v=>set({...meta,data_proxima_calibracao:v||null})}/>
  </>;
}

function ManutencaoFields({meta,set}:{meta:Meta;set:(m:Meta)=>void}){
  return <>
    <TextField label="Referência do equipamento" name="equipamento_ref" value={str(meta.equipamento_ref)} onChange={v=>set({...meta,equipamento_ref:v})} maxLength={80}/>
    <SelectField label="Tipo" name="tipo" value={str(meta.tipo)} onChange={v=>set({...meta,tipo:v})}
      options={[{value:'manutencao_preventiva',label:'Manutenção preventiva'},{value:'manutencao_corretiva',label:'Manutenção corretiva'},{value:'calibracao',label:'Calibração'},{value:'verificacao',label:'Verificação'},{value:'outro',label:'Outro'}]}/>
    <DateField label="Data realizada" name="data_realizada" value={str(meta.data_realizada)} onChange={v=>set({...meta,data_realizada:v||null})}/>
    <DateField label="Próxima data" name="proxima_data" value={str(meta.proxima_data)} onChange={v=>set({...meta,proxima_data:v||null})}/>
    <TextField label="Entidade executora" name="entidade_executora" value={str(meta.entidade_executora)} onChange={v=>set({...meta,entidade_executora:v})} maxLength={200}/>
    <TextField label="Número do certificado" name="certificado_numero" value={str(meta.certificado_numero)} onChange={v=>set({...meta,certificado_numero:v})} maxLength={80}/>
    <SelectField label="Resultado" name="resultado" value={str(meta.resultado)||'pendente'} onChange={v=>set({...meta,resultado:v})}
      options={[{value:'conforme',label:'Conforme'},{value:'nao_conforme',label:'Não conforme'},{value:'pendente',label:'Pendente'}]}/>
  </>;
}

function ProcedimentoQualidadeFields({meta,set}:{meta:Meta;set:(m:Meta)=>void}){
  return <>
    <TextField label="Código do procedimento" name="codigo_procedimento" value={str(meta.codigo_procedimento)} onChange={v=>set({...meta,codigo_procedimento:v})} maxLength={40}/>
    <TextField label="Versão" name="versao" value={str(meta.versao)} onChange={v=>set({...meta,versao:v})} maxLength={20}/>
    <SelectField label="Tipo" name="tipo" value={str(meta.tipo)} onChange={v=>set({...meta,tipo:v})}
      options={[{value:'instrucao_trabalho',label:'Instrução de trabalho'},{value:'procedimento',label:'Procedimento'},{value:'politica',label:'Política'},{value:'impresso',label:'Impresso'},{value:'outro',label:'Outro'}]}/>
    <DateField label="Data de aprovação" name="data_aprovacao" value={str(meta.data_aprovacao)} onChange={v=>set({...meta,data_aprovacao:v||null})}/>
    <DateField label="Data de revisão" name="data_revisao" value={str(meta.data_revisao)} onChange={v=>set({...meta,data_revisao:v||null})}/>
  </>;
}

// ─── SP-17 Observatório ──────────────────────────────────────────────────────

function IndicadorFields({meta,set}:{meta:Meta;set:(m:Meta)=>void}){
  return <>
    <TextField label="Código do indicador" name="codigo_indicador" value={str(meta.codigo_indicador)} onChange={v=>set({...meta,codigo_indicador:v})} maxLength={40}/>
    <TextField label="Dimensão" name="dimensao" value={str(meta.dimensao)} onChange={v=>set({...meta,dimensao:v})} maxLength={120} hint="Ex: morbilidade, mortalidade, cobertura"/>
    <TextField label="Unidade de medida" name="unidade" value={str(meta.unidade)} onChange={v=>set({...meta,unidade:v})} maxLength={80} hint="Ex: por 100 000 hab."/>
    <SelectField label="Periodicidade" name="periodicidade" value={str(meta.periodicidade)} onChange={v=>set({...meta,periodicidade:v})}
      options={[{value:'mensal',label:'Mensal'},{value:'trimestral',label:'Trimestral'},{value:'semestral',label:'Semestral'},{value:'anual',label:'Anual'},{value:'outro',label:'Outro'}]}/>
    <TextField label="Fonte primária" name="fonte_primaria" value={str(meta.fonte_primaria)} onChange={v=>set({...meta,fonte_primaria:v})} maxLength={200}/>
    <TextArea label="Fórmula de cálculo" name="formula" value={str(meta.formula)} onChange={v=>set({...meta,formula:v})}/>
    <TextField label="Meta" name="meta" value={str(meta.meta)} onChange={v=>set({...meta,meta:v})} maxLength={80}/>
  </>;
}

function FonteDadosFields({meta,set}:{meta:Meta;set:(m:Meta)=>void}){
  return <>
    <TextField label="Entidade produtora" name="entidade_produtora" value={str(meta.entidade_produtora)} onChange={v=>set({...meta,entidade_produtora:v})} maxLength={200}/>
    <SelectField label="Periodicidade de entrega" name="periodicidade_entrega" value={str(meta.periodicidade_entrega)} onChange={v=>set({...meta,periodicidade_entrega:v})}
      options={[{value:'mensal',label:'Mensal'},{value:'trimestral',label:'Trimestral'},{value:'semestral',label:'Semestral'},{value:'anual',label:'Anual'},{value:'outro',label:'Outro'}]}/>
    <TextField label="Formato" name="formato" value={str(meta.formato)} onChange={v=>set({...meta,formato:v})} maxLength={80} hint="Ex: CSV, Excel, API REST"/>
    <DateField label="Última atualização" name="ultima_atualizacao" value={str(meta.ultima_atualizacao)} onChange={v=>set({...meta,ultima_atualizacao:v||null})}/>
    <TextField label="URL de acesso" name="url_acesso" value={str(meta.url_acesso)} onChange={v=>set({...meta,url_acesso:v})} hint="https://…"/>
    <SelectField label="Estado" name="estado" value={str(meta.estado)||'ativa'} onChange={v=>set({...meta,estado:v})}
      options={[{value:'ativa',label:'Ativa'},{value:'inativa',label:'Inativa'},{value:'em_negociacao',label:'Em negociação'}]}/>
  </>;
}

function PainelEstatisticoFields({meta,set}:{meta:Meta;set:(m:Meta)=>void}){
  return <>
    <TagsField label="Indicadores de referência" name="indicadores_ref" value={arr2str(meta.indicadores_ref)} onChange={v=>set({...meta,indicadores_ref:str2arr(v)})} hint="Códigos de indicadores, separados por vírgulas"/>
    <TextField label="Período de referência" name="periodo_referencia" value={str(meta.periodo_referencia)} onChange={v=>set({...meta,periodo_referencia:v})} maxLength={40}/>
    <SelectField label="Audiência" name="audiencia" value={str(meta.audiencia)||'interno'} onChange={v=>set({...meta,audiencia:v})}
      options={[{value:'interno',label:'Interno'},{value:'publico',label:'Público'},{value:'restrito',label:'Restrito'}]}/>
    <TextField label="URL do painel" name="url_painel" value={str(meta.url_painel)} onChange={v=>set({...meta,url_painel:v})} hint="https://…"/>
  </>;
}

// ─── SP-18 Cooperação ────────────────────────────────────────────────────────

function ParceiroFields({meta,set}:{meta:Meta;set:(m:Meta)=>void}){
  return <>
    <TextField label="País" name="pais" value={str(meta.pais)} onChange={v=>set({...meta,pais:v})} maxLength={80}/>
    <SelectField label="Tipo de entidade" name="tipo_entidade" value={str(meta.tipo_entidade)} onChange={v=>set({...meta,tipo_entidade:v})}
      options={[{value:'governo',label:'Governo'},{value:'ong',label:'ONG'},{value:'organizacao_internacional',label:'Organização internacional'},{value:'universidade',label:'Universidade'},{value:'empresa',label:'Empresa'},{value:'outro',label:'Outro'}]}/>
    <TextField label="Contacto principal" name="contacto_principal" value={str(meta.contacto_principal)} onChange={v=>set({...meta,contacto_principal:v})} maxLength={200}/>
    <TextField label="E-mail" name="email" value={str(meta.email)} onChange={v=>set({...meta,email:v})}/>
    <TextField label="Website" name="website" value={str(meta.website)} onChange={v=>set({...meta,website:v})} hint="https://…"/>
    <TagsField label="Áreas de cooperação" name="areas_cooperacao" value={arr2str(meta.areas_cooperacao)} onChange={v=>set({...meta,areas_cooperacao:str2arr(v)})}/>
  </>;
}

function AcordoFields({meta,set}:{meta:Meta;set:(m:Meta)=>void}){
  return <>
    <TextField label="Número de referência" name="numero_referencia" value={str(meta.numero_referencia)} onChange={v=>set({...meta,numero_referencia:v})} maxLength={80}/>
    <SelectField label="Tipo" name="tipo" value={str(meta.tipo)} onChange={v=>set({...meta,tipo:v})}
      options={[{value:'acordo_quadro',label:'Acordo quadro'},{value:'protocolo',label:'Protocolo'},{value:'memorando',label:'Memorando'},{value:'contrato',label:'Contrato'},{value:'outro',label:'Outro'}]}/>
    <TextField label="Parceiro" name="parceiro_ref" value={str(meta.parceiro_ref)} onChange={v=>set({...meta,parceiro_ref:v})} maxLength={200}/>
    <DateField label="Data de assinatura" name="data_assinatura" value={str(meta.data_assinatura)} onChange={v=>set({...meta,data_assinatura:v||null})}/>
    <DateField label="Data de entrada em vigor" name="data_entrada_vigor" value={str(meta.data_entrada_vigor)} onChange={v=>set({...meta,data_entrada_vigor:v||null})}/>
    <DateField label="Data de vigência" name="data_vigencia" value={str(meta.data_vigencia)} onChange={v=>set({...meta,data_vigencia:v||null})}/>
    <CheckField label="Renovável" name="renovavel" checked={bool(meta.renovavel)} onChange={v=>set({...meta,renovavel:v})}/>
  </>;
}

function ProjetoCooperacaoFields({meta,set}:{meta:Meta;set:(m:Meta)=>void}){
  return <>
    <TextField label="Código do projeto" name="codigo_projeto" value={str(meta.codigo_projeto)} onChange={v=>set({...meta,codigo_projeto:v})} maxLength={80}/>
    <TextField label="Financiador" name="financiador" value={str(meta.financiador)} onChange={v=>set({...meta,financiador:v})} maxLength={200}/>
    <NumberField label="Valor (CVE)" name="valor" value={str(meta.valor??'')} onChange={v=>set({...meta,valor:num(v)})}/>
    <DateField label="Data de início" name="data_inicio" value={str(meta.data_inicio)} onChange={v=>set({...meta,data_inicio:v||null})}/>
    <DateField label="Data de fim" name="data_fim" value={str(meta.data_fim)} onChange={v=>set({...meta,data_fim:v||null})}/>
    <SelectField label="Estado" name="estado" value={str(meta.estado)||'identificacao'} onChange={v=>set({...meta,estado:v})}
      options={[{value:'identificacao',label:'Identificação'},{value:'formulacao',label:'Formulação'},{value:'execucao',label:'Em execução'},{value:'encerrado',label:'Encerrado'},{value:'suspenso',label:'Suspenso'}]}/>
    <TagsField label="Parceiros" name="parceiros" value={arr2str(meta.parceiros)} onChange={v=>set({...meta,parceiros:str2arr(v)})}/>
  </>;
}

// ─── Conselho Consultivo ─────────────────────────────────────────────────────

function SessaoConsultivaFields({meta,set}:{meta:Meta;set:(m:Meta)=>void}){
  return <>
    <TextField label="Número da sessão" name="numero_sessao" value={str(meta.numero_sessao)} onChange={v=>set({...meta,numero_sessao:v})} maxLength={40}/>
    <SelectField label="Modalidade" name="modalidade" value={str(meta.modalidade)||'ordinaria'} onChange={v=>set({...meta,modalidade:v})}
      options={[{value:'ordinaria',label:'Ordinária'},{value:'extraordinaria',label:'Extraordinária'},{value:'emergencia',label:'Emergência'}]}/>
    <TextField label="Local" name="local" value={str(meta.local)} onChange={v=>set({...meta,local:v})} maxLength={200}/>
    <CheckField label="Abordagem One Health (Uma Só Saúde)" name="abordagem_one_health" checked={bool(meta.abordagem_one_health)} onChange={v=>set({...meta,abordagem_one_health:v})}/>
    <TagsField label="Setores / entidades participantes" name="setores_participantes" value={arr2str(meta.setores_participantes)} onChange={v=>set({...meta,setores_participantes:str2arr(v)})} hint="Ex: Ministério da Saúde, Ambiente, Agricultura, OMS, Municípios"/>
  </>;
}

function ParecerConsultivoFields({meta,set}:{meta:Meta;set:(m:Meta)=>void}){
  return <>
    <TextField label="Tema" name="tema" value={str(meta.tema)} onChange={v=>set({...meta,tema:v})} maxLength={200}/>
    <TextField label="Documento de referência" name="documento_referencia" value={str(meta.documento_referencia)} onChange={v=>set({...meta,documento_referencia:v})} maxLength={120}/>
    <SelectField label="Acolhimento" name="acolhimento" value={str(meta.acolhimento)||'em_analise'} onChange={v=>set({...meta,acolhimento:v})}
      options={[{value:'em_analise',label:'Em análise'},{value:'acolhido',label:'Acolhido'},{value:'parcial',label:'Parcialmente acolhido'},{value:'adiado',label:'Adiado'}]}/>
    <TagsField label="Setores envolvidos" name="setores_envolvidos" value={arr2str(meta.setores_envolvidos)} onChange={v=>set({...meta,setores_envolvidos:str2arr(v)})}/>
  </>;
}

// ─── Conselho Científico ─────────────────────────────────────────────────────

function ParecerCientificoFields({meta,set}:{meta:Meta;set:(m:Meta)=>void}){
  return <>
    <TextField label="Referência do protocolo / projeto" name="protocolo_ref" value={str(meta.protocolo_ref)} onChange={v=>set({...meta,protocolo_ref:v})} maxLength={80}/>
    <TextField label="Área científica" name="area_cientifica" value={str(meta.area_cientifica)} onChange={v=>set({...meta,area_cientifica:v})} maxLength={120}/>
    <TextField label="Código de ética (CNECV)" name="codigo_etica_cnecv" value={str(meta.codigo_etica_cnecv)} onChange={v=>set({...meta,codigo_etica_cnecv:v})} maxLength={80}/>
    <SelectField label="Decisão científica" name="decisao_cientifica" value={str(meta.decisao_cientifica)||'em_avaliacao'} onChange={v=>set({...meta,decisao_cientifica:v})}
      options={[{value:'em_avaliacao',label:'Em avaliação'},{value:'aprovado',label:'Aprovado'},{value:'aprovado_com_reservas',label:'Aprovado com reservas'},{value:'revisao_metodologica',label:'Revisão metodológica'},{value:'rejeitado',label:'Rejeitado'}]}/>
    <TagsField label="Avaliadores" name="avaliadores" value={arr2str(meta.avaliadores)} onChange={v=>set({...meta,avaliadores:str2arr(v)})}/>
  </>;
}

function AgendaInvestigacaoFields({meta,set}:{meta:Meta;set:(m:Meta)=>void}){
  return <>
    <TextField label="Eixo prioritário" name="eixo_prioritario" value={str(meta.eixo_prioritario)} onChange={v=>set({...meta,eixo_prioritario:v})} maxLength={200}/>
    <TextField label="Horizonte temporal" name="horizonte_temporal" value={str(meta.horizonte_temporal)} onChange={v=>set({...meta,horizonte_temporal:v})} maxLength={40} hint="Ex: 2026–2030"/>
    <TagsField label="Linhas temáticas" name="linhas_tematicas" value={arr2str(meta.linhas_tematicas)} onChange={v=>set({...meta,linhas_tematicas:str2arr(v)})}/>
  </>;
}

// ─── Fiscal Único ────────────────────────────────────────────────────────────

function FiscalizacaoFields({meta,set}:{meta:Meta;set:(m:Meta)=>void}){
  return <>
    <TextField label="Exercício / período" name="exercicio" value={str(meta.exercicio)} onChange={v=>set({...meta,exercicio:v})} maxLength={40} hint="Ex: 2026-T3, 2025"/>
    <SelectField label="Âmbito" name="ambito" value={str(meta.ambito)||'geral'} onChange={v=>set({...meta,ambito:v})}
      options={[{value:'orcamental',label:'Orçamental'},{value:'patrimonial',label:'Patrimonial'},{value:'contratacao',label:'Contratação pública'},{value:'recursos_humanos',label:'Recursos humanos'},{value:'geral',label:'Geral'}]}/>
    <SelectField label="Nível de risco / achado" name="nivel_risco" value={str(meta.nivel_risco)||'baixo'} onChange={v=>set({...meta,nivel_risco:v})}
      options={[{value:'baixo',label:'Baixo'},{value:'medio',label:'Médio'},{value:'alto',label:'Alto'},{value:'critico',label:'Crítico'}]}/>
    <SelectField label="Estado de cumprimento" name="estado_cumprimento" value={str(meta.estado_cumprimento)||'pendente'} onChange={v=>set({...meta,estado_cumprimento:v})}
      options={[{value:'pendente',label:'Pendente'},{value:'em_curso',label:'Em curso'},{value:'regularizado',label:'Regularizado'},{value:'nao_aplicavel',label:'Não aplicável'}]}/>
    <DateField label="Prazo de regularização" name="prazo_regularizacao" value={str(meta.prazo_regularizacao)} onChange={v=>set({...meta,prazo_regularizacao:v||null})}/>
    <TextField label="Referência do relatório" name="referencia_relatorio" value={str(meta.referencia_relatorio)} onChange={v=>set({...meta,referencia_relatorio:v})} maxLength={80}/>
  </>;
}

// ─── Gabinete de Secretariado e Assessoria ───────────────────────────────────

function SecretariadoFields({meta,set}:{meta:Meta;set:(m:Meta)=>void}){
  return <>
    <TextField label="Referência documental" name="referencia_documento" value={str(meta.referencia_documento)} onChange={v=>set({...meta,referencia_documento:v})} maxLength={80}/>
    <SelectField label="Tipo de ato" name="tipo_ato" value={str(meta.tipo_ato)} onChange={v=>set({...meta,tipo_ato:v})}
      options={[{value:'parecer_juridico',label:'Parecer jurídico'},{value:'nota_tecnica',label:'Nota técnica'},{value:'oficio',label:'Ofício'},{value:'circular',label:'Circular'},{value:'despacho',label:'Despacho'},{value:'agenda',label:'Agenda'}]}/>
    <TextField label="Remetente / destinatário" name="remetente_destinatario" value={str(meta.remetente_destinatario)} onChange={v=>set({...meta,remetente_destinatario:v})} maxLength={200}/>
    <SelectField label="Urgência" name="urgencia" value={str(meta.urgencia)||'normal'} onChange={v=>set({...meta,urgencia:v})}
      options={[{value:'normal',label:'Normal'},{value:'urgente',label:'Urgente'},{value:'muito_urgente',label:'Muito urgente'}]}/>
    <SelectField label="Classificação" name="classificacao" value={str(meta.classificacao)||'institutional'} onChange={v=>set({...meta,classificacao:v})}
      options={[{value:'public',label:'Público'},{value:'institutional',label:'Institucional'},{value:'restricted',label:'Restrito'},{value:'confidential',label:'Confidencial'}]}/>
    <TextField label="Despacho associado" name="despacho_associado" value={str(meta.despacho_associado)} onChange={v=>set({...meta,despacho_associado:v})} maxLength={80}/>
  </>;
}

// ─── Investigação — Formação e Inovação ──────────────────────────────────────

function FormacaoCursoFields({meta,set}:{meta:Meta;set:(m:Meta)=>void}){
  return <>
    <SelectField label="Programa" name="programa" value={str(meta.programa)||'capacitacao_continua'} onChange={v=>set({...meta,programa:v})}
      options={[{value:'fetp',label:'Epidemiologia de Campo (FETP)'},{value:'capacitacao_continua',label:'Capacitação contínua'},{value:'workshop',label:'Workshop / seminário'},{value:'webinar',label:'Webinar'},{value:'estagio',label:'Estágio / orientação'},{value:'mestrado_doutoramento',label:'Mestrado / doutoramento'},{value:'outro',label:'Outro'}]}/>
    <SelectField label="Modalidade" name="modalidade" value={str(meta.modalidade)||'presencial'} onChange={v=>set({...meta,modalidade:v})}
      options={[{value:'presencial',label:'Presencial'},{value:'online',label:'Online'},{value:'mista',label:'Mista'}]}/>
    <NumberField label="Carga horária (horas)" name="carga_horaria" value={str(meta.carga_horaria??'')} onChange={v=>set({...meta,carga_horaria:num(v)})}/>
    <NumberField label="Vagas previstas" name="vagas_previstas" value={str(meta.vagas_previstas??'')} onChange={v=>set({...meta,vagas_previstas:v?Math.round(Number(v)):null})}/>
    <NumberField label="Participantes certificados" name="participantes_certificados" value={str(meta.participantes_certificados??'')} onChange={v=>set({...meta,participantes_certificados:v?Math.round(Number(v)):null})}/>
    <TextField label="Entidade formadora / parceira" name="entidade_formadora" value={str(meta.entidade_formadora)} onChange={v=>set({...meta,entidade_formadora:v})} maxLength={200}/>
    <CheckField label="Emite certificado" name="emite_certificado" checked={meta.emite_certificado===undefined?true:bool(meta.emite_certificado)} onChange={v=>set({...meta,emite_certificado:v})}/>
  </>;
}

function InovacaoFields({meta,set}:{meta:Meta;set:(m:Meta)=>void}){
  return <>
    <SelectField label="Tipo de inovação" name="tipo_inovacao" value={str(meta.tipo_inovacao)} onChange={v=>set({...meta,tipo_inovacao:v})}
      options={[{value:'processo',label:'Processo'},{value:'tecnologia',label:'Tecnologia'},{value:'ferramenta_digital',label:'Ferramenta digital'},{value:'propriedade_intelectual',label:'Propriedade intelectual'},{value:'diagnostico',label:'Diagnóstico'},{value:'outro',label:'Outro'}]}/>
    <SelectField label="Maturidade" name="maturidade" value={str(meta.maturidade)||'ideacao'} onChange={v=>set({...meta,maturidade:v})}
      options={[{value:'ideacao',label:'Ideação'},{value:'prototipo',label:'Protótipo'},{value:'validacao',label:'Validação'},{value:'transferido',label:'Transferido'}]}/>
    <TagsField label="Parceiros" name="parceiros" value={arr2str(meta.parceiros)} onChange={v=>set({...meta,parceiros:str2arr(v)})}/>
  </>;
}

// ─── Promoção da Saúde e Comunicação de Risco ────────────────────────────────

function PromocaoCampanhaFields({meta,set}:{meta:Meta;set:(m:Meta)=>void}){
  return <>
    <SelectField label="Departamento SPSCR" name="departamento_spsc" value={str(meta.departamento_spsc)||'literacia_governacao'} onChange={v=>set({...meta,departamento_spsc:v})}
      options={[{value:'literacia_governacao',label:'Governação, Literacia e Promoção da Saúde'},{value:'prevencao_comunicacao',label:'Prevenção e Comunicação de Risco'}]}/>
    <TextField label="Público-alvo" name="publico_alvo" value={str(meta.publico_alvo)} onChange={v=>set({...meta,publico_alvo:v})} maxLength={200}/>
    <TextField label="Ilha / município" name="ilha_municipio" value={str(meta.ilha_municipio)} onChange={v=>set({...meta,ilha_municipio:v})} maxLength={120}/>
    <NumberField label="Alcance estimado (pessoas)" name="alcance_estimado" value={str(meta.alcance_estimado??'')} onChange={v=>set({...meta,alcance_estimado:v?Math.round(Number(v)):null})}/>
    <CheckField label="Abordagem One Health" name="abordagem_one_health" checked={bool(meta.abordagem_one_health)} onChange={v=>set({...meta,abordagem_one_health:v})}/>
    <TagsField label="Canais" name="canais" value={arr2str(meta.canais)} onChange={v=>set({...meta,canais:str2arr(v)})} hint="Ex: Rádio, TV, Redes sociais, Escolas, Comunidade"/>
    <TagsField label="Parceiros multissetoriais" name="parceiros_multissetoriais" value={arr2str(meta.parceiros_multissetoriais)} onChange={v=>set({...meta,parceiros_multissetoriais:str2arr(v)})}/>
  </>;
}

function ComunicacaoRiscoFields({meta,set}:{meta:Meta;set:(m:Meta)=>void}){
  return <>
    <TextField label="Evento ou ameaça" name="evento_ou_ameaca" value={str(meta.evento_ou_ameaca)} onChange={v=>set({...meta,evento_ou_ameaca:v})} maxLength={200}/>
    <SelectField label="Nível de risco" name="nivel_risco" value={str(meta.nivel_risco)||'moderado'} onChange={v=>set({...meta,nivel_risco:v})}
      options={[{value:'baixo',label:'Baixo'},{value:'moderado',label:'Moderado'},{value:'elevado',label:'Elevado'},{value:'critico',label:'Crítico'}]}/>
    <SelectField label="Estado da resposta" name="estado_resposta" value={str(meta.estado_resposta)||'monitorizado'} onChange={v=>set({...meta,estado_resposta:v})}
      options={[{value:'monitorizado',label:'Monitorizado'},{value:'esclarecido',label:'Esclarecido'},{value:'campanha_ativa',label:'Campanha ativa'},{value:'encerrado',label:'Encerrado'}]}/>
    <TagsField label="Canais de divulgação" name="canais_divulgacao" value={arr2str(meta.canais_divulgacao)} onChange={v=>set({...meta,canais_divulgacao:str2arr(v)})}/>
    <TextArea label="Rumor / desinformação monitorizada" name="rumor_ou_desinformacao" value={str(meta.rumor_ou_desinformacao)} onChange={v=>set({...meta,rumor_ou_desinformacao:v})} maxLength={500}/>
  </>;
}

// ─── Vigilância em Saúde (SVS) ───────────────────────────────────────────────

function VigilanciaEventoFields({meta,set}:{meta:Meta;set:(m:Meta)=>void}){
  return <>
    <SelectField label="Unidade SVS" name="unidade_svs" value={str(meta.unidade_svs)||'determinantes_riscos'} onChange={v=>set({...meta,unidade_svs:v})}
      options={[{value:'determinantes_riscos',label:'Vigilância e Determinantes de Saúde'},{value:'coesp',label:'COESP'},{value:'residuos_ambientais',label:'Resíduos Hospitalares e Segurança Ambiental'}]}/>
    <TextField label="Agravo, doença ou risco" name="agravo_ou_risco" value={str(meta.agravo_ou_risco)} onChange={v=>set({...meta,agravo_ou_risco:v})} maxLength={200}/>
    <TextField label="Ilha / município" name="ilha_municipio" value={str(meta.ilha_municipio)} onChange={v=>set({...meta,ilha_municipio:v})} maxLength={120}/>
    <SelectField label="Nível de alerta" name="nivel_alerta" value={str(meta.nivel_alerta)||'vigilancia'} onChange={v=>set({...meta,nivel_alerta:v})}
      options={[{value:'vigilancia',label:'Vigilância'},{value:'alerta',label:'Alerta'},{value:'emergencia',label:'Emergência'},{value:'encerrado',label:'Encerrado'}]}/>
    <NumberField label="Casos agregados (sem dados nominais)" name="casos_agregados" value={str(meta.casos_agregados??'')} onChange={v=>set({...meta,casos_agregados:v?Math.round(Number(v)):null})}/>
    <TextField label="Número do boletim" name="boletim_numero" value={str(meta.boletim_numero)} onChange={v=>set({...meta,boletim_numero:v})} maxLength={60}/>
    <CheckField label="Notificável ao RSI / IHR" name="notificacao_rsi_ihr" checked={bool(meta.notificacao_rsi_ihr)} onChange={v=>set({...meta,notificacao_rsi_ihr:v})}/>
  </>;
}

function CoespOperacaoFields({meta,set}:{meta:Meta;set:(m:Meta)=>void}){
  return <>
    <SelectField label="Nível de ativação COESP" name="nivel_ativacao_coesp" value={str(meta.nivel_ativacao_coesp)||'prontidao'} onChange={v=>set({...meta,nivel_ativacao_coesp:v})}
      options={[{value:'prontidao',label:'Prontidão'},{value:'nivel_1_alerta',label:'Nível 1 · Alerta'},{value:'nivel_2_parcial',label:'Nível 2 · Ativação parcial'},{value:'nivel_3_plena',label:'Nível 3 · Ativação plena'},{value:'desativado',label:'Desativado'}]}/>
    <TextField label="Comandante de incidente" name="comandante_incidente" value={str(meta.comandante_incidente)} onChange={v=>set({...meta,comandante_incidente:v})} maxLength={120}/>
    <TextField label="SitRep n.º" name="sitrep_numero" value={str(meta.sitrep_numero)} onChange={v=>set({...meta,sitrep_numero:v})} maxLength={40}/>
    <TextField label="Ilha / município" name="ilha_municipio" value={str(meta.ilha_municipio)} onChange={v=>set({...meta,ilha_municipio:v})} maxLength={120}/>
    <DateField label="Data da revisão pós-ação (AAR)" name="data_aar" value={str(meta.data_aar)} onChange={v=>set({...meta,data_aar:v||null})}/>
    <TagsField label="Equipa de resposta rápida (ERR)" name="equipa_resposta_rapida" value={arr2str(meta.equipa_resposta_rapida)} onChange={v=>set({...meta,equipa_resposta_rapida:str2arr(v)})}/>
  </>;
}

function ResiduosAmbientalFields({meta,set}:{meta:Meta;set:(m:Meta)=>void}){
  return <>
    <TextField label="Estabelecimento / local inspecionado" name="estabelecimento_saude" value={str(meta.estabelecimento_saude)} onChange={v=>set({...meta,estabelecimento_saude:v})} maxLength={200}/>
    <TextField label="Ilha / município" name="ilha_municipio" value={str(meta.ilha_municipio)} onChange={v=>set({...meta,ilha_municipio:v})} maxLength={120}/>
    <SelectField label="Categoria de resíduo" name="categoria_residuo" value={str(meta.categoria_residuo)||'infeccioso'} onChange={v=>set({...meta,categoria_residuo:v})}
      options={[{value:'infeccioso',label:'Infeccioso / biológico'},{value:'cortoperfurante',label:'Corto-perfurante'},{value:'quimico',label:'Químico'},{value:'farmaceutico',label:'Farmacêutico'},{value:'comum',label:'Comum'},{value:'misto',label:'Misto'}]}/>
    <SelectField label="Conformidade" name="conformidade" value={str(meta.conformidade)||'conforme'} onChange={v=>set({...meta,conformidade:v})}
      options={[{value:'conforme',label:'Conforme'},{value:'nao_conforme_parcial',label:'Não conforme parcial'},{value:'nao_conforme',label:'Não conforme'}]}/>
    <DateField label="Prazo para correção" name="prazo_correcao" value={str(meta.prazo_correcao)} onChange={v=>set({...meta,prazo_correcao:v||null})}/>
    <TextArea label="Ação corretiva" name="acao_corretiva" value={str(meta.acao_corretiva)} onChange={v=>set({...meta,acao_corretiva:v})} maxLength={500}/>
  </>;
}

// ─── Laboratórios específicos (SLSP) ─────────────────────────────────────────

const labOptions=[
  {value:'entomologia',label:'Entomologia Médica e Ambiental'},
  {value:'agua_alimentos',label:'Controlo de Qualidade de Água e Alimentos'},
  {value:'virologia',label:'Virologia'},
  {value:'parasitologia',label:'Parasitologia'},
  {value:'microbiologia',label:'Microbiologia'},
  {value:'sequenciacao',label:'Sequenciação Genómica e Bioinformática'},
];

function EqaLabFields({meta,set}:{meta:Meta;set:(m:Meta)=>void}){
  return <>
    <SelectField label="Laboratório SLSP" name="laboratorio" value={str(meta.laboratorio)} onChange={v=>set({...meta,laboratorio:v})} options={labOptions}/>
    <TextField label="Programa EQA / ensaio de proficiência" name="programa_eqa" value={str(meta.programa_eqa)} onChange={v=>set({...meta,programa_eqa:v})} maxLength={200}/>
    <TextField label="Entidade organizadora" name="entidade_organizadora" value={str(meta.entidade_organizadora)} onChange={v=>set({...meta,entidade_organizadora:v})} maxLength={200}/>
    <TextField label="Ciclo / ronda" name="ciclo_ronda" value={str(meta.ciclo_ronda)} onChange={v=>set({...meta,ciclo_ronda:v})} maxLength={60}/>
    <SelectField label="Desempenho" name="resultado_desempenho" value={str(meta.resultado_desempenho)||'pendente'} onChange={v=>set({...meta,resultado_desempenho:v})}
      options={[{value:'satisfatorio',label:'Satisfatório'},{value:'questionavel',label:'Questionável'},{value:'insatisfatorio',label:'Insatisfatório'},{value:'pendente',label:'Pendente'}]}/>
    <TextArea label="Ação corretiva" name="acao_corretiva" value={str(meta.acao_corretiva)} onChange={v=>set({...meta,acao_corretiva:v})} maxLength={500}/>
  </>;
}

function OperacaoEspecificaLabFields({meta,set}:{meta:Meta;set:(m:Meta)=>void}){
  return <>
    <SelectField label="Laboratório SLSP" name="laboratorio" value={str(meta.laboratorio)} onChange={v=>set({...meta,laboratorio:v})} options={labOptions}/>
    <TextField label="Ilha / município" name="ilha_municipio" value={str(meta.ilha_municipio)} onChange={v=>set({...meta,ilha_municipio:v})} maxLength={120}/>
    <TextField label="Parâmetro, vetor ou agente (agregado)" name="parametro_ou_agente" value={str(meta.parametro_ou_agente)} onChange={v=>set({...meta,parametro_ou_agente:v})} maxLength={200}/>
    <NumberField label="Amostras / corridas agregadas" name="amostras_agregadas" value={str(meta.amostras_agregadas??'')} onChange={v=>set({...meta,amostras_agregadas:v?Math.round(Number(v)):null})}/>
    <NumberField label="Não conformes / positivos agregados" name="nao_conformes_agregadas" value={str(meta.nao_conformes_agregadas??'')} onChange={v=>set({...meta,nao_conformes_agregadas:v?Math.round(Number(v)):null})}/>
    <SelectField label="Nível de biossegurança" name="nivel_biosseguranca" value={str(meta.nivel_biosseguranca)} onChange={v=>set({...meta,nivel_biosseguranca:v})}
      options={[{value:'bsl1',label:'BSL-1'},{value:'bsl2',label:'BSL-2'},{value:'bsl3',label:'BSL-3'},{value:'campo',label:'Trabalho de campo'}]}/>
    <TextArea label="Observações técnicas (sem dados clínicos individuais)" name="observacoes_tecnicas" value={str(meta.observacoes_tecnicas)} onChange={v=>set({...meta,observacoes_tecnicas:v})}/>
  </>;
}

// ─── Mapa global tipo → componente ───────────────────────────────────────────

type FieldsProps = {meta:Meta;set:(m:Meta)=>void};

const fieldsByType:Record<WorkspaceCode,Record<string,(p:FieldsProps)=>React.ReactElement|null>>={
  conselho:{
    'aprovação':p=><AprovacaoFields {...p}/>,
    'despacho':p=><AprovacaoFields {...p}/>,
    'deliberação':p=><AprovacaoFields {...p}/>,
    'reunião':p=><ReuniaoFields {...p}/>,
    'projeto estratégico':p=><ProjetoEstrategicoFields {...p}/>,
  },
  consultivo:{
    'sessão consultiva':p=><SessaoConsultivaFields {...p}/>,
    'parecer estratégico':p=><ParecerConsultivoFields {...p}/>,
    'recomendação multissetorial':p=><ParecerConsultivoFields {...p}/>,
  },
  cientifico:{
    'reunião científica':p=><ReuniaoFields {...p}/>,
    'parecer científico':p=><ParecerCientificoFields {...p}/>,
    'agenda de investigação':p=><AgendaInvestigacaoFields {...p}/>,
    'avaliação científica':p=><ParecerCientificoFields {...p}/>,
  },
  fiscal:{
    'parecer sobre contas':p=><FiscalizacaoFields {...p}/>,
    'relatório de fiscalização':p=><FiscalizacaoFields {...p}/>,
    'recomendação de auditoria':p=><FiscalizacaoFields {...p}/>,
    'verificação patrimonial':p=><FiscalizacaoFields {...p}/>,
  },
  secretariado:{
    'parecer jurídico':p=><SecretariadoFields {...p}/>,
    'nota técnica':p=><SecretariadoFields {...p}/>,
    'expediente da presidência':p=><SecretariadoFields {...p}/>,
    'circular interna':p=><SecretariadoFields {...p}/>,
    'agenda institucional':p=><ReuniaoFields {...p}/>,
  },
  saf:{
    'recurso humano':p=><RecursoHumanoFields {...p}/>,
    'contrato':p=><ContratoFields {...p}/>,
    'fornecedor':p=><FornecedorFields {...p}/>,
    'acompanhamento administrativo':p=><AcompanhamentoFields {...p}/>,
    'acompanhamento financeiro':p=><AcompanhamentoFields {...p}/>,
  },
  investigacao:{
    'projeto científico':p=><ProjetoCientificoFields {...p}/>,
    'investigador':p=><InvestigadorFields {...p}/>,
    'protocolo':p=><AcordoFields {...p}/>,
    'publicação':p=><PublicacaoFields {...p}/>,
    'formação / curso':p=><FormacaoCursoFields {...p}/>,
    'estágio / orientação':p=><FormacaoCursoFields {...p}/>,
    'inovação / transferência':p=><InovacaoFields {...p}/>,
    'atividade':p=><AtividadeFields {...p}/>,
    'financiamento':p=><FinanciamentoFields {...p}/>,
  },
  promocao:{
    'campanha de promoção':p=><PromocaoCampanhaFields {...p}/>,
    'material educativo IEC':p=><PromocaoCampanhaFields {...p}/>,
    'ação de literacia':p=><PromocaoCampanhaFields {...p}/>,
    'plano de comunicação de risco':p=><ComunicacaoRiscoFields {...p}/>,
    'comunicado / alerta público':p=><ComunicacaoRiscoFields {...p}/>,
    'monitorização de rumores':p=><ComunicacaoRiscoFields {...p}/>,
    'rede / município saudável':p=><PromocaoCampanhaFields {...p}/>,
  },
  vigilancia:{
    'evento / alerta epidemiológico':p=><VigilanciaEventoFields {...p}/>,
    'investigação de surto':p=><VigilanciaEventoFields {...p}/>,
    'boletim epidemiológico':p=><VigilanciaEventoFields {...p}/>,
    'ativação COESP':p=><CoespOperacaoFields {...p}/>,
    'equipa de resposta rápida':p=><CoespOperacaoFields {...p}/>,
    'exercício de simulação / AAR':p=><CoespOperacaoFields {...p}/>,
    'inspeção de resíduos hospitalares':p=><ResiduosAmbientalFields {...p}/>,
    'ocorrência ambiental / biossegurança':p=><ResiduosAmbientalFields {...p}/>,
  },
  laboratorios:{
    'unidade laboratorial':p=><UnidadeLabFields {...p}/>,
    'reagente':p=><EquipamentoFields {...p}/>,
    'consumível':p=><EquipamentoFields {...p}/>,
    'equipamento':p=><EquipamentoFields {...p}/>,
    'manutenção':p=><ManutencaoFields {...p}/>,
    'calibração':p=><ManutencaoFields {...p}/>,
    'controlo de qualidade externo (EQA)':p=><EqaLabFields {...p}/>,
    'vigilância entomológica':p=><OperacaoEspecificaLabFields {...p}/>,
    'análise água e alimentos':p=><OperacaoEspecificaLabFields {...p}/>,
    'sequenciação genómica':p=><OperacaoEspecificaLabFields {...p}/>,
    'biossegurança / incidente':p=><OperacaoEspecificaLabFields {...p}/>,
    'relatório de atividade':p=><AcompanhamentoFields {...p}/>,
  },
  observatorio:{
    'indicador':p=><IndicadorFields {...p}/>,
    'fonte de dados':p=><FonteDadosFields {...p}/>,
    'relatório':p=><AcompanhamentoFields {...p}/>,
    'publicação':p=><PublicacaoFields {...p}/>,
    'painel estatístico':p=><PainelEstatisticoFields {...p}/>,
  },
  cooperacao:{
    'parceiro':p=><ParceiroFields {...p}/>,
    'acordo':p=><AcordoFields {...p}/>,
    'protocolo':p=><AcordoFields {...p}/>,
    'projeto de cooperação':p=><ProjetoCooperacaoFields {...p}/>,
    'compromisso':p=><AtividadeFields {...p}/>,
    'atividade':p=><AtividadeFields {...p}/>,
  },
};

/** Renderiza os campos de metadata específicos para o par (área, tipo). */
export function AreaMetadataFields({code,recordType,meta,onChange}:{
  code:WorkspaceCode;
  recordType:string;
  meta:Meta;
  onChange:(m:Meta)=>void;
}){
  const render=fieldsByType[code]?.[recordType];
  if(!render)return null;
  return (
    <fieldset className="metadata-fields">
      <legend>Detalhes — {recordType}</legend>
      <div className="form-grid">
        {render({meta,set:onChange})}
      </div>
    </fieldset>
  );
}
