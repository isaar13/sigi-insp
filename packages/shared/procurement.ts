import {z} from 'zod';

export const procurementRoles={
 department_manager:'Responsável do serviço',
 administrative:'Serviços Administrativos',
 finance:'Serviços Financeiros',
 authorizer:'Entidade autorizadora',
 procurement:'Aquisições',
 receiver:'Receção'
} as const;
export type ProcurementRole=keyof typeof procurementRoles;
const grantPeriod={valid_from:z.string().date().nullable().default(null),valid_until:z.string().date().nullable().default(null),justification:z.string().trim().min(10).max(1000)};
const validGrantPeriod=(value:{valid_from:string|null;valid_until:string|null})=>!value.valid_from||!value.valid_until||value.valid_until>=value.valid_from;
export const procurementGrantSchema=z.object({user_id:z.number().int().positive(),role:z.enum(['department_manager','administrative','finance','authorizer','procurement','receiver']),department_id:z.number().int().positive().nullable().default(null),...grantPeriod}).strict()
 .refine(value=>(value.role==='department_manager')===(value.department_id!==null),{message:'O responsável do serviço exige um departamento; os restantes perfis são institucionais.',path:['department_id']})
 .refine(validGrantPeriod,{message:'O fim da vigência deve ser igual ou posterior ao início.',path:['valid_until']});
export const procurementGrantPeriodSchema=z.object({...grantPeriod,expected_version:z.number().int().positive()}).strict().refine(validGrantPeriod,{message:'O fim da vigência deve ser igual ou posterior ao início.',path:['valid_until']});
export const procurementGrantRevokeSchema=z.object({reason:z.string().trim().min(10).max(1000),expected_version:z.number().int().positive()}).strict();
export const procurementGrantStates={active:'Vigente',scheduled:'Programada',expired:'Expirada',revoked:'Revogada'} as const;
export const procurementStatuses={
 draft:'Rascunho',
 validation:'Em validação',
 administrative_review:'Em análise administrativa',
 financial_review:'Em análise financeira',
 awaiting_authorization:'Aguarda autorização',
 authorized:'Autorizada internamente',
 in_acquisition:'Em aquisição',
 in_reception:'Em receção',
 returned:'Devolvida para correção',
 rejected:'Indeferida',
 cancelled:'Cancelada',
 completed:'Concluída'
} as const;
export type ProcurementStatus=keyof typeof procurementStatuses;
export const procurementPriorities={low:'Baixa',normal:'Normal',high:'Alta',urgent:'Urgente'} as const;
export type ProcurementItemInput={description:string;specifications:string;quantity:number;unit:string;estimated_unit_value:number|null};
export const procurementItemSchema=z.object({
 description:z.string().trim().min(2).max(300),
 specifications:z.string().trim().max(2000).default(''),
 quantity:z.number().positive().max(999999999).refine(n=>Math.abs(n*1000-Math.round(n*1000))<0.0001,'Utilize até três casas decimais.'),
 unit:z.string().trim().min(1).max(40),
 estimated_unit_value:z.number().min(0).max(999999999).nullable().default(null)
});
export const procurementDraftSchema=z.object({
 origin_unit_id:z.number().int().positive().nullable().optional(),
 request_type:z.enum(['goods','services']),
 title:z.string().trim().min(3).max(180),
 justification:z.string().trim().max(4000).default(''),
 priority:z.enum(['low','normal','high','urgent']).default('normal'),
 estimated_value:z.number().min(0).max(999999999999).nullable().default(null),
 items:z.array(procurementItemSchema).max(50).default([])
});
export const procurementRolesList=Object.keys(procurementRoles) as ProcurementRole[];
export const procurementStages:ProcurementStatus[]=['validation','administrative_review','financial_review','awaiting_authorization','authorized','in_acquisition','in_reception'];
export const procurementDefaultWorkflow=[{status:'validation',role:'department_manager'},{status:'administrative_review',role:'administrative'},{status:'financial_review',role:'finance'},{status:'awaiting_authorization',role:'authorizer'},{status:'authorized',role:'procurement'},{status:'in_acquisition',role:'procurement'},{status:'in_reception',role:'receiver'}];
export const procurementWorkflowSchema=z.array(z.object({
 status:z.enum(['validation','administrative_review','financial_review','awaiting_authorization','authorized','in_acquisition','in_reception']),
 role:z.enum(['department_manager','administrative','finance','authorizer','procurement','receiver'])
})).min(1).max(7).refine(steps=>new Set(steps.map(step=>step.status)).size===steps.length,'Cada etapa deve aparecer uma única vez.');
export interface ProcurementItem extends ProcurementItemInput{id:number;requisition_id:number;position:number}
export interface ProcurementWorkflowStep{status:Exclude<ProcurementStatus,'draft'|'returned'|'rejected'|'cancelled'|'completed'>;role:ProcurementRole}
export interface ProcurementRequisition{
 origin_unit_id:number|null;origin_unit_name:string|null;
 id:number;code:string;request_type:'goods'|'services';requester_id:number;requester:string;department_id:number|null;department:string|null;
 title:string;justification:string;priority:keyof typeof procurementPriorities;estimated_value:number|null;
 status:ProcurementStatus;return_status:ProcurementStatus|null;workflow_snapshot:ProcurementWorkflowStep[];
 stock_check:'pending'|'available'|'partial'|'unavailable'|'not_applicable';stock_check_note:string;
 budget_reference:string;authorization_reference:string;procurement_reference:string;reception_note:string;
 version:number;created_at:string;updated_at:string;can_edit:boolean;can_act:boolean;
}
export interface ProcurementEvent{id:number;actor_id:number;actor:string;action:string;from_status:ProcurementStatus|null;to_status:ProcurementStatus|null;note:string;data:Record<string,unknown>;created_at:string}
export const procurementDocCategories={
 proforma:'Fatura Pró-forma',
 final_invoice:'Fatura Final',
 receipt:'Recibo',
 other:'Outro documento',
} as const;
export type ProcurementDocCategory=keyof typeof procurementDocCategories;
export interface ProcurementAttachment{
 id:number;original_name:string;mime:string;size:number;actor:string;created_at:string;
 doc_category?:ProcurementDocCategory;supplier_name?:string|null;supplier_nif?:string|null;quoted_value?:number|null;is_selected?:boolean;
}
export interface ProcurementGovernanceRules{
 enforce_segregation:boolean;department_manager_limit:number|null;authorizer_limit:number|null;board_escalation_threshold:number|null;
 require_stock_check_for_goods:boolean;allow_same_user_override_in_test:boolean;proposal_reference:string;
}
export interface ProcurementDetail{requisition:ProcurementRequisition;items:ProcurementItem[];events:ProcurementEvent[];attachments:ProcurementAttachment[];governance_alerts?:string[];governance_rules?:ProcurementGovernanceRules|null}
export interface ProcurementGrant{id:number;user_id:number;user:string;role:ProcurementRole;department_id:number|null;department:string|null;justification:string|null;valid_from:string|null;valid_until:string|null;created_by:number|null;created_at:string|null;revoked_by:number|null;revoked_at:string|null;revocation_reason:string|null;version:number;state:keyof typeof procurementGrantStates}
export interface ProcurementWorkspace{origin_units:import('./institutional.js').InstitutionalOriginUnit[];requisitions:ProcurementRequisition[];grants:ProcurementGrant[];my_grants:{role:ProcurementRole;department_id:number|null}[];users:{id:number;name:string;department_id:number|null;department:string|null}[];departments:{id:number;name:string}[];technical_admin:boolean;governance_rules?:ProcurementGovernanceRules|null;today:string}
