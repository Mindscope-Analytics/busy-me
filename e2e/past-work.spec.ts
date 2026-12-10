import { expect, test } from '@playwright/test';
import { addDays, formatShortDate, formatWeekdayDate, toBusinessDate } from '../lib/time';
import { createDefaultAreas, login, pickDate, pickTime } from './helpers';

/**
 * P-013: registrar una tarea que ya se hizo ("Ya la hice") con dos tramos → aparece en Completadas
 * con el tiempo sumado y en su fecha; el detalle permite corregir inicio/término; borrar pide
 * confirmación. Requiere Supabase local (E2E_SUPABASE=1), como e2e/board.spec.ts.
 */
test.describe('trabajo pasado', () => {
  test.skip(!process.env.E2E_SUPABASE, 'requiere Supabase local (E2E_SUPABASE=1)');
  test.setTimeout(90_000);

  test('"Ya la hice" con 2 tramos → Completadas (3h 30m, ayer) → borrar con confirmación', async ({ page }) => {
    await login(page);
    await createDefaultAreas(page);
    const yesterday = addDays(toBusinessDate(new Date()), -1);

    await page.getByTestId('new-task').click();
    await expect(page.getByTestId('new-task-form')).toBeVisible();
    await page.getByTestId('mode-done').click();
    await expect(page.getByTestId('save-task')).toHaveText('Guardar en Completadas');
    await expect(page.getByTestId('start-now')).toHaveCount(0);
    await page.getByTestId('title').fill('Tarea pasada e2e');
    await page.getByTestId('area-Personal').click();

    // Tramo 1: ayer 09:00–11:00. Tramo 2: ayer 14:00–15:30 (el segundo hereda la fecha del primero).
    await pickDate(page, 'entry-0-date', yesterday);
    await pickTime(page, 'entry-0-start', 9, 0);
    await pickTime(page, 'entry-0-end', 11, 0);
    await page.getByTestId('add-entry').click();
    await expect(page.getByTestId('entry-1')).toBeVisible();
    await pickTime(page, 'entry-1-start', 14, 0);
    await pickTime(page, 'entry-1-end', 15, 30);
    await expect(page.getByTestId('past-total')).toHaveText('Total 3h 30m');
    // La fecha de término sigue al fin del último tramo.
    await expect(page.getByTestId('completed-time')).toHaveText('15:30');
    await page.getByTestId('save-task').click();

    // No aparece en "Ahora"; sí en Completadas, con el reloj sumado y la fecha de ayer.
    await expect(page.getByTestId('home')).toBeVisible();
    await expect(page.getByTestId(/^task-/).filter({ hasText: 'Tarea pasada e2e' })).toHaveCount(0);
    await page.getByRole('tab', { name: 'Completadas' }).click();
    const card = page.getByTestId('done-screen').getByTestId(/^task-/).filter({ hasText: 'Tarea pasada e2e' });
    await expect(card).toBeVisible();
    // Completadas es un reporte (P-017): la tarjeta muestra las horas del periodo (ambos tramos ayer).
    await expect(card.getByTestId('period-hours')).toHaveText('3h 30m');
    await expect(card).toContainText(`completada el ${formatShortDate(yesterday)}`);

    // Detalle: dos tramos cerrados; inicio y término se leen y salen de los tramos (P-020: ya no
    // hay un segundo editor de fechas ni campos de texto AAAA-MM-DD).
    await card.getByTestId('open-task').click();
    await expect(page.getByTestId('task-detail')).toBeVisible();
    await expect(page.getByTestId('time-entry')).toHaveCount(2);
    await expect(page.getByTestId('task-status')).toContainText(`Inicio ${formatWeekdayDate(yesterday)} 09:00 · Término ${formatWeekdayDate(yesterday)} 15:30`);
    await expect(page.getByTestId('task-times')).toHaveCount(0);
    await expect(page.getByPlaceholder(/AAAA-MM-DD/)).toHaveCount(0);
    // Corregir el fin del último tramo a las 16:00: el término de la tarea lo sigue.
    await page.getByTestId('edit-task').click();
    await expect(page.getByTestId('edit-entries')).toBeVisible();
    await expect(page.getByTestId('started-date')).toHaveCount(0);
    await pickTime(page, 'edit-entry-1-end', 16, 0);
    await expect(page.getByTestId('derived-times')).toContainText(`Término ${formatWeekdayDate(yesterday)} 16:00`);
    await page.getByTestId('edit-save').click();
    await expect(page.getByTestId('task-status')).toContainText(`Término ${formatWeekdayDate(yesterday)} 16:00`);
    await page.getByTestId('back').click();

    // Borrar: cancelar conserva; aceptar borra (el mensaje incluye el tiempo registrado).
    await page.getByRole('tab', { name: 'Completadas' }).click();
    await expect(card).toBeVisible();
    const messages: string[] = [];
    page.once('dialog', (d) => {
      messages.push(d.message());
      void d.dismiss();
    });
    await card.getByTestId('delete').click();
    await expect.poll(() => messages.length).toBe(1);
    // 3h 30m registradas + los 30 min del tramo corregido en el detalle (15:30 → 16:00).
    expect(messages[0]).toContain('(4h 00m)');
    expect(messages[0]).toContain('No se puede deshacer.');
    await expect(card).toBeVisible();
    page.once('dialog', (d) => void d.accept());
    await card.getByTestId('delete').click();
    await expect(card).toHaveCount(0);
  });
});
