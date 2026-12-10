import {
  addDays,
  businessHour,
  daysToDue,
  dueLabel,
  dueTone,
  formatBusinessTime,
  formatHm,
  formatHms,
  isValidYmd,
  secondsSince,
  toBusinessDate,
} from '../lib/time';

describe('toBusinessDate (America/Mexico_City)', () => {
  it('a las 23:30 de la CDMX todavía es el mismo día aunque en UTC ya sea el siguiente', () => {
    // 2026-01-15 23:30 CST (UTC-6) = 2026-01-16 05:30Z
    expect(toBusinessDate(new Date('2026-01-16T05:30:00Z'))).toBe('2026-01-15');
  });
  it('a las 00:10 de la CDMX ya es el día siguiente', () => {
    expect(toBusinessDate(new Date('2026-01-16T06:10:00Z'))).toBe('2026-01-16');
  });
  it('no usa horario de verano (CDMX fijo en UTC-6 desde 2022)', () => {
    expect(toBusinessDate(new Date('2026-07-16T05:30:00Z'))).toBe('2026-07-15');
  });
});

describe('daysToDue', () => {
  const now = new Date('2026-01-16T05:30:00Z'); // 15 de enero, 23:30 CDMX
  it('vence en 2 días', () => expect(daysToDue('2026-01-17', now)).toBe(2));
  it('vence hoy', () => expect(daysToDue('2026-01-15', now)).toBe(0));
  it('vencida hace 1 día', () => expect(daysToDue('2026-01-14', now)).toBe(-1));
  it('sin fecha → null', () => expect(daysToDue(null, now)).toBeNull());
});

describe('dueLabel y dueTone', () => {
  it('etiquetas', () => {
    expect(dueLabel(2)).toBe('vence en 2 d');
    expect(dueLabel(1)).toBe('vence mañana');
    expect(dueLabel(0)).toBe('vence hoy');
    expect(dueLabel(-1)).toBe('vencida hace 1 d');
    expect(dueLabel(null)).toBe('');
  });
  it('semáforo: vencida rojo, ≤3 ámbar, resto ok', () => {
    expect(dueTone(-1)).toBe('overdue');
    expect(dueTone(0)).toBe('soon');
    expect(dueTone(3)).toBe('soon');
    expect(dueTone(4)).toBe('ok');
    expect(dueTone(null)).toBe('none');
  });
});

describe('formato de tiempos', () => {
  it('formatHms', () => {
    expect(formatHms(0)).toBe('0:00:00');
    expect(formatHms(59)).toBe('0:00:59');
    expect(formatHms(3661)).toBe('1:01:01');
    expect(formatHms(-5)).toBe('0:00:00');
  });
  it('formatHm', () => {
    expect(formatHm(0)).toBe('0m');
    expect(formatHm(1799)).toBe('29m');
    expect(formatHm(3600)).toBe('1h 00m');
    expect(formatHm(5400)).toBe('1h 30m');
  });
  it('secondsSince nunca es negativo', () => {
    const now = new Date('2026-01-16T05:30:00Z');
    expect(secondsSince('2026-01-16T05:00:00Z', now)).toBe(1800);
    expect(secondsSince('2026-01-16T06:00:00Z', now)).toBe(0);
    expect(secondsSince(null, now)).toBe(0);
  });
});

describe('calendario', () => {
  it('addDays cruza mes y año', () => {
    expect(addDays('2026-01-30', 3)).toBe('2026-02-02');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
  it('isValidYmd', () => {
    expect(isValidYmd('2026-02-29')).toBe(false);
    expect(isValidYmd('2028-02-29')).toBe(true);
    expect(isValidYmd('15/01/2026')).toBe(false);
  });
  it('businessHour y formatBusinessTime en CDMX', () => {
    const at = new Date('2026-01-16T03:05:00Z'); // 21:05 CDMX
    expect(businessHour(at)).toBe(21);
    expect(formatBusinessTime(at)).toBe('21:05');
  });
});

describe('fecha-hora de negocio (edición de tramos)', () => {
  const { formatBusinessDateTime, parseBusinessDateTime } = jest.requireActual('../lib/time');
  it('formatea en CDMX', () => {
    expect(formatBusinessDateTime(new Date('2026-01-16T05:30:00Z'))).toBe('2026-01-15 23:30');
  });
  it('parsea en CDMX (UTC-6) y hace el viaje de ida y vuelta', () => {
    const d = parseBusinessDateTime('2026-01-15 23:30');
    expect(d?.toISOString()).toBe('2026-01-16T05:30:00.000Z');
    expect(formatBusinessDateTime(d as Date)).toBe('2026-01-15 23:30');
    expect(parseBusinessDateTime('2026-07-01 9:05')?.toISOString()).toBe('2026-07-01T15:05:00.000Z');
  });
  it('rechaza formatos y valores inválidos', () => {
    expect(parseBusinessDateTime('15/01/2026 10:00')).toBeNull();
    expect(parseBusinessDateTime('2026-02-30 10:00')).toBeNull();
    expect(parseBusinessDateTime('2026-01-15 24:00')).toBeNull();
  });
});

describe('etiquetas de fecha del diseño v1 (America/Mexico_City)', () => {
  const { formatBusinessDayLabel, formatShortDate, formatWeekdayDate, nextFriday } = jest.requireActual<typeof import('../lib/time')>('../lib/time');
  // 2026-12-01 23:30 CDMX = 2026-12-02 05:30Z: sigue siendo martes 1 de diciembre en la CDMX.
  const now = new Date('2026-12-02T05:30:00Z');
  it('formatBusinessDayLabel corto y largo', () => {
    expect(formatBusinessDayLabel(now, 'short')).toBe('Martes 1 dic');
    expect(formatBusinessDayLabel(now, 'long')).toBe('Martes 1 de diciembre');
  });
  it('formatShortDate y formatWeekdayDate', () => {
    expect(formatShortDate('2026-12-05')).toBe('5 dic');
    expect(formatWeekdayDate('2026-11-30')).toBe('Lun 30 nov');
    expect(formatShortDate('no-fecha')).toBe('');
  });
  it('nextFriday es estricto: desde el viernes salta al siguiente', () => {
    expect(nextFriday('2026-12-01')).toBe('2026-12-04'); // martes → viernes
    expect(nextFriday('2026-12-04')).toBe('2026-12-11'); // viernes → siguiente viernes
    expect(nextFriday('2026-12-06')).toBe('2026-12-11'); // domingo → viernes
  });
});

describe('formatDayTime (P-020)', () => {
  const { formatDayTime } = jest.requireActual<typeof import('../lib/time')>('../lib/time');
  it('día de la semana, fecha y hora en America/Mexico_City; el año solo si no es el actual', () => {
    const now = new Date('2026-12-09T18:00:00Z');
    expect(formatDayTime(new Date('2026-12-08T14:00:00Z'), now)).toBe('Mar 8 dic 08:00');
    // 2026-01-01T03:30Z todavía es 31 dic 2025 en CDMX.
    expect(formatDayTime(new Date('2026-01-01T03:30:00Z'), now)).toBe('Mié 31 dic 2025 21:30');
  });
});
