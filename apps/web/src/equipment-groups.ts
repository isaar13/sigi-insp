import type {AssignedEquipment} from '../../../packages/shared/integrations.js';

export const equipmentGroups=[
 {key:'all',         label:'Todos os equipamentos'},
 {key:'computers',   label:'Computadores'},
 {key:'laptops',     label:'Portáteis'},
 {key:'tablets',     label:'Tablets'},
 {key:'printers',    label:'Impressoras'},
 {key:'monitors',    label:'Monitores'},
 {key:'network',     label:'Rede'},
 {key:'ups',         label:'UPS'},
 {key:'peripherals', label:'Periféricos'},
 {key:'other',       label:'Outros'},
] as const;
export type EquipmentGroup=typeof equipmentGroups[number]['key'];

/** Normaliza string para comparação sem acentos e em minúsculas. */
const norm=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();

export function belongsToEquipmentGroup(item:AssignedEquipment,group:EquipmentGroup):boolean{
  if(group==='all')return true;
  const cat=norm(item.category);
  const id=item.categoryId??0;

  if(group==='tablets')
    return id===3||cat==='tablets'||cat==='tablet';

  if(group==='computers')
    return [2,8].includes(id)||
      cat==='pc desktop'||
      cat==='computadores — tipo por confirmar'||
      cat==='computadores - tipo por confirmar'||
      cat==='desktop';

  if(group==='laptops')
    return id===5||
      cat==='pc portatil'||
      cat==='pc portátil'||
      cat==='portatil'||
      cat==='laptop'||
      cat==='notebook';

  if(group==='printers')
    return cat==='impressora'||
      cat==='impressoras'||
      cat==='fotocopiadora'||
      cat==='fotocopiadoras'||
      cat==='multifuncional';

  if(group==='monitors')
    return cat==='monitor'||
      cat==='monitores'||
      cat==='ecra'||
      cat==='ecras'||
      cat==='tv'||
      cat==='televisao'||
      cat==='televisoes';

  if(group==='network')
    return cat==='equipamento de rede'||
      cat==='equipamentos de rede'||
      cat==='switch'||
      cat==='router'||
      cat==='access point'||
      cat==='firewall'||
      cat==='ap';

  if(group==='ups')
    return cat==='ups'||
      cat==='no-break'||
      cat==='nobreak'||
      cat==='fonte de alimentacao ininterrupta';

  if(group==='peripherals')
    return cat==='headset'||
      cat==='headsets'||
      cat==='webcam'||
      cat==='webcams'||
      cat==='teclado'||
      cat==='rato'||
      cat==='ratos'||
      cat==='auscultadores'||
      cat==='microfone'||
      cat==='scanner'||
      cat==='projetor'||
      cat==='projector';

  if(group==='other')
    return !belongsToEquipmentGroup(item,'computers')&&
      !belongsToEquipmentGroup(item,'laptops')&&
      !belongsToEquipmentGroup(item,'tablets')&&
      !belongsToEquipmentGroup(item,'printers')&&
      !belongsToEquipmentGroup(item,'monitors')&&
      !belongsToEquipmentGroup(item,'network')&&
      !belongsToEquipmentGroup(item,'ups')&&
      !belongsToEquipmentGroup(item,'peripherals');

  return false;
}

export function equipmentGroupCounts(equipment:AssignedEquipment[]):Record<EquipmentGroup,number>{
  return Object.fromEntries(
    equipmentGroups.map(group=>[group.key,equipment.filter(item=>belongsToEquipmentGroup(item,group.key)).length])
  ) as Record<EquipmentGroup,number>;
}
