import JSZip from 'jszip';
import {fail} from './security.js';
export async function documentMime(buffer:Buffer){
 if(!buffer.length||buffer.length>8*1024*1024)fail(400,'Selecione um documento entre 1 byte e 8 MB.');
 if(buffer.subarray(0,5).toString()==='%PDF-')return 'application/pdf';
 if(buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'image/png';
 if(buffer[0]===255&&buffer[1]===216&&buffer[2]===255)return 'image/jpeg';
 if(buffer[0]===80&&buffer[1]===75){
  let zip:JSZip;try{zip=await JSZip.loadAsync(buffer);}catch{fail(400,'Documento Office inválido.');}
  const entries=Object.values(zip.files);if(entries.length>2000||entries.reduce((n,e)=>n+((e as any)._data?.uncompressedSize||0),0)>32*1024*1024)fail(400,'Documento Office demasiado complexo. Exporte uma versão PDF.');
  if(entries.some(e=>/(?:vbaProject|activeX|embeddings)/i.test(e.name)))fail(400,'Documentos com macros ou objetos incorporados não são aceites.');
  for(const entry of entries.filter(e=>e.name.endsWith('.rels')))if(/TargetMode\s*=\s*["']External["']/i.test(await entry.async('string')))fail(400,'Remova ligações externas do documento antes de o enviar.');
  if(zip.file('[Content_Types].xml')&&zip.file('word/document.xml'))return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if(zip.file('[Content_Types].xml')&&zip.file('xl/workbook.xml'))return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
 }
 fail(400,'Envie um PDF, DOCX, XLSX, PNG ou JPEG válido, até 8 MB.');
}
