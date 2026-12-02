/** P-013: rejilla mensual (lunes primero, español) y horas HH:mm para los pickers. */
import { addMinutesClamped, clockFromParts, isValidClock, longDateLabel, monthGrid, monthLabel, normalizeClock, shiftMonth, WEEKDAYS_ES, yearMonthOf } from '../lib/calendar';

describe('monthGrid', () => {
  it('diciembre 2026 empieza en martes: la primera celda (lunes) está vacía y el 1 va en la segunda', () => {
    const rows = monthGrid({ year: 2026, month: 12 });
    expect(rows[0][0]).toBeNull();
    expect(rows[0][1]).toBe('2026-12-01');
    expect(rows[0][6]).toBe('2026-12-06'); // domingo
    expect(rows.every((r) => r.length === 7)).toBe(true);
    expect(rows.flat().filter(Boolean)).toHaveLength(31);
    expect(rows.flat().filter(Boolean).at(-1)).toBe('2026-12-31');
  });
  it('junio 2026 empieza en lunes y febrero 2028 es bisiesto', () => {
    expect(monthGrid({ year: 2026, month: 6 })[0][0]).toBe('2026-06-01');
    expect(monthGrid({ year: 2028, month: 2 }).flat().filter(Boolean)).toHaveLength(29);
  });
  it('la semana empieza en lunes y los nombres van en español', () => {
    expect(WEEKDAYS_ES[0]).toBe('lun');
    expect(WEEKDAYS_ES[6]).toBe('dom');
    expect(monthLabel({ year: 2026, month: 12 })).toBe('Diciembre 2026');
    expect(monthLabel({ year: 2027, month: 1 })).toBe('Enero 2027');
    expect(longDateLabel('2026-12-15')).toBe('15 de diciembre de 2026');
  });
  it('shiftMonth cruza el año en ambos sentidos', () => {
    expect(shiftMonth({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftMonth({ year: 2026, month: 1 }, -1)).toEqual({ year: 2025, month: 12 });
    expect(yearMonthOf('2026-12-02')).toEqual({ year: 2026, month: 12 });
  });
});

describe('horas HH:mm', () => {
  it('valida y normaliza', () => {
    expect(isValidClock('09:30')).toBe(true);
    expect(isValidClock('9:5')).toBe(true);
    expect(isValidClock('24:00')).toBe(false);
    expect(isValidClock('12:60')).toBe(false);
    expect(isValidClock('abc')).toBe(false);
    expect(normalizeClock('9:5')).toBe('09:05');
    expect(normalizeClock('23:59')).toBe('23:59');
    expect(normalizeClock('x')).toBeNull();
    expect(clockFromParts(7, 0)).toBe('07:00');
  });
  it('addMinutesClamped no sale del día', () => {
    expect(addMinutesClamped('09:30', 60)).toBe('10:30');
    expect(addMinutesClamped('23:30', 60)).toBe('23:59');
    expect(addMinutesClamped('00:10', -60)).toBe('00:00');
  });
});
