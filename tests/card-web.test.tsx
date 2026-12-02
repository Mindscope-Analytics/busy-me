/**
 * @jest-environment node
 *
 * P-012 (regresión web): en react-native-web un objeto de estilo inline se emite como atributo
 * `style` y pisa las clases atómicas del consumidor. Card no debe emitir su padding inline para
 * que un `style` con paddingVertical/paddingHorizontal gane (tarjeta activa compacta, TaskCard,
 * PendingList). Se renderiza con react-native-web + react-dom/server en entorno node (sin DOM) para
 * que la hoja de estilos quede como texto inspeccionable.
 */
jest.mock('react-native', () => jest.requireActual('react-native-web'));

import { renderToString } from 'react-dom/server';
import { StyleSheet } from 'react-native';
import { Card } from '../components/ui/primitives';

const styles = StyleSheet.create({ row: { flexDirection: 'row', paddingVertical: 12, paddingHorizontal: 14 } });

/** Declaraciones de la regla `.className{...}` en la hoja de react-native-web. */
function cssFor(className: string): string {
  const sheet = (StyleSheet as unknown as { getSheet: () => { textContent: string } }).getSheet().textContent;
  const start = sheet.indexOf(`.${className}{`);
  if (start < 0) return '';
  const open = start + className.length + 2;
  return sheet.slice(open, sheet.indexOf('}', open));
}

describe('Card en web', () => {
  it('no emite padding inline y deja ganar los paddings del consumidor', () => {
    const html = renderToString(
      <Card padding={0} style={styles.row} testID="card">
        {null}
      </Card>,
    );
    const inline = /style="([^"]*)"/.exec(html)?.[1] ?? '';
    expect(inline).not.toMatch(/padding/);
    const classes = (/class="([^"]+)"/.exec(html)?.[1] ?? '').split(' ');
    const css = classes.map(cssFor);
    // La hoja de react-native-web ordena los shorthands antes que los longhands: la clase de
    // padding:0 va antes y padding-top/left 12/14 del consumidor prevalecen.
    const idx = (re: RegExp) => css.findIndex((c) => re.test(c));
    expect(css.join(' ')).toMatch(/background-color:rgba\(255,255,255,1\.00\)/);
    expect(idx(/^padding:0px;$/)).toBeGreaterThanOrEqual(0);
    expect(idx(/padding-top:12px/)).toBeGreaterThan(idx(/^padding:0px;$/));
    expect(idx(/padding-left:14px/)).toBeGreaterThan(idx(/^padding:0px;$/));
  });
});
