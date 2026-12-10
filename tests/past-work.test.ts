/** P-013: validaciones del formulario "Ya la hice" (espejo de register_past_task) y borradores. */
import { defaultStartMoment, EARLIER_START_ERRORS, earlierStartSeconds, longStartQuestion, validateEarlierStart, defaultTimerEnd, TIMER_END_ERRORS, validateTimerEnd, defaultEntry, entryFromIso, entryToIso, entrySeconds, isLongEntry, lastEndMoment, LONG_ENTRY_SECONDS, longEntryQuestion, nextEntry, PAST_WORK_ERRORS, totalSeconds, validatePastWork, validateTaskTimes, withStartDate, type DraftEntry } from '../lib/pastWork';

// 2026-01-20 12:00 CDMX (UTC-6) = 18:00Z
const now = new Date('2026-01-20T18:00:00Z');
const e = (date: string, start: string, end: string, extra: Partial<DraftEntry> = {}): DraftEntry => ({ date, start, end, ...extra });

describe('validatePastWork', () => {
  it('acepta dos tramos pasados sin traslape con término = fin del último', () => {
    const entries = [e('2026-01-12', '09:00', '11:00'), e('2026-01-13', '16:00', '17:30')];
    expect(validatePastWork(entries, lastEndMoment(entries), now)).toBeNull();
    expect(lastEndMoment(entries)).toEqual({ date: '2026-01-13', time: '17:30' });
    expect(totalSeconds(entries)).toBe(2 * 3600 + 5400);
  });
  it('fin ≤ inicio', () => {
    expect(validatePastWork([e('2026-01-12', '11:00', '11:00')], null, now)).toBe(PAST_WORK_ERRORS.order);
    expect(validatePastWork([e('2026-01-12', '11:00', '10:00')], null, now)).toBe(PAST_WORK_ERRORS.order);
  });
  it('tramos traslapados; contiguos sí pasan', () => {
    expect(validatePastWork([e('2026-01-12', '09:00', '11:00'), e('2026-01-12', '10:30', '12:00')], null, now)).toBe(PAST_WORK_ERRORS.overlap);
    expect(validatePastWork([e('2026-01-12', '09:00', '11:00'), e('2026-01-12', '11:00', '12:00')], null, now)).toBeNull();
  });
  it('nada en el futuro (hora de negocio, no UTC)', () => {
    // 2026-01-20 12:30 CDMX es futuro aunque en UTC (18:30Z) "parezca" el mismo día.
    expect(validatePastWork([e('2026-01-20', '11:00', '12:30')], null, now)).toBe(PAST_WORK_ERRORS.future);
    expect(validatePastWork([e('2026-01-20', '11:00', '12:00')], null, now)).toBeNull();
  });
  it('término: no futuro ni anterior al primer inicio; formato inválido', () => {
    const entries = [e('2026-01-12', '09:00', '11:00')];
    expect(validatePastWork(entries, { date: '2026-01-21', time: '09:00' }, now)).toBe(PAST_WORK_ERRORS.completedFuture);
    expect(validatePastWork(entries, { date: '2026-01-11', time: '09:00' }, now)).toBe(PAST_WORK_ERRORS.completedBeforeStart);
    expect(validatePastWork(entries, { date: '2026-01-12', time: '10:00' }, now)).toBeNull();
    expect(validatePastWork(entries, { date: '2026-01-12', time: '99:00' }, now)).toBe(PAST_WORK_ERRORS.completedInvalid);
    expect(validatePastWork([e('2026-01-12', 'x', '11:00')], null, now)).toBe(PAST_WORK_ERRORS.invalid);
    expect(validatePastWork([], null, now)).toBe(PAST_WORK_ERRORS.empty);
  });
});

describe('validateTaskTimes (inicio/término del detalle)', () => {
  it('inicio ≤ término, nada en el futuro, formato', () => {
    const start = { date: '2026-01-12', time: '09:00' };
    expect(validateTaskTimes(start, { date: '2026-01-13', time: '17:30' }, now)).toBeNull();
    expect(validateTaskTimes(start, { date: '2026-01-12', time: '09:00' }, now)).toBeNull();
    expect(validateTaskTimes(start, { date: '2026-01-11', time: '09:00' }, now)).toBe(PAST_WORK_ERRORS.completedBeforeStart);
    expect(validateTaskTimes(start, { date: '2026-01-21', time: '09:00' }, now)).toBe(PAST_WORK_ERRORS.completedFuture);
    expect(validateTaskTimes(start, { date: '2026-01-12', time: '9x' }, now)).toBe(PAST_WORK_ERRORS.completedInvalid);
  });
});

