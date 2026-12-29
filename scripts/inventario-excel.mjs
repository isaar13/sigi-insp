import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';

export const inventorySheets={
 'Inventário ASA':{prefix:'ASA',category:'Laboratório'},
 'Virologia':{prefix:'VIR',category:'Laboratório'},
 'Camisolas':{prefix:'CAM',category:'Vestuário',size:true},
 'Chapéus':{prefix:'CHA',category:'Vestuário',size:true},
 'Materiais IEC sem Logotipo':{prefix:'IEC-SL',category:'Materiais IEC',iec:true},
 'Materiais de Escritório':{prefix:'ESC',category:'Escritório'},
 'Materiais de Limpeza':{prefix:'LIM',category:'Limpeza e higiene'},
 'Copa':{prefix:'COP',category:'Copa'},
 'Livros':{prefix:'LIV',category:'Publicações'},
 'Materiais IEC':{prefix:'IEC',category:'Materiais IEC',iec:true},
};
const referenceSheets={
 'Farmácia HUAN':'Levantamentos e quantidades por levantar; não constituem um saldo adicional disponível.',
 'Em falta':'Lista de faltas que repete materiais de Limpeza com saldos diferentes; preservada para conferência.',
 'Folha1':'Lista de necessidades de laboratório de 2025; preservada como referência, sem duplicar Inventário ASA.',
};
const clean=v=>String(v??'').replace(/\s+/g,' ').trim();
const key=v=>clean(v).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const xmlText=s=>s.replace(/&(?:amp|lt|gt|quot|apos);/g,x=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'"}[x]));
const attrs=s=>Object.fromEntries([...s.matchAll(/([\w:]+)="([^"]*)"/g)].map(m=>[m[1],xmlText(m[2])]));
export function normalizeInventoryLocation(value){
 const name=clean(value),match=/^(?:armario|armorio)\s*(\d+)$/i.exec(key(name));
 return match?`Armário ${Number(match[1])}`:name||'Localização por confirmar';
}
/**
 * Converte valores de data do Excel sem desfasamento de fuso horário:
 * - Date: usa os componentes UTC diretamente (ExcelJS constrói em UTC midnight).
 * - Número serial Excel (1900 epoch, com ajuste do bug de ano bissexto de 1900).
 * - String ISO (YYYY-MM-DD) ou portuguesa (DD/MM/YYYY), validando dia/mês reais.
 */
export function parseExcelDate(raw){
 if(raw==null||raw==='')return null;
 if(raw instanceof Date&&!Number.isNaN(raw.getTime())){
  const y=raw.getUTCFullYear(),m=String(raw.getUTCMonth()+1).padStart(2,'0'),d=String(raw.getUTCDate()).padStart(2,'0');
  return `${y}-${m}-${d}`;
 }
 if(typeof raw==='number'&&Number.isFinite(raw)&&raw>20000&&raw<80000){
  const ms=Math.round((raw-25569)*86400000);
  const dt=new Date(ms);
  const y=dt.getUTCFullYear(),m=String(dt.getUTCMonth()+1).padStart(2,'0'),d=String(dt.getUTCDate()).padStart(2,'0');
  return `${y}-${m}-${d}`;
 }
 const s=clean(raw);
 const iso=/^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/.exec(s);
 if(iso){
  const [,y,m,d]=iso,dt=new Date(`${y}-${m}-${d}T12:00:00Z`);
  if(dt.getUTCFullYear()===Number(y)&&dt.getUTCMonth()+1===Number(m)&&dt.getUTCDate()===Number(d))return `${y}-${m}-${d}`;
  return s;
 }
 const pt=/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/.exec(s);
 if(pt){
  const d=pt[1].padStart(2,'0'),m=pt[2].padStart(2,'0'),y=pt[3],dt=new Date(`${y}-${m}-${d}T12:00:00Z`);
  if(dt.getUTCFullYear()===Number(y)&&dt.getUTCMonth()+1===Number(m)&&dt.getUTCDate()===Number(d))return `${y}-${m}-${d}`;
  return s;
 }
 return s;
}
export function validateInventoryBalance(stock,entry,out){
 if(typeof stock!=='number'||!Number.isFinite(stock))return 'Stock atual não preenchido ou não numérico.';
 if(stock<0||stock>999999999||Math.abs(stock*1000-Math.round(stock*1000))>0.0001)return 'Stock atual fora dos limites suportados.';
 if(typeof entry==='number'&&(out==null||typeof out==='number')&&Math.abs(stock-(entry-(out??0)))>0.0001)return `Stock atual (${stock}) difere de entrada (${entry}) menos saída (${out??0}).`;
 return null;
}

export async function readInventoryWorkbook(file){
 const bytes=await readFile(file),sha256=createHash('sha256').update(bytes).digest('hex');
 const book=new ExcelJS.Workbook();await book.xlsx.load(bytes);
 const zip=await JSZip.loadAsync(bytes),workbookXml=await zip.file('xl/workbook.xml').async('string'),relsXml=await zip.file('xl/_rels/workbook.xml.rels').async('string');
 const relationships=new Map([...relsXml.matchAll(/<Relationship\s([^>]+)\/?\s*>/g)].map(m=>{const a=attrs(m[1]);return [a.Id,a.Target];}));
 const sheets=[...workbookXml.matchAll(/<sheet\s([^>]+)\/?\s*>/g)].map(m=>attrs(m[1]));
 const records=[],references=[],warnings=[];
 for(const sheet of book.worksheets){
  const metadata=sheets.find(s=>s.name===sheet.name),target=relationships.get(metadata?.['r:id']);
  if(!target)throw Error(`Não foi possível identificar a folha ${sheet.name}.`);
  const xml=await zip.file(target.startsWith('/')?target.slice(1):path.posix.normalize(`xl/${target}`)).async('string'),cachedNumbers=new Map();
  // ExcelJS omite alguns resultados zero. Recuperar apenas o valor numérico guardado;
  // nunca executar fórmulas, macros, ligações externas nem instruções da folha.
  for(const m of xml.matchAll(/<c\s([^>]+)>([\s\S]*?)<\/c>/g)){
   const a=attrs(m[1]),v=/<v>([^<]+)<\/v>/.exec(m[2]);
   if((!a.t||a.t==='n')&&v&&Number.isFinite(Number(v[1])))cachedNumbers.set(a.r,Number(v[1]));
  }
  const value=cell=>{
   const v=cell.value;
   if(v instanceof Date)return parseExcelDate(v);
   if(v&&typeof v==='object'){
    if('formula'in v||'sharedFormula'in v)return v.result??cachedNumbers.get(cell.address)??null;
    if(v.richText)return v.richText.map(p=>p.text).join('');
    if(v.text)return v.text;
    return v;
   }
   return v;
  };
  const spec=inventorySheets[sheet.name];
  if(!spec){
   if(!referenceSheets[sheet.name])throw Error(`Folha não reconhecida: ${sheet.name}`);
   sheet.eachRow((row,n)=>{if(n< (sheet.name==='Folha1'?7:10))return;
    const description=value(row.getCell(sheet.name==='Folha1'?2:5));if(typeof description!=='string'||!description.trim())return;
    references.push({sheet:sheet.name,row:n,description:clean(description),reason:referenceSheets[sheet.name],values:row.values.map((_,i)=>value(row.getCell(i))).slice(1)});
   });continue;
  }
  const headers=new Map();sheet.getRow(9).eachCell((cell,i)=>headers.set(key(value(cell)),i));
  const col=(...names)=>names.map(n=>headers.get(key(n))).find(Boolean);
  const read=(row,...names)=>{const i=col(...names);return i?value(row.getCell(i)):null;};
  if(!col('Stock Atual'))throw Error(`Falta Stock Atual em ${sheet.name}.`);
  let activity='';
  sheet.eachRow((row,n)=>{
   if(n<10)return;
   const description=read(row,spec.iec?'Referência':sheet.name==='Copa'?'Nome':'Descrição');
   if(typeof description!=='string'||!description.trim())return;
   const rawActivity=read(row,'Atividade');if(rawActivity)activity=clean(rawActivity);
   const detail=spec.iec?clean(read(row,'Descrição','Desrição')):spec.size?clean(read(row,'SIZE')):'';
   const parts=[spec.size?(sheet.name==='Camisolas'?'Camisola':'Chapéu'):null,clean(description),detail,sheet.name==='Materiais IEC sem Logotipo'?'Sem logótipo':null].filter(Boolean);
   const stock=read(row,'Stock Atual'),entry=read(row,'Entrada Quantidade Unitário'),out=read(row,'Saída em stock','Saída de stock');
   let issue=validateInventoryBalance(stock,entry,out);
   const rawExpiry=read(row,'Data de Validade');const expiry=parseExcelDate(rawExpiry);if(expiry!=null&&!(typeof expiry==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(expiry)))issue='Validade não reconhecida; confirmar antes de disponibilizar.';
   const rawLocation=read(row,'Localização','Localizaçã'),location=normalizeInventoryLocation(rawLocation);
   const discontinued=read(row,'Descontinuado?');if(discontinued&& !['nao','não','0','false'].includes(key(discontinued)))issue='Material assinalado como descontinuado no ficheiro.';
   const minimum=read(row,'Stock Mínimo');if(minimum!=null&&(typeof minimum!=='number'||minimum<0||minimum>999999999))issue='Stock mínimo inválido.';
   const name=parts.join(' · '),code=`X26-${spec.prefix}-${String(n).padStart(4,'0')}`;
   const source={sheet:sheet.name,row:n,original_code:read(row,'ID de Inventário'),description:clean(description),detail,activity:spec.iec?activity:null,location:rawLocation,acquired:read(row,'Data de Aquisição'),expiry,stock,entry,out,boxes:read(row,'Entrada Quantidade em caixa'),pieces:read(row,'Entrada Quantidades Especifico (peça/bag)','Entrada'),minimum};
   if(issue)warnings.push({code,sheet:sheet.name,row:n,description:clean(description),issue});
   const quantity=issue?null:stock;
   records.push({code,name:name.slice(0,160),category:spec.category,unit:'unidade',minimum:typeof minimum==='number'&&minimum>=0?minimum:0,expiry:typeof expiry==='string'?expiry:null,quantity,active:!issue,location,source,issue,notes:[`Importação de Atual Lista de inventário - INSP-2026.xlsx; folha ${sheet.name}; linha ${n}.`,name.length>160?`Designação completa: ${name}`:null,source.original_code?`Código original: ${source.original_code}`:null,spec.iec?`Atividade: ${activity||'Não indicada'}. Edição: ${sheet.name}.`:null,detail?`${spec.size?'Tamanho':'Tipo'}: ${detail}.`:null,`Contagem em unidades conforme o Excel, sem converter embalagens. Caixas: ${source.boxes??'não indicado'}; conteúdo/entrada: ${source.pieces??'não indicado'}.`,`Entrada indicada: ${entry??'não indicada'}; saída indicada: ${out??'não indicada'}; stock atual indicado: ${stock??'não indicado'}.`,source.acquired?`Aquisição indicada: ${source.acquired}.`:null,minimum==null?'Stock mínimo não indicado; configurar após conferência.':null,`Localização original: ${rawLocation||'não indicada'}.`,expiry&&(quantity===null||quantity===0)?`Validade indicada: ${expiry}; preservada como referência no ficheiro. Sem lote com saldo disponível.`:null,issue?`PENDENTE DE CONFIRMAÇÃO: ${issue} Saldo não importado; confirmar, ativar o material e registar a quantidade real.`:'Saldo inicial importado da folha; não corresponde a uma compra ou entrega nova.'].filter(Boolean).join('\n')});
  });
 }
 if(new Set(records.map(r=>r.code)).size!==records.length)throw Error('Códigos de importação repetidos.');
 const summary=Object.fromEntries(Object.keys(inventorySheets).map(sheet=>{const rows=records.filter(r=>r.source.sheet===sheet);return [sheet,{materials:rows.length,withStock:rows.filter(r=>r.quantity>0).length,zero:rows.filter(r=>r.quantity===0).length,pending:rows.filter(r=>r.issue).length}];}));
 return {file:path.basename(file),sha256,records,references,warnings,summary};
}
