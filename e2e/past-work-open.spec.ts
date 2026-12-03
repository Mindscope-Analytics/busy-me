import { expect, test } from '@playwright/test';
import { addDays, toBusinessDate } from '../lib/time';
import { createDefaultAreas, login, pickDate, pickTime } from './helpers';

/**
 * P-017: trabajo pasado que sigue abierto, búsqueda sin filtro de fecha y "Termina otro día".
 * (a) dos tramos de 1 h de hace 60 días con "Guardar y dejar abierta" → Pendientes con 2h y
 * Activar funciona; (c) la búsqueda en Completadas encuentra tareas fuera de los 30 días y
 * abiertas; (d) "Termina otro día" explícito (23:00 → 01:00 = 2 h) con aviso al pasar de 12 h;
 * Reabrir desde Completadas conserva los tramos. Requiere Supabase local (E2E_SUPABASE=1).
 */
test.describe('trabajo pasado que sigue abierto', () => {
  test.skip(!process.env.E2E_SUPABASE, 'requiere Supabase local (E2E_SUPABASE=1)');
  test.setTimeout(120_000);

  test('"Guardar y dejar abierta" → Pendientes 2h → Activar; búsqueda; Reabrir conserva tramos', async ({ page }) => {
    await login(page);
    await createDefaultAreas(page);
    const today = toBusinessDate(new Date());
    const day1 = addDays(today, -60);
    const day2 = addDays(today, -53);
    const inSection = (section: string, title: string) => page.getByTestId(section).getByTestId(/^task-/).filter({ hasText: title });

    // (a) Ya la hice + Sigue abierta: dos tramos de 1 h, sin fecha de término.
    await page.getByTestId('new-task').click();
    await page.getByTestId('mode-done').click();
    await page.getByTestId('title').fill('Caso de soporte e2e');
    await page.getByTestId('area-Trabajo').click();
    await pickDate(page, 'entry-0-date', day1);
    await pickTime(page, 'entry-0-start', 11, 50);
    await pickTime(page, 'entry-0-end', 12, 50);
    await expect(page.getByTestId('entry-0-end-date')).toHaveCount(0);
    await expect(page.getByTestId('entry-0-duration')).toHaveText('1h 00m');
    await page.getByTestId('add-entry').click();
    await pickDate(page, 'entry-1-date', day2);
    await expect(page.getByTestId('entry-1-duration')).toHaveText('1h 00m');
    await expect(page.getByTestId('past-total')).toHaveText('Total 2h 00m');
    await page.getByTestId('leave-open').click();
    await expect(page.getByTestId('completed-date')).toHaveCount(0);
    await expect(page.getByTestId('save-task')).toHaveText('Guardar y dejar abierta');
    await page.screenshot({ path: 'e2e-screenshots/ya-la-hice-sigue-abierta-escritorio.png' });
    await page.getByTestId('save-task').click();

    // Queda en Pendientes con 2h acumuladas y se puede Activar.
    await expect(page.getByTestId('home')).toBeVisible();
    const pending = inSection('section-pending', 'Caso de soporte e2e');
    await expect(pending).toBeVisible();
    await pending.getByTestId('open-task').click();
    await expect(page.getByTestId('task-detail')).toBeVisible();
    await expect(page.getByTestId('totals')).toContainText('Reloj 2h 00m');
    await expect(page.getByTestId('task-status')).toHaveText('Estado: pendiente');
    await expect(page.getByTestId('time-entry')).toHaveCount(2);
    await page.getByTestId('back').click();
    await inSection('section-pending', 'Caso de soporte e2e').getByTestId('activate').click();
    const active = inSection('section-active', 'Caso de soporte e2e');
    await expect(active).toBeVisible();
    await expect(active.getByTestId('clock')).toHaveText(/^2:00:\d\d$/);
    await active.getByTestId('pause').click();
    await expect(inSection('section-pending', 'Caso de soporte e2e')).toBeVisible();

    // (d) "Termina otro día" explícito: ayer 23:00 → hoy 01:00 = 2 h; guardada en Completadas.
    const yesterday = addDays(today, -1);
    await page.getByTestId('new-task').click();
    await page.getByTestId('mode-done').click();
    await page.getByTestId('title').fill('Tarea nocturna e2e');
    await page.getByTestId('area-Personal').click();
    await pickDate(page, 'entry-0-date', yesterday);
    await pickTime(page, 'entry-0-start', 23, 0);
    await pickTime(page, 'entry-0-end', 1, 0);
    await expect(page.getByTestId('entry-0-duration')).toHaveText('Revisa las horas');
    await page.getByTestId('entry-0-next-day').click();
    await expect(page.getByTestId('entry-0-end-date')).toContainText(/\d/);
    await expect(page.getByTestId('entry-0-duration')).toHaveText('2h 00m');
    await expect(page.getByTestId('entry-0-long')).toHaveCount(0);
    // Más de 12 h: aviso y confirmación al guardar (cancelar no guarda).
    await pickTime(page, 'entry-0-start', 8, 0);
    await expect(page.getByTestId('entry-0-duration')).toHaveText('17h 00m');
    await expect(page.getByTestId('entry-0-long')).toBeVisible();
    await page.screenshot({ path: 'e2e-screenshots/tramo-largo-aviso-escritorio.png' });
    const dialogs: string[] = [];
    page.once('dialog', (d) => {
      dialogs.push(d.message());
      void d.dismiss();
    });
    await page.getByTestId('save-task').click();
    await expect.poll(() => dialogs.length).toBe(1);
    expect(dialogs[0]).toContain('Un tramo dura 17h 00m. ¿Es correcto?');
    await expect(page.getByTestId('new-task-form')).toBeVisible();
    await pickTime(page, 'entry-0-start', 23, 0);
    await expect(page.getByTestId('entry-0-long')).toHaveCount(0);
    await expect(page.getByTestId('save-task')).toHaveText('Guardar en Completadas');
    await page.getByTestId('save-task').click();
    await expect(page.getByTestId('home')).toBeVisible();

    // Completadas dice el rango; la nocturna está (hoy); una de hace 60 días no, salvo buscando.
    await page.getByTestId('new-task').click();
    await page.getByTestId('mode-done').click();
    await page.getByTestId('title').fill('Tarea antigua e2e');
    await page.getByTestId('area-Personal').click();
    await pickDate(page, 'entry-0-date', day1);
    await pickTime(page, 'entry-0-start', 9, 0);
    await pickTime(page, 'entry-0-end', 10, 0);
    await page.getByTestId('save-task').click();
    await expect(page.getByTestId('home')).toBeVisible();
    await page.getByRole('tab', { name: 'Completadas' }).click();
    const done = page.getByTestId('done-screen');
    await expect(page.getByTestId('range-label')).toHaveText(/^Mostrando: últimos 30 días · /);
    await expect(done.getByTestId(/^task-/).filter({ hasText: 'Tarea nocturna e2e' })).toBeVisible();
    await expect(done.getByTestId(/^task-/).filter({ hasText: 'Tarea antigua e2e' })).toHaveCount(0);
    await expect(done.getByTestId(/^task-/).filter({ hasText: 'Caso de soporte e2e' })).toHaveCount(0);

    // (c) Búsqueda: fuera del periodo y abierta.
    await page.getByTestId('search').fill('e2e');
    await expect(page.getByTestId('range-label')).toHaveText('Buscando en todas las fechas · 3 resultados');
    await expect(done.getByTestId(/^task-/).filter({ hasText: 'Tarea antigua e2e' })).toBeVisible();
    const openCard = done.getByTestId(/^task-/).filter({ hasText: 'Caso de soporte e2e' });
    await expect(openCard).toBeVisible();
    await expect(openCard).toContainText('abierta');
    await expect(openCard.getByTestId('reopen')).toHaveCount(0);
    await page.screenshot({ path: 'e2e-screenshots/completadas-busqueda-escritorio.png' });
    await page.getByTestId('search').fill('antigua');
    await expect(page.getByTestId('range-label')).toHaveText('Buscando en todas las fechas · 1 resultado');

    // Reabrir desde Completadas → Pendientes, conservando el tramo.
    await done.getByTestId(/^task-/).filter({ hasText: 'Tarea antigua e2e' }).getByTestId('reopen').click();
    await page.getByRole('tab', { name: 'Ahora' }).click();
    const reopened = inSection('section-pending', 'Tarea antigua e2e');
    await expect(reopened).toBeVisible();
    await reopened.getByTestId('open-task').click();
    await expect(page.getByTestId('time-entry')).toHaveCount(1);
    await expect(page.getByTestId('totals')).toContainText('Reloj 1h 00m');
  });
});
