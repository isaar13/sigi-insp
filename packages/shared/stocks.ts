import {z} from 'zod';
export const stockRoleNames={viewer:'Consulta de stocks',manager:'Gestor de stocks'} as const;
export type StockRole=keyof typeof stockRoleNames;
export const stockLocationKinds={location:'Local / armazém',room:'Sala / laboratório',cabinet:'Armário',shelf:'Prateleira',fridge:'Frigorífico / congelador',compartment:'Caixa / compartimento',other:'Outro'} as const;
export type StockLocationKind=keyof typeof stockLocationKinds;
export const stockKinds={entry:'Entrada',exit:'Saída',transfer:'Transferência',adjustment:'Acerto de inventário',writeoff:'Abate'} as const;
const amount=z.number().finite().min(0).max(999999999).refine(n=>Math.abs(n*1000-Math.round(n*1000))<0.0001,'Utilize até três casas decimais.');
const id=z.number().int().positive();
export const stockItemSchema=z.object({code:z.string().trim().min(2).max(40).transform(s=>s.toUpperCase()),name:z.string().trim().min(2).max(160),category_id:id,unit:z.string().trim().min(1).max(30),minimum:amount,track_lots:z.boolean(),expiry_required:z.boolean(),notes:z.string().trim().max(2000),active:z.boolean()});
export const stockLocationSchema=z.object({name:z.string().trim().min(2).max(120),department_id:id.nullable(),active:z.boolean(),parent_id:id.nullable().optional(),kind:z.enum(['location','room','cabinet','shelf','fridge','compartment','other']).optional()});
export const stockMovementSchema=z.discriminatedUnion('kind',[
 z.object({kind:z.literal('entry'),item_id:id,location_id:id,lot_number:z.string().trim().max(80),expiry:z.string().date().nullable(),quantity:amount.refine(n=>n>0,'Indique uma quantidade superior a zero.')}),
 z.object({kind:z.literal('exit'),batch_id:id,quantity:amount.refine(n=>n>0,'Indique uma quantidade superior a zero.')}),
 z.object({kind:z.literal('writeoff'),batch_id:id,quantity:amount.refine(n=>n>0,'Indique uma quantidade superior a zero.')}),
 z.object({kind:z.literal('transfer'),batch_id:id,location_id:id,quantity:amount.refine(n=>n>0,'Indique uma quantidade superior a zero.')}),
 z.object({kind:z.literal('adjustment'),batch_id:id,counted_quantity:amount,expected_quantity:amount})
]);
export const stockMovementNoteSchema=z.object({movement_date:z.string().date().optional(),reason:z.string().trim().min(3).max(2000),reference:z.string().trim().max(120).default(''),recipient:z.string().trim().max(160).default(''),recipient_department:z.string().trim().max(160).default(''),origin_requisition_id:z.number().int().positive().nullable().optional()});
export interface StockItem{id:number;code:string;name:string;category_id:number;category:string;unit:string;minimum:number;track_lots:boolean;expiry_required:boolean;notes:string;active:boolean;quantity:number;usable_quantity:number;expired_quantity:number}
export interface StockLocation{id:number;name:string;department_id:number|null;department:string|null;active:boolean;parent_id:number|null;kind:StockLocationKind;path:string;depth:number;effective_active:boolean;can_manage:boolean}
export interface StockBatch{id:number;item_id:number;location_id:number;location:string;lot_number:string;expiry:string|null;quantity:number}
export interface StockMovement{id:number;item_id:number;code:string;item:string;unit:string;kind:keyof typeof stockKinds;quantity:number;source_batch_id:number|null;destination_batch_id:number|null;source_location:string|null;destination_location:string|null;lot_number:string;expiry:string|null;before_quantity:number|null;after_quantity:number|null;reason:string;reference:string;recipient:string;recipient_department:string;actor:string;created_at:string;movement_date:string;date_from_registration:boolean}
export interface StockWorkspace{can_manage:boolean;can_manage_catalog:boolean;can_writeoff:boolean;scope?:{restricted:boolean;can_manage:boolean};categories:{id:number;name:string}[];locations:StockLocation[];items:StockItem[];batches:StockBatch[];movements:StockMovement[];today:string}
export const stockLocationGrantSchema=z.object({user_id:z.number().int().positive(),location_id:z.number().int().positive(),role:z.enum(['viewer','manager']),justification:z.string().trim().min(10).max(1000),valid_from:z.string().date().nullable().default(null),valid_until:z.string().date().nullable().default(null)}).strict().refine(v=>!v.valid_from||!v.valid_until||v.valid_until>=v.valid_from,{message:'A vigência final deve ser igual ou posterior à inicial.',path:['valid_until']});
export interface StockLocationGrant{id:number;user_id:number;person:string;location_id:number;location:string;role:'viewer'|'manager';justification:string;valid_from:string|null;valid_until:string|null;created_at:string;revoked_at:string|null;revocation_reason:string|null;version:number;state:'active'|'scheduled'|'expired'|'revoked'}

type LocationNode=Pick<StockLocation,'id'|'name'|'parent_id'|'active'>;
export function stockLocationAncestors<T extends LocationNode>(locations:T[],id:number):T[]{const result:T[]=[],seen=new Set<number>();let current=locations.find(l=>l.id===id);while(current&&!seen.has(current.id)){seen.add(current.id);result.unshift(current);current=locations.find(l=>l.id===current!.parent_id);}return result;}
export function stockLocationPath(locations:LocationNode[],id:number){return stockLocationAncestors(locations,id).map(l=>l.name).join(' / ');}
export function stockLocationScope(locations:LocationNode[],id:number){const result=new Set<number>([id]);let changed=true;while(changed){changed=false;for(const l of locations)if(l.parent_id!==null&&result.has(l.parent_id)&&!result.has(l.id)){result.add(l.id);changed=true;}}return result;}
export function stockLocationActive(locations:LocationNode[],id:number){const chain=stockLocationAncestors(locations,id);return chain.length>0&&chain[0].parent_id===null&&chain.every(l=>l.active);}

export interface StockAccessAccount{id:number;name:string;stock_role:StockRole;mode:'legacy'|'scoped';version:number}
export interface StockAccessConfiguration{grants:StockLocationGrant[];accounts:StockAccessAccount[];locations:{id:number;path:string;effective_active:boolean}[]}
