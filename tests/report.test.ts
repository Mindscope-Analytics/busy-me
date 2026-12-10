/** P-017: reporte por periodo a partir de v_time_allocated: por tarea, totales por área y tipo, CSV. */
import { quarterPeriod } from '../lib/fiscal';
import { csvFileName, csvRows, lookupsOf, reportByTask, reportTotals, toCsv, type AllocRow } from '../lib/report';
import { fixtureClients, fixtureCommercialAreas, TEST_CLIENT_B_ID, TEST_CLIENT_ID, fixtureAreas, fixtureRequesters, fixtureWorkTypes, makeTask, TEST_AREA_B_ID, TEST_AREA_ID, TEST_REQUESTER_ID, TEST_WORK_TYPE_ID } from './supabase-app-mock';

const period = quarterPeriod('2026-12-03'); // Q1 FY27: 1 oct – 31 dic 2026
const lookups = lookupsOf({ areas: fixtureAreas, requesters: fixtureRequesters, workTypes: fixtureWorkTypes });
const tasks = [
  // Abierta con tiempo en el periodo: cuenta porque el reporte es de tiempo, no de cierres.
  makeTask({ id: 'open', title: 'Caso de soporte, "largo"', status: 'started', requester_id: TEST_REQUESTER_ID, work_type_id: TEST_WORK_TYPE_ID }),
  // Completada dentro del periodo, sin tipo, Área A (desglosa por tipo → 'Sin tipo').
  makeTask({ id: 'done-in', title: 'Tarea completada en el periodo', status: 'done', completed_at: '2026-11-10T20:00:00Z' }),
  // Completada en el periodo pero con TODO su tiempo antes (sep): no aparece.
  makeTask({ id: 'done-early', title: 'Tarea con tiempo en septiembre', status: 'done', completed_at: '2026-10-02T20:00:00Z', area_id: TEST_AREA_B_ID }),
  makeTask({ id: 'b-task', title: 'Tarea del Área B', status: 'started', area_id: TEST_AREA_B_ID }),
];
const rows: AllocRow[] = [
  { task_id: 'open', day: '2026-10-01', allocated_seconds: 3600 },
  { task_id: 'open', day: '2026-10-05', allocated_seconds: 3600 },
  { task_id: 'open', day: '2026-09-30', allocated_seconds: 7200 }, // fuera del periodo
  { task_id: 'done-in', day: '2026-11-10', allocated_seconds: 1800 },
  { task_id: 'done-in', day: '2026-11-10', allocated_seconds: 900 }, // dos tramos el mismo día
  { task_id: 'done-early', day: '2026-09-29', allocated_seconds: 5400 },
  { task_id: 'b-task', day: '2026-12-31', allocated_seconds: 600 },
  { task_id: 'ghost', day: '2026-12-01', allocated_seconds: 999 }, // tarea borrada
];

describe('reportByTask', () => {
  it('filtra por tiempo trabajado en el rango, incluye abiertas y ordena por horas', () => {
    const r = reportByTask(rows, tasks, period);
    expect(r.map((x) => [x.task.id, x.seconds, x.firstDay, x.lastDay])).toEqual([
      ['open', 7200, '2026-10-01', '2026-10-05'],
      ['done-in', 2700, '2026-11-10', '2026-11-10'],
      ['b-task', 600, '2026-12-31', '2026-12-31'],
    ]);
  });
  it('filtra por área', () => {
    expect(reportByTask(rows, tasks, period, TEST_AREA_B_ID).map((x) => x.task.id)).toEqual(['b-task']);
  });
});

describe('reportTotals', () => {
  it('total, por área en orden de catálogo y por tipo solo en áreas que desglosan', () => {
    const t = reportTotals(reportByTask(rows, tasks, period), lookups, fixtureAreas);
    expect(t.total).toBe(7200 + 2700 + 600);
    expect(t.byArea.map((x) => [x.area.name, x.seconds])).toEqual([
      ['Área A', 9900],
      ['Área B', 600],
    ]);
    expect(t.byType.map((x) => [x.area.name, x.type?.name ?? null, x.seconds])).toEqual([
      ['Área A', 'Tipo A', 7200],
      ['Área A', null, 2700],
    ]);
  });
});

