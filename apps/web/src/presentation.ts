import type {Vehicle,State} from '../../../packages/shared/index.js';

/** Textos de quantidade: singular apenas para 1, incluindo as formas irregulares. */
export function plural(count: number, singular: string, multiple = `${singular}s`) {
  return `${count} ${count === 1 ? singular : multiple}`;
}

export function pluralWord(count: number, singular: string, multiple = `${singular}s`) {
  return count === 1 ? singular : multiple;
}

export function daysUntil(expiry: string, today: string) {
  return Math.round((Date.parse(`${expiry.slice(0, 10)}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
}

export function expiryText(days: number) {
  if (days < 0) return `Expirou há ${plural(-days, 'dia')}`;
  if (days === 0) return 'Expira hoje';
  return `Expira em ${plural(days, 'dia')}`;
}

export interface DocumentAlert {
  id: number;
  vehicle_id: number;
  kind: string;
  expiry: string;
  plate: string;
  days: number;
  urgency: 'critical' | 'warning' | 'attention';
}

export function documentAlerts(documents: Omit<DocumentAlert, 'days' | 'urgency'>[], today: string): DocumentAlert[] {
  return documents.map(document => {
    const days = daysUntil(document.expiry, today);
    const urgency: DocumentAlert['urgency'] = days <= 7 ? 'critical' : days <= 15 ? 'warning' : 'attention';
    return {...document, days, urgency};
  }).filter(document => Number.isFinite(document.days) && document.days <= 30)
    .sort((first, second) => first.days - second.days || first.plate.localeCompare(second.plate));
}


export function vehicleState(vehicle: Vehicle) {
  if (vehicle.in_use) return 'in_progress';
  if (vehicle.status === 'inactive') return 'inactive';
  if (vehicle.blocked || vehicle.status === 'maintenance') return 'maintenance';
  return 'available';
}

export function unavailablePeriod(start:string,end:string){
  const format=(value:string)=>{
    const date=new Date(value);
    const day=new Intl.DateTimeFormat('pt-PT',{timeZone:'Atlantic/Cape_Verde',day:'2-digit',month:'2-digit',year:'numeric'}).format(date);
    const time=new Intl.DateTimeFormat('pt-PT',{timeZone:'Atlantic/Cape_Verde',hour:'2-digit',minute:'2-digit',hour12:false}).format(date);
    return `${day} às ${time}`;
  };
  return `De ${format(start)} até ${format(end)} (previsão).`;
}

export function vehicleNotices(vehicle:Vehicle,agenda:State['agenda'],blocks:State['blocks'],now=new Date()){
  const state=vehicleState(vehicle);
  const notices:{title:string;period:string;note:string}[]=[];
  if(state==='in_progress'){
    const trip=agenda.find(t=>t.vehicle_id===vehicle.id&&t.status==='in_progress');
    notices.push({title:'Indisponível — Em viagem',period:trip?unavailablePeriod(trip.start,trip.end):'Período por confirmar com o gestor.',note:trip&&new Date(trip.end)<now?'Regresso previsto ultrapassado. Aguarda registo de regresso.':'Aguarda o registo de regresso para ficar disponível.'});
  }
  else if(state==='maintenance'){
    const active=blocks.filter(b=>b.vehicle_id===vehicle.id&&new Date(b.start)<=now&&new Date(b.end)>now).sort((a,b)=>a.start.localeCompare(b.start));
    notices.push(...(active.length?active.map(b=>({title:'Indisponível — Manutenção',period:unavailablePeriod(b.start,b.end),note:'O gestor pode concluir a manutenção antes do fim previsto.'})):[{title:'Indisponível — Manutenção',period:'Período não definido.',note:'Aguarda conclusão da manutenção pelo gestor.'}]));
  }
  else if(state==='inactive')notices.push({title:'Indisponível — Viatura inativa',period:'Sem período definido.',note:'Contacte o gestor de frota.'});
  const reservations=[
    ...agenda.filter(t=>t.vehicle_id===vehicle.id&&t.status==='approved'&&new Date(t.end)>now).map(t=>({start:t.start,title:new Date(t.start)>now?'Reservada — Viagem aprovada':'Indisponível — Viagem aprovada',period:unavailablePeriod(t.start,t.end),note:new Date(t.start)>now?'Indisponível durante o período indicado.':'Período reservado em vigor. Aguarda registo de saída.'})),
    ...blocks.filter(b=>b.vehicle_id===vehicle.id&&new Date(b.start)>now&&new Date(b.end)>now).map(b=>({start:b.start,title:'Reservada — Manutenção agendada',period:unavailablePeriod(b.start,b.end),note:'Indisponível durante o período indicado.'}))
  ].sort((a,b)=>a.start.localeCompare(b.start));
  notices.push(...reservations.map(({start,...notice})=>notice));
  return notices;
}

export function shortDate(value: string, withTime = false) {
  const date = new Intl.DateTimeFormat('pt-PT', {timeZone:'Atlantic/Cape_Verde',day:'2-digit',month:'2-digit'}).format(new Date(value));
  if (!withTime) return date;
  const time = new Intl.DateTimeFormat('pt-PT', {timeZone:'Atlantic/Cape_Verde',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(value));
  return `${date} às ${time}`;
}
