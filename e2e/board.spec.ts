import { expect, test } from '@playwright/test';
import { createDefaultAreas, login } from './helpers';

/**
 * Flujo del tablero contra Supabase LOCAL (supabase start) y un export web construido con
 * EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321. El código OTP se lee del buzón local
 * (Mailpit, http://127.0.0.1:54324). Se omite si no está E2E_SUPABASE=1 (en CI el export usa
 * placeholders y no hay base).
 *
 *   E2E_SUPABASE=1 pnpm export:web && E2E_SUPABASE=1 pnpm e2e:web
 */
test.describe('tablero', () => {
  test.skip(!process.env.E2E_SUPABASE, 'requiere Supabase local (E2E_SUPABASE=1)');

  test('crear → Por iniciar → Iniciar → Pendientes → Activar → Activas → Pausar → Pendientes → Finalizar → Completadas', async ({ page }) => {
    await login(page);
    await createDefaultAreas(page);

    // Crear = registrar. El toggle "Iniciar al guardar" nace APAGADO (P-010).
    await page.getByTestId('new-task').click();
    await page.getByTestId('title').fill('Tarea de ejemplo e2e');
    await page.getByTestId('area-Personal').click();
    await expect(page.getByTestId('start-now')).not.toBeChecked();
    await page.getByTestId('save-task').click();

    const inSection = (section: string) => page.getByTestId(section).getByTestId(/^task-/).filter({ hasText: 'Tarea de ejemplo e2e' });
    const activeSection = page.getByTestId('section-active');

    // Nace en Por iniciar: Activas sigue en (0), sin tarjetas ni cronómetro, solo "Nada activo".
    await expect(inSection('section-backlog')).toBeVisible();
    await expect(page.getByText('Activas · 0')).toBeVisible();
    await expect(page.getByTestId('nothing-active')).toBeVisible();
    await expect(activeSection.getByTestId(/^task-/)).toHaveCount(0);
    await expect(activeSection.getByTestId('clock')).toHaveCount(0);
    await expect(inSection('section-pending')).toHaveCount(0);

    // Iniciar = aceptar el trabajo → Pendientes, sin cronómetro.
    await inSection('section-backlog').getByTestId('start').click();
    await expect(inSection('section-pending')).toBeVisible();
    await expect(inSection('section-backlog')).toHaveCount(0);
    await expect(page.getByText('Activas · 0')).toBeVisible();
    await expect(activeSection.getByTestId('clock')).toHaveCount(0);

    // Activar = empezar a trabajar → Activas con cronómetro corriendo (H:MM:SS que avanza)
    await inSection('section-pending').getByTestId('activate').click();
    const active = inSection('section-active');
    await expect(active).toBeVisible();
    await expect(inSection('section-pending')).toHaveCount(0);
    const clock = active.getByTestId('clock');
    await expect(clock).toHaveText(/^0:00:\d\d$/);
    const first = await clock.textContent();
    await expect(clock).not.toHaveText(first ?? '', { timeout: 5_000 });

    // Pausar → Pendientes con reloj acumulado (Xm). Con 0 activas solo "Nada activo", sin
    // sugeridas: la tarea no se repite en dos secciones.
    await active.getByTestId('pause').click();
    const pending = inSection('section-pending');
    await expect(pending).toBeVisible();
    await expect(page.getByTestId('nothing-active')).toBeVisible();
    await expect(activeSection.getByTestId(/^task-/)).toHaveCount(0);
    await expect(page.getByTestId(/^task-/).filter({ hasText: 'Tarea de ejemplo e2e' })).toHaveCount(1);
    await expect(pending.getByTestId('clock')).toHaveText(/^\d+m$/);

    // Finalizar (desde el detalle: la lista de pendientes solo ofrece Activar, P-011) → desaparece
    // de Ahora y aparece en Completadas
    await pending.getByTestId('open-task').click();
    await expect(page.getByTestId('task-detail')).toBeVisible();
    await page.getByTestId('task-detail').getByRole('button', { name: 'Finalizar' }).click();
    await expect(page.getByTestId('task-status')).toContainText('completada');
    await page.getByTestId('back').click();
    await expect(page.getByTestId('home')).toBeVisible();
    await expect(page.getByTestId(/^task-/).filter({ hasText: 'Tarea de ejemplo e2e' })).toHaveCount(0);
    await page.getByRole('tab', { name: 'Completadas' }).click();
    await expect(page.getByTestId('done-screen')).toBeVisible();
    const done = page.getByTestId('done-screen').getByTestId(/^task-/).filter({ hasText: 'Tarea de ejemplo e2e' });
    await expect(done).toBeVisible();

    // Reabrir → vuelve a Pendientes en Ahora; en el reporte sigue (tiene tiempo hoy) pero como "abierta".
    await done.getByTestId('reopen').click();
    await expect(done.getByTestId('reopen')).toHaveCount(0);
    await expect(done).toContainText('abierta');
    await page.getByRole('tab', { name: 'Ahora' }).click();
    await expect(inSection('section-pending')).toBeVisible();
  });

  test('"Nueva tarea" abre la hoja; solicitante y tipo desde el Select; detalle con tramo manual; pausar, finalizar y reabrir', async ({ page }) => {
    await login(page);
    await createDefaultAreas(page);

    // Regresión P-009: la ruta modal task/new debe montarse dentro del BoardProvider.
    await page.getByTestId('new-task').click();
    await expect(page.getByTestId('new-task-form')).toBeVisible();
    await page.getByTestId('title').fill('Tarea con solicitante e2e');
    await page.getByTestId('area-Trabajo').click(); // track_by_type = true → pide tipo

    // "+ Nuevo" vive dentro de la lista del Select (P-011)
    await page.getByTestId('requester').click();
    await page.getByTestId('requester-new').click();
    await page.getByTestId('requester-new-name').fill('Solicitante 1');
    await page.getByTestId('requester-new-save').click();
    await expect(page.getByTestId('requester-new-name')).toHaveCount(0);
    await expect(page.getByTestId('requester')).toContainText('Solicitante 1');

    await page.getByTestId('work-type').click();
    await page.getByTestId('work-type-new').click();
    await page.getByTestId('work-type-new-name').fill('Tipo A');
    await page.getByTestId('work-type-new-save').click();
    await expect(page.getByTestId('work-type-new-name')).toHaveCount(0);
    await expect(page.getByTestId('work-type')).toContainText('Tipo A');

    // Encender "Iniciar al guardar" → el botón dice "Guardar e iniciar"; nace en Pendientes, NO activa (P-010)
    await expect(page.getByTestId('save-task')).toHaveText('Guardar en Por iniciar');
    await page.getByTestId('start-now').click();
    await expect(page.getByTestId('save-task')).toHaveText('Guardar e iniciar');
    await page.getByTestId('save-task').click();
    const card = page.getByTestId('section-pending').getByTestId(/^task-/).filter({ hasText: 'Tarea con solicitante e2e' });
    await expect(card).toBeVisible();
    await expect(card).toContainText('Solicitante 1');
    await expect(page.getByText('Activas · 0')).toBeVisible();
    await expect(page.getByTestId('section-active').getByTestId('clock')).toHaveCount(0);
    await expect(card.getByTestId('clock')).toHaveText(/^0m$/);

    // Detalle: Activar abre un tramo; agregar tramo manual (última hora completa por defecto, con pickers) → dos tramos y reloj ≥ 1 h
    await card.getByTestId('open-task').click();
    await expect(page.getByTestId('task-detail')).toBeVisible();
    await expect(page.getByTestId('task-status')).toContainText('pendiente');
    await expect(page.getByTestId('task-data')).toContainText('Tipo A');
    await expect(page.getByTestId('time-entry')).toHaveCount(0);
    const detail = page.getByTestId('task-detail');
    await detail.getByRole('button', { name: 'Activar' }).click();
    await expect(page.getByTestId('task-status')).toContainText('activa');
    await expect(page.getByTestId('time-entry')).toHaveCount(1);
    // P-020: el tramo manual se agrega en modo edición y se guarda con el resto del formulario.
    await page.getByTestId('edit-task').click();
    await expect(page.getByTestId('edit-open-entry')).toBeVisible();
    await page.getByTestId('add-entry').click();
    await page.getByTestId('edit-entry-0-note').fill('Tramo manual e2e');
    await page.getByTestId('edit-save').click();
    await expect(page.getByTestId('toast')).toHaveText('Guardado');
    await expect(page.getByTestId('time-entry')).toHaveCount(2);
    await expect(page.getByTestId('totals')).toContainText('Tiempo trabajado');
    await expect(page.getByTestId('worked')).toHaveText(/^1:0\d:\d\d$/);

    // Pausar → pendiente; Finalizar → completada; Reabrir → pendiente (desde el detalle)
    await detail.getByRole('button', { name: 'Pausar' }).click();
    await expect(page.getByTestId('task-status')).toContainText('pendiente');
    await detail.getByRole('button', { name: 'Finalizar' }).click();
    await expect(page.getByTestId('task-status')).toContainText('completada');
    await detail.getByRole('button', { name: 'Reabrir' }).click();
    await expect(page.getByTestId('task-status')).toContainText('pendiente');

    // De vuelta en "Ahora" la tarea está en Pendientes con el reloj acumulado
    await page.goBack();
    await expect(page.getByTestId('home')).toBeVisible();
    const pending = page.getByTestId('section-pending').getByTestId(/^task-/).filter({ hasText: 'Tarea con solicitante e2e' });
    await expect(pending).toBeVisible();
    await expect(pending.getByTestId('clock')).toHaveText(/^1h/);
  });
});
