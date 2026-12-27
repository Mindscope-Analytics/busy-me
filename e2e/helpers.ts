import { expect, type Page } from '@playwright/test';

/**
 * Utilidades compartidas por los e2e contra Supabase LOCAL (supabase start). El código OTP se lee
 * del buzón local (Mailpit). Nada de datos reales: correos únicos de ejemplo y títulos genéricos.
 */
export const MAILPIT = process.env.E2E_MAILPIT_URL ?? 'http://127.0.0.1:54324';
export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? 'http://127.0.0.1:54321';
export const ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

// Un correo por login: auth.email.max_frequency (1 min) rechazaría un segundo OTP al mismo buzón.
export const uniqueEmail = () => `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;

export async function login(page: Page) {
  const email = uniqueEmail();
  await page.goto('/');
  await page.getByTestId('email').fill(email);
  await page.getByRole('button', { name: 'Enviar código' }).click();
  await expect(page.getByTestId('otp')).toBeVisible();
  const code = await otpFromMailpit(email);
  await page.getByTestId('otp').fill(code);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByTestId('home')).toBeVisible({ timeout: 15_000 });
}

/** Cada login es un usuario nuevo (correo único) → siempre pasa por el primer uso. */
export async function createDefaultAreas(page: Page) {
  await page.getByTestId('create-default-areas').click();
  await expect(page.getByTestId('first-use')).toHaveCount(0);
}

export async function otpFromMailpit(to: string): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`);
    const data = (await res.json()) as { messages?: { ID: string }[] };
    const id = data.messages?.[0]?.ID;
    if (id) {
      const msg = (await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json()) as { Text?: string; HTML?: string };
      const m = `${msg.Text ?? ''}\n${msg.HTML ?? ''}`.match(/\b(\d{6})\b/);
      if (m) return m[1];
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('No llegó el código OTP al buzón local');
}

/** Token de la sesión que supabase-js guardó en localStorage (clave sb-<ref>-auth-token). */
export async function sessionToken(page: Page): Promise<string> {
  const token = await page.evaluate(() => {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('sb-') && key.endsWith('-auth-token')) {
        const raw = localStorage.getItem(key);
        if (raw) return (JSON.parse(raw) as { access_token?: string }).access_token ?? null;
      }
    }
    return null;
  });
  if (!token) throw new Error('No hay sesión en localStorage');
  return token;
}

/** TimePicker (P-013): abre la hoja, elige hora y minutos (pasos de 5) y confirma. */
export async function pickTime(page: Page, testID: string, hour: number, minute: number) {
  await page.getByTestId(testID).click();
  await page.getByTestId(`${testID}-hour-${hour}`).click();
  await page.getByTestId(`${testID}-minute-${minute}`).click();
  await page.getByTestId(`${testID}-done`).click();
  await expect(page.getByTestId(`${testID}-done`)).toHaveCount(0);
}

/**
 * DatePicker (P-013): abre el calendario y toca el día, navegando hasta 12 meses atrás o adelante.
 * El sentido importa: un tramo nuevo abre en el mes del anterior, que puede ser previo al buscado.
 */
export async function pickDate(page: Page, testID: string, ymd: string) {
  await page.getByTestId(testID).click();
  const day = page.getByTestId(`${testID}-calendar-day-${ymd}`);
  const prefix = `${testID}-calendar-day-`;
  const shown = await page.locator(`[data-testid^="${prefix}"]`).first().getAttribute('data-testid');
  const step = (shown ?? '').slice(prefix.length) < ymd ? 'next' : 'prev';
  for (let i = 0; i < 12 && (await day.count()) === 0; i++) await page.getByTestId(`${testID}-calendar-${step}`).click();
  await day.click();
  await expect(page.getByTestId(`${testID}-calendar`)).toHaveCount(0);
}

/**
 * Cliente PostgREST mínimo para sembrar datos de prueba con la sesión del usuario (RLS aplica;
 * user_id lo pone el trigger). Solo lo usan los e2e: la app nunca pasa por aquí.
 */
export function restClient(token: string) {
  const headers = { apikey: ANON_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  async function call<T>(method: 'GET' | 'POST' | 'PATCH', path: string, body?: unknown, prefer?: string): Promise<T> {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
      method,
      headers: prefer ? { ...headers, Prefer: prefer } : headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${await res.text()}`);
    const text = await res.text();
    return (text ? JSON.parse(text) : null) as T;
  }
  return {
    select: <T>(table: string, query: string) => call<T[]>('GET', `${table}?${query}`),
    insert: <T>(table: string, rows: unknown[]) => call<T[]>('POST', table, rows, 'return=representation'),
    rpc: (fn: string, args: Record<string, unknown>) => call<unknown>('POST', `rpc/${fn}`, args),
    update: (table: string, query: string, patch: Record<string, unknown>) => call<null>('PATCH', `${table}?${query}`, patch),
  };
}
