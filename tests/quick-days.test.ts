/** P-019: "Agregar días": duración por día → tramos marcados "duración" a las 09:00, nunca en el futuro. */
import { durationToMinutes, minutesToDuration, notElapsedMessage, QUICK_DAY_ERRORS, quickDayEntries, quickDayEntry, quickDaysTotalSeconds, quickEntryClock, setDayMinutes, toggleDay, validateQuickDays } from '../lib/quickDays';

// 2026-01-20 12:00 CDMX (UTC-6) = 18:00Z
const now = new Date('2026-01-20T18:00:00Z');

describe('selección de días', () => {
  it('toggleDay marca, desmarca y ordena; el día nuevo toma la duración por defecto', () => {
    let days = toggleDay([], '2026-01-15', 90);
    days = toggleDay(days, '2026-01-12', 60);
    expect(days).toEqual([
      { day: '2026-01-12', minutes: 60 },
      { day: '2026-01-15', minutes: 90 },
    ]);
    expect(toggleDay(days, '2026-01-12', 60)).toEqual([{ day: '2026-01-15', minutes: 90 }]);
    expect(setDayMinutes(days, '2026-01-15', 30)[1]).toEqual({ day: '2026-01-15', minutes: 30 });
    expect(quickDaysTotalSeconds(days)).toBe(150 * 60);
  });
  it('la duración va y viene del selector HH:mm', () => {
    expect(durationToMinutes('01:30')).toBe(90);
    expect(durationToMinutes('0:05')).toBe(5);
    expect(durationToMinutes('25:00')).toBeNull();
    expect(minutesToDuration(90)).toBe('01:30');
    expect(minutesToDuration(900)).toBe('15:00');
  });
});

describe('quickDayEntry', () => {
  it('un día pasado: 09:00 → 09:00 + duración, hora de negocio, marcado duration_only', () => {
    const e = quickDayEntry({ day: '2026-01-12', minutes: 90 }, now)!;
    expect(e).toEqual({ started_at: '2026-01-12T15:00:00.000Z', ended_at: '2026-01-12T16:30:00.000Z', note: null, duration_only: true });
    expect(quickEntryClock(e)).toEqual({ date: '2026-01-12', start: '09:00', end: '10:30' });
  });
  it('el máximo de 15 h termina a medianoche, sin cruzar de día de negocio en el inicio', () => {
    const e = quickDayEntry({ day: '2026-01-12', minutes: 900 }, now)!;
    expect(quickEntryClock(e)).toMatchObject({ date: '2026-01-12', start: '09:00' });
    expect(new Date(e.ended_at).getTime() - new Date(e.started_at).getTime()).toBe(900 * 60_000);
  });
  it('hoy: si 09:00 + duración ya pasó se queda en las 09:00; si no, termina ahora', () => {
    expect(quickEntryClock(quickDayEntry({ day: '2026-01-20', minutes: 120 }, now)!)).toEqual({ date: '2026-01-20', start: '09:00', end: '11:00' });
    // 09:00 + 4 h = 13:00 > 12:00 → 08:00–12:00.
    const e = quickDayEntry({ day: '2026-01-20', minutes: 240 }, now)!;
    expect(quickEntryClock(e)).toEqual({ date: '2026-01-20', start: '08:00', end: '12:00' });
    expect(new Date(e.ended_at).getTime()).toBeLessThanOrEqual(now.getTime());
  });
  it('hoy: si no han pasado tantas horas del día, no hay tramo', () => {
    expect(quickDayEntry({ day: '2026-01-20', minutes: 13 * 60 }, now)).toBeNull();
  });
});

describe('validateQuickDays', () => {
  it('acepta días pasados y hoy cuando caben; quickDayEntries los convierte todos', () => {
    const days = [
      { day: '2026-01-12', minutes: 90 },
      { day: '2026-01-20', minutes: 240 },
    ];
    expect(validateQuickDays(days, now)).toBeNull();
    expect(quickDayEntries(days, now)).toHaveLength(2);
  });
  it('vacío, futuro, duración fuera de rango y horas que hoy aún no pasan', () => {
    expect(validateQuickDays([], now)).toBe(QUICK_DAY_ERRORS.empty);
    expect(validateQuickDays([{ day: '2026-01-21', minutes: 60 }], now)).toBe(QUICK_DAY_ERRORS.future);
    expect(validateQuickDays([{ day: '2026-01-12', minutes: 0 }], now)).toBe(QUICK_DAY_ERRORS.range);
    expect(validateQuickDays([{ day: '2026-01-12', minutes: 901 }], now)).toBe(QUICK_DAY_ERRORS.range);
    expect(validateQuickDays([{ day: '2026-01-20', minutes: 13 * 60 }], now)).toBe(notElapsedMessage(12 * 3600));
  });
});
