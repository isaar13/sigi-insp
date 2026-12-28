export type HolidayRegion='national'|'praia';
export interface LeaveHoliday {date:string;name:string;scope:'national'|'municipal'|'institutional';source?:string}

export const holidaySources={
 national:'https://www.embcv.it/info-embaixada/feriados.html',
 praia:'https://www.bcv.cv/en/SistemadePagamentos/feriados_bancarios/Paginas/FeriadosBancarios.aspx',
 city:'https://www.governo.cv/documentos/comunicado-feriado-29-abril/'
};
// Calendário do INSP na Praia, confirmado pelo utilizador. Regras recorrentes
// verificadas em 29/10/2026; não constitui um arquivo de legislação histórica.
export const inspHolidayRegion:HolidayRegion='praia';

function easterSunday(year:number){
 // Computus gregoriano (Meeus/Jones/Butcher); cálculo em UTC para evitar fusos/DST.
 const a=year%19,b=Math.floor(year/100),c=year%100,d=Math.floor(b/4),e=b%4,
  f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30,
  i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451),n=h+l-7*m+114;
 return new Date(Date.UTC(year,Math.floor(n/31)-1,n%31+1,12));
}

export function officialHolidays(year:number,region:HolidayRegion=inspHolidayRegion):LeaveHoliday[]{
 if(!Number.isInteger(year)||year<1900||year>2200)return [];
 const fixed:[string,string][]=[['01-01','Ano Novo'],['01-13','Dia da Liberdade e Democracia'],['01-20','Dia dos Heróis Nacionais'],['05-01','Dia do Trabalhador'],['06-01','Dia Mundial da Criança'],['07-05','Dia da Independência Nacional'],['08-15','Assunção de Nossa Senhora'],['11-01','Dia de Todos os Santos'],['12-25','Natal']];
 const holidays:LeaveHoliday[]=fixed.map(([date,name])=>({date:`${year}-${date}`,name,scope:'national',source:holidaySources.national}));
 const easter=easterSunday(year),friday=new Date(easter);friday.setUTCDate(friday.getUTCDate()-2);
 holidays.push({date:friday.toISOString().slice(0,10),name:'Sexta-feira Santa',scope:'national',source:holidaySources.national},{date:easter.toISOString().slice(0,10),name:'Páscoa',scope:'national',source:holidaySources.national});
 if(region==='praia'){
  if(year>=2019)holidays.push({date:`${year}-04-29`,name:'Dia da Cidade da Praia',scope:'municipal',source:holidaySources.city});
  holidays.push({date:`${year}-05-19`,name:'Dia do Município da Praia',scope:'municipal',source:holidaySources.praia});
 }
 // Não transferir feriados ao domingo para segunda-feira, nem incluir
 // Carnaval/Cinzas/tolerâncias de ponto como feriados permanentes.
 return holidays.sort((a,b)=>a.date.localeCompare(b.date));
}

export function leaveHolidays(start:string,end:string,manual:{date:string;name:string}[]=[],region:HolidayRegion=inspHolidayRegion):LeaveHoliday[]{
 const first=Number(start.slice(0,4)),last=Number(end.slice(0,4));
 if(!Number.isInteger(first)||!Number.isInteger(last)||first<1900||last>2200||first>last)return [];
 const dates=new Map<string,LeaveHoliday>();
 for(let year=first;year<=last;year++)for(const holiday of officialHolidays(year,region))dates.set(holiday.date,holiday);
 for(const holiday of manual){
  const old=dates.get(holiday.date);
  dates.set(holiday.date,old?{...old,name:old.name===holiday.name?old.name:`${old.name} · ${holiday.name}`}:{...holiday,scope:'institutional'});
 }
 return [...dates.values()].filter(h=>h.date>=start&&h.date<=end).sort((a,b)=>a.date.localeCompare(b.date));
}
