import { expect, test } from '@playwright/test';
import { toBusinessDate } from '../lib/time';
import { createDefaultAreas, login } from './helpers';

/**
 * P-019: campos comerciales por área. Se activan en Ajustes para un área; al crear una tarea ahí
 * se agrega un cliente nuevo desde el selector, se marca su tipo (SI) y se escribe la oportunidad.
 * El cliente se ve en Pendientes, en Activas y en el reporte de Completadas (totales por tipo de
 * cliente y por cliente), y el CSV trae las tres columnas. Datos ficticios. Requiere Supabase
 * local (E2E_SUPABASE=1).
 */
test.describe('campos comerciales', () => {
  test.skip(!process.env.E2E_SUPABASE, 'requiere Supabase local (E2E_SUPABASE=1)');
  test.setTimeout(150_000);

  test('área con campos comerciales: cliente nuevo tipo SI + oportunidad → Pendientes, Activas, reporte y CSV', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page);
    await createDefaultAreas(page);
    const inSection = (section: string, title: string) => page.getByTestId(section).getByTestId(/^task-/).filter({ hasText: title });

    // Sin activar: el formulario no pide nada comercial y la tabla no tiene columna Cliente.
    await page.getByTestId('new-task').click();
    await page.getByTestId('area-Trabajo').click();
    await expect(page.getByTestId('client')).toHaveCount(0);
    await expect(page.getByTestId('opportunity')).toHaveCount(0);
    await page.getByTestId('new-task-form-close').click();

    // Ajustes: "Esta área usa campos comerciales" en Trabajo.
    await page.getByRole('tab', { name: 'Ajustes' }).click();
    await page.getByTestId('settings-area-Trabajo').click();
    await expect(page.getByTestId('clients-section')).toHaveCount(0);
    await page.getByTestId('uses-commercial').click();
    await expect(page.getByTestId('clients-section')).toBeVisible();

    // Nueva tarea en Trabajo: cliente nuevo desde el selector, tipo SI y oportunidad.
    await page.getByRole('tab', { name: 'Ahora' }).click();
    await page.getByTestId('new-task').click();
    await page.getByTestId('title').fill('Propuesta comercial e2e');
    await page.getByTestId('area-Trabajo').click();
    await expect(page.getByTestId('client-type')).toHaveCount(0);
    await page.getByTestId('client').click();
    await page.getByTestId('client-search').fill('Cliente e2e');
    await page.getByTestId('client-add').click();
    await expect(page.getByTestId('client')).toContainText('Cliente e2e');
    await expect(page.getByTestId('client-type')).toBeVisible();
    await page.getByTestId('client-type-SI').click();
    await page.getByTestId('opportunity').fill('Oportunidad e2e');
    await page.getByTestId('start-now').click();
    await page.screenshot({ path: 'e2e-screenshots/nueva-tarea-campos-comerciales-escritorio.png' });
    await page.getByTestId('save-task').click();

    // Pendientes (tabla de escritorio): columna Cliente con nombre y sigla.
    await expect(page.getByTestId('home')).toBeVisible();
    const pending = inSection('section-pending', 'Propuesta comercial e2e');
    await expect(pending.getByTestId('row-client')).toHaveText('Cliente e2e · SI');
    // La tabla con la columna Cliente cabe a 1280, 1440 y 1920: "Activar" no se sale de la tabla,
    // el cliente lleva tooltip y desde 1440 no se trunca.
    for (const width of [1280, 1920, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const row = inSection('section-pending', 'Propuesta comercial e2e');
      const cell = row.getByTestId('row-client');
      await expect(cell).toHaveAttribute('title', 'Cliente e2e · SI');
      const rowBox = (await row.boundingBox())!;
      const button = (await row.getByTestId('activate').boundingBox())!;
      expect(button.x + button.width, `"Activar" se sale de la tabla a ${width}px`).toBeLessThanOrEqual(rowBox.x + rowBox.width);
      if (width >= 1440) expect(await cell.evaluate((el) => el.scrollWidth > el.clientWidth), `cliente truncado a ${width}px`).toBe(false);
    }
    await page.screenshot({ path: 'e2e-screenshots/pendientes-cliente-escritorio.png' });

    // Activas: "Área · Cliente · …".
    await pending.getByTestId('activate').click();
    const active = inSection('section-active', 'Propuesta comercial e2e');
    await expect(active.getByTestId('meta')).toHaveText('Trabajo · Cliente e2e · SI');
    await page.screenshot({ path: 'e2e-screenshots/activa-cliente-escritorio.png' });
    await active.getByTestId('pause').click();
    await expect(inSection('section-pending', 'Propuesta comercial e2e')).toBeVisible();

    // "Ya la hice" con el cliente ya existente: el tipo viene precargado. 1 h de hoy para el reporte.
    await page.getByTestId('new-task').click();
    await page.getByTestId('mode-done').click();
    await page.getByTestId('title').fill('Visita comercial e2e');
    await page.getByTestId('area-Trabajo').click();
    await page.getByTestId('client').click();
    await page.getByTestId('client-search').fill('cliente');
    await page.getByTestId('client-list').getByText('Cliente e2e', { exact: true }).click();
    await expect(page.getByTestId('entry-0-duration')).toHaveText('1h 00m');
    await page.getByTestId('save-task').click();
    await expect(page.getByTestId('home')).toBeVisible();

    // Detalle: cliente y oportunidad se leen; en modo edición (P-020) están en el formulario.
    await inSection('section-pending', 'Propuesta comercial e2e').getByTestId('open-task').click();
    await expect(page.getByTestId('task-detail')).toBeVisible();
    await expect(page.getByTestId('task-data')).toContainText('Cliente e2e');
    await expect(page.getByTestId('task-data')).toContainText('Oportunidad e2e');
    await page.getByTestId('edit-task').click();
    await expect(page.getByTestId('client')).toContainText('Cliente e2e');
    await expect(page.getByTestId('detail-opportunity')).toHaveValue('Oportunidad e2e');
    await page.getByTestId('edit-cancel').click();
    await page.getByTestId('back').click();

    // Completadas: totales por tipo de cliente y por cliente en el área; el cliente en las tarjetas.
    await page.getByRole('tab', { name: 'Completadas' }).click();
    const done = page.getByTestId('done-screen');
    const card = (title: string) => done.getByTestId(/^task-/).filter({ hasText: title });
    await expect(card('Visita comercial e2e').getByTestId('meta')).toContainText('Trabajo · Cliente e2e · SI');
    await expect(page.getByTestId('report-client-type-SI')).toContainText('SI (integrador)');
    await expect(page.getByTestId('report-client-type-SI')).toContainText('1h 00m');
    await expect(page.getByTestId('report-client-type-none')).toHaveCount(0);
    await expect(page.getByTestId('report-totals').getByText('Por cliente', { exact: true })).toBeVisible();
    await expect(page.getByTestId('report-totals')).toContainText('Cliente e2e');
    await page.screenshot({ path: 'e2e-screenshots/completadas-clientes-escritorio.png' });

    // CSV con cliente, tipo_cliente y oportunidad.
    const today = toBusinessDate(new Date());
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-csv').click()]);
    const csv = await (await download.createReadStream()).toArray().then((c) => Buffer.concat(c).toString('utf8'));
    expect(csv).toContain('fecha,area,tipo,solicitante,tarea,horas,cliente,tipo_cliente,oportunidad');
    expect(csv).toContain(`${today},Trabajo,,,Visita comercial e2e,1.00,Cliente e2e,SI,\r\n`);
    expect(csv).toMatch(new RegExp(`${today},Trabajo,,,Propuesta comercial e2e,0\\.\\d\\d,Cliente e2e,SI,Oportunidad e2e\\r\\n`));

    // Búsqueda por cliente y por oportunidad.
    await page.getByTestId('search').fill('cliente e2e');
    await expect(page.getByTestId('range-label')).toHaveText('Buscando en todas las fechas · 2 resultados');
    await page.getByTestId('search').fill('oportunidad e2e');
    await expect(page.getByTestId('range-label')).toHaveText('Buscando en todas las fechas · 1 resultado');
    await expect(card('Propuesta comercial e2e')).toBeVisible();
    await page.getByTestId('search').fill('');

    // Ajustes › Clientes: el catálogo muestra el cliente con la etiqueta completa del tipo.
    await page.getByRole('tab', { name: 'Ajustes' }).click();
    const clients = page.getByTestId('clients');
    await expect(clients).toContainText('Cliente e2e');
    await expect(clients.getByRole('radio', { name: 'SI (integrador)' })).toBeVisible();
    await expect(clients.getByRole('radio', { name: 'EU (usuario final)' })).toBeVisible();

    // Celular (390 px): el cliente va en la línea de metadatos y el formulario cabe.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByTestId('clients-section').scrollIntoViewIfNeeded();
    await page.screenshot({ path: 'e2e-screenshots/ajustes-clientes-movil.png' });
    await page.getByRole('tab', { name: 'Ahora' }).click();
    await expect(inSection('section-pending', 'Propuesta comercial e2e').getByTestId('meta')).toContainText('Trabajo · Cliente e2e · SI');
    await page.screenshot({ path: 'e2e-screenshots/pendientes-cliente-movil.png' });
    await page.getByTestId('new-task').click();
    await page.getByTestId('area-Trabajo').click();
    await page.getByTestId('client').click();
    await page.getByTestId('client-list').getByText('Cliente e2e', { exact: true }).click();
    await page.getByTestId('opportunity').scrollIntoViewIfNeeded();
    for (const id of ['client', 'client-type', 'opportunity']) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box!.x, `${id} se sale por la izquierda`).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width, `${id} se sale de 390 px`).toBeLessThanOrEqual(390);
    }
    await page.screenshot({ path: 'e2e-screenshots/nueva-tarea-campos-comerciales-movil.png' });
  });
});
