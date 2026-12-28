/**
 * Testes de agrupamento de equipamentos por categoria Snipe-IT.
 * Cobre todas as categorias reais presentes no inventário do INSP.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {belongsToEquipmentGroup,equipmentGroupCounts} from '../../apps/web/src/equipment-groups.js';
import type {AssignedEquipment} from '../../packages/shared/integrations.js';

const item=(category:string,categoryId?:number):AssignedEquipment=>({
  id:1,tag:'TEST-001',name:'Equipamento de teste',model:'Modelo',
  allocated:true,category,categoryId,status:'Atribuído',url:'',
});

// ─── Computadores ────────────────────────────────────────────────────────────
test('PC Desktop → computers',()=>{assert.ok(belongsToEquipmentGroup(item('PC DESKTOP'),'computers'));});
test('PC Desktop por ID → computers',()=>{assert.ok(belongsToEquipmentGroup(item('',2),'computers'));});
test('Computadores tipo por confirmar → computers',()=>{assert.ok(belongsToEquipmentGroup(item('Computadores — tipo por confirmar'),'computers'));});
test('Desktop → computers',()=>{assert.ok(belongsToEquipmentGroup(item('Desktop'),'computers'));});

// ─── Portáteis ─────────────────────────────────────────────────────────────���─
test('PC PORTÁTIL → laptops',()=>{assert.ok(belongsToEquipmentGroup(item('PC PORTÁTIL'),'laptops'));});
test('PC Portátil por ID → laptops',()=>{assert.ok(belongsToEquipmentGroup(item('',5),'laptops'));});
test('Laptop → laptops',()=>{assert.ok(belongsToEquipmentGroup(item('Laptop'),'laptops'));});
test('Notebook → laptops',()=>{assert.ok(belongsToEquipmentGroup(item('Notebook'),'laptops'));});

// ─── Tablets ─────────────────────────────────────────────────────────────────
test('Tablets → tablets',()=>{assert.ok(belongsToEquipmentGroup(item('Tablets'),'tablets'));});
test('Tablets por ID → tablets',()=>{assert.ok(belongsToEquipmentGroup(item('',3),'tablets'));});
test('Tablet → tablets',()=>{assert.ok(belongsToEquipmentGroup(item('Tablet'),'tablets'));});

// ─── Impressoras ─────────────────────────────────────────────────────────────
test('Impressora → printers',()=>{assert.ok(belongsToEquipmentGroup(item('Impressora'),'printers'));});
test('Fotocopiadora → printers',()=>{assert.ok(belongsToEquipmentGroup(item('Fotocopiadora'),'printers'));});
test('Multifuncional → printers',()=>{assert.ok(belongsToEquipmentGroup(item('Multifuncional'),'printers'));});

// ─── Monitores ───────────────────────────────────────────────────────────────
test('Monitor → monitors',()=>{assert.ok(belongsToEquipmentGroup(item('Monitor'),'monitors'));});
test('TV → monitors',()=>{assert.ok(belongsToEquipmentGroup(item('TV'),'monitors'));});

// ─── Rede ───────────────────────────────��────────────────────────────────────
test('Equipamento de rede → network',()=>{assert.ok(belongsToEquipmentGroup(item('Equipamento de rede'),'network'));});
test('Switch → network',()=>{assert.ok(belongsToEquipmentGroup(item('Switch'),'network'));});
test('Router → network',()=>{assert.ok(belongsToEquipmentGroup(item('Router'),'network'));});

// ─── UPS ─────────────────────────────────────────────────────────────────────
test('UPS → ups',()=>{assert.ok(belongsToEquipmentGroup(item('UPS'),'ups'));});

// ─── Periféricos ─────────────────────────────────────────────────────────────
test('Headset → peripherals',()=>{assert.ok(belongsToEquipmentGroup(item('Headset'),'peripherals'));});
test('Webcam → peripherals',()=>{assert.ok(belongsToEquipmentGroup(item('Webcam'),'peripherals'));});

// ─── Outros ──────────────────────────────────────────────────────────────────
test('Categoria desconhecida → other',()=>{assert.ok(belongsToEquipmentGroup(item('Frigorífico'),'other'));});
test('Categoria vazia → other',()=>{assert.ok(belongsToEquipmentGroup(item(''),'other'));});

// ─── Todos ───────────────────────────────────────────────────────────────────
test('all inclui tudo',()=>{
  for(const cat of ['PC DESKTOP','Tablets','Impressora','UPS','Headset','Frigorífico']){
    assert.ok(belongsToEquipmentGroup(item(cat),'all'),`all deve incluir "${cat}"`);
  }
});

// ─── Contagens ───────────────────────────────────────────────────────────────
test('equipmentGroupCounts conta correctamente',()=>{
  const equipment=[
    item('PC DESKTOP'),item('PC DESKTOP'),       // 2 computers
    item('PC PORTÁTIL'),                          // 1 laptop
    item('Tablets',3),                            // 1 tablet
    item('Impressora'),item('Fotocopiadora'),     // 2 printers
    item('Monitor'),item('TV'),                   // 2 monitors
    item('Equipamento de rede'),                  // 1 network
    item('UPS'),item('UPS'),item('UPS'),          // 3 ups
    item('Headset'),item('Webcam'),               // 2 peripherals
    item('Frigorífico'),                          // 1 other
  ];
  const counts=equipmentGroupCounts(equipment);
  assert.equal(counts.all,15);
  assert.equal(counts.computers,2);
  assert.equal(counts.laptops,1);
  assert.equal(counts.tablets,1);
  assert.equal(counts.printers,2);
  assert.equal(counts.monitors,2);
  assert.equal(counts.network,1);
  assert.equal(counts.ups,3);
  assert.equal(counts.peripherals,2);
  assert.equal(counts.other,1);
  // verificar que a soma dos grupos específicos == total (sem sobreposição)
  const sumSpecific=counts.computers+counts.laptops+counts.tablets+counts.printers+counts.monitors+counts.network+counts.ups+counts.peripherals+counts.other;
  assert.equal(sumSpecific,counts.all,'cada equipamento deve pertencer exactamente a um grupo');
});

// ─── Sem sobreposição ────────────────────────────────────────────────────────
test('nenhum equipamento pertence a dois grupos específicos',()=>{
  const specificGroups=['computers','laptops','tablets','printers','monitors','network','ups','peripherals','other'] as const;
  const testItems=[
    item('PC DESKTOP',2),item('PC PORTÁTIL',5),item('Tablets',3),
    item('Impressora'),item('Fotocopiadora'),item('Monitor'),item('TV'),
    item('Equipamento de rede'),item('UPS'),item('Headset'),item('Webcam'),item('Frigorífico'),
  ];
  for(const eq of testItems){
    const matched=specificGroups.filter(g=>belongsToEquipmentGroup(eq,g));
    assert.equal(matched.length,1,`"${eq.category}" pertence a ${matched.length} grupos: ${matched.join(', ')}`);
  }
});
