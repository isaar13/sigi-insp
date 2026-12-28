import {test} from 'node:test';
import assert from 'node:assert/strict';
import {countLeaveDays,processTypeSchema} from '../../packages/shared/processes.js';
import {documentMime} from '../../apps/api/src/private-documents.js';
import JSZip from 'jszip';
test('férias contam segundo a configuração e usam 22 dias úteis por ano em falta de configuração',()=>{
 assert.deepEqual(countLeaveDays('2026-10-30','2026-11-03',[{year:2026,counting:'working',workdays:[1,2,3,4,5]}],['2026-11-02']),{'2026':2});
 assert.deepEqual(countLeaveDays('2026-12-31','2027-01-02',[{year:2026,counting:'calendar',workdays:[1]},{year:2027,counting:'calendar',workdays:[1]}],[]),{'2026':1,'2027':2});
 assert.deepEqual(countLeaveDays('2026-12-31','2027-01-02',[{year:2026,counting:'calendar',workdays:[1]}],[]),{'2026':1,'2027':1});
 assert.equal(processTypeSchema.safeParse({name:'Ausência',group:'absence',confidentiality:'institutional',workflow:[{label:'Análise',role:'hr'}],active:true}).success,false);
 assert.equal(processTypeSchema.safeParse({name:'Fluxo de ausência',group:'absence',confidentiality:'medical',workflow:[{label:'Tratamento técnico',role:'process_staff'},{label:'Validação RH',role:'hr_director'}],active:true}).success,true);
});
test('documentos Office recusam macros, ligações externas e arquivos que não são documentos',async()=>{
 const zip=new JSZip();zip.file('[Content_Types].xml','<Types/>');zip.file('word/document.xml','<document/>');assert.match(await documentMime(await zip.generateAsync({type:'nodebuffer'})),/wordprocessingml/);
 zip.file('word/vbaProject.bin','macro');await assert.rejects(()=>zip.generateAsync({type:'nodebuffer'}).then(documentMime));zip.remove('word/vbaProject.bin');zip.file('_rels/.rels','<Relationship TargetMode="External" Target="https://example.test"/>');await assert.rejects(()=>zip.generateAsync({type:'nodebuffer'}).then(documentMime));await assert.rejects(()=>documentMime(Buffer.from('<html>documento</html>')));
});