describe('borradores', () => {
  it('entryToIso usa America/Mexico_City y entryFromIso vuelve al mismo borrador', () => {
    const iso = entryToIso(e('2026-01-12', '09:00', '11:00', { note: '  nota ' }));
    expect(iso).toEqual({ started_at: '2026-01-12T15:00:00.000Z', ended_at: '2026-01-12T17:00:00.000Z', note: 'nota' });
    expect(entryFromIso(iso!.started_at, iso!.ended_at, iso!.note)).toEqual({ date: '2026-01-12', start: '09:00', end: '11:00', endDate: undefined, note: 'nota' });
  });
  it('un tramo nocturno conserva la fecha de fin', () => {
    const d = entryFromIso('2026-01-21T05:00:00Z', '2026-01-21T07:00:00Z'); // 23:00 → 01:00 CDMX
    expect(d).toMatchObject({ date: '2026-01-20', start: '23:00', end: '01:00', endDate: '2026-01-21' });
    expect(entryToIso(d)).toMatchObject({ started_at: '2026-01-21T05:00:00.000Z', ended_at: '2026-01-21T07:00:00.000Z' });
  });
  it('defaultEntry: hoy, última hora completa, redondeado a 5 min y nunca en el futuro', () => {
    const d = defaultEntry(new Date('2026-01-20T18:07:00Z')); // 12:07 CDMX
    expect(d).toEqual({ date: '2026-01-20', start: '11:05', end: '12:05', endDate: undefined });
    expect(validatePastWork([d], null, new Date('2026-01-20T18:07:00Z'))).toBeNull();
    // Poco después de medianoche: el tramo cruza el día y sigue siendo válido.
    const d2 = defaultEntry(new Date('2026-01-21T06:20:00Z')); // 00:20 CDMX
    expect(d2).toEqual({ date: '2026-01-20', start: '23:20', end: '00:20', endDate: '2026-01-21' });
    expect(validatePastWork([d2], null, new Date('2026-01-21T06:20:00Z'))).toBeNull();
  });
  it('nextEntry arranca donde terminó el anterior y dura una hora', () => {
    expect(nextEntry(e('2026-01-12', '09:00', '11:00'))).toEqual({ date: '2026-01-12', start: '11:00', end: '12:00' });
    expect(nextEntry(e('2026-01-12', '22:00', '23:30'))).toEqual({ date: '2026-01-12', start: '23:30', end: '23:59' });
  });
});

describe('P-017: "Termina el día" sigue al inicio y los tramos largos avisan', () => {
  it('withStartDate: un tramo "mismo día" sigue sin fecha de fin al cambiar la fecha', () => {
    expect(withStartDate(e('2026-10-02', '11:50', '12:50'), '2026-10-01')).toEqual(e('2026-10-01', '11:50', '12:50'));
  });
  it('withStartDate: un tramo que termina otro día conserva su duración en días (caso reportado: 2→3 oct corregido a 1 oct)', () => {
    // Antes el fin se quedaba en 3 oct y el tramo pasaba de 25 h a 49 h.
    const moved = withStartDate(e('2026-10-02', '11:50', '12:50', { endDate: '2026-10-03' }), '2026-10-01');
    expect(moved).toEqual(e('2026-10-01', '11:50', '12:50', { endDate: '2026-10-02' }));
    expect(entrySeconds(moved)).toBe(25 * 3600);
    // Si el fin quedara antes que el inicio, se recoloca al día siguiente.
    expect(withStartDate(e('2026-10-02', '23:00', '01:00', { endDate: '2026-10-02' }), '2026-10-05').endDate).toBe('2026-10-06');
  });
  it('entrySeconds e isLongEntry: 1 h no es largo; 12 h justas tampoco; 49 h sí', () => {
    expect(entrySeconds(e('2026-10-01', '11:50', '12:50'))).toBe(3600);
    expect(entrySeconds(e('2026-10-01', '12:50', '11:50'))).toBe(0);
    expect(isLongEntry(e('2026-10-01', '08:00', '20:00'))).toBe(false);
    expect(LONG_ENTRY_SECONDS).toBe(12 * 3600);
    expect(isLongEntry(e('2026-10-01', '11:50', '12:50', { endDate: '2026-10-03' }))).toBe(true);
  });
  it('longEntryQuestion: pregunta por el tramo más largo o null', () => {
    expect(longEntryQuestion([e('2026-10-01', '09:00', '11:00'), e('2026-10-05', '09:00', '10:00')])).toBeNull();
    expect(longEntryQuestion([e('2026-10-01', '11:50', '12:50', { endDate: '2026-10-03' }), e('2026-10-05', '12:50', '13:50', { endDate: '2026-10-09' })])).toBe('Un tramo dura 97h 00m. ¿Es correcto?');
  });
});

