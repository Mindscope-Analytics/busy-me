import { expect, test, type Page } from '@playwright/test';
import { addDays, toBusinessDate } from '../lib/time';
import { createDefaultAreas, login, pickDate, pickTime } from './helpers';

/**
 * P-019: "Agregar días". En "Ya la hice" se marcan varios días con una duración por día (sin
 * horas) y la tarea queda con ese tiempo; esos tramos no se reparten con un tramo real que
 * coincida con su hora convencional (09:00). En el detalle se ven como "Duración · sin horas" y se
 * pueden agregar más días. Datos ficticios. Requiere Supabase local (E2E_SUPABASE=1).
 */
test.describe('agregar días', () => {
  test.skip(!process.env.E2E_SUPABASE, 'requiere Supabase local (E2E_SUPABASE=1)');
  test.setTimeout(150_000);

  /** Marca un día en la hoja; si cae en el mes anterior, navega y regresa. */
  async function pickDay(page: Page, ymd: string, today: string) {
    const other = ymd.slice(0, 7) !== today.slice(0, 7);
    if (other) await page.getByTestId('quick-days-calendar-prev').click();
    await page.getByTestId(`quick-days-calendar-day-${ymd}`).click();
    if (other) await page.getByTestId('quick-days-calendar-next').click();
  }

  test('"Ya la hice" con 2 días → 3h 30m sin reparto → el detalle agrega otro día', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page);
    await createDefaultAreas(page);
    const today = toBusinessDate(new Date());
    const d1 = addDays(today, -2);
    const d2 = addDays(today, -1);
    const d3 = addDays(today, -3);

    // Tarea con dos días: anteayer 2 h y ayer 1 h 30 m; sin tramos con horas.
    await page.getByTestId('new-task').click();
    await page.getByTestId('mode-done').click();
    await page.getByTestId('title').fill('Tarea por días e2e');
    await page.getByTestId('area-Trabajo').click();
    await page.getByTestId('add-days').click();
    await expect(page.getByTestId('quick-days-save')).toBeDisabled();
    await pickDay(page, d1, today);
    await pickDay(page, d2, today);
    await expect(page.getByTestId('quick-days-total')).toHaveText('Total 2h 00m');
    await pickTime(page, 'quick-days-default', 2, 0);
    await expect(page.getByTestId('quick-days-total')).toHaveText('Total 4h 00m');
    await pickTime(page, `quick-day-${d2}-duration`, 1, 30);
    await expect(page.getByTestId('quick-days-save')).toHaveText('Agregar 2 días · 3h 30m');
    await page.screenshot({ path: 'e2e-screenshots/agregar-dias-escritorio.png' });
    await page.getByTestId('quick-days-save').click();
    await expect(page.getByTestId('quick-days-list').getByTestId(/^quick-chip-\d{4}-\d\d-\d\d$/)).toHaveCount(2);
    await page.getByTestId('entry-0-remove').click();
    await expect(page.getByTestId('past-total')).toHaveText('Total 3h 30m');
    await expect(page.getByTestId('completed-time')).toHaveText('10:30');
    await page.screenshot({ path: 'e2e-screenshots/ya-la-hice-dias-escritorio.png' });
    await page.getByTestId('save-task').click();
    await expect(page.getByTestId('home')).toBeVisible();

    // Otra tarea con un tramo real ayer 09:00–10:00: coincide con la hora convencional de los días.
    await page.getByTestId('new-task').click();
    await page.getByTestId('mode-done').click();
    await page.getByTestId('title').fill('Tarea con horas e2e');
    await page.getByTestId('area-Trabajo').click();
    await pickDate(page, 'entry-0-date', d2);
    await pickTime(page, 'entry-0-start', 9, 0);
    await pickTime(page, 'entry-0-end', 10, 0);
    await page.getByTestId('save-task').click();
    await expect(page.getByTestId('home')).toBeVisible();

    // Completadas: cada una conserva su tiempo completo (nada se repartió entre las dos).
    await page.getByRole('tab', { name: 'Completadas' }).click();
    const done = page.getByTestId('done-screen');
    const card = (title: string) => done.getByTestId(/^task-/).filter({ hasText: title });
    await expect(card('Tarea por días e2e').getByTestId('period-hours')).toHaveText('3h 30m');
    await expect(card('Tarea con horas e2e').getByTestId('period-hours')).toHaveText('1h 00m');

    // Detalle: dos tramos "duración", sin editor de horas; se agrega un tercer día de 45 min.
    await card('Tarea por días e2e').getByTestId('open-task').click();
    await expect(page.getByTestId('task-detail')).toBeVisible();
    await expect(page.getByTestId('time-entry')).toHaveCount(2);
    await expect(page.getByTestId('entry-duration-only')).toHaveText(['Duración 1h 30m', 'Duración 2h 00m']);
    await expect(page.getByTestId('time-entry').first()).toContainText('sin horas');
    await expect(page.getByTestId('entry-save')).toHaveCount(0);
    // P-020: los días se agregan en modo edición y se guardan con Guardar.
    await page.getByTestId('edit-task').click();
    await page.getByTestId('add-days').click();
    await pickDay(page, d3, today);
    await pickTime(page, `quick-day-${d3}-duration`, 0, 45);
    await page.getByTestId('quick-days-save').click();
    await expect(page.getByTestId('unsaved')).toBeVisible();
    await page.getByTestId('edit-save').click();
    await expect(page.getByTestId('time-entry')).toHaveCount(3);
    await expect(page.getByTestId('entry-duration-only')).toHaveText(['Duración 1h 30m', 'Duración 2h 00m', 'Duración 45m']);
    await page.screenshot({ path: 'e2e-screenshots/detalle-dias-escritorio.png' });

    // Celular (390 px): la hoja cabe.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByTestId('edit-task').click();
    await page.getByTestId('add-days').click();
    await pickDay(page, d2, today);
    for (const id of ['quick-days-calendar', `quick-day-${d2}`, 'quick-days-save']) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box!.x, `${id} se sale por la izquierda`).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width, `${id} se sale de 390 px`).toBeLessThanOrEqual(390);
    }
    await page.screenshot({ path: 'e2e-screenshots/agregar-dias-movil.png' });
  });
});
