import {test} from 'node:test';
import assert from 'node:assert/strict';
import {filterSupportTickets,ticketCreatedDay,ticketStatusLabel} from '../../apps/web/src/support-filters.js';
import type {SupportTicket} from '../../packages/shared/integrations.js';
const tickets:SupportTicket[]=[
 {id:1,number:'INSP-000003',subject:'Reparação do tablet',status:'Resolved',created:'2026-10-30 23:59:59',updated:'2026-10-30 23:59:59',requester:'João Gomes',url:''},
 {id:2,number:'577661',subject:'Manutenção',status:'Open',created:'2026-10-26 00:00:00',updated:'2026-10-30 00:00:00',requester:'Isaac Rosário',url:''},
 {id:3,number:'594537',subject:'Computador com problemas',status:'Closed',created:'2026-10-26 12:00:00',updated:'2026-10-26 12:00:00',requester:'João Gomes',url:''},
];
const defaults={search:'',status:'',requester:'',from:'',until:''};
test('support search matches number, requester and accented subjects',()=>{
 for(const [search,id] of [['000003',1],['reparacao',1],['isaac rosario',2],['MANUTENCAO',2]] as const)assert.deepEqual(filterSupportTickets(tickets,{...defaults,search}).map(t=>t.id),[id]);
 assert.equal(filterSupportTickets(tickets,{...defaults,search:'resolvido'}).length,1);
});
test('support combines exact requester and translated status without changing source records',()=>{
 assert.deepEqual(filterSupportTickets(tickets,{...defaults,status:'Fechado',requester:'João Gomes'}).map(t=>t.id),[3]);
 assert.equal(filterSupportTickets(tickets,{...defaults,status:'Aberto',requester:'João Gomes'}).length,0);
 assert.equal(tickets[0].status,'Resolved');assert.equal(ticketStatusLabel('Em análise'),'Em análise');
});
test('creation dates are inclusive and exclude tickets updated within the period but created before it',()=>{
 assert.deepEqual(filterSupportTickets(tickets,{...defaults,from:'2026-10-30',until:'2026-10-30'}).map(t=>t.id),[1]);
 assert.equal(filterSupportTickets(tickets,{...defaults,from:'2026-10-31',until:'2026-10-26'}).length,0);
 assert.equal(ticketCreatedDay('2026-10-31T00:30:00Z'),'2026-10-30');assert.equal(ticketCreatedDay('invalid'),'');
});
