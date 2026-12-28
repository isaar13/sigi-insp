import {test} from 'node:test';
import assert from 'node:assert/strict';
import {officialHolidays,leaveHolidays} from '../../packages/shared/holidays.js';
import {leavePreview} from '../../apps/web/src/leave-preview.js';

test('calendário de 2026 contém os feriados nacionais e os dois da Praia, com fontes',()=>{
 const dates=officialHolidays(2026),national=officialHolidays(2026,'national');
 assert.deepEqual(dates.map(h=>h.date),['2026-01-01','2026-01-13','2026-01-20','2026-04-03','2026-04-05','2026-04-29','2026-05-01','2026-05-19','2026-06-01','2026-07-05','2026-08-15','2026-11-01','2026-12-25']);
 assert.equal(national.length,11);assert.ok(national.every(h=>h.scope==='national'&&h.source?.startsWith('https://')));
 assert.deepEqual(dates.filter(h=>h.scope==='municipal').map(h=>h.date),['2026-04-29','2026-05-19']);
 assert.ok(dates.every(h=>h.source));assert.ok(!dates.some(h=>['2026-02-17','2026-02-18','2026-09-12','2026-11-02','2026-07-06'].includes(h.date)));
});
test('datas móveis são calculadas por ano, incluindo limites gregorianos',()=>{
 for(const [year,friday,easter] of [[2024,'03-29','03-31'],[2025,'04-18','04-20'],[2027,'03-26','03-28'],[2028,'04-14','04-16'],[2038,'04-23','04-25'],[2008,'03-21','03-23']] as const){
  const dates=officialHolidays(year);assert.equal(dates.find(h=>h.name==='Sexta-feira Santa')?.date,`${year}-${friday}`);assert.equal(dates.find(h=>h.name==='Páscoa')?.date,`${year}-${easter}`);
 }
 assert.deepEqual(officialHolidays(NaN),[]);assert.deepEqual(officialHolidays(2201),[]);
 assert.ok(!officialHolidays(2018).some(h=>h.date==='2018-04-29'));
});
test('datas institucionais mantêm-se, sem duplicar feriados coincidentes nem alterar dados de entrada',()=>{
 const manual=[{date:'2026-05-19',name:'Comemoração institucional'},{date:'2026-05-20',name:'Data adicional confirmada'},{date:'2027-01-01',name:'Outro ano'}],copy=structuredClone(manual);
 const dates=leaveHolidays('2026-05-01','2026-05-31',manual);
 assert.deepEqual(dates.map(h=>h.date),['2026-05-01','2026-05-19','2026-05-20']);assert.equal(dates[1].scope,'municipal');assert.match(dates[1].name,/Comemoração institucional/);assert.equal(dates[2].scope,'institutional');assert.deepEqual(manual,copy);
 assert.deepEqual(leaveHolidays('2027-01-01','2026-01-01'),[]);
});
test('prévia exclui feriados nacionais e da Praia só na contagem por dias de trabalho',()=>{
 const account={year:2026,counting:'working' as const,workdays:[1,2,3,4,5]};
 assert.equal(leavePreview('2026-04-27','2026-05-01',[account],[]).days,3);
 assert.equal(leavePreview('2026-05-18','2026-05-22',[account],[]).days,4);
 assert.equal(leavePreview('2026-03-30','2026-04-06',[account],[]).days,5);
 assert.equal(leavePreview('2026-04-27','2026-05-01',[{...account,counting:'calendar'}],[]).days,5);
 assert.equal(leavePreview('2026-04-27','2026-05-01',[account],['2026-04-29']).days,3);
 assert.equal(leavePreview('2026-04-27','2026-05-01',[account],['2026-04-30']).days,2);
});
