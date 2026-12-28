import type {SupportTicket} from '../../../packages/shared/integrations.js';

export const searchKey=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt').trim();
export function ticketStatusLabel(status:string){
 const labels:Record<string,string>={open:'Aberto',resolved:'Resolvido',closed:'Fechado',archived:'Arquivado',deleted:'Eliminado',pending:'Pendente'};
 return labels[searchKey(status)]||status;
}
export function ticketStatusTone(status:string){
 const tones:Record<string,string>={aberto:'open',resolvido:'resolved',fechado:'closed',pendente:'pending',arquivado:'archived',eliminado:'deleted'};
 return tones[searchKey(ticketStatusLabel(status))]||'other';
}
export function ticketCreatedDay(value:string){
 // The osTicket reader returns local SQL dates; ISO timestamps carry their own offset.
 if(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(value))return value.slice(0,10);
 const date=new Date(value);
 return Number.isNaN(date.getTime())?'':new Intl.DateTimeFormat('en-CA',{timeZone:'Atlantic/Cape_Verde',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
}
export interface TicketFilters {search:string;status:string;requester:string;from:string;until:string}
export function filterSupportTickets(tickets:SupportTicket[],filters:TicketFilters){
 const query=searchKey(filters.search);
 return tickets.filter(ticket=>{
  const day=ticketCreatedDay(ticket.created);
  return (!query||searchKey([ticket.number,ticket.subject,ticket.requester,ticketStatusLabel(ticket.status)].join(' ')).includes(query))
   &&(!filters.status||ticketStatusLabel(ticket.status)===filters.status)
   &&(!filters.requester||ticket.requester===filters.requester)
   &&(!filters.from||!!day&&day>=filters.from)
   &&(!filters.until||!!day&&day<=filters.until);
 });
}
