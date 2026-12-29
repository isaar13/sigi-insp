import {test} from 'node:test';
import assert from 'node:assert/strict';
// @ts-expect-error JS helper script without declaration file
import {parseExcelDate} from '../../scripts/inventario-excel.mjs';
import {stockMovementSchema, stockKinds} from '../../packages/shared/stocks.js';

test('parseExcelDate converte Date UTC, serial Excel e DD/MM/YYYY sem desfasamento', () => {
  assert.equal(parseExcelDate(new Date('2024-03-15T00:00:00Z')), '2024-03-15');
  // 45366 = 2024-03-15 no epoch Excel
  assert.equal(parseExcelDate(45366), '2024-03-15');
  assert.equal(parseExcelDate('15/03/2024'), '2024-03-15');
  assert.equal(parseExcelDate('2024-03-15'), '2024-03-15');
  assert.equal(parseExcelDate('31/02/2024'), '31/02/2024'); // inválida preserva string original
  assert.equal(parseExcelDate(''), null);
  assert.equal(parseExcelDate(null), null);
});

test('stockMovementSchema aceita writeoff com quantidade positiva', () => {
  assert.equal(stockKinds.writeoff, 'Abate');
  const parsed = stockMovementSchema.parse({kind: 'writeoff', batch_id: 12, quantity: 5});
  assert.equal(parsed.kind, 'writeoff');
  assert.equal(parsed.batch_id, 12);
  assert.equal(parsed.quantity, 5);
  assert.throws(() => stockMovementSchema.parse({kind: 'writeoff', batch_id: 12, quantity: 0}));
  assert.throws(() => stockMovementSchema.parse({kind: 'writeoff', batch_id: 12, quantity: -1}));
});
