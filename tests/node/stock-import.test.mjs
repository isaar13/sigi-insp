import 'dotenv/config';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {readInventoryWorkbook,normalizeInventoryLocation,validateInventoryBalance} from '../../scripts/inventario-excel.mjs';

async function fixture(){
 const dir=await mkdtemp(path.join(tmpdir(),'insp-stock-import-')),file=path.join(dir,'fixture.xlsx'),book=new ExcelJS.Workbook();
 const s=book.addWorksheet('Materiais de Limpeza');
 s.getRow(9).values=[null,null,'ID de Inventário','Nome','Descrição','Localização','Data de Validade','Preço Unitário','Entrada Quantidade em caixa','Entrada','Entrada Quantidade Unitário','Valor de Inventário','Saída em stock','Stock Atual','Stock Mínimo'];
 for(const [n,desc,entry,out,stock] of [[10,'Produto disponível',10,4,6],[11,'Produto esgotado',5,5,0],[12,'Saldo ausente',5,null,null],[13,'Saldo incoerente',100,1,1]]){
  const row=s.getRow(n);row.getCell(5).value=desc;row.getCell(6).value='ARMÁRIO1';row.getCell(11).value=entry;row.getCell(13).value=out;row.getCell(14).value=stock===null?null:{formula:`K${n}-M${n}`,result:stock};
 }
 s.getCell('G10').value=new Date('2024-01-01T00:00:00Z');
 s.getCell('G11').value=new Date('2025-01-01T00:00:00Z');
 const ref=book.addWorksheet('Em falta');ref.getCell('E10').value='Produto disponível';ref.getCell('M10').value=300;
 await book.xlsx.writeFile(file);
 try{return await readInventoryWorkbook(file);}finally{await rm(dir,{recursive:true});}
}

test('importação distingue zero em cache de saldo ausente, preservando validade sem saldo',async()=>{
 const p=await fixture();assert.equal(p.records.length,4);assert.deepEqual(p.records.map(r=>r.quantity),[6,0,null,null]);assert.deepEqual(p.records.map(r=>r.active),[true,true,false,false]);assert.equal(p.warnings.length,2);assert.equal(p.references.length,1);assert.equal(p.records[0].expiry,'2024-01-01');assert.equal(p.records[0].location,'Armário 1');assert.ok(p.records[1].notes.includes('Validade indicada: 2025-01-01'));assert.ok(p.records[2].notes.includes('PENDENTE DE CONFIRMAÇÃO'));assert.ok(p.records[0].notes.includes('sem converter embalagens'));
});
test('normalização só agrupa grafias do mesmo armário e valida limites de quantidade',()=>{
 for(const spelling of ['ARMÁRIO1','Armario 1','Armorio 1'])assert.equal(normalizeInventoryLocation(spelling),'Armário 1');
 assert.equal(normalizeInventoryLocation(null),'Localização por confirmar');assert.equal(normalizeInventoryLocation('Copa'),'Copa');
 assert.ok(validateInventoryBalance(-1,0,1));assert.ok(validateInventoryBalance(1.0001,1.0001,0));assert.equal(validateInventoryBalance(3,4,1),null);assert.ok(validateInventoryBalance(0,5,null));
});
test('importação transacional mantém dados anteriores, atribui movimentos e impede repetição',async()=>{
 assert(process.env.TEST_DATABASE_URL&&new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test'),'A base isolada de testes é obrigatória.');
 process.env.DATABASE_URL=process.env.TEST_DATABASE_URL;
 const {pool}=await import('../../build/packages/database/index.js');
 const {importInventory}=await import('../../scripts/importar-inventario-local.mjs');
 const db=await pool.connect();
 try{
  await db.query('BEGIN');
  const actor=(await db.query("INSERT INTO users(name,email,password_hash,modules,stock_role) VALUES('Ana Barros — teste','ana.barros@insp.gov.cv','sem-login',ARRAY['stocks'],'manager') RETURNING id")).rows[0].id;
  const plan=await fixture(),before=(await db.query('SELECT count(*)::int n FROM stock_items')).rows[0].n;
  const result=await importInventory(db,plan,actor,'2026-10-28');assert.equal(result.materials,4);assert.equal(result.movements,1);assert.equal(result.zero,1);assert.equal(result.pending,2);
  const movement=(await db.query('SELECT * FROM stock_movements WHERE id=$1',[result.imported[0].movementId])).rows[0];assert.equal(movement.actor_id,actor);assert.equal(movement.quantity,6);assert.equal(movement.movement_date,'2026-10-28');assert.match(movement.reason,/Saldo inicial importado/);assert.equal(movement.destination_location_path,'Inventário Excel 2026 / Armário 1');
  assert.equal((await importInventory(db,plan,actor,'2026-10-28')).alreadyImported,true);assert.equal((await db.query('SELECT count(*)::int n FROM stock_items')).rows[0].n,before+4);
  await db.query('ROLLBACK');assert.equal((await db.query("SELECT count(*)::int n FROM stock_items WHERE code LIKE 'X26-%'")).rows[0].n,0);
 }finally{await db.query('ROLLBACK');db.release();await pool.end();}
});
