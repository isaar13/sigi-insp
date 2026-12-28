import {test} from 'node:test';
import assert from 'node:assert/strict';
import {leavePreview} from '../../apps/web/src/leave-preview.js';

const working={year:2026,counting:'working' as const,workdays:[1,2,3,4,5]};
test('prévia distingue dias corridos dos dias a descontar e aplica feriados configurados',()=>{
 const base=leavePreview('2026-10-30','2026-11-08',[working],[]);
 assert.equal(base.calendarDays,10);assert.equal(base.days,6);assert.equal(base.error,'');
 assert.equal(leavePreview('2026-10-30','2026-11-08',[working],['2026-11-02']).days,5);
 assert.equal(leavePreview('2026-10-30','2026-11-08',[{...working,counting:'calendar'}],['2026-11-02']).days,10);
});
test('sem configuração anual usa o direito padrão de 22 dias úteis',()=>{
 const result=leavePreview('2026-10-30','2026-11-08',[],[]);
 assert.equal(result.calendarDays,10);assert.equal(result.days,6);assert.equal(result.error,'');
});
test('prévia conserva zero e conta um dia quando início e fim coincidem',()=>{
 assert.equal(leavePreview('2026-10-30','2026-10-30',[working],[]).days,1);
 const weekend=leavePreview('2026-10-31','2026-11-01',[working],[]);
 assert.equal(weekend.calendarDays,2);assert.equal(weekend.days,0);assert.equal(weekend.error,'');
});
test('prévia usa a configuração de cada ano do período',()=>{
 const next={...working,year:2027},result=leavePreview('2026-12-31','2027-01-04',[{...working,counting:'calendar'},next],[]);
 assert.equal(result.calendarDays,5);assert.equal(result.days,2);assert.deepEqual(result.byYear,{'2026':1,'2027':1});
 const missing=leavePreview('2026-12-31','2027-01-04',[working],[]);
 assert.equal(missing.calendarDays,5);assert.equal(missing.days,2);assert.deepEqual(missing.byYear,{'2026':1,'2027':1});assert.equal(missing.error,'');
});
test('prévia distingue seleção incompleta de datas inválidas ou invertidas',()=>{
 assert.equal(leavePreview('2026-10-30','',[working],[]).calendarDays,null);
 for(const [start,end] of [['2026-02-30','2026-03-01'],['2026-11-01','2026-10-30'],['2026-01-01','2030-01-01']]){
  const result=leavePreview(start,end,[working],[]);assert.equal(result.days,null);assert.ok(result.error);
 }
});
