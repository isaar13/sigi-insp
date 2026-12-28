import type {DB} from '../../../packages/database/index.js';
import {stockLocationActive,stockLocationScope} from '../../../packages/shared/stocks.js';

// The saved mode is independent of current grants. Expiry/revocation never restores legacy access.
export async function stockScope(db:DB,actor:{id:number}){
 const account=(await db.query(`SELECT u.stock_access_mode,u.stock_access_version,u.stock_role,
  EXISTS(SELECT 1 FROM user_roles r WHERE r.user_id=u.id AND r.role='admin') admin
  FROM users u WHERE u.id=$1`,[actor.id])).rows[0];
 if(account.stock_access_mode==='legacy'){
  const canManage=account.admin||account.stock_role==='manager';
  return {restricted:false,locationIds:null as number[]|null,manageLocationIds:null as number[]|null,canManage,canManageCatalog:canManage};
 }
 const locations=(await db.query('SELECT id,name,parent_id,active FROM stock_locations ORDER BY id')).rows;
 const grants=(await db.query(`SELECT location_id,role FROM stock_location_grants
  WHERE user_id=$1 AND revoked_at IS NULL AND valid_from<=CURRENT_DATE
  AND (valid_until IS NULL OR valid_until>=CURRENT_DATE)`,[actor.id])).rows;
 const visible=new Set<number>(),managed=new Set<number>();
 for(const grant of grants){
  if(!stockLocationActive(locations,grant.location_id))continue;
  for(const id of stockLocationScope(locations,grant.location_id)){
   if(!stockLocationActive(locations,id))continue;
   visible.add(id);if(grant.role==='manager')managed.add(id);
  }
 }
 return {restricted:true,locationIds:[...visible],manageLocationIds:[...managed],canManage:managed.size>0,canManageCatalog:false};
}
export type StockScope=Awaited<ReturnType<typeof stockScope>>;
export function stockMovementVisible(scope:StockScope,movement:{source_location_id:number|null;destination_location_id:number|null}){
 return !scope.restricted||[movement.source_location_id,movement.destination_location_id].some(id=>id!==null&&scope.locationIds!.includes(id));
}
export function maskStockMovement<T extends {source_location_id:number|null;destination_location_id:number|null;source_location:string|null;destination_location:string|null;source_batch_id:number|null;destination_batch_id:number|null;source_location_path?:string|null;destination_location_path?:string|null}>(scope:StockScope,movement:T):T{
 if(!scope.restricted)return movement;
 const result={...movement};
 if(result.source_location_id!==null&&!scope.locationIds!.includes(result.source_location_id)){
  if('source_location_path' in result)result.source_location_path=null;
  result.source_location='Local fora do âmbito';result.source_location_id=null;result.source_batch_id=null;
 }
 if(result.destination_location_id!==null&&!scope.locationIds!.includes(result.destination_location_id)){
  if('destination_location_path' in result)result.destination_location_path=null;
  result.destination_location='Local fora do âmbito';result.destination_location_id=null;result.destination_batch_id=null;
 }
 return result;
}
