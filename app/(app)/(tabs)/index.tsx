import { Plus } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AreaChips } from '@/components/AreaChips';
import { Fab } from '@/components/Fab';
import { ScreenShell } from '@/components/ScreenShell';
import { TimerBanners } from '@/components/TimerBanners';
import { ActiveCard } from '@/components/now/ActiveCard';
import { FixTimerSheet } from '@/components/now/FixTimerSheet';
import { BacklogRows, BacklogToggle } from '@/components/now/BacklogSection';
import { PendingList, PendingTable } from '@/components/now/PendingList';
import { Banner, Button, Card, Empty, SectionHeader } from '@/components/ui';
import { useBoard } from '@/hooks/useBoard';
import { useNowBoard, type NowBoard } from '@/hooks/useNowBoard';
import { commercialClient } from '@/lib/clients';
import * as q from '@/lib/queries';
import { formatBusinessDayLabel, formatHm } from '@/lib/time';
import type { BoardTask } from '@/lib/types';
import { useIsDesktop } from '@/theme/responsive';
import { colors, fonts, type } from '@/theme/tokens';

/** Pantalla "Ahora": Activas → Pendientes → Por iniciar, en celular (< 1024) o escritorio. */
export default function NowScreen() {
  const desktop = useIsDesktop();
  const board = useNowBoard();
  return (
    <>
      {desktop ? <NowDesktop board={board} /> : <NowMobile board={board} />}
      <FixTimerSheet task={board.fixing} now={board.now} onClose={() => board.fixTimer(null)} onSave={board.saveTimerEnd} />
    </>
  );
}

function useLookups(board: NowBoard) {
  const areaOf = (t: BoardTask) => board.byId.area.get(t.area_id);
  return {
    areaOf,
    requesterOf: (t: BoardTask) => (t.requester_id ? board.byId.requester.get(t.requester_id) : undefined),
    // El tipo de trabajo solo aplica a las áreas con desglose por tipo (P-016).
    workTypeOf: (t: BoardTask) => (t.work_type_id && areaOf(t)?.track_by_type ? board.byId.workType.get(t.work_type_id) : undefined),
    // El cliente solo aplica a las áreas con campos comerciales (P-019).
    clientOf: (t: BoardTask) => commercialClient(t, areaOf(t), board.byId.client),
    /** Escritorio: la columna "Cliente" existe si alguna área usa campos comerciales. */
    withClient: board.catalogs.areas.some((a) => a.uses_commercial_fields),
    /** Escritorio: la columna "Tipo" existe si alguna área desglosa por tipo. */
    withType: board.catalogs.areas.some((a) => a.track_by_type),
  };
}

