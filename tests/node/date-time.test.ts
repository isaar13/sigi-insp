import {test} from 'node:test';
import assert from 'node:assert/strict';
import {displayDate, parseDate, displayDateTime, parseDateTime} from '../../apps/web/src/date-time-field.js';

test('seletor interpreta data portuguesa sem depender do idioma do navegador', () => {
  assert.equal(parseDateTime('20/10/2026 · 14:30'), '2026-10-20T14:30');
  assert.equal(parseDateTime('20/10/2026 14:30'), '2026-10-20T14:30');
  assert.equal(displayDateTime('2026-10-20T14:30'), '20/10/2026 · 14:30');
});
test('seletor rejeita dias e horários inexistentes e respeita anos bissextos', () => {
  for (const value of ['31/02/2026 14:30', '29/02/2026 14:30', '00/10/2026 14:30', '10/13/2026 14:30', '20/10/2026 24:00', '20/10/2026 14:60', '10/20/2026 14:30', '2026-10-20T14:30']) {
    assert.equal(parseDateTime(value), null, value);
  }
  assert.equal(parseDateTime('29/02/2028 00:00'), '2028-02-29T00:00');
  assert.equal(parseDateTime('31/12/2026 23:59'), '2026-12-31T23:59');
});

test('datas sem horário usam dia/mês/ano e preservam o valor ISO enviado', () => {
  assert.equal(displayDate('2027-10-19'), '19/10/2027');
  assert.equal(parseDate('19/10/2027'), '2027-10-19');
  assert.equal(displayDate(''), '');
  assert.equal(parseDate('29/02/2028'), '2028-02-29');
  assert.equal(parseDate('01/01/0099'), '0099-01-01');
  for (const value of ['', '31/02/2027', '29/02/2027', '10/19/2027', '19/10/2027 14:30', '2027-10-19', '00/10/2027', '19/00/2027', '01/01/0000']) {
    assert.equal(parseDate(value), null, value);
  }
});
