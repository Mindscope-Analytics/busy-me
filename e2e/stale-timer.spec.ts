import { expect, test, type Page } from '@playwright/test';
import { createDefaultAreas, login, pickTime, restClient, sessionToken } from './helpers';

/**
 * P-018: (a) la columna Tiempo de Pendientes no se parte: "175h 00m" en una línea a 1280, 1440 y
 * 1920 px; (b) cronómetro olvidado con el reloj del navegador simulado: tras 10 h con el tramo
 * abierto la tarjeta activa avisa y "Corregir fin" abre la hoja (pickers dentro de la hoja) y
 * guardar pausa la tarea. Datos ficticios. Requiere Supabase local (E2E_SUPABASE=1).
 */
const LONG_TITLE = 'Tarea con mucho tiempo e2e';
const ACTIVE_TITLE = 'Tarea olvidada e2e';

/** Siembra una pendiente con 175 h (7 tramos de 25 h, cada 2 días) y una tarea activa recién iniciada. */
async function seed(page: Page) {
  const api = restClient(await sessionToken(page));
  const areas = await api.select<{ id: string; name: string }>('areas', 'select=id,name');
  const area = areas.find((a) => a.name === 'Trabajo')!.id;
  const hour = 3_600_000;
  const base = Date.now() - 60 * 24 * hour;
  const entries = Array.from({ length: 7 }, (_, i) => ({
    started_at: new Date(base + i * 48 * hour).toISOString(),
    ended_at: new Date(base + i * 48 * hour + 25 * hour).toISOString(),
    note: null,
  }));
  await api.rpc('register_past_task', { p_title: LONG_TITLE, p_area_id: area, p_entries: entries, p_leave_open: true });
  const [active] = await api.insert<{ id: string }>('tasks', [{ title: ACTIVE_TITLE, area_id: area }]);
  await api.rpc('start_task', { p_task_id: active.id });
  await api.rpc('activate_task', { p_task_id: active.id });
  return { api, activeId: active.id };
}

test.describe('cronómetro olvidado y columna Tiempo', () => {
  test.skip(!process.env.E2E_SUPABASE, 'requiere Supabase local (E2E_SUPABASE=1)');
  test.setTimeout(120_000);

  test('"175h 00m" en una línea a 1280/1440/1920; aviso tras 10 h y "Corregir fin"', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    // Reloj del navegador bajo control: corre normal hasta que se adelanta.
    await page.clock.install();
    await login(page);
    await createDefaultAreas(page);
    const { api, activeId } = await seed(page);
    await page.reload();
    const inSection = (section: string, title: string) => page.getByTestId(section).getByTestId(/^task-/).filter({ hasText: title });

    // (a) Columna Tiempo: una sola línea y sin desbordar, en los tres anchos de escritorio.
    const row = inSection('section-pending', LONG_TITLE);
    await expect(row).toBeVisible();
    for (const width of [1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      const clock = row.getByTestId('clock');
      await expect(clock).toHaveText('175h 00m');
      const m = await clock.evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return { lines: range.getClientRects().length, textWidth: range.getBoundingClientRect().width, boxWidth: el.getBoundingClientRect().width, height: el.getBoundingClientRect().height };
      });
      expect(m.lines, `líneas a ${width}px`).toBe(1);
      expect(m.height, `alto a ${width}px`).toBeLessThanOrEqual(20); // lineHeight 18
      expect(m.textWidth, `texto dentro de la columna a ${width}px`).toBeLessThanOrEqual(m.boxWidth);
      await page.screenshot({ path: `e2e-screenshots/pendientes-tiempo-una-linea-${width}.png` });
    }

    // (b) Recién activada no hay aviso; 10 h después (reloj simulado) la tarjeta lo muestra.
    await page.setViewportSize({ width: 1440, height: 900 });
    const active = inSection('section-active', ACTIVE_TITLE);
    await expect(active).toBeVisible();
    await expect(active.getByTestId('stale-timer')).toHaveCount(0);
    await page.clock.fastForward('10:00:30');
    await expect(active.getByTestId('stale-timer-text')).toHaveText('Lleva 10 h corriendo — ¿lo dejaste prendido?');
    await expect(active.getByTestId('clock')).toHaveText(/^10:0\d:\d\d$/);
    await page.screenshot({ path: 'e2e-screenshots/cronometro-olvidado-escritorio.png' });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(active.getByTestId('stale-timer-text')).toBeVisible();
    await page.screenshot({ path: 'e2e-screenshots/cronometro-olvidado-celular.png' });
    await page.setViewportSize({ width: 1440, height: 900 });

    // "Corregir fin": hoja con el fin propuesto (inicio + 1 h) y pickers que abren sobre la hoja.
    await active.getByTestId('fix-timer').click();
    await expect(page.getByTestId('fix-timer-sheet')).toBeVisible();
    await expect(page.getByTestId('fix-timer-duration')).toHaveText(/^El tramo queda en (1h 0\dm|5\dm)$/);
    await pickTime(page, 'fix-timer-time', 23, 55);
    await expect(page.getByTestId('fix-timer-sheet')).toBeVisible();
    await expect(page.getByTestId('fix-timer-time')).toContainText('23:55');
    await page.screenshot({ path: 'e2e-screenshots/cronometro-olvidado-corregir-fin.png' });
    // 23:55 del día de inicio puede quedar antes del inicio o después de "ahora": se vuelve a una hora válida escribiéndola.
    const start = (await api.select<{ started_at: string }>('time_entries', `select=started_at&task_id=eq.${activeId}&ended_at=is.null`))[0].started_at;
    const plus30 = new Date(new Date(start).getTime() + 30 * 60_000);
    const hm = new Intl.DateTimeFormat('es-MX', { timeZone: 'America/Mexico_City', hour: '2-digit', minute: '2-digit', hour12: false }).format(plus30).replace(/^24/, '00');
    const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit' }).format(plus30);
    await page.getByTestId('fix-timer-date').click();
    await page.getByTestId(`fix-timer-date-calendar-day-${ymd}`).click();
    await page.getByTestId('fix-timer-time').click();
    await page.getByTestId('fix-timer-time-exact').fill(hm);
    await page.getByTestId('fix-timer-time-done').click();
    await expect(page.getByTestId('fix-timer-duration')).toHaveText(/^El tramo queda en (29|30)m$/);
    await page.getByTestId('fix-timer-save').click();

    // Guardar pausa por RPC: la tarea pasa a Pendientes y el tramo queda cerrado en la base.
    await expect(page.getByTestId('fix-timer-sheet')).toHaveCount(0);
    await expect(inSection('section-pending', ACTIVE_TITLE)).toBeVisible();
    await expect(inSection('section-active', ACTIVE_TITLE)).toHaveCount(0);
    const entries = await api.select<{ ended_at: string | null }>('time_entries', `select=ended_at&task_id=eq.${activeId}`);
    expect(entries).toHaveLength(1);
    expect(entries[0].ended_at).not.toBeNull();
  });
});
