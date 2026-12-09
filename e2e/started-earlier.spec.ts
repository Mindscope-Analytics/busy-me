import { expect, test } from '@playwright/test';
import { clockParts } from '../lib/calendar';
import { floorToStep } from '../lib/pastWork';
import { formatBusinessTime, toBusinessDate } from '../lib/time';
import { createDefaultAreas, login, pickDate, pickTime } from './helpers';

/**
 * P-019: una tarea que ya empezó. Nueva tarea › Por hacer › "Empezó antes" con inicio hace 2 h →
 * nace Activa con el cronómetro en ~2:00:xx y un único tramo abierto desde esa hora. En celular
 * (390 px) el interruptor y los pickers caben sin desbordar. Requiere Supabase local (E2E_SUPABASE=1).
 */
test.describe('tarea que ya empezó', () => {
  test.skip(!process.env.E2E_SUPABASE, 'requiere Supabase local (E2E_SUPABASE=1)');
  test.setTimeout(120_000);

  test('"Empezó antes" hace 2 h → Activa con ~2:00:xx; el futuro se rechaza; cabe en 390 px', async ({ page }) => {
    await login(page);
    await createDefaultAreas(page);
    const inSection = (section: string, title: string) => page.getByTestId(section).getByTestId(/^task-/).filter({ hasText: title });
    const start = floorToStep(new Date(Date.now() - 2 * 3_600_000));
    const { hour, minute } = clockParts(formatBusinessTime(start));

    await page.getByTestId('new-task').click();
    await page.getByTestId('title').fill('Tarea en curso e2e');
    await page.getByTestId('area-Trabajo').click();
    await expect(page.getByTestId('earlier-start')).toHaveCount(0);
    await page.getByTestId('started-earlier').click();
    await expect(page.getByTestId('start-now')).toHaveCount(0);
    await expect(page.getByTestId('save-task')).toHaveText('Guardar y activar');
    await expect(page.getByTestId('earlier-elapsed')).toHaveText(/^Lleva \dm$/);
    await pickDate(page, 'earlier-date', toBusinessDate(start));
    await pickTime(page, 'earlier-time', hour, minute);
    await expect(page.getByTestId('earlier-elapsed')).toHaveText(/^Lleva 2h 0\dm$/);
    await expect(page.getByTestId('earlier-long')).toHaveCount(0);
    await page.screenshot({ path: 'e2e-screenshots/nueva-tarea-empezo-antes-escritorio.png' });
    await page.getByTestId('save-task').click();

    // Nace Activa y el reloj ya lleva las 2 h (más los minutos del redondeo a 5 min).
    await expect(page.getByTestId('home')).toBeVisible();
    const active = inSection('section-active', 'Tarea en curso e2e');
    await expect(active).toBeVisible();
    await expect(active.getByTestId('clock')).toHaveText(/^2:0\d:\d\d$/);
    await expect(inSection('section-pending', 'Tarea en curso e2e')).toHaveCount(0);
    await page.screenshot({ path: 'e2e-screenshots/empezo-antes-activa-escritorio.png' });

    // Detalle: un solo tramo, en curso, que inicia a la hora elegida.
    await active.getByTestId('open-task').click();
    await expect(page.getByTestId('task-status')).toHaveText('Estado: activa');
    await expect(page.getByTestId('time-entry')).toHaveCount(1);
    await expect(page.getByTestId('time-entry')).toContainText('En curso');
    await expect(page.getByTestId('time-entry')).toContainText(`Inicio ${toBusinessDate(start)} ${formatBusinessTime(start)}`);
    await page.getByTestId('back').click();

    // Pausar la deja en Pendientes con ese tiempo, como cualquier otra.
    await inSection('section-active', 'Tarea en curso e2e').getByTestId('pause').click();
    await expect(inSection('section-pending', 'Tarea en curso e2e')).toBeVisible();

    // Celular (390 px): el bloque cabe en el ancho de la hoja y un inicio en el futuro no se guarda.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByTestId('new-task').click();
    await page.getByTestId('title').fill('Tarea futura e2e');
    await page.getByTestId('started-earlier').click();
    await page.getByTestId('started-earlier').scrollIntoViewIfNeeded();
    const block = await page.getByTestId('earlier-start').boundingBox();
    expect(block).not.toBeNull();
    expect(block!.x).toBeGreaterThanOrEqual(0);
    expect(block!.x + block!.width).toBeLessThanOrEqual(390);
    for (const id of ['earlier-date', 'earlier-time']) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box!.x + box!.width, `${id} se sale de 390 px`).toBeLessThanOrEqual(390);
    }
    await page.getByTestId('earlier-start').scrollIntoViewIfNeeded();
    await page.screenshot({ path: 'e2e-screenshots/nueva-tarea-empezo-antes-movil.png' });
    // 23:55 de hoy está en el futuro salvo en los últimos 5 minutos del día: entonces no se prueba.
    if (formatBusinessTime(new Date()) < '23:55') {
      await pickTime(page, 'earlier-time', 23, 55);
      await expect(page.getByTestId('earlier-elapsed')).toHaveText('El inicio no puede estar en el futuro');
      await page.getByTestId('save-task').click();
      await expect(page.getByTestId('form-error')).toHaveText('El inicio no puede estar en el futuro.');
      await expect(page.getByTestId('new-task-form')).toBeVisible();
    }
  });
});
