import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  computeMissionReportDueDate,
  evaluateMissionDeadline,
  todayInCapeVerde,
} from '../../packages/shared/missions.js';

test('todayInCapeVerde usa fuso Atlantic/Cape_Verde (UTC-1)', () => {
  // 2026-08-01T00:30:00Z ainda é 2026-07-31 em Cabo Verde (23:30)
  const d = new Date('2026-08-01T00:30:00Z');
  assert.equal(todayInCapeVerde(d), '2026-07-31');
  // 2026-08-01T01:30:00Z já é 2026-08-01 em Cabo Verde (00:30)
  const d2 = new Date('2026-08-01T01:30:00Z');
  assert.equal(todayInCapeVerde(d2), '2026-08-01');
});

test('prazo de 5 dias em dias seguidos (calendar)', () => {
  // Fim na sexta 2026-08-07 -> +5 dias seguidos = quarta 2026-08-12
  assert.equal(computeMissionReportDueDate('2026-08-07', 5, 'calendar', []), '2026-08-12');
});

test('prazo de 5 dias em dias úteis (working) exclui sábado, domingo e feriados', () => {
  // Fim na sexta 2026-08-07 -> pula sáb 8 e dom 9; 5 dias úteis = sex 14
  assert.equal(computeMissionReportDueDate('2026-08-07', 5, 'working', []), '2026-08-14');
  // Com feriado na segunda 2026-08-10 -> passa para segunda 17
  assert.equal(computeMissionReportDueDate('2026-08-07', 5, 'working', ['2026-08-10']), '2026-08-17');
});

test('alertas de prazo: nenhum, 3.º dia, 5.º dia e Em atraso', () => {
  const settings = {report_deadline_days: 5, counting_mode: 'calendar' as const};

  const day2 = evaluateMissionDeadline(
    {end_date: '2026-08-01', report_due_date: '2026-08-06', mission_status: 'completed_mission'},
    settings, [], new Date('2026-08-03T12:00:00Z'),
  );
  assert.equal(day2.alert_level, 'none');
  assert.equal(day2.is_overdue, false);

  const day3 = evaluateMissionDeadline(
    {end_date: '2026-08-01', report_due_date: '2026-08-06', mission_status: 'completed_mission'},
    settings, [], new Date('2026-08-04T12:00:00Z'),
  );
  assert.equal(day3.alert_level, 'day3');
  assert.equal(day3.elapsed_days, 3);
  assert.equal(day3.remaining_days, 2);

  const day5 = evaluateMissionDeadline(
    {end_date: '2026-08-01', report_due_date: '2026-08-06', mission_status: 'completed_mission'},
    settings, [], new Date('2026-08-06T12:00:00Z'),
  );
  assert.equal(day5.alert_level, 'day5');
  assert.equal(day5.is_overdue, false);

  const overdue = evaluateMissionDeadline(
    {end_date: '2026-08-01', report_due_date: '2026-08-06', mission_status: 'completed_mission'},
    settings, [], new Date('2026-08-08T12:00:00Z'),
  );
  assert.equal(overdue.alert_level, 'overdue');
  assert.equal(overdue.is_overdue, true);
  assert.equal(overdue.overdue_days, 2);
});

test('missão já concluída ou com relatório submetido não dispara alerta de atraso', () => {
  const settings = {report_deadline_days: 5, counting_mode: 'calendar' as const};
  const submitted = evaluateMissionDeadline(
    {end_date: '2026-08-01', report_due_date: '2026-08-06', mission_status: 'report_submitted'},
    settings, [], new Date('2026-08-20T12:00:00Z'),
  );
  assert.equal(submitted.alert_level, 'none');
  assert.equal(submitted.is_overdue, false);
});
