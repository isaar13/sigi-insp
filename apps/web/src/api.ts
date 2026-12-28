import type {State} from '../../../packages/shared/index.js';
let csrf='';
export class ApiError extends Error{constructor(message:string,public status:number){super(message);}}
export async function api<T=any>(url:string,body?:unknown,method?:string):Promise<T>{const form=body instanceof FormData;const response=await fetch(url,{method:method||(body===undefined?'GET':'POST'),headers:{Accept:'application/json',...(body!==undefined?{'X-CSRF-Token':csrf}:{}),...(!form&&body!==undefined?{'Content-Type':'application/json'}:{})},body:body===undefined?undefined:form?body:JSON.stringify(body)});if(!response.ok){const error=await response.json().catch(()=>({message:'Não foi possível concluir a operação.'}));throw new ApiError(error.message,response.status);}return response.json();}
export async function getState(){const data=await api<State>('/api/state');csrf=data.csrf;return data;}
export const localDate=(date=new Date())=>new Intl.DateTimeFormat('en-CA',{timeZone:'Atlantic/Cape_Verde',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
export const dateTime=(value:string)=>new Intl.DateTimeFormat('pt-PT',{timeZone:'Atlantic/Cape_Verde',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(value));
export const day=(value:string)=>value?.slice(0,10).split('-').reverse().join('/');
export const money=(value:number)=>new Intl.NumberFormat('pt-CV',{style:'currency',currency:'CVE'}).format(value);
export const toISO=(value:string)=>new Date(`${value}:00-01:00`).toISOString();
export const field=(form:HTMLFormElement,key:string)=>String(new FormData(form).get(key)||'');
export const number=(form:HTMLFormElement,key:string)=>Number(field(form,key));
