import { expect, test, type Page } from '@playwright/test';
import { createDefaultAreas, login } from './helpers';

/**
 * P-016 contra Supabase LOCAL (E2E_SUPABASE=1, como board.spec.ts): tres tareas con distinta
 * prioridad quedan ordenadas Alta → Media → Baja en Pendientes (con bandera solo en la Alta), y
 * una tarea con tipo de trabajo lo muestra en Pendientes y en Activas, en escritorio (1440) y
 * celular (390). Capturas en e2e-screenshots/ (datos ficticios).
 */
const OUT = 'e2e-screenshots';
const MOBILE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };

test.describe('prioridad y tipo de trabajo', () => {
  test.skip(!process.env.E2E_SUPABASE, 'requiere Supabase local (E2E_SUPABASE=1)');
  test.setTimeout(120_000);

  test('orden por prioridad, bandera de Alta y tipo visible en Pendientes y Activas', async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await login(page);
    await createDefaultAreas(page);

    // Tres tareas en Pendientes ("Iniciar al guardar"), creadas en orden inverso a la prioridad.
    await newTask(page, 'Tarea prioridad baja', 'Personal', 3);
    await newTask(page, 'Tarea prioridad media', 'Personal', 2);
    await newTask(page, 'Tarea prioridad alta', 'Personal', 1);

    const pending = page.getByTestId('section-pending');
    // En celular el Pressable del título incluye la línea de metadatos: se compara solo la primera línea.
    const titles = async () => (await pending.getByTestId(/^task-/).locator('[data-testid="open-task"]').allInnerTexts()).map((t) => t.split('\n')[0]);
    await expect(pending.getByTestId(/^task-/)).toHaveCount(3);
    await expect.poll(titles).toEqual(['Tarea prioridad alta', 'Tarea prioridad media', 'Tarea prioridad baja']);
    const high = pending.getByTestId(/^task-/).filter({ hasText: 'Tarea prioridad alta' });
    await expect(high.getByTestId('priority-high')).toBeVisible();
    await expect(pending.getByTestId('priority-high')).toHaveCount(1);

    // Tarea con tipo de trabajo (Trabajo desglosa por tipo): columna "Tipo" en la tabla.
    await page.getByTestId('new-task').click();
    await page.getByTestId('title').fill('Tarea con tipo de trabajo');
    await page.getByTestId('area-Trabajo').click();
    await page.getByTestId('work-type').click();
    await page.getByTestId('work-type-new').click();
    await page.getByTestId('work-type-new-name').fill('Tipo A');
    await page.getByTestId('work-type-new-save').click();
    await expect(page.getByTestId('work-type')).toContainText('Tipo A');
    await page.getByTestId('priority-1').click();
    await page.getByTestId('start-now').click();
    await page.getByTestId('save-task').click();
    const typed = pending.getByTestId(/^task-/).filter({ hasText: 'Tarea con tipo de trabajo' });
    await expect(typed).toBeVisible();
    await expect(pending.getByText('Tipo', { exact: true })).toBeVisible();
    await expect(typed.getByTestId('row-work-type')).toHaveText('Tipo A');
    // Dos Altas: la nueva (más reciente) va después de la anterior; luego Media y Baja.
    await expect.poll(titles).toEqual(['Tarea prioridad alta', 'Tarea con tipo de trabajo', 'Tarea prioridad media', 'Tarea prioridad baja']);
    await shot(page, 'prioridad-pendientes-escritorio');

    // Activar → la tarjeta de Activas muestra "Trabajo · Tipo A" junto al área.
    await typed.getByTestId('activate').click();
    const active = page.getByTestId('section-active').getByTestId(/^task-/).filter({ hasText: 'Tarea con tipo de trabajo' });
    await expect(active).toBeVisible();
    await expect(active.getByTestId('meta')).toHaveText('Trabajo · Tipo A');
    await expect(active.getByTestId('priority-high')).toBeVisible();
    await shot(page, 'prioridad-activas-escritorio');

    // Celular (390 px): mismo orden, tipo en la línea de metadatos y en la tarjeta activa.
    await page.setViewportSize(MOBILE);
    await page.goto('/');
    await expect(page.getByTestId('home')).toBeVisible();
    await expect(pending.getByTestId(/^task-/)).toHaveCount(3);
    await expect.poll(titles).toEqual(['Tarea prioridad alta', 'Tarea prioridad media', 'Tarea prioridad baja']);
    await expect(pending.getByTestId('priority-high')).toHaveCount(1);
    await expect(active.getByTestId('meta')).toHaveText('Trabajo · Tipo A');
    await shot(page, 'prioridad-movil');

    // Pausar → vuelve a Pendientes con el tipo en los metadatos ("Trabajo · Tipo A"); va primera (Alta, más antigua que la otra Alta no: creada después → segunda).
    await active.getByTestId('pause').click();
    await expect(typed).toBeVisible();
    await expect(typed.getByTestId('meta')).toContainText('Trabajo · Tipo A');
    await expect.poll(titles).toEqual(['Tarea prioridad alta', 'Tarea con tipo de trabajo', 'Tarea prioridad media', 'Tarea prioridad baja']);
    await shot(page, 'prioridad-pendientes-movil');
  });
});

/** Nueva tarea por la hoja: título, área, prioridad (chips) e "Iniciar al guardar" para que caiga en Pendientes. */
async function newTask(page: Page, title: string, area: string, priority: 1 | 2 | 3) {
  await page.getByTestId('new-task').click();
  await expect(page.getByTestId('new-task-form')).toBeVisible();
  await page.getByTestId('title').fill(title);
  await page.getByTestId(`area-${area}`).click();
  await page.getByTestId(`priority-${priority}`).click();
  await page.getByTestId('start-now').click();
  await page.getByTestId('save-task').click();
  await expect(page.getByTestId('new-task-form')).toHaveCount(0);
  await expect(page.getByTestId('section-pending').getByTestId(/^task-/).filter({ hasText: title })).toBeVisible();
}

async function shot(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: false });
}
