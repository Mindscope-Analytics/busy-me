import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from '@/hooks/useAuth';
import type { TodayRow } from '@/lib/board';
import * as q from '@/lib/queries';
import { supabase } from '@/lib/supabase';
import { toBusinessDate } from '@/lib/time';
import type { BoardTask } from '@/lib/types';
import { syncWidget } from '@/lib/widget/sync';

/**
 * Estado del tablero: tareas (v_tasks_board) + catálogos, con Realtime sobre tasks y
 * time_entries (INSERT/UPDATE propios; los borrados llegan en el siguiente refetch) y acciones
 * que siempre pasan por las RPC y refrescan al terminar.
 */
interface BoardContextValue {
  tasks: BoardTask[];
  catalogs: q.Catalogs;
  /** Tiempo repartido de hoy al momento del último fetch (lib/board.todaySeconds lo extrapola). */
  today: { rows: TodayRow[]; fetchedAt: Date };
  /** Ajustes del perfil (mes de inicio del año fiscal, P-017). */
  settings: q.UserSettings;
  loading: boolean;
  error: string | null;
  /** Aviso no bloqueante (p. ej. "se guardó pero no se pudo iniciar"); null lo limpia. */
  notice: string | null;
  setNotice: (msg: string | null) => void;
  /** Confirmación breve ("Guardado") que se borra sola; la dibuja ToastHost sobre cualquier pantalla. */
  toast: string | null;
  showToast: (msg: string) => void;
  areaFilter: string | null;
  setAreaFilter: (id: string | null) => void;
  refresh: () => Promise<void>;
  act: (fn: () => Promise<unknown>) => Promise<boolean>;
}

const empty: q.Catalogs = { areas: [], requesters: [], workTypes: [], projects: [], clients: [] };
const emptyToday = { rows: [] as TodayRow[], fetchedAt: new Date(0) };
/** Tiempo en pantalla de una confirmación breve. */
export const TOAST_MS = 3000;
const BoardContext = createContext<BoardContextValue | undefined>(undefined);

export function BoardProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [tasks, setTasks] = useState<BoardTask[]>([]);
  const [catalogs, setCatalogs] = useState<q.Catalogs>(empty);
  const [today, setToday] = useState(emptyToday);
  const [settings, setSettings] = useState<q.UserSettings>(q.DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [areaFilter, setAreaFilter] = useState<string | null>(null);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = useCallback((msg: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(msg);
    toastTimer.current = setTimeout(() => setToast(null), TOAST_MS);
  }, []);
  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    []
  );

  const refresh = useCallback(async () => {
    if (!user) return;
    try {
      const [t, c, rows, s] = await Promise.all([q.fetchBoard(), q.fetchCatalogs(), q.fetchTodayAllocated(toBusinessDate(new Date())), q.fetchSettings()]);
      // fetchedAt al RESOLVER: la vista contó los tramos abiertos hasta el now() del servidor,
      // anterior a este instante; así "Hoy" nunca suma de más ni salta hacia atrás al refrescar
      // (claude-review PR 13).
      const fetchedAt = new Date();
      setTasks(t);
      setCatalogs(c);
      setToday({ rows, fetchedAt });
      setSettings(s);
      setError(null);
      syncWidget({ tasks: t, areas: c.areas });
    } catch (e) {
      setError(q.errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [user]);

  // Varios eventos seguidos (activar = update de task + insert de tramo) → un solo refetch.
  const scheduleRefresh = useCallback(() => {
    if (pending.current) clearTimeout(pending.current);
    pending.current = setTimeout(() => void refresh(), 150);
  }, [refresh]);

  useEffect(() => {
    if (!user) {
      setTasks([]);
      setCatalogs(empty);
      setToday(emptyToday);
      setSettings(q.DEFAULT_SETTINGS);
      return;
    }
    void refresh();
    // Solo INSERT y UPDATE: la publicación no emite DELETE (no se filtra por RLS; ADR-0006).
    const own = (table: 'tasks' | 'time_entries', event: 'INSERT' | 'UPDATE') =>
      ({ event, schema: 'public', table, filter: `user_id=eq.${user.id}` }) as const;
    const channel = supabase
      .channel(`board-${user.id}`)
      .on('postgres_changes', own('tasks', 'INSERT'), scheduleRefresh)
      .on('postgres_changes', own('tasks', 'UPDATE'), scheduleRefresh)
      .on('postgres_changes', own('time_entries', 'INSERT'), scheduleRefresh)
      .on('postgres_changes', own('time_entries', 'UPDATE'), scheduleRefresh)
      .subscribe();
    return () => {
      if (pending.current) clearTimeout(pending.current);
      void supabase.removeChannel(channel);
    };
  }, [user, refresh, scheduleRefresh]);

  const act = useCallback(
    async (fn: () => Promise<unknown>) => {
      try {
        await fn();
        await refresh();
        return true;
      } catch (e) {
        // Primero el refetch (que limpia el error de carga) y después el error de la acción,
        // para que no se pierda (claude-review PR 5).
        const message = q.errorMessage(e);
        await refresh();
        setError(message);
        return false;
      }
    },
    [refresh]
  );

  const value = useMemo<BoardContextValue>(
    () => ({ tasks, catalogs, today, settings, loading, error, notice, setNotice, toast, showToast, areaFilter, setAreaFilter, refresh, act }),
    [tasks, catalogs, today, settings, loading, error, notice, toast, showToast, areaFilter, refresh, act]
  );
  return <BoardContext.Provider value={value}>{children}</BoardContext.Provider>;
}

export function useBoard(): BoardContextValue {
  const ctx = useContext(BoardContext);
  if (!ctx) throw new Error('useBoard debe usarse dentro de <BoardProvider>.');
  return ctx;
}
