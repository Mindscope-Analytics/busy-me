import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AreaChips } from '@/components/AreaChips';
import { ReportCard } from '@/components/ReportCard';
import { ScreenShell } from '@/components/ScreenShell';
import { TaskCard } from '@/components/TaskCard';
import { Button, Card, DatePicker, Empty, Input, SegmentedControl } from '@/components/ui';
import { useBoard } from '@/hooks/useBoard';
import { useNow } from '@/hooks/useNow';
import { confirmAsync } from '@/lib/confirm';
import { CLIENT_TYPE_LABELS, commercialClient, commercialOpportunity } from '@/lib/clients';
import { saveTextFile } from '@/lib/export';
import { customPeriod, monthPeriod, periodHeading, quarterPeriod, type Period, type PeriodKind } from '@/lib/fiscal';
import * as q from '@/lib/queries';
import { csvFileName, csvRows, lookupsOf, reportByTask, reportTotals, toCsv, type AllocRow } from '@/lib/report';
import { isSearching, searchTasks } from '@/lib/search';
import { deleteTaskMessage } from '@/lib/taskText';
import { formatHm, toBusinessDate } from '@/lib/time';
import type { BoardTask } from '@/lib/types';
import { useIsDesktop } from '@/theme/responsive';
import { colors, fonts, type } from '@/theme/tokens';

const KINDS: { value: PeriodKind; label: string }[] = [
  { value: 'month', label: 'Mes actual' },
  { value: 'quarter', label: 'Q actual' },
  { value: 'custom', label: 'Fechas' },
];

/**
 * Completadas como vista de reporte (P-017): el periodo (Mes actual · Q actual fiscal · Fechas)
 * filtra por el TIEMPO TRABAJADO en el rango (reparto por día de v_time_allocated), no por
 * completed_at, así que incluye tareas abiertas con tramos en el rango (marcadas "abierta").
 * Encabezado siempre visible, totales por área y tipo (y por tipo de cliente y cliente en las
 * áreas con campos comerciales, P-019), lista por tarea y CSV. La búsqueda (título, solicitante,
 * cliente u oportunidad) ignora periodo y estado y lo dice en pantalla.
 */
