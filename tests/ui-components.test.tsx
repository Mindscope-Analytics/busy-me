/**
 * P-011: componentes del sistema (Button, Switch, DueBadge, SegmentedControl, Select) con roles
 * y etiquetas accesibles, estados y callbacks.
 */
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { Button, DueBadge, IconButton, SegmentedControl, Select, Switch } from '../components/ui';
import { Plus } from 'lucide-react-native';
import { colors } from '../theme/tokens';

describe('Button', () => {
  it('es un botón accesible con su etiqueta y dispara onPress', () => {
    const onPress = jest.fn();
    render(<Button label="Activar" onPress={onPress} variant="tint" testID="btn" />);
    const btn = screen.getByRole('button', { name: 'Activar' });
    fireEvent.press(btn);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
  it('deshabilitado no dispara y lo anuncia', () => {
    const onPress = jest.fn();
    render(<Button label="Guardar" onPress={onPress} disabled />);
    const btn = screen.getByRole('button', { name: 'Guardar' });
    fireEvent.press(btn);
    expect(onPress).not.toHaveBeenCalled();
    expect(btn).toBeDisabled();
  });
  it('área táctil ≥ 44 px en todos los tamaños (alto visual + hitSlop)', () => {
    for (const size of ['sm', 'md', 'lg'] as const) {
      render(<Button label={`b-${size}`} onPress={() => undefined} size={size} testID={`b-${size}`} />);
      const btn = screen.getByTestId(`b-${size}`);
      const style = Object.assign({}, ...[btn.props.style].flat(Infinity).filter(Boolean)) as { height: number };
      const slop = (btn.props.hitSlop ?? { top: 0, bottom: 0 }) as { top: number; bottom: number };
      expect(style.height + slop.top + slop.bottom).toBeGreaterThanOrEqual(44);
    }
  });
  it('primario = cerulean con texto blanco; secundario = superficie con borde', () => {
    render(
      <>
        <Button label="P" onPress={() => undefined} variant="primary" testID="p" />
        <Button label="S" onPress={() => undefined} variant="secondary" testID="s" />
      </>
    );
    const flat = (id: string) => Object.assign({}, ...[screen.getByTestId(id).props.style].flat(Infinity).filter(Boolean)) as Record<string, string>;
    expect(flat('p').backgroundColor).toBe(colors.cerulean);
    expect(flat('s').backgroundColor).toBe(colors.surface);
    expect(flat('s').borderColor).toBe(colors.border);
  });
});

describe('IconButton', () => {
  it('expone la etiqueta obligatoria como nombre accesible', () => {
    const onPress = jest.fn();
    render(<IconButton icon={Plus} label="Nueva tarea" onPress={onPress} />);
    fireEvent.press(screen.getByRole('button', { name: 'Nueva tarea' }));
    expect(onPress).toHaveBeenCalled();
  });
});

describe('Switch', () => {
  it('tiene role switch, estado checked y alterna el valor', () => {
    const onChange = jest.fn();
    const { rerender } = render(<Switch value={false} onValueChange={onChange} label="Iniciar al guardar" testID="sw" />);
    const sw = screen.getByRole('switch', { name: 'Iniciar al guardar' });
    expect(sw).not.toBeChecked();
    fireEvent.press(sw);
    expect(onChange).toHaveBeenCalledWith(true);
    rerender(<Switch value onValueChange={onChange} label="Iniciar al guardar" testID="sw" />);
    expect(screen.getByRole('switch', { name: 'Iniciar al guardar' })).toBeChecked();
  });
  it('deshabilitado no cambia', () => {
    const onChange = jest.fn();
    render(<Switch value={false} onValueChange={onChange} label="x" disabled />);
    fireEvent.press(screen.getByRole('switch'));
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('DueBadge', () => {
  it('vencida: badge rojo con texto capitalizado', () => {
    render(<DueBadge days={-1} />);
    expect(screen.getByText('Vencida hace 1 d')).toBeTruthy();
    const badge = screen.getByTestId('due');
    expect(Object.assign({}, ...[badge.props.style].flat(Infinity).filter(Boolean)).backgroundColor).toBe(colors.overdueBg);
  });
  it('pronto (≤ 3 d): badge ámbar', () => {
    render(<DueBadge days={1} />);
    expect(screen.getByText('Vence mañana')).toBeTruthy();
    expect(Object.assign({}, ...[screen.getByTestId('due').props.style].flat(Infinity).filter(Boolean)).backgroundColor).toBe(colors.soonBg);
  });
  it('normal: texto gris sin fondo; sin fecha: nada', () => {
    render(<DueBadge days={4} />);
    expect(screen.getByText('vence en 4 d')).toBeTruthy();
    const { toJSON } = render(<DueBadge days={null} />);
    expect(toJSON()).toBeNull();
  });
  it('sobre navy usa texto ámbar en vez de badge', () => {
    render(<DueBadge days={3} onDark />);
    expect(Object.assign({}, ...[screen.getByTestId('due').props.style].flat(Infinity).filter(Boolean)).color).toBe(colors.soonOnNavy);
  });
});

describe('SegmentedControl', () => {
  const options = [
    { value: 1, label: 'Alta', color: colors.overdue },
    { value: 2, label: 'Media' },
    { value: 3, label: 'Baja' },
  ];
  it('radiogroup con la opción activa marcada y cambio al tocar', () => {
    const onChange = jest.fn();
    render(<SegmentedControl options={options} value={2} onChange={onChange} label="Prioridad" testID="prio" />);
    const group = screen.getByLabelText('Prioridad');
    expect(group.props.accessibilityRole).toBe('radiogroup');
    const radios = within(group).getAllByRole('radio');
    expect(radios).toHaveLength(3);
    expect(screen.getByRole('radio', { name: 'Media' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Alta' })).not.toBeChecked();
    fireEvent.press(screen.getByTestId('prio-1'));
    expect(onChange).toHaveBeenCalledWith(1);
  });
  it('la opción seleccionada puede llevar su propio color de texto', () => {
    render(<SegmentedControl options={options} value={1} onChange={() => undefined} label="Prioridad" />);
    const alta = screen.getByText('Alta');
    expect(Object.assign({}, ...[alta.props.style].flat(Infinity).filter(Boolean)).color).toBe(colors.overdue);
  });
});

describe('Select', () => {
  const options = [
    { id: 'r1', name: 'Solicitante 1' },
    { id: 'r2', name: 'Solicitante 2' },
  ];
  it('muestra el valor, abre la lista y elige una opción', () => {
    const onChange = jest.fn();
    render(<Select label="Solicitante" value={null} options={options} onChange={onChange} noneLabel="Nadie" testID="requester" />);
    const trigger = screen.getByTestId('requester');
    expect(trigger).not.toBeExpanded();
    expect(within(trigger).getByText('Nadie')).toBeTruthy();
    fireEvent.press(trigger);
    fireEvent.press(screen.getByTestId('requester-option-r2'));
    expect(onChange).toHaveBeenCalledWith('r2');
  });
  it('"+ Nuevo" dentro de la lista crea y selecciona', async () => {
    const onChange = jest.fn();
    const onCreate = jest.fn(async (name: string) => (name === 'Nuevo' ? 'r3' : null));
    render(<Select label="Solicitante" value={null} options={options} onChange={onChange} onCreate={onCreate} testID="requester" />);
    fireEvent.press(screen.getByTestId('requester'));
    fireEvent.press(screen.getByTestId('requester-new'));
    fireEvent.changeText(screen.getByTestId('requester-new-name'), 'Nuevo');
    fireEvent.press(screen.getByTestId('requester-new-save'));
    await screen.findByTestId('requester'); // espera al microtask de onCreate
    expect(onCreate).toHaveBeenCalledWith('Nuevo');
    expect(onChange).toHaveBeenCalledWith('r3');
  });
});
