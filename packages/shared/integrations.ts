export interface ExternalPlatforms {
 enabled:boolean;
 canOpenPlatforms?:boolean;
 patrimonio:{url:string;configured:boolean};
 suporte:{url:string;configured:boolean};
}
export interface AssignedEquipment {id:number;tag:string;name:string;model:string;category:string;categoryId?:number;status:string;url:string;assignedTo?:string;location?:string;allocated?:boolean}
export interface EquipmentWorkspace {
 status:'ready'|'not_configured'|'unmatched'|'ambiguous'|'unavailable';
 scope?:'mine'|'inventory';
 message:string;
 equipment:AssignedEquipment[];
 total:number;
}

export interface SupportTicket {id:number;number:string;subject:string;status:string;created:string;updated:string;requester:string;url:string}
export interface TicketWorkspace {
 status:'ready'|'not_configured'|'unavailable';
 scope:'mine'|'inventory';
 message:string;
 tickets:SupportTicket[];
 total:number;
}

export const integrationRoles=['user','viewer','it_admin'] as const;
export type IntegrationRole=typeof integrationRoles[number];
export const integrationRoleNames:Record<IntegrationRole,string>={user:'Utilizador — equipamentos e pedidos próprios',viewer:'Consulta INSP — património e histórico',it_admin:'Administração de TI — património e assistência'};
export const canOpenExternalPlatforms=(user:{integration_role?:IntegrationRole}|null|undefined)=>user?.integration_role==='it_admin';
export const canReadInventory=(user:{integration_role?:IntegrationRole}|null|undefined)=>user?.integration_role==='viewer'||canOpenExternalPlatforms(user);
export interface HistoryEntry {id:number;date:string;action:string;actor:string;target?:string;body?:string;internal?:boolean}
export interface IntegrationHistory {status:'ready'|'unavailable';entries:HistoryEntry[];total:number;offset:number;message:string}

export const osTicketTopics=[
 {id:1,name:'Consulta geral',original:'General Inquiry'},
 {id:2,name:'Sugestão / Feedback',original:'Feedback'},
 {id:10,name:'Reportar problema',original:'Report a Problem'},
 {id:11,name:'Problema de acesso',original:'Access Issue'},
] as const;

export const osTicketPriorities=[
 {id:1,name:'Baixa',original:'Low'},
 {id:2,name:'Normal',original:'Normal'},
 {id:3,name:'Alta',original:'High'},
 {id:4,name:'Urgente',original:'Emergency'},
] as const;
