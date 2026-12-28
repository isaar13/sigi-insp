import {leaveHolidays} from '../../../packages/shared/holidays.js';
import {countLeaveDays, type LeaveAccount} from '../../../packages/shared/processes.js';

export interface LeavePreview {
  calendarDays: number|null;
  days: number|null;
  byYear: Record<string,number>;
  error: string;
}

export function leavePreview(start:string, end:string, accounts:Pick<LeaveAccount,'year'|'counting'|'workdays'>[], holidays:string[]):LeavePreview {
  const result:LeavePreview={calendarDays:null,days:null,byYear:{},error:''};
  if(!start||!end)return result;
  const first=new Date(`${start}T12:00:00Z`),last=new Date(`${end}T12:00:00Z`);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(start)||!/^\d{4}-\d{2}-\d{2}$/.test(end)||
    !Number.isFinite(+first)||!Number.isFinite(+last)||first.toISOString().slice(0,10)!==start||last.toISOString().slice(0,10)!==end){
    return {...result,error:'Indique datas de início e fim válidas.'};
  }
  if(last<first)return {...result,error:'A data de fim deve ser igual ou posterior à data de início.'};
  result.calendarDays=Math.round((+last-+first)/86400000)+1;
  if(result.calendarDays>1098)return {...result,error:'Divida períodos superiores a três anos.'};
  try{
    result.byYear=countLeaveDays(start,end,accounts,[...holidays,...leaveHolidays(start,end).map(holiday=>holiday.date)]);
    result.days=Object.values(result.byYear).reduce((total,value)=>total+value,0);
    return result;
  }catch(error){return {...result,error:(error as Error).message};}
}
