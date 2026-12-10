import { expect, test, type Page } from '@playwright/test';
import { addDays, formatWeekdayDate, toBusinessDate } from '../lib/time';
import { createDefaultAreas, login, pickDate, pickTime } from './helpers';

/**
 * P-020: editar tiempos sin confusión. Desde Completadas, "Editar" abre un modo edición con un
 * solo editor de tiempo (los tramos) y una barra fija con Guardar y Cancelar; al guardar, la
 * tarjeta muestra el tiempo nuevo sin recargar. Cancelar descarta, salir con cambios pide
 * confirmación, y una tarea que corrió a la vez que otra muestra ambos números con su explicación.
 * Datos ficticios. Requiere Supabase local (E2E_SUPABASE=1).
 */
test.describe('editar tiempos', () => {
  test.skip(!process.env.E2E_SUPABASE, 'requiere Supabase local (E2E_SUPABASE=1)');
  test.setTimeout(180_000);

  /** "Ya la hice": una tarea completada con un tramo en el día dado. */
  async function registerPast(page: Page, title: string, day: string, from: [number, number], to: [number, number]) {
    await page.getByTestId('new-task').click();
    await page.getByTestId('mode-done').click();
    await page.getByTestId('title').fill(title);
    await page.getByTestId('area-Trabajo').click();
    await pickDate(page, 'entry-0-date', day);
    await pickTime(page, 'entry-0-start', ...from);
    await pickTime(page, 'entry-0-end', ...to);
    await page.getByTestId('save-task').click();
    await expect(page.getByTestId('home')).toBeVisible();
  }

  test('Completadas → Editar → 08:00–16:00 → Guardar; cancelar, salir con cambios y traslape', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page);
    await createDefaultAreas(page);
    const yesterday = addDays(toBusinessDate(new Date()), -1);
    const done = page.getByTestId('done-screen');
    const card = (title: string) => done.getByTestId(/^task-/).filter({ hasText: title });

    await registerPast(page, 'Tarea a corregir e2e', yesterday, [9, 0], [10, 40]);
    await page.getByRole('tab', { name: 'Completadas' }).click();
    await expect(card('Tarea a corregir e2e').getByTestId('period-hours')).toHaveText('1h 40m');
    // "Editar" junto a "Reabrir" en la tarjeta.
    await expect(card('Tarea a corregir e2e').getByTestId('reopen')).toBeVisible();
    await page.screenshot({ path: 'e2e-screenshots/completadas-editar-escritorio.png' });
    // Celular (390 px): Editar, Reabrir y Borrar caben en la tarjeta.
    await page.setViewportSize({ width: 390, height: 844 });
    for (const id of ['edit', 'reopen', 'delete']) {
      const box = await card('Tarea a corregir e2e').getByTestId(id).boundingBox();
      expect(box!.x, `${id} se sale por la izquierda`).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width, `${id} se sale de 390 px`).toBeLessThanOrEqual(390);
    }
    await page.screenshot({ path: 'e2e-screenshots/completadas-editar-movil.png' });
    await page.setViewportSize({ width: 1440, height: 900 });

    // ── Editar: un solo tramo → editor compacto; Guardar deshabilitado hasta que algo cambie ──
    await card('Tarea a corregir e2e').getByTestId('edit').click();
    await expect(page.getByTestId('task-edit')).toBeVisible();
    await expect(page.getByTestId('edit-entries')).toHaveCount(0);
    await expect(page.getByTestId('started-date')).toHaveCount(0);
    await expect(page.getByTestId('edit-save')).toBeDisabled();
    await expect(page.getByTestId('unsaved')).toHaveCount(0);
    await pickTime(page, 'edit-entry-0-start', 8, 0);
    await pickTime(page, 'edit-entry-0-end', 16, 0);
    await expect(page.getByTestId('edit-total')).toHaveText('8h 00m');
    await expect(page.getByTestId('derived-times')).toContainText(`Inicio ${formatWeekdayDate(yesterday)} 08:00 · Término ${formatWeekdayDate(yesterday)} 16:00`);
    await expect(page.getByTestId('unsaved')).toHaveText('Cambios sin guardar');
    await expect(page.getByTestId('edit-save')).toBeEnabled();
    // La barra con Guardar queda a la vista sin desplazarse.
    const bar = await page.getByTestId('edit-save').boundingBox();
    expect(bar!.y + bar!.height).toBeLessThanOrEqual(900);
    await page.screenshot({ path: 'e2e-screenshots/editar-tarea-escritorio.png' });

    // ── Guardar: vuelve a Completadas con "Guardado" y la tarjeta ya dice 8h 00m, sin recargar ──
    await page.getByTestId('edit-save').click();
    await expect(page.getByTestId('toast')).toHaveText('Guardado');
    await expect(done).toBeVisible();
    await expect(card('Tarea a corregir e2e').getByTestId('period-hours')).toHaveText('8h 00m');
    await expect(page.getByTestId('report-total')).toHaveText('8h 00m');

    // ── Cancelar descarta (con confirmación) ──
    await card('Tarea a corregir e2e').getByTestId('edit').click();
    await page.getByTestId('detail-title').fill('Título descartado e2e');
    await pickTime(page, 'edit-entry-0-end', 12, 0);
    page.once('dialog', (d) => {
      expect(d.message()).toContain('Cambios sin guardar');
      void d.accept();
    });
    await page.getByTestId('edit-cancel').click();
    await expect(done).toBeVisible();
    await expect(card('Título descartado e2e')).toHaveCount(0);
    await expect(card('Tarea a corregir e2e').getByTestId('period-hours')).toHaveText('8h 00m');

    // ── Salir con cambios pide confirmación: "No" conserva la edición ──
    await card('Tarea a corregir e2e').getByTestId('edit').click();
    await page.getByTestId('detail-title').fill('Cambio pendiente e2e');
    page.once('dialog', (d) => {
      expect(d.message()).toContain('Si sales ahora se pierden los cambios.');
      void d.dismiss();
    });
    await page.getByTestId('back').click();
    await expect(page.getByTestId('task-edit')).toBeVisible();
    await expect(page.getByTestId('detail-title')).toHaveValue('Cambio pendiente e2e');
    // Error junto al campo: fin antes del inicio no se guarda.
    await pickTime(page, 'edit-entry-0-end', 7, 0);
    await page.getByTestId('edit-save').click();
    await expect(page.getByTestId('edit-entry-0-error')).toHaveText('El fin debe ser posterior al inicio.');
    await expect(page.getByTestId('task-edit')).toBeVisible();
    // Celular (390 px): el formulario cabe y la barra sigue a la vista.
    await page.setViewportSize({ width: 390, height: 844 });
    for (const id of ['edit-entry-0-start', 'edit-entry-0-end', 'edit-cancel', 'edit-save']) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box!.x, `${id} se sale por la izquierda`).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width, `${id} se sale de 390 px`).toBeLessThanOrEqual(390);
    }
    const mobileBar = await page.getByTestId('edit-save').boundingBox();
    expect(mobileBar!.y + mobileBar!.height).toBeLessThanOrEqual(844);
    await expect(page.getByTestId('toast')).toHaveCount(0);
    await page.screenshot({ path: 'e2e-screenshots/editar-tarea-movil.png' });
    await page.setViewportSize({ width: 1440, height: 900 });
    page.once('dialog', (d) => void d.accept());
    await page.getByTestId('edit-cancel').click();
    await expect(done).toBeVisible();

    // ── Traslape: otra tarea corrió ayer de 15:00 a 16:00, a la vez que la primera ──
    await page.getByRole('tab', { name: 'Ahora' }).click();
    await registerPast(page, 'Tarea en paralelo e2e', yesterday, [15, 0], [16, 0]);
    await page.getByRole('tab', { name: 'Completadas' }).click();
    await expect(card('Tarea a corregir e2e').getByTestId('period-hours')).toHaveText('7h 30m');
    await expect(card('Tarea en paralelo e2e').getByTestId('period-hours')).toHaveText('30m');
    await card('Tarea a corregir e2e').getByTestId('open-task').click();
    await expect(page.getByTestId('task-detail')).toBeVisible();
    await expect(page.getByTestId('worked')).toHaveText('8h 00m');
    await expect(page.getByTestId('report-time')).toContainText('Cuenta en el reporte 7h 30m');
    await expect(page.getByText(/Reloj|Asignado/)).toHaveCount(0);
    await page.getByTestId('report-help').click();
    await expect(page.getByTestId('report-help-text')).toContainText('Cuando dos tareas corren a la vez, el tiempo se reparte entre ellas.');
    await expect(page.getByTestId('entry-report')).toHaveText('En el reporte cuenta 7h 30m');
    const overlap = page.getByTestId('overlaps').getByRole('link');
    await expect(overlap).toHaveCount(1);
    await expect(overlap).toContainText('Tarea en paralelo e2e');
    await expect(overlap).toContainText('1h 00m');
    await expect(page.getByTestId('toast')).toHaveCount(0);
    await page.screenshot({ path: 'e2e-screenshots/detalle-traslape-escritorio.png' });
    // El enlace lleva a la otra tarea.
    await overlap.click();
    await expect(page.getByTestId('task-title').last()).toHaveText('Tarea en paralelo e2e');
    await expect(page.getByTestId('report-time').last()).toContainText('Cuenta en el reporte 30m');
    await page.getByTestId('back').last().click();
    await page.getByTestId('back').last().click();
    await expect(done).toBeVisible();

    // ── Ajustes: "Contar completo" deja de repartir, también en lo ya registrado ──
    await page.getByRole('tab', { name: 'Ajustes' }).click();
    await expect(page.getByTestId('overlap-mode-help')).toContainText('el tiempo se reparte entre ellas');
    await page.getByTestId('overlap-mode-full').click();
    await expect(page.getByTestId('overlap-mode-help')).toContainText('Cada tarea cuenta su tiempo completo');
    await page.getByTestId('overlap-mode').scrollIntoViewIfNeeded();
    await page.screenshot({ path: 'e2e-screenshots/ajustes-traslape-escritorio.png' });
    await page.getByRole('tab', { name: 'Completadas' }).click();
    await expect(card('Tarea a corregir e2e').getByTestId('period-hours')).toHaveText('8h 00m');
    await expect(card('Tarea en paralelo e2e').getByTestId('period-hours')).toHaveText('1h 00m');
    await expect(page.getByTestId('report-total')).toHaveText('9h 00m');
    await card('Tarea a corregir e2e').getByTestId('open-task').click();
    await expect(page.getByTestId('worked')).toHaveText('8h 00m');
    await expect(page.getByTestId('report-time')).toHaveCount(0);
  });
});
