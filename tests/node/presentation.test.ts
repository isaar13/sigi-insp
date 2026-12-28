import {test} from 'node:test';
import assert from 'node:assert/strict';
import {plural,daysUntil,expiryText,documentAlerts,vehicleState,shortDate,unavailablePeriod,vehicleNotices} from '../../apps/web/src/presentation.js';
import type {Vehicle} from '../../packages/shared/index.js';

test('pluralização distingue singular, plural irregular e zero',()=>{
  assert.equal(plural(1,'alerta'),'1 alerta');
  assert.equal(plural(2,'alerta'),'2 alertas');
  assert.equal(plural(1,'viagem','viagens'),'1 viagem');
  assert.equal(plural(2,'viagem','viagens'),'2 viagens');
  assert.equal(plural(0,'pedido'),'0 pedidos');
  assert.equal(plural(1,'lugar','lugares'),'1 lugar');
});
test('validades são calculadas por dia de calendário, incluindo mudança de ano',()=>{
  assert.equal(daysUntil('2027-01-01','2026-12-31'),1);
  assert.equal(daysUntil('2026-12-28','2026-12-31'),-3);
  assert.equal(expiryText(1),'Expira em 1 dia');
  assert.equal(expiryText(15),'Expira em 15 dias');
  assert.equal(expiryText(-3),'Expirou há 3 dias');
  assert.equal(expiryText(0),'Expira hoje');
});
test('alertas respeitam os limites de urgência e excluem documentos com mais de 30 dias',()=>{
  const today='2026-10-19';
  const documents=[31,16,-3,15,7,8,30].map((days,index)=>({id:index,vehicle_id:1,kind:'Seguro',plate:'ST-01-IN',expiry:new Date(Date.parse(today+'T12:00:00Z')+days*86400000).toISOString().slice(0,10)}));
  const alerts=documentAlerts(documents,today);
  assert.deepEqual(alerts.map(alert=>alert.days),[-3,7,8,15,16,30]);
  assert.deepEqual(alerts.map(alert=>alert.urgency),['critical','critical','warning','warning','attention','attention']);
});
test('estado visual inclui a viagem e o bloqueio sem modificar o estado guardado',()=>{
  const vehicle={status:'available',in_use:false,blocked:false} as Vehicle;
  assert.equal(vehicleState(vehicle),'available');
  assert.equal(vehicleState({...vehicle,in_use:true}),'in_progress');
  assert.equal(vehicleState({...vehicle,blocked:true}),'maintenance');
  assert.equal(vehicleState({...vehicle,status:'inactive'}),'inactive');
  assert.equal(shortDate('2026-10-20T00:30:00Z',true),'19/10 às 23:30');
});

test('período de indisponibilidade inclui datas completas e horas de Cabo Verde',()=>{
 assert.equal(unavailablePeriod('2026-10-22T00:30:00Z','2026-10-22T12:00:00Z'),'De 21/10/2026 às 23:30 até 22/10/2026 às 11:00 (previsão).');
});
test('viagem atrasada continua indisponível e indica que falta registar o regresso',()=>{
 const vehicle={id:1,status:'available',in_use:true,blocked:false} as Vehicle;
 const trip={id:1,vehicle_id:1,vehicle:'Toyota',driver_id:1,status:'in_progress',start:'2026-10-22T09:00:00Z',end:'2026-10-22T11:00:00Z'};
 const notices=vehicleNotices(vehicle,[trip],[],new Date('2026-10-22T12:00:00Z'));
 assert.equal(notices[0].title,'Indisponível — Em viagem');
 assert.match(notices[0].period,/22\/10\/2026 às 08:00 até 22\/10\/2026 às 10:00/);
 assert.match(notices[0].note,/ultrapassado.*registo de regresso/);
});
test('manutenção mostra cada bloqueio em vigor e não inventa um período quando faltam datas',()=>{
 const vehicle={id:1,status:'available',in_use:false,blocked:true} as Vehicle;
 const blocks=[{id:2,vehicle_id:1,reason:'Oficina',start:'2026-10-22T10:00:00Z',end:'2026-10-23T18:00:00Z'},{id:1,vehicle_id:1,reason:'Revisão',start:'2026-10-22T09:00:00Z',end:'2026-10-22T14:00:00Z'}];
 const now=new Date('2026-10-22T12:00:00Z');
 const notices=vehicleNotices(vehicle,[],blocks,now);
 assert.equal(notices.length,2);
 assert.equal(notices[0].title,'Indisponível — Manutenção');
 assert.match(notices[0].period,/22\/10\/2026 às 08:00 até 22\/10\/2026 às 13:00/);
 assert.match(notices[1].period,/23\/10\/2026 às 17:00/);
 assert.equal(vehicleNotices({...vehicle,status:'maintenance'},[],[],now)[0].period,'Período não definido.');
 assert.deepEqual(vehicleNotices({...vehicle,blocked:false},[],blocks,now),[]);
});

test('viagem aprovada mostra o período reservado imediatamente, mesmo antes da saída',()=>{
 const vehicle={id:1,status:'available',in_use:false,blocked:false} as Vehicle;
 const trip={id:10,vehicle_id:1,vehicle:'Toyota Hiace',driver_id:1,status:'approved',start:'2026-10-23T12:20:00Z',end:'2026-10-23T15:20:00Z'};
 const notices=vehicleNotices(vehicle,[trip],[],new Date('2026-10-22T12:00:00Z'));
 assert.equal(vehicleState(vehicle),'available');
 assert.equal(notices[0].title,'Reservada — Viagem aprovada');
 assert.equal(notices[0].period,'De 23/10/2026 às 11:20 até 23/10/2026 às 14:20 (previsão).');
 assert.equal(vehicleNotices(vehicle,[trip],[],new Date('2026-10-23T13:00:00Z'))[0].title,'Indisponível — Viagem aprovada');
 for(const status of ['pending','completed','cancelled','rejected'])assert.deepEqual(vehicleNotices(vehicle,[{...trip,status}],[],new Date('2026-10-22T12:00:00Z')),[]);
 assert.deepEqual(vehicleNotices(vehicle,[trip],[],new Date('2026-10-24T12:00:00Z')),[]);
});
test('manutenção agendada aparece antes do início e depois de uma reserva de viagem anterior',()=>{
 const vehicle={id:1,status:'available',in_use:false,blocked:false} as Vehicle;
 const trip={id:10,vehicle_id:1,vehicle:'Toyota Hiace',driver_id:1,status:'approved',start:'2026-10-23T12:20:00Z',end:'2026-10-23T15:20:00Z'};
 const block={id:1,vehicle_id:1,reason:'Oficina',start:'2026-10-24T10:00:00Z',end:'2026-10-25T10:00:00Z'};
 const notices=vehicleNotices(vehicle,[trip],[block],new Date('2026-10-22T12:00:00Z'));
 assert.equal(notices.length,2);
 assert.equal(notices[0].title,'Reservada — Viagem aprovada');
 assert.equal(notices[1].title,'Reservada — Manutenção agendada');
 assert.match(notices[1].period,/24\/10\/2026 às 09:00 até 25\/10\/2026 às 09:00/);
});
