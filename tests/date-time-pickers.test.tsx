/**
 * P-013: DatePicker (calendario mensual, lunes primero, español, hoy y selección) y TimePicker
 * (horas, minutos de 5 en 5 y valor exacto). Misma implementación JS en web y Android.
 */
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { TimeRangeFields } from '../components/TimeRangeFields';
import { DatePicker, TimePicker } from '../components/ui';
import { colors } from '../theme/tokens';

const flat = (node: { props: { style?: unknown } }) => Object.assign({}, ...[node.props.style].flat(Infinity).filter(Boolean)) as Record<string, unknown>;

describe('DatePicker', () => {
  const today = '2026-12-02';
  it('abre el calendario del mes de la fecha, con lunes primero y nombres en español', () => {
    const onChange = jest.fn();
    render(<DatePicker label="Vence" value="2026-12-15" onChange={onChange} today={today} testID="due" />);
    const trigger = screen.getByTestId('due');
    expect(trigger).toHaveTextContent('Mar 15 dic');
    expect(screen.queryByTestId('due-calendar')).toBeNull();
    fireEvent.press(trigger);
    const cal = screen.getByTestId('due-calendar');
    expect(screen.getByTestId('due-calendar-month')).toHaveTextContent('Diciembre 2026');
    const texts = within(cal).getAllByText(/^(lun|mar|mié|jue|vie|sáb|dom)$/).map((t) => t.props.children);
    expect(texts).toEqual(['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom']);
    // 1 de diciembre de 2026 es martes: existe el día 1 y no hay "30 de noviembre" en la rejilla.
    expect(screen.getByTestId('due-calendar-day-2026-12-01')).toBeTruthy();
    expect(screen.queryByTestId('due-calendar-day-2026-11-30')).toBeNull();
    expect(screen.getByRole('button', { name: '15 de diciembre de 2026' })).toBeTruthy();
  });
  it('hoy lleva borde cerulean; la seleccionada va en cerulean con texto blanco', () => {
    render(<DatePicker label="Vence" value="2026-12-15" onChange={jest.fn()} today={today} testID="due" />);
    fireEvent.press(screen.getByTestId('due'));
    expect(flat(screen.getByTestId('due-calendar-day-2026-12-02')).borderColor).toBe(colors.cerulean);
    const selected = screen.getByTestId('due-calendar-day-2026-12-15');
    expect(flat(selected).backgroundColor).toBe(colors.cerulean);
    expect(selected.props.accessibilityState).toMatchObject({ selected: true });
    expect(flat(screen.getByTestId('due-calendar-day-2026-12-20')).backgroundColor).toBeUndefined();
  });
  it('elegir un día llama a onChange y cierra; la navegación cambia el mes', () => {
    const onChange = jest.fn();
    render(<DatePicker label="Vence" value={null} onChange={onChange} today={today} testID="due" />);
    fireEvent.press(screen.getByTestId('due'));
    fireEvent.press(screen.getByTestId('due-calendar-next'));
    expect(screen.getByTestId('due-calendar-month')).toHaveTextContent('Enero 2027');
    fireEvent.press(screen.getByTestId('due-calendar-prev'));
    fireEvent.press(screen.getByTestId('due-calendar-prev'));
    expect(screen.getByTestId('due-calendar-month')).toHaveTextContent('Noviembre 2026');
    fireEvent.press(screen.getByTestId('due-calendar-day-2026-11-30'));
    expect(onChange).toHaveBeenCalledWith('2026-11-30');
    expect(screen.queryByTestId('due-calendar')).toBeNull();
  });
  it('max deshabilita los días futuros y "Sin fecha" limpia', () => {
    const onChange = jest.fn();
    render(<DatePicker label="Fecha" value="2026-12-01" onChange={onChange} today={today} max={today} clearable testID="d" />);
    fireEvent.press(screen.getByTestId('d'));
    const tomorrow = screen.getByTestId('d-calendar-day-2026-12-03');
    expect(tomorrow).toBeDisabled();
    fireEvent.press(tomorrow);
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.press(screen.getByTestId('d-clear'));
    expect(onChange).toHaveBeenCalledWith(null);
  });
});

