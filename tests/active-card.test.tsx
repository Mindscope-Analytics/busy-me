/**
 * P-012: la variante compacta de ActiveCard (segunda activa en celular) es una tarjeta con
 * superficie: fondo blanco, borde 1 px, radio 14, padding 12/14, fila con [área · solicitante /
 * título], cronómetro mono 16 px en teal oscuro e IconButton Pausar de 40 px, gap 12.
 */
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { ActiveCard } from '../components/now/ActiveCard';
import { colors, radius, type } from '../theme/tokens';
import { boardFixture, fixtureAreas, fixtureRequesters } from './supabase-app-mock';

const now = new Date('2026-12-02T15:00:00Z');
const task = boardFixture(now).find((t) => t.id === 'act-2')!;
const area = fixtureAreas[1];

function renderCompact() {
  const onPause = jest.fn();
  render(<ActiveCard task={task} now={now} area={area} requester={fixtureRequesters[0]} variant="compact" onPause={onPause} onComplete={() => undefined} onOpen={() => undefined} />);
  return { onPause, card: screen.getByTestId('task-act-2') };
}

const flat = (style: unknown) => StyleSheet.flatten(style as Parameters<typeof StyleSheet.flatten>[0]) as Record<string, unknown>;

describe('ActiveCard compacta', () => {
  it('renderiza dentro de Card con superficie, borde, radio 14 y padding 12/14 (tokens)', () => {
    const { card } = renderCompact();
    const style = flat(card.props.style);
    expect(style).toMatchObject({
      backgroundColor: colors.surface,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: radius.lg,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 12,
      paddingHorizontal: 14,
    });
  });

  it('cronómetro mono 16 px en teal oscuro y botón Pausar de 40 px; sin Finalizar', () => {
    const { card, onPause } = renderCompact();
    expect(within(card).getByText('Área B · Solicitante 1')).toBeTruthy();
    expect(within(card).getByText('Tarea activa 2')).toBeTruthy();
    const clock = within(card).getByTestId('clock');
    expect(clock).toHaveTextContent(/^0:18:00$/);
    expect(flat(clock.props.style)).toMatchObject({ fontFamily: type.monoMd.fontFamily, fontSize: 16, color: colors.tealDeep });
    const pause = within(card).getByRole('button', { name: 'Pausar' });
    expect(flat(pause.props.style)).toMatchObject({ width: 40, height: 40 });
    fireEvent.press(pause);
    expect(onPause).toHaveBeenCalledTimes(1);
    expect(within(card).queryByTestId('complete')).toBeNull();
  });
});