describe('CSV', () => {
  it('una fila por día y tarea, horas con dos decimales, campos con comas o comillas entrecomillados, BOM y CRLF', () => {
    const r = csvRows(rows, tasks, period, lookups);
    expect(r).toEqual([
      { fecha: '2026-10-01', area: 'Área A', tipo: 'Tipo A', solicitante: 'Solicitante 1', tarea: 'Caso de soporte, "largo"', horas: '1.00', cliente: '', tipo_cliente: '', oportunidad: '' },
      { fecha: '2026-10-05', area: 'Área A', tipo: 'Tipo A', solicitante: 'Solicitante 1', tarea: 'Caso de soporte, "largo"', horas: '1.00', cliente: '', tipo_cliente: '', oportunidad: '' },
      { fecha: '2026-11-10', area: 'Área A', tipo: '', solicitante: '', tarea: 'Tarea completada en el periodo', horas: '0.75', cliente: '', tipo_cliente: '', oportunidad: '' },
      { fecha: '2026-12-31', area: 'Área B', tipo: '', solicitante: '', tarea: 'Tarea del Área B', horas: '0.17', cliente: '', tipo_cliente: '', oportunidad: '' },
    ]);
    const csv = toCsv(r);
    expect(csv.startsWith('﻿fecha,area,tipo,solicitante,tarea,horas,cliente,tipo_cliente,oportunidad\r\n')).toBe(true);
    expect(csv).toContain('2026-10-01,Área A,Tipo A,Solicitante 1,"Caso de soporte, ""largo""",1.00,,,\r\n');
    expect(csv.endsWith('0.17,,,\r\n')).toBe(true);
    expect(csvFileName(period)).toBe('busy-me-2026-10-01-2026-12-31.csv');
  });

  it('neutraliza fórmulas: un campo que empieza por =, +, -, @ lleva apóstrofo y va entrecomillado', () => {
    const risky = [
      makeTask({ id: 'f1', title: '=HYPERLINK("x")', status: 'done' }),
      makeTask({ id: 'f2', title: '-Revisar', status: 'done' }),
      makeTask({ id: 'f3', title: 'Normal', status: 'done' }),
    ];
    const day = '2026-12-01';
    const csv = toCsv(csvRows(['f1', 'f2', 'f3'].map((task_id) => ({ task_id, day, allocated_seconds: 3600 })), risky, period, lookups));
    expect(csv).toContain(`${day},Área A,,,"'=HYPERLINK(""x"")",1.00`);
    expect(csv).toContain(`${day},Área A,,,"'-Revisar",1.00`);
    expect(csv).toContain(`${day},Área A,,,Normal,1.00`);
  });
});

describe('campos comerciales en el reporte (P-019)', () => {
  // Área A usa campos comerciales; Área B no. Cliente 1 es SI; Cliente 2 no tiene tipo.
  const commercial = lookupsOf({ areas: fixtureCommercialAreas, requesters: fixtureRequesters, workTypes: fixtureWorkTypes, clients: fixtureClients });
  const cTasks = [
    makeTask({ id: 'c1', title: 'Tarea del cliente 1', status: 'started', client_id: TEST_CLIENT_ID, opportunity: 'Oportunidad de ejemplo' }),
    makeTask({ id: 'c1b', title: 'Otra tarea del cliente 1', status: 'done', client_id: TEST_CLIENT_ID }),
    makeTask({ id: 'c2', title: 'Tarea del cliente 2', status: 'done', client_id: TEST_CLIENT_B_ID, opportunity: '=SUM(A1)' }),
    makeTask({ id: 'none', title: 'Tarea sin cliente', status: 'done' }),
    // Área B no usa campos comerciales: aunque la tarea conserve cliente, no se desglosa ni se exporta.
    makeTask({ id: 'b', title: 'Tarea del Área B', status: 'done', area_id: TEST_AREA_B_ID, client_id: TEST_CLIENT_ID, opportunity: 'No debe salir' }),
  ];
  const day = '2026-12-01';
  const cRows: AllocRow[] = [
    { task_id: 'c1', day, allocated_seconds: 3600 },
    { task_id: 'c1b', day, allocated_seconds: 1800 },
    { task_id: 'c2', day, allocated_seconds: 7200 },
    { task_id: 'none', day, allocated_seconds: 900 },
    { task_id: 'b', day, allocated_seconds: 600 },
  ];

  it('totales por tipo de cliente (EU · SI · OEM, sin tipo al final) y por cliente, solo en áreas que los usan', () => {
    const t = reportTotals(reportByTask(cRows, cTasks, period), commercial, fixtureCommercialAreas);
    expect(t.total).toBe(3600 + 1800 + 7200 + 900 + 600);
    // Cliente 2 no tiene tipo: sus horas van con las de la tarea sin cliente.
    expect(t.byClientType.map((x) => [x.area.name, x.clientType, x.seconds])).toEqual([
      ['Área A', 'SI', 5400],
      ['Área A', null, 8100],
    ]);
    expect(t.byClient.map((x) => [x.area.name, x.client?.name ?? null, x.seconds])).toEqual([
      ['Área A', 'Cliente 2', 7200],
      ['Área A', 'Cliente 1', 5400],
      ['Área A', null, 900],
    ]);
  });

  it('sin áreas con campos comerciales no hay desglose', () => {
    const t = reportTotals(reportByTask(cRows, cTasks, period), lookups, fixtureAreas);
    expect(t.byClientType).toEqual([]);
    expect(t.byClient).toEqual([]);
  });

  it('CSV: cliente, tipo_cliente y oportunidad al final; vacías fuera de las áreas que los usan; fórmulas neutralizadas', () => {
    const r = csvRows(cRows, cTasks, period, commercial);
    expect(r.map((x) => [x.tarea, x.cliente, x.tipo_cliente, x.oportunidad])).toEqual([
      ['Otra tarea del cliente 1', 'Cliente 1', 'SI', ''],
      ['Tarea del Área B', '', '', ''],
      ['Tarea del cliente 1', 'Cliente 1', 'SI', 'Oportunidad de ejemplo'],
      ['Tarea del cliente 2', 'Cliente 2', '', '=SUM(A1)'],
      ['Tarea sin cliente', '', '', ''],
    ]);
    const csv = toCsv(r);
    expect(csv).toContain(`${day},Área A,,,Tarea del cliente 1,1.00,Cliente 1,SI,Oportunidad de ejemplo\r\n`);
    expect(csv).toContain(`${day},Área A,,,Tarea del cliente 2,2.00,Cliente 2,,"'=SUM(A1)"\r\n`);
    expect(csv).toContain(`${day},Área B,,,Tarea del Área B,0.17,,,\r\n`);
  });
});