/** Avisos compartidos: error, aviso no bloqueante, primer uso y cronómetros olvidados. */
function Notices({ board }: { board: NowBoard }) {
  const { error, notice, setNotice, loading, catalogs, groups, now, act, settings } = board;
  return (
    <>
      {error ? (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      {notice ? <Banner tone="warn" text={notice} testID="notice" actions={<Button label="Entendido" variant="ghost" size="sm" onPress={() => setNotice(null)} />} /> : null}
      {!loading && catalogs.areas.length === 0 ? <FirstUse /> : null}
      <TimerBanners active={groups.active} now={now} act={act} staleHours={settings.staleTimerHours} />
    </>
  );
}

function NowMobile({ board }: { board: NowBoard }) {
  const { now, groups, activeTotal, todayTotal, catalogs, areaFilter, setAreaFilter, loading } = board;
  const { areaOf, requesterOf, workTypeOf, clientOf } = useLookups(board);
  const [showBacklog, setShowBacklog] = useState(false);
  const [first, ...rest] = groups.active;

  return (
    <ScreenShell testID="home" overlay={<Fab label="Nueva tarea" onPress={board.newTask} testID="new-task" />}>
      <View style={styles.header}>
        <View>
          <Text style={type.eyebrow}>{formatBusinessDayLabel(now, 'short')}</Text>
          <Text style={[type.h1, { marginTop: 2 }]} accessibilityRole="header">
            Ahora
          </Text>
        </View>
        <Text style={styles.todayMobile} testID="today">
          Hoy <Text style={styles.todayMono}>{formatHm(todayTotal)}</Text>
          {'\n'}
          {activeTotal} {activeTotal === 1 ? 'activa' : 'activas'}
        </Text>
      </View>

      <AreaChips areas={catalogs.areas} selected={areaFilter} onSelect={setAreaFilter} />
      <Notices board={board} />

      <View style={styles.section}>
        <SectionHeader title="Activas" count={groups.active.length} right={groups.active.length > 1 ? <Button label="Pausar todas" variant="ghost" size="sm" onPress={() => void board.pauseAll()} testID="pause-all" /> : null} />
        <View style={styles.stack} testID="section-active">
          {!first ? (
            <View testID="nothing-active">
              <Empty text={loading ? 'Cargando…' : 'Nada activo'} />
            </View>
          ) : (
            <>
              <ActiveCard task={first} now={now} area={areaOf(first)} requester={requesterOf(first)} workType={workTypeOf(first)} client={clientOf(first)} variant="hero" onPause={() => void board.pause(first)} onComplete={() => void board.complete(first)} onOpen={() => board.open(first)} staleHours={board.staleHoursOf(first)} onFixTimer={() => board.fixTimer(first)} />
              {rest.map((t) => (
                <ActiveCard key={t.id} task={t} now={now} area={areaOf(t)} requester={requesterOf(t)} workType={workTypeOf(t)} client={clientOf(t)} variant="compact" onPause={() => void board.pause(t)} onComplete={() => void board.complete(t)} onOpen={() => board.open(t)} staleHours={board.staleHoursOf(t)} onFixTimer={() => board.fixTimer(t)} />
              ))}
            </>
          )}
        </View>
      </View>

      <View style={styles.section}>
        <SectionHeader title="Pendientes" count={groups.pending.length} />
        <View testID="section-pending">
          <PendingList tasks={groups.pending} now={now} areaOf={areaOf} requesterOf={requesterOf} workTypeOf={workTypeOf} clientOf={clientOf} onActivate={(t) => void board.activate(t)} onOpen={board.open} />
        </View>
      </View>

      <View style={styles.stack}>
        <BacklogToggle count={groups.backlog.length} expanded={showBacklog} onToggle={() => setShowBacklog((v) => !v)} />
        <View testID="section-backlog">{showBacklog ? <BacklogRows tasks={groups.backlog} workTypeOf={workTypeOf} onStart={(t) => void board.start(t)} onOpen={board.open} /> : null}</View>
      </View>
    </ScreenShell>
  );
}

function NowDesktop({ board }: { board: NowBoard }) {
  const { now, groups, todayTotal, todayByArea, loading } = board;
  const { areaOf, requesterOf, workTypeOf, clientOf, withType, withClient } = useLookups(board);

  return (
    <ScreenShell testID="home">
      <View style={styles.headerDesktop}>
        <View>
          <Text style={type.eyebrow}>{formatBusinessDayLabel(now, 'long')}</Text>
          <Text style={[type.h1Desktop, { marginTop: 4 }]} accessibilityRole="header">
            Ahora
          </Text>
        </View>
        <View style={styles.headerRight}>
          <Text style={styles.todayDesktop} testID="today">
            Hoy: <Text style={styles.todayMono}>{formatHm(todayTotal)}</Text>
            {todayByArea.map(({ area, seconds }) => (
              <Text key={area.id}>
                {' '}· {area.name} <Text style={styles.todayMono}>{formatHm(seconds)}</Text>
              </Text>
            ))}
          </Text>
          <Button label="Nueva tarea" variant="primary" size="md" onPress={board.newTask} icon={<Plus size={16} color={colors.white} strokeWidth={2.2} />} style={styles.newTask} testID="new-task" />
        </View>
      </View>

      <Notices board={board} />

      <View style={styles.sectionDesktop}>
        <SectionHeader title="Activas" count={groups.active.length} right={groups.active.length > 1 ? <Button label="Pausar todas" variant="ghost" size="sm" onPress={() => void board.pauseAll()} testID="pause-all" /> : null} />
        <View style={styles.grid} testID="section-active">
          {groups.active.length === 0 ? (
            <View testID="nothing-active">
              <Empty text={loading ? 'Cargando…' : 'Nada activo'} />
            </View>
          ) : (
            groups.active.map((t, i) => (
              <ActiveCard key={t.id} task={t} now={now} area={areaOf(t)} requester={requesterOf(t)} workType={workTypeOf(t)} client={clientOf(t)} variant="grid" dark={i === 0} onPause={() => void board.pause(t)} onComplete={() => void board.complete(t)} onOpen={() => board.open(t)} staleHours={board.staleHoursOf(t)} onFixTimer={() => board.fixTimer(t)} />
            ))
          )}
        </View>
      </View>

      <View style={styles.columns}>
        <View style={[styles.sectionDesktop, styles.colPending, withClient && styles.colPendingWide]}>
          <SectionHeader title="Pendientes" count={groups.pending.length} />
          <View testID="section-pending">
            <PendingTable tasks={groups.pending} now={now} areaOf={areaOf} requesterOf={requesterOf} workTypeOf={workTypeOf} clientOf={clientOf} withType={withType} withClient={withClient} onActivate={(t) => void board.activate(t)} onOpen={board.open} />
          </View>
        </View>
        <View style={[styles.sectionDesktop, styles.colBacklog]}>
          <SectionHeader title="Por iniciar" count={groups.backlog.length} />
          <View testID="section-backlog">
            <BacklogRows tasks={groups.backlog} workTypeOf={workTypeOf} onStart={(t) => void board.start(t)} onOpen={board.open} />
          </View>
        </View>
      </View>
    </ScreenShell>
  );
}

/** Primer uso: sin áreas no se pueden crear tareas. Ofrece tres genéricas editables. */
function FirstUse() {
  const { act } = useBoard();
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  async function create() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    await act(() => q.createDefaultAreas());
    inFlight.current = false;
    setBusy(false);
  }
  return (
    <Card padding={16} style={styles.firstUse} testID="first-use">
      <Text style={type.h2}>Empecemos</Text>
      <Text style={type.body}>Cada tarea pertenece a un área. Puedes crear tres por defecto y renombrarlas después en Ajustes.</Text>
      <Button label={busy ? 'Creando…' : 'Crear Trabajo, Personal y Estudios'} variant="primary" disabled={busy} onPress={() => void create()} style={styles.firstUseButton} testID="create-default-areas" />
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  headerDesktop: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, justifyContent: 'space-between', alignItems: 'flex-end' },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 20 },
  newTask: { height: 42, borderRadius: 12 },
  todayMobile: { fontFamily: fonts.text, fontSize: 12, lineHeight: 17, color: colors.textSecondary, textAlign: 'right' },
  todayDesktop: { fontFamily: fonts.text, fontSize: 13, color: colors.textSecondary },
  todayMono: { fontFamily: fonts.mono, color: colors.text },
  section: { gap: 8 },
  sectionDesktop: { gap: 12 },
  stack: { gap: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  columns: { flexDirection: 'row', flexWrap: 'wrap', gap: 24, alignItems: 'flex-start' },
  // Base de 700: por debajo de ~1400 px de ventana "Por iniciar" baja y la tabla ocupa todo el
  // ancho; a 1440 y 1920 van lado a lado 3:1 (P-016 añadió Tipo; P-017 ajustó los anchos).
  colPending: { flexGrow: 3, flexBasis: 700, minWidth: 0 },
  // Con la columna Cliente (P-019) la tabla necesita ~900 px: "Por iniciar" baja hasta ~1700 px de ventana.
  colPendingWide: { flexBasis: 900 },
  colBacklog: { flexGrow: 1, flexBasis: 260, minWidth: 0 },
  firstUse: { gap: 10 },
  firstUseButton: { alignSelf: 'flex-start' },
  error: { fontFamily: fonts.text, fontSize: 14, color: colors.overdue },
});
