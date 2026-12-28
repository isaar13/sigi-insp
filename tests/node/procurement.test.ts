import {test} from 'node:test';
import assert from 'node:assert/strict';
import {moduleNames,modulesSchema} from '../../packages/shared/index.js';
import {procurementDraftSchema,procurementGrantPeriodSchema,procurementGrantRevokeSchema,procurementGrantSchema,procurementWorkflowSchema} from '../../packages/shared/procurement.js';

test('Requisições são um módulo selecionável sem alterar os três módulos existentes',()=>{
 assert.deepEqual(modulesSchema.parse(['transport','tasks','stocks','procurement']),['transport','tasks','stocks','procurement']);
 assert.equal(moduleNames.procurement,'Requisições de Bens e Serviços');
 assert.equal(modulesSchema.safeParse(['transport','tasks','stocks','procurement','transport']).success,false);
});

test('rascunhos aplicam valores por defeito e validam itens e prioridades',()=>{
 const draft=procurementDraftSchema.parse({request_type:'goods',title:'Material de laboratório',items:[{description:'Luvas descartáveis',quantity:2,unit:'caixa'}]});
 assert.equal(draft.priority,'normal');
 assert.equal(draft.justification,'');
 assert.equal(draft.items[0].specifications,'');
 assert.equal(draft.items[0].estimated_unit_value,null);
 assert.equal(procurementDraftSchema.safeParse({...draft,priority:'immediate'}).success,false);
 assert.equal(procurementDraftSchema.safeParse({...draft,items:[{...draft.items[0],quantity:0}]}).success,false);
});

test('fluxos aceitam etapas únicas e rejeitam etapas duplicadas',()=>{
 const steps=[
  {status:'validation',role:'department_manager'},
  {status:'awaiting_authorization',role:'authorizer'},
  {status:'authorized',role:'procurement'},
  {status:'in_reception',role:'receiver'}
 ];
 assert.equal(procurementWorkflowSchema.safeParse(steps).success,true);
 assert.equal(procurementWorkflowSchema.safeParse([...steps,{status:'in_reception',role:'receiver'}]).success,false);
});

 test('funções de Requisições exigem fundamento e âmbito coerente',()=>{
  const common={user_id:12,valid_from:'2026-11-18',valid_until:null,justification:'Atribuição aprovada pelo responsável institucional.'};
  assert.equal(procurementGrantSchema.safeParse({...common,role:'department_manager',department_id:4}).success,true);
  assert.equal(procurementGrantSchema.safeParse({...common,role:'department_manager',department_id:null}).success,false);
  assert.equal(procurementGrantSchema.safeParse({...common,role:'authorizer',department_id:4}).success,false);
  assert.equal(procurementGrantSchema.safeParse({...common,role:'authorizer',department_id:null,valid_until:'2026-11-17'}).success,false);
 });

 test('edição condicionada por versão e revogação fundamentada são validadas',()=>{
  assert.equal(procurementGrantPeriodSchema.safeParse({valid_from:'2026-11-18',valid_until:'2026-12-31',justification:'Renovação do exercício da função.',expected_version:2}).success,true);
  assert.equal(procurementGrantPeriodSchema.safeParse({valid_from:'2026-11-18',valid_until:'2026-11-17',justification:'Período alterado pelo responsável.',expected_version:1}).success,false);
  assert.equal(procurementGrantRevokeSchema.safeParse({reason:'Revogação determinada pelo responsável da unidade.',expected_version:3}).success,true);
  assert.equal(procurementGrantRevokeSchema.safeParse({reason:'curto',expected_version:3}).success,false);
 });
