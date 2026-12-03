import { expect, test, type Page } from '@playwright/test';
import { addDays, toBusinessDate } from '../lib/time';
import { createDefaultAreas, login, restClient, sessionToken } from './helpers';

/**
 * Capturas del diseño v1 (P-011) con datos FICTICIOS: 2 activas, 3 pendientes, 4 por iniciar y
 * 1 completada. Se guardan en e2e-screenshots/ y el job e2e de CI las sube como artifact
 * `screens-v1`. Requiere Supabase local (E2E_SUPABASE=1), como e2e/board.spec.ts.
 */
const OUT = 'e2e-screenshots';
const MOBILE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };

test.describe('capturas del diseño v1', () => {
  test.skip(!process.env.E2E_SUPABASE, 'requiere Supabase local (E2E_SUPABASE=1)');
  test.setTimeout(120_000);

  test('ahora, nueva tarea, completadas y ajustes en celular y escritorio', async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await login(page);
    await createDefaultAreas(page);
    await seed(page);

    // Escritorio: Ahora y Nueva tarea
    await page.goto('/');
    await expectBoard(page);
    await shot(page, 'ahora-escritorio');
    await page.getByTestId('new-task').click();
    await expect(page.getByTestId('new-task-form')).toBeVisible();
    await page.getByTestId('title').fill('Tarea de ejemplo');
    await page.getByTestId('area-Trabajo').click();
    await shot(page, 'nueva-tarea-escritorio');
    await page.getByTestId('new-task-form-close').click();

    // Celular: Ahora, Nueva tarea, Completadas y Ajustes
    await page.setViewportSize(MOBILE);
    await page.goto('/');
    await expectBoard(page);
    await shot(page, 'ahora-movil');
    await page.getByTestId('new-task').click();
    await expect(page.getByTestId('new-task-form')).toBeVisible();
    await page.getByTestId('title').fill('Tarea de ejemplo');
    await page.getByTestId('area-Trabajo').click();
    await shot(page, 'nueva-tarea-movil');
    // "Ya la hice" (P-013): tramos con pickers y fecha de término; luego el calendario abierto.
    await page.getByTestId('mode-done').click();
    await expect(page.getByTestId('past-work')).toBeVisible();
    await page.getByTestId('add-entry').click();
    await expect(page.getByTestId('entry-1')).toBeVisible();
    await shot(page, 'nueva-tarea-ya-la-hice-movil');
    await page.getByTestId('entry-0-date').click();
    await expect(page.getByTestId('entry-0-date-calendar')).toBeVisible();
    await shot(page, 'calendario-movil');
    await page.getByTestId('entry-0-date-sheet-close').click();
    await page.getByTestId('new-task-form-close').click();

    // Completadas es un reporte por tiempo trabajado (P-017): entran las 5 tareas con tiempo en
    // el trimestre (2 activas, 2 pendientes y la completada), no solo las cerradas.
    await page.getByRole('tab', { name: 'Completadas' }).click();
    await expect(page.getByTestId('done-screen').getByTestId(/^task-/)).toHaveCount(5);
    await expect(page.getByTestId('done-screen').getByTestId(/^task-/).filter({ hasText: 'Tarea completada de ejemplo' })).toContainText('completada el');
    await shot(page, 'completadas-movil');

    await page.getByRole('tab', { name: 'Ajustes' }).click();
    await expect(page.getByTestId('area-editor')).toBeVisible();
    await shot(page, 'ajustes-movil');

    // Filtro con 4 áreas de nombre largo (P-013): los chips hacen wrap y ninguno se trunca.
    await longAreaNames(page);
    await page.goto('/');
    await expectBoard(page);
    const filter = page.getByTestId('area-filter');
    for (const name of LONG_AREAS) await expect(filter.getByRole('button', { name })).toBeVisible();
    await shot(page, 'ahora-movil-4-areas');
  });

  // P-017 §6: tabla de Pendientes con los nombres de tipo más largos a 1280, 1440 y 1920 px:
  // la columna Tipo crece y no trunca; el título conserva la mayor parte; cada celda lleva el
  // texto completo como tooltip (title) por si en otro ancho se truncara.
  test('tabla de Pendientes: Tipo completo a 1280, 1440 y 1920 px', async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await login(page);
    await createDefaultAreas(page);
    await seed(page);
    await longWorkTypes(page);
    for (const width of [1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/');
      await expectBoard(page);
      const cells = page.getByTestId('section-pending').getByTestId('row-work-type');
      await expect(cells).toHaveCount(3);
      await shot(page, `pendientes-tabla-${width}`);
      for (const name of LONG_TYPES) {
        const cell = cells.filter({ hasText: name });
        await expect(cell).toHaveAttribute('title', name);
        const clipped = await cell.evaluate((el) => el.scrollWidth > el.clientWidth);
        expect(clipped, `"${name}" truncado a ${width}px`).toBe(false);
      }
    }
  });
});

const LONG_TYPES = ['Administración general', 'Distribución regional', 'Atención a clientes'];

