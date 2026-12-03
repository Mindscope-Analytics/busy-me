/** P-017: trimestres fiscales (inicio configurable, octubre por defecto) y encabezados de periodo. */
import { customPeriod, fiscalQuarterOf, inPeriod, monthPeriod, normalizeStartMonth, periodHeading, quarterPeriod } from '../lib/fiscal';

describe('fiscalQuarterOf (inicio en octubre)', () => {
  it('FY27 = 1 oct 2026 – 30 sep 2027, Q1 oct–dic', () => {
    expect(fiscalQuarterOf('2026-12-03')).toEqual({ fy: 27, q: 1, from: '2026-10-01', to: '2026-12-31', label: 'Q1 FY27' });
  });
  it('límites 30 sep / 1 oct', () => {
    expect(fiscalQuarterOf('2026-09-30')).toEqual({ fy: 26, q: 4, from: '2026-07-01', to: '2026-09-30', label: 'Q4 FY26' });
    expect(fiscalQuarterOf('2026-10-01')).toMatchObject({ fy: 27, q: 1, from: '2026-10-01', to: '2026-12-31' });
  });
  it('límites 31 dic / 1 ene: cambia el año calendario, no el fiscal', () => {
    expect(fiscalQuarterOf('2026-12-31')).toMatchObject({ fy: 27, q: 1 });
    expect(fiscalQuarterOf('2027-01-01')).toEqual({ fy: 27, q: 2, from: '2027-01-01', to: '2027-03-31', label: 'Q2 FY27' });
  });
  it('Q3 abr–jun y Q4 jul–sep', () => {
    expect(fiscalQuarterOf('2027-04-01')).toMatchObject({ fy: 27, q: 3, from: '2027-04-01', to: '2027-06-30' });
    expect(fiscalQuarterOf('2027-06-30')).toMatchObject({ fy: 27, q: 3 });
    expect(fiscalQuarterOf('2027-07-01')).toMatchObject({ fy: 27, q: 4, from: '2027-07-01', to: '2027-09-30' });
    expect(fiscalQuarterOf('2027-09-30')).toMatchObject({ fy: 27, q: 4, label: 'Q4 FY27' });
  });
  it('año bisiesto: Q2 termina el 31 mar y el mes de febrero cuenta 29 días', () => {
    expect(fiscalQuarterOf('2028-02-29')).toMatchObject({ fy: 28, q: 2, from: '2028-01-01', to: '2028-03-31' });
    expect(monthPeriod('2028-02-10')).toEqual({ kind: 'month', from: '2028-02-01', to: '2028-02-29', label: 'Mes actual' });
  });
});

describe('fiscalQuarterOf (otros meses de inicio)', () => {
  it('enero: el año fiscal coincide con el calendario', () => {
    expect(fiscalQuarterOf('2026-12-03', 1)).toEqual({ fy: 26, q: 4, from: '2026-10-01', to: '2026-12-31', label: 'Q4 FY26' });
    expect(fiscalQuarterOf('2026-01-01', 1)).toMatchObject({ fy: 26, q: 1, from: '2026-01-01', to: '2026-03-31' });
  });
  it('abril: Q1 abr–jun, Q4 ene–mar del año siguiente', () => {
    expect(fiscalQuarterOf('2026-12-03', 4)).toEqual({ fy: 27, q: 3, from: '2026-10-01', to: '2026-12-31', label: 'Q3 FY27' });
    expect(fiscalQuarterOf('2026-03-31', 4)).toMatchObject({ fy: 26, q: 4, from: '2026-01-01', to: '2026-03-31' });
    expect(fiscalQuarterOf('2026-04-01', 4)).toMatchObject({ fy: 27, q: 1, from: '2026-04-01', to: '2026-06-30' });
  });
  it('julio y diciembre', () => {
    expect(fiscalQuarterOf('2026-12-03', 7)).toMatchObject({ fy: 27, q: 2, from: '2026-10-01', to: '2026-12-31' });
    expect(fiscalQuarterOf('2026-12-03', 12)).toMatchObject({ fy: 27, q: 1, from: '2026-12-01', to: '2027-02-28' });
    expect(fiscalQuarterOf('2026-11-30', 12)).toMatchObject({ fy: 26, q: 4, from: '2026-09-01', to: '2026-11-30' });
  });
  it('normalizeStartMonth: fuera de 1–12 o nulo → octubre', () => {
    expect(normalizeStartMonth(null)).toBe(10);
    expect(normalizeStartMonth(13)).toBe(10);
    expect(normalizeStartMonth(0)).toBe(10);
    expect(normalizeStartMonth(4)).toBe(4);
    expect(fiscalQuarterOf('2026-12-03', 99)).toMatchObject({ label: 'Q1 FY27' });
  });
});

describe('periodos y encabezado', () => {
  it('quarterPeriod y monthPeriod', () => {
    expect(quarterPeriod('2026-12-03')).toEqual({ kind: 'quarter', from: '2026-10-01', to: '2026-12-31', label: 'Q1 FY27' });
    expect(monthPeriod('2026-12-03')).toEqual({ kind: 'month', from: '2026-12-01', to: '2026-12-31', label: 'Mes actual' });
  });
  it('customPeriod ordena los extremos', () => {
    expect(customPeriod('2026-12-02', '2026-11-03')).toEqual({ kind: 'custom', from: '2026-11-03', to: '2026-12-02', label: 'Fechas' });
  });
  it('periodHeading con los tres formatos', () => {
    expect(periodHeading(quarterPeriod('2026-12-03'))).toBe('Mostrando: Q1 FY27 · 1 oct – 31 dic 2026');
    expect(periodHeading(monthPeriod('2026-12-03'))).toBe('Mostrando: Mes actual · diciembre 2026');
    expect(periodHeading(customPeriod('2026-11-03', '2026-12-02'))).toBe('Mostrando: Del 3 nov al 2 dic 2026');
    expect(periodHeading(customPeriod('2026-12-20', '2027-01-05'))).toBe('Mostrando: Del 20 dic 2026 al 5 ene 2027');
    expect(periodHeading(customPeriod('2026-12-02', '2026-12-02'))).toBe('Mostrando: 2 dic 2026');
  });
  it('inPeriod incluye ambos extremos', () => {
    const p = quarterPeriod('2026-12-03');
    expect(inPeriod('2026-10-01', p)).toBe(true);
    expect(inPeriod('2026-12-31', p)).toBe(true);
    expect(inPeriod('2026-09-30', p)).toBe(false);
    expect(inPeriod('2027-01-01', p)).toBe(false);
  });
});