describe('corregir el fin de un cronómetro olvidado (P-018)', () => {
  // Tramo abierto desde el 19 ene 16:03:27 CDMX (22:03:27Z); "ahora" = 20 ene 12:00 CDMX.
  const start = '2026-01-19T22:03:27Z';
  it('defaultTimerEnd: una hora después del inicio, en múltiplos de 5 min y posterior a él', () => {
    expect(defaultTimerEnd(start, now)).toEqual({ date: '2026-01-19', time: '17:05' });
    expect(validateTimerEnd(start, defaultTimerEnd(start, now), now)).toBeNull();
  });
  it('defaultTimerEnd: nunca en el futuro', () => {
    // Abierto hace 20 min: el fin propuesto se queda en "ahora" redondeado hacia abajo.
    expect(defaultTimerEnd('2026-01-20T17:40:00Z', now)).toEqual({ date: '2026-01-20', time: '12:00' });
  });
  it('validateTimerEnd: posterior al inicio, no en el futuro, formato válido', () => {
    expect(validateTimerEnd(start, { date: '2026-01-19', time: '18:30' }, now)).toBeNull();
    expect(validateTimerEnd(start, { date: '2026-01-20', time: '12:00' }, now)).toBeNull();
    expect(validateTimerEnd(start, { date: '2026-01-19', time: '16:03' }, now)).toBe(TIMER_END_ERRORS.beforeStart);
    expect(validateTimerEnd(start, { date: '2026-01-18', time: '18:00' }, now)).toBe(TIMER_END_ERRORS.beforeStart);
    expect(validateTimerEnd(start, { date: '2026-01-20', time: '12:01' }, now)).toBe(TIMER_END_ERRORS.future);
    expect(validateTimerEnd(start, { date: '2026-01-20', time: '25:00' }, now)).toBe(TIMER_END_ERRORS.invalid);
  });
});

describe('"Empezó antes": inicio de una tarea que ya está en curso (P-019)', () => {
  it('defaultStartMoment: hoy, hora actual redondeada a 5 min hacia abajo (hora de negocio)', () => {
    expect(defaultStartMoment(new Date('2026-01-20T18:07:40Z'))).toEqual({ date: '2026-01-20', time: '12:05' });
    expect(defaultStartMoment(new Date('2026-01-20T18:00:00Z'))).toEqual({ date: '2026-01-20', time: '12:00' });
    // 00:03 CDMX del 21 = 06:03Z: la fecha es la de negocio, no la UTC.
    expect(defaultStartMoment(new Date('2026-01-21T06:03:00Z'))).toEqual({ date: '2026-01-21', time: '00:00' });
  });
  it('validateEarlierStart: pasado y ahora pasan; futuro y formato inválido no', () => {
    expect(validateEarlierStart({ date: '2026-01-20', time: '10:00' }, now)).toBeNull();
    expect(validateEarlierStart({ date: '2026-01-20', time: '12:00' }, now)).toBeNull();
    expect(validateEarlierStart({ date: '2026-01-20', time: '12:05' }, now)).toBe(EARLIER_START_ERRORS.future);
    expect(validateEarlierStart({ date: '2026-01-21', time: '09:00' }, now)).toBe(EARLIER_START_ERRORS.future);
    expect(validateEarlierStart({ date: '2026-01-20', time: '25:00' }, now)).toBe(EARLIER_START_ERRORS.invalid);
  });
  it('earlierStartSeconds: tiempo transcurrido, nunca negativo', () => {
    expect(earlierStartSeconds({ date: '2026-01-20', time: '10:00' }, now)).toBe(2 * 3600);
    expect(earlierStartSeconds({ date: '2026-01-19', time: '22:30' }, now)).toBe(13 * 3600 + 1800);
    expect(earlierStartSeconds({ date: '2026-01-20', time: '13:00' }, now)).toBe(0);
  });
  it('longStartQuestion: pregunta solo si empezó hace más de 12 h', () => {
    expect(longStartQuestion({ date: '2026-01-20', time: '10:00' }, now)).toBeNull();
    expect(longStartQuestion({ date: '2026-01-20', time: '00:00' }, now)).toBeNull(); // 12 h justas
    expect(longStartQuestion({ date: '2026-01-19', time: '22:30' }, now)).toBe('El cronómetro arrancará con 13h 30m. ¿Es correcto?');
  });
});