describe('TimePicker', () => {
  it('horas y minutos en pasos de 5; "Listo" confirma HH:mm', () => {
    const onChange = jest.fn();
    render(<TimePicker label="Inicio" value="08:00" onChange={onChange} testID="t" />);
    fireEvent.press(screen.getByTestId('t'));
    expect(screen.getByTestId('t-hour-23')).toBeTruthy();
    expect(screen.getByTestId('t-minute-55')).toBeTruthy();
    expect(screen.queryByTestId('t-minute-7')).toBeNull();
    fireEvent.press(screen.getByTestId('t-hour-9'));
    fireEvent.press(screen.getByTestId('t-minute-30'));
    expect(screen.getByTestId('t-exact').props.value).toBe('09:30');
    fireEvent.press(screen.getByTestId('t-done'));
    expect(onChange).toHaveBeenCalledWith('09:30');
    expect(screen.queryByTestId('t-exact')).toBeNull();
  });
  it('acepta un valor exacto escrito y rechaza uno inválido', () => {
    const onChange = jest.fn();
    render(<TimePicker label="Fin" value="08:00" onChange={onChange} testID="t" />);
    fireEvent.press(screen.getByTestId('t'));
    fireEvent.changeText(screen.getByTestId('t-exact'), '25:00');
    fireEvent.press(screen.getByTestId('t-done'));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/hora válida/);
    fireEvent.changeText(screen.getByTestId('t-exact'), '7:5');
    fireEvent.press(screen.getByTestId('t-done'));
    expect(onChange).toHaveBeenCalledWith('07:05');
  });
});

describe('TimeRangeFields', () => {
  it('"Termina otro día" añade la fecha de fin (día siguiente) y "Mismo día" la quita', () => {
    const onChange = jest.fn();
    const value = { date: '2026-12-01', start: '23:00', end: '01:00' };
    render(<TimeRangeFields value={value} onChange={onChange} maxDate="2026-12-02" testID="r" />);
    expect(screen.queryByTestId('r-end-date')).toBeNull();
    fireEvent.press(screen.getByTestId('r-next-day'));
    expect(onChange).toHaveBeenCalledWith({ ...value, endDate: '2026-12-02' });
    screen.rerender(<TimeRangeFields value={{ ...value, endDate: '2026-12-02' }} onChange={onChange} maxDate="2026-12-02" testID="r" />);
    expect(screen.getByTestId('r-end-date')).toHaveTextContent('Mié 2 dic');
    fireEvent.press(screen.getByTestId('r-same-day'));
    expect(onChange).toHaveBeenLastCalledWith({ ...value, endDate: undefined });
  });
  it('P-017: al cambiar la fecha de inicio, el fin la sigue (mismo día sin fecha de fin; otro día conserva los días)', () => {
    const onChange = jest.fn();
    const sameDay = { date: '2026-10-02', start: '11:50', end: '12:50' };
    render(<TimeRangeFields value={sameDay} onChange={onChange} maxDate="2026-12-03" testID="r" />);
    expect(screen.queryByTestId('r-end-date')).toBeNull();
    fireEvent.press(screen.getByTestId('r-date'));
    fireEvent.press(screen.getByTestId('r-date-calendar-day-2026-10-01'));
    expect(onChange).toHaveBeenLastCalledWith({ ...sameDay, date: '2026-10-01' });

    // Caso reportado: 2 oct con "Termina otro día" (3 oct); corregir la fecha a 1 oct dejaba 49 h.
    const nextDay = { ...sameDay, endDate: '2026-10-03' };
    screen.rerender(<TimeRangeFields value={nextDay} onChange={onChange} maxDate="2026-12-03" testID="r" />);
    fireEvent.press(screen.getByTestId('r-date'));
    fireEvent.press(screen.getByTestId('r-date-calendar-day-2026-10-01'));
    expect(onChange).toHaveBeenLastCalledWith({ ...nextDay, date: '2026-10-01', endDate: '2026-10-02' });
  });
  it('P-017: un tramo de más de 12 h muestra el aviso junto a la duración', () => {
    const long = { date: '2026-10-01', start: '11:50', end: '12:50', endDate: '2026-10-03' };
    render(<TimeRangeFields value={long} onChange={jest.fn()} maxDate="2026-12-03" seconds={49 * 3600} testID="r" />);
    expect(screen.getByTestId('r-duration')).toHaveTextContent('49h 00m');
    expect(screen.getByTestId('r-long')).toHaveTextContent('Más de 12 h seguidas: revisa la fecha de fin.');
    screen.rerender(<TimeRangeFields value={{ ...long, endDate: undefined }} onChange={jest.fn()} maxDate="2026-12-03" seconds={3600} testID="r" />);
    expect(screen.queryByTestId('r-long')).toBeNull();
  });
});