/** Reemplaza el tipo de las 3 pendientes del área de trabajo por los nombres más largos de la taxonomía. */
async function longWorkTypes(page: Page) {
  const api = restClient(await sessionToken(page));
  const areas = await api.select<{ id: string; name: string }>('areas', 'select=id,name');
  const work = areas.find((a) => a.name === 'Trabajo')!.id;
  const personal = areas.find((a) => a.name === 'Personal')!.id;
  await api.update('areas', `id=eq.${personal}`, { track_by_type: true });
  const types = await api.insert<{ id: string }>('work_types', [
    { area_id: work, name: LONG_TYPES[0] },
    { area_id: personal, name: LONG_TYPES[1] },
    { area_id: work, name: LONG_TYPES[2] },
  ]);
  const tasks = await api.select<{ id: string; title: string }>('tasks', 'select=id,title');
  const byTitle = (t: string) => tasks.find((x) => x.title === t)!.id;
  await api.update('tasks', `id=eq.${byTitle('Soporte a un cliente de ejemplo')}`, { work_type_id: types[0].id });
  await api.update('tasks', `id=eq.${byTitle('Proyecto personal: rediseño')}`, { work_type_id: types[1].id });
  await api.update('tasks', `id=eq.${byTitle('Reporte semanal de ejemplo')}`, { work_type_id: types[2].id });
}

const LONG_AREAS = ['Área de operaciones regionales', 'Área de proyectos especiales', 'Área de investigación aplicada', 'Área de administración general'];

/** Renombra las tres áreas por defecto con nombres largos y crea una cuarta (datos ficticios). */
async function longAreaNames(page: Page) {
  const api = restClient(await sessionToken(page));
  const areas = await api.select<{ id: string; name: string }>('areas', 'select=id,name&order=sort_order');
  for (let i = 0; i < 3; i++) await api.update('areas', `id=eq.${areas[i].id}`, { name: LONG_AREAS[i] });
  await api.insert('areas', [{ name: LONG_AREAS[3], color: '#E8590C', sort_order: 3 }]);
}

async function expectBoard(page: Page) {
  await expect(page.getByTestId('home')).toBeVisible();
  await expect(page.getByTestId('section-active').getByTestId(/^task-/)).toHaveCount(2);
  await expect(page.getByTestId('section-pending').getByTestId(/^task-/)).toHaveCount(3);
  await expect(page.getByTestId('section-active').getByTestId('clock').first()).toHaveText(/^\d+:\d\d:\d\d$/);
}

async function shot(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300); // que el cronómetro pinte un tick con las fuentes ya cargadas
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: false });
}

/** Siembra el tablero ficticio por PostgREST con la sesión del usuario e2e (RLS aplica). */
async function seed(page: Page) {
  const api = restClient(await sessionToken(page));
  const areas = await api.select<{ id: string; name: string }>('areas', 'select=id,name');
  const area = (name: string) => {
    const a = areas.find((x) => x.name === name);
    if (!a) throw new Error(`Falta el área ${name}`);
    return a.id;
  };
  const work = area('Trabajo');
  const personal = area('Personal');
  const study = area('Estudios');

  const [r1, r2] = await api.insert<{ id: string }>('requesters', [
    { area_id: work, name: 'Solicitante 1' },
    { area_id: work, name: 'Solicitante 2' },
  ]);
  const [wt] = await api.insert<{ id: string }>('work_types', [{ area_id: work, name: 'Tipo A' }]);

  const now = Date.now();
  // Fechas en America/Mexico_City (regla del dominio): en UTC la fecha cambia desde las 18:00 CDMX.
  const today = toBusinessDate(new Date(now));
  const ymd = (days: number) => addDays(today, days);
  // PostgREST exige que todas las filas de un insert masivo tengan las mismas claves.
  const full = (t: Record<string, unknown>) => ({
    requester_id: null,
    work_type_id: null,
    due_date: null,
    ...t,
  });
  const tasks = await api.insert<{ id: string; title: string }>('tasks', [
    full({ title: 'Análisis de ejemplo para el área de trabajo', area_id: work, requester_id: r1.id, work_type_id: wt.id, due_date: ymd(3), priority: 1 }),
    full({ title: 'Tarea de estudio 2', area_id: study, due_date: ymd(1), priority: 2 }),
    full({ title: 'Soporte a un cliente de ejemplo', area_id: work, requester_id: r2.id, due_date: ymd(-1), priority: 1 }),
    full({ title: 'Reporte semanal de ejemplo', area_id: work, requester_id: r1.id, due_date: ymd(1), priority: 2 }),
    full({ title: 'Proyecto personal: rediseño', area_id: personal, due_date: ymd(4), priority: 3 }),
    full({ title: 'Propuesta de ejemplo', area_id: work, priority: 2 }),
    full({ title: 'Revisar capítulo de ejemplo', area_id: study, priority: 2 }),
    full({ title: 'Cotización de ejemplo', area_id: work, priority: 2 }),
    full({ title: 'Actualizar licencias de ejemplo', area_id: work, priority: 3 }),
    full({ title: 'Tarea completada de ejemplo', area_id: personal, priority: 2 }),
  ]);
  const id = (i: number) => tasks[i].id;

  // 2 activas + 3 pendientes (started) ; 4 quedan en Por iniciar ; 1 completada
  for (const i of [0, 1, 2, 3, 4, 9]) await api.rpc('start_task', { p_task_id: id(i) });
  // Tiempo de hoy: tramos cerrados (la vista los reparte) antes de abrir los cronómetros.
  const iso = (minutesAgo: number) => new Date(now - minutesAgo * 60_000).toISOString();
  await api.insert('time_entries', [
    { task_id: id(0), started_at: iso(170), ended_at: iso(86), note: null },
    { task_id: id(2), started_at: iso(300), ended_at: iso(175), note: null },
    { task_id: id(3), started_at: iso(360), ended_at: iso(320), note: null },
    { task_id: id(9), started_at: iso(420), ended_at: iso(395), note: null },
  ]);
  await api.rpc('activate_task', { p_task_id: id(0) });
  await api.rpc('activate_task', { p_task_id: id(1) });
  await api.rpc('complete_task', { p_task_id: id(9) });
}
