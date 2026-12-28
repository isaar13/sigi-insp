import React from 'react';
import type {AssignedEquipment} from '../../../packages/shared/integrations.js';
import {searchKey} from './support-filters.js';
export function EquipmentState({item}:{item:AssignedEquipment}){
 const key=searchKey(item.status),allocated=item.allocated??Boolean(item.assignedTo);
 let label=item.status||'Estado por indicar',tone='other';
 if(key.includes('ready to deploy')||key.includes('pronto para implementar')){label='Disponível';tone='resolved';}
 else if(key.includes('em uso')||key.includes('atribuido'))tone='open';
 else if(key.includes('desaparecido')||key.includes('avariado')||key.includes('defeito'))tone='deleted';
 else if(key.includes('pendente')||key.includes('manutencao'))tone='pending';
 else if(key.includes('arquivado'))tone='archived';
 return <span className="equipment-status-badges"><span className={`support-status support-status-${tone}`}>{label}</span><span className={`support-status support-status-${allocated?'open':'closed'}`}>{allocated?'Alocado':'Não alocado'}</span></span>;
}