export default function DoneScreen() {
  const now = useNow(60_000);
  const desktop = useIsDesktop();
  const { tasks, catalogs, settings, areaFilter, setAreaFilter, act, setNotice } = useBoard();
  const today = toBusinessDate(now);
  const [kind, setKind] = useState<PeriodKind>('quarter');
  const [custom, setCustom] = useState<{ from: string; to: string } | null>(null);
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState<AllocRow[]>([]);
  const [error, setError] = useState('');
  const searching = isSearching(query);

  const period: Period = useMemo(() => {
    if (kind === 'month') return monthPeriod(today);
    if (kind === 'quarter') return quarterPeriod(today, settings.fiscalStartMonth);
    const base = quarterPeriod(today, settings.fiscalStartMonth);
    return customPeriod(custom?.from ?? base.from, custom?.to ?? base.to);
  }, [kind, today, settings.fiscalStartMonth, custom]);

  // El reparto por día llega de la base para el rango; se recarga con cada cambio de tareas (Realtime).
  useEffect(() => {
    let alive = true;
    q.fetchAllocatedRange(period.from, period.to)
      .then((r) => {
        if (alive) setRows(r);
      })
      .catch((e) => {
        if (alive) setError(q.errorMessage(e));
      });
    return () => {
      alive = false;
    };
  }, [period.from, period.to, tasks]);

  const lookups = useMemo(() => lookupsOf(catalogs), [catalogs]);
  const clientOf = useCallback((t: BoardTask) => commercialClient(t, lookups.areas.get(t.area_id), lookups.clients), [lookups]);
  // Texto buscable además del título: solicitante, cliente y oportunidad.
  const searchText = useCallback(
    (t: BoardTask) => [t.requester_id ? lookups.requesters.get(t.requester_id)?.name : undefined, clientOf(t)?.name, commercialOpportunity(t, lookups.areas.get(t.area_id))].filter(Boolean).join(' '),
    [lookups, clientOf]
  );
  const report = useMemo(() => reportByTask(rows, tasks, period, areaFilter), [rows, tasks, period, areaFilter]);
  const totals = useMemo(() => reportTotals(report, lookups, catalogs.areas), [report, lookups, catalogs.areas]);
  const found = useMemo(() => (searching ? searchTasks(areaFilter ? tasks.filter((t) => t.area_id === areaFilter) : tasks, query, searchText) : []), [searching, tasks, areaFilter, query, searchText]);
  const heading = searching ? `Buscando en todas las fechas · ${found.length} ${found.length === 1 ? 'resultado' : 'resultados'}` : periodHeading(period);

  async function exportCsv() {
    const csv = toCsv(csvRows(rows, tasks, period, lookups, areaFilter));
    const result = await saveTextFile(csvFileName(period), csv);
    if (result === 'unsupported') setNotice('La exportación CSV está disponible en la versión web.');
  }
  const openTask = (t: BoardTask) => router.push({ pathname: '/task/[id]', params: { id: t.id } });
  const deleteTask = (t: BoardTask) => async () => {
    if (await confirmAsync('Borrar tarea', deleteTaskMessage(t.total_clock_seconds), 'Borrar')) await act(() => q.deleteTask(t.id));
  };
  // "Editar" abre el detalle ya en modo edición (P-020); "Reabrir" solo aplica a las completadas.
  const editTask = (t: BoardTask) => router.push({ pathname: '/task/[id]', params: { id: t.id, edit: '1' } });
  const actionsOf = (t: BoardTask) => [
    { label: 'Editar', onPress: () => editTask(t), testID: 'edit' },
    ...(t.status === 'done' ? [{ label: 'Reabrir', onPress: () => void act(() => q.reopenTask(t.id)), testID: 'reopen' }] : []),
  ];

  return (
    <ScreenShell testID="done-screen" maxWidth={820}>
      <View>
        <Text style={type.eyebrow}>Reporte de tiempo</Text>
        <Text style={[desktop ? type.h1Desktop : type.h1, { marginTop: 2 }]} accessibilityRole="header">
          Completadas
        </Text>
      </View>
      <Input value={query} onChangeText={setQuery} placeholder="Buscar título, solicitante, cliente u oportunidad" accessibilityLabel="Buscar tarea" autoCapitalize="none" autoCorrect={false} clearButtonMode="while-editing" testID="search" />
      {!searching ? (
        <>
          <SegmentedControl options={KINDS} value={kind} onChange={setKind} label="Periodo" testID="period" />
          {kind === 'custom' ? (
            <View style={styles.wrap} testID="custom-range">
              <DatePicker label="Desde" value={period.from} onChange={(d) => d && setCustom({ from: d, to: period.to })} max={today} today={today} variant="field" testID="range-from" />
              <DatePicker label="Hasta" value={period.to} onChange={(d) => d && setCustom({ from: period.from, to: d })} max={today} today={today} variant="field" testID="range-to" />
            </View>
          ) : null}
        </>
      ) : null}
      <Text style={styles.range} testID="range-label">
        {heading}
      </Text>
      {!desktop ? <AreaChips areas={catalogs.areas} selected={areaFilter} onSelect={setAreaFilter} /> : null}
      {error ? (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}

      {searching ? (
        <View style={styles.list}>
          {found.length === 0 ? <Empty text="Ninguna tarea coincide." /> : null}
          {found.map((t) => (
            <TaskCard key={t.id} task={t} now={now} area={lookups.areas.get(t.area_id)} requester={t.requester_id ? lookups.requesters.get(t.requester_id) : undefined} workType={t.work_type_id ? lookups.workTypes.get(t.work_type_id) : undefined} client={clientOf(t)} actions={actionsOf(t)} onOpen={() => openTask(t)} onDelete={t.status === 'done' ? deleteTask(t) : undefined} />
          ))}
        </View>
      ) : (
        <>
          <Card padding={14} style={styles.totals} testID="report-totals">
            <View style={styles.totalRow}>
              <Text style={type.bodyStrong}>Total del periodo</Text>
              <Text style={[type.monoLg, styles.totalValue]} testID="report-total">
                {formatHm(totals.total)}
              </Text>
            </View>
            {totals.byArea.map(({ area, seconds }) => (
              <View key={area.id} style={styles.areaBlock} testID={`report-area-${area.id}`}>
                <View style={styles.totalRow}>
                  <Text style={type.body}>{area.name}</Text>
                  <Text style={[type.monoSm, styles.areaValue]}>{formatHm(seconds)}</Text>
                </View>
                {totals.byType
                  .filter((x) => x.area.id === area.id)
                  .map((x) => (
                    <View key={`${area.id}-${x.type?.id ?? 'none'}`} style={[styles.totalRow, styles.typeRow]} testID={`report-type-${x.type?.id ?? 'none'}`}>
                      <Text style={type.caption}>{x.type?.name ?? 'Sin tipo'}</Text>
                      <Text style={[type.monoSm, styles.typeValue]}>{formatHm(x.seconds)}</Text>
                    </View>
                  ))}
                {totals.byClientType.some((x) => x.area.id === area.id) ? (
                  <View style={styles.breakdown} testID={`report-client-types-${area.id}`}>
                    <Text style={styles.breakdownTitle}>Por tipo de cliente</Text>
                    {totals.byClientType
                      .filter((x) => x.area.id === area.id)
                      .map((x) => (
                        <View key={x.clientType ?? 'none'} style={[styles.totalRow, styles.typeRow]} testID={`report-client-type-${x.clientType ?? 'none'}`}>
                          <Text style={type.caption}>{x.clientType ? CLIENT_TYPE_LABELS[x.clientType] : 'Sin tipo de cliente'}</Text>
                          <Text style={[type.monoSm, styles.typeValue]}>{formatHm(x.seconds)}</Text>
                        </View>
                      ))}
                    <Text style={styles.breakdownTitle}>Por cliente</Text>
                    {totals.byClient
                      .filter((x) => x.area.id === area.id)
                      .map((x) => (
                        <View key={x.client?.id ?? 'none'} style={[styles.totalRow, styles.typeRow]} testID={`report-client-${x.client?.id ?? 'none'}`}>
                          <Text style={[type.caption, styles.clientName]} numberOfLines={1}>
                            {x.client?.name ?? 'Sin cliente'}
                          </Text>
                          <Text style={[type.monoSm, styles.typeValue]}>{formatHm(x.seconds)}</Text>
                        </View>
                      ))}
                  </View>
                ) : null}
              </View>
            ))}
            <Button label="Exportar CSV" variant="tint" size="sm" style={styles.selfStart} disabled={report.length === 0} onPress={() => void exportCsv()} testID="export-csv" />
          </Card>
          <View style={styles.list}>
            {report.length === 0 ? <Empty text="Sin tiempo registrado en este periodo." /> : null}
            {report.map((r) => (
              <ReportCard key={r.task.id} row={r} area={lookups.areas.get(r.task.area_id)} requester={r.task.requester_id ? lookups.requesters.get(r.task.requester_id) : undefined} workType={r.task.work_type_id ? lookups.workTypes.get(r.task.work_type_id) : undefined} client={clientOf(r.task)} actions={actionsOf(r.task)} onOpen={() => openTask(r.task)} onDelete={r.task.status === 'done' ? deleteTask(r.task) : undefined} />
            ))}
          </View>
        </>
      )}
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  list: { gap: 8 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'flex-end' },
  range: { fontFamily: fonts.textMedium, fontSize: 13, color: colors.textSecondary },
  totals: { gap: 8 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  totalValue: { color: colors.text },
  areaBlock: { gap: 4, paddingTop: 6, borderTopWidth: 1, borderTopColor: colors.divider },
  areaValue: { color: colors.text },
  typeRow: { paddingLeft: 14 },
  typeValue: { color: colors.textSecondary },
  breakdown: { gap: 4, marginTop: 4 },
  breakdownTitle: { fontFamily: fonts.textSemiBold, fontSize: 11, lineHeight: 14, letterSpacing: 0.5, textTransform: 'uppercase', color: colors.textSecondary, paddingLeft: 14, marginTop: 4 },
  clientName: { flexShrink: 1 },
  selfStart: { alignSelf: 'flex-start', marginTop: 4 },
  error: { fontFamily: fonts.text, fontSize: 13, color: colors.overdue },
});
