import { router } from 'expo-router';
import { Calendar, Plus } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AreaChip, Button, Card, FieldLabel, IconButton, Input, SegmentedControl, Select, SettingRow, SheetFrame, Switch } from '@/components/ui';
import { useBoard } from '@/hooks/useBoard';
import * as q from '@/lib/queries';
import { addDays, formatWeekdayDate, isValidYmd, nextFriday, toBusinessDate } from '@/lib/time';
import type { Priority } from '@/lib/types';
import { AREA_PALETTE, colors, fonts, radius } from '@/theme/tokens';

const PRIORITIES = [
  { value: 1 as Priority, label: 'Alta', color: colors.overdue },
  { value: 2 as Priority, label: 'Media' },
  { value: 3 as Priority, label: 'Baja' },
];

/**
 * Alta de tarea en una hoja (inferior en celular, diálogo en escritorio). Nace en "Por iniciar";
 * con el interruptor encendido pasa a Pendientes sin arrancar el cronómetro (P-010).
 * Solicitante y tipo se eligen en un Select que permite crear en línea; el área también.
 */
export default function NewTaskScreen() {
  const { catalogs, refresh, setNotice } = useBoard();
  const today = toBusinessDate(new Date());

  const [title, setTitle] = useState('');
  const [areaId, setAreaId] = useState<string | null>(catalogs.areas[0]?.id ?? null);
  const [requesterId, setRequesterId] = useState<string | null>(null);
  const [workTypeId, setWorkTypeId] = useState<string | null>(null);
  const [due, setDue] = useState('');
  const [dueOpen, setDueOpen] = useState(false);
  const [priority, setPriority] = useState<Priority>(2);
  const [startNow, setStartNow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [newArea, setNewArea] = useState<{ name: string; color: string; track: boolean } | null>(null);

  // Si la hoja se abre antes de que lleguen los catálogos, toma la primera área al llegar.
  useEffect(() => {
    if (areaId === null && catalogs.areas[0]) setAreaId(catalogs.areas[0].id);
  }, [areaId, catalogs.areas]);
  const area = useMemo(() => catalogs.areas.find((a) => a.id === areaId), [catalogs.areas, areaId]);
  const requesters = useMemo(() => catalogs.requesters.filter((r) => r.area_id === areaId), [catalogs.requesters, areaId]);
  const workTypes = useMemo(() => catalogs.workTypes.filter((w) => w.area_id === areaId), [catalogs.workTypes, areaId]);

  function pickArea(id: string) {
    setAreaId(id);
    setRequesterId(null);
    setWorkTypeId(null);
  }

  // Guarda contra reentrada: Enter dos veces antes de que `busy` se pinte lanzaría dos inserts.
  const inFlight = useRef(false);
  async function run<T>(fn: () => Promise<T>): Promise<T | undefined> {
    if (inFlight.current) return undefined;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      const r = await fn();
      await refresh();
      return r;
    } catch (e) {
      setError(q.errorMessage(e));
      return undefined;
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function saveArea() {
    if (!newArea) return;
    const created = await run(() => q.createArea({ name: newArea.name, color: newArea.color, track_by_type: newArea.track }));
    if (created) {
      pickArea(created.id);
      setNewArea(null);
    }
  }
  const createRequester = async (name: string) => (areaId ? (await run(() => q.createRequester(areaId, name)))?.id ?? null : null);
  const createWorkType = async (name: string) => (areaId ? (await run(() => q.createWorkType(areaId, name)))?.id ?? null : null);

  async function save() {
    if (!areaId) return setError('Elige o crea un área.');
    if (due !== '' && !isValidYmd(due)) return setError('Fecha inválida (AAAA-MM-DD).');
    const created = await run(() =>
      q.createTask(
        {
          title,
          area_id: areaId,
          requester_id: requesterId,
          work_type_id: area?.track_by_type ? workTypeId : null,
          project_id: null,
          due_date: due === '' ? null : due,
          priority,
          notes: null,
        },
        startNow
      )
    );
    if (created) {
      if (created.startError) setNotice(created.startError);
      router.back();
    }
  }

  const quick = [
    { label: 'Hoy', value: today },
    { label: 'Mañana', value: addDays(today, 1) },
    { label: 'Viernes', value: nextFriday(today) },
  ];
  const dueIsQuick = quick.some((d) => d.value === due);
  const toggleDue = (v: string) => setDue((cur) => (cur === v ? '' : v));

  return (
    <View style={styles.backdrop}>
      <SheetFrame
        title="Nueva tarea"
        onClose={() => router.back()}
        testID="new-task-form"
        footer={
          <View style={styles.footer}>
            {error ? (
              <Text style={styles.error} accessibilityRole="alert">
                {error}
              </Text>
            ) : null}
            <Button label={busy ? 'Guardando…' : startNow ? 'Guardar e iniciar' : 'Guardar en Por iniciar'} variant="primary" size="lg" onPress={() => void save()} disabled={busy} testID="save-task" />
          </View>
        }
      >
        <View style={styles.field}>
          <FieldLabel>Título</FieldLabel>
          <Input testID="title" placeholder="¿Qué hay que hacer?" value={title} onChangeText={setTitle} autoFocus maxLength={200} onSubmitEditing={() => void save()} accessibilityLabel="Título" />
        </View>

        <View style={styles.field}>
          <FieldLabel>Área</FieldLabel>
          <View style={styles.wrap}>
            {catalogs.areas.map((a) => (
              <AreaChip key={a.id} name={a.name} color={a.color} shape="rounded" selected={a.id === areaId} onPress={() => pickArea(a.id)} testID={`area-${a.name}`} />
            ))}
            <IconButton icon={Plus} label="Nueva área" variant="dashed" size={36} onPress={() => setNewArea({ name: '', color: AREA_PALETTE[catalogs.areas.length % AREA_PALETTE.length], track: false })} testID="new-area" />
          </View>
          {newArea ? (
            <Card padding={12} style={styles.inline} testID="new-area-form">
              <Input placeholder="Nombre del área" value={newArea.name} onChangeText={(v) => setNewArea({ ...newArea, name: v })} maxLength={60} accessibilityLabel="Nombre del área" testID="new-area-name" />
              <View style={styles.wrap} accessibilityRole="radiogroup" accessibilityLabel="Color del área">
                {AREA_PALETTE.map((c, i) => (
                  <Pressable key={c} onPress={() => setNewArea({ ...newArea, color: c })} accessibilityRole="radio" accessibilityLabel={`Color ${i + 1}`} accessibilityState={{ checked: newArea.color === c }} hitSlop={6} style={[styles.swatch, newArea.color === c && styles.swatchSelected]}>
                    <View style={[styles.swatchDot, { backgroundColor: c }]} />
                  </Pressable>
                ))}
              </View>
              <SettingRow title="Clasificar por tipo de trabajo" nativeID="new-area-track" control={<Switch value={newArea.track} onValueChange={(v) => setNewArea({ ...newArea, track: v })} label="Clasificar por tipo de trabajo" />} />
              <View style={styles.actions}>
                <Button label="Cancelar" variant="ghost" onPress={() => setNewArea(null)} />
                <Button label="Guardar área" variant="primary" onPress={() => void saveArea()} disabled={busy} testID="save-area" />
              </View>
            </Card>
          ) : null}
        </View>

        {areaId ? (
          <View style={styles.twoCols}>
            <Select label="Solicitante" value={requesterId} options={requesters} onChange={setRequesterId} noneLabel="Nadie" onCreate={createRequester} createPlaceholder="Nombre del solicitante" testID="requester" />
            {area?.track_by_type ? <Select label="Tipo de trabajo" value={workTypeId} options={workTypes} onChange={setWorkTypeId} noneLabel="Sin tipo" onCreate={createWorkType} createPlaceholder="Nombre del tipo" testID="work-type" /> : null}
          </View>
        ) : null}

        <View style={styles.field}>
          <FieldLabel>Vence</FieldLabel>
          <View style={styles.wrap}>
            {quick.map((d) => (
              <Pressable key={d.label} onPress={() => toggleDue(d.value)} accessibilityRole="button" accessibilityLabel={d.label} accessibilityState={{ selected: due === d.value }} style={[styles.dateChip, due === d.value && styles.dateChipSelected]} testID={`due-${d.label}`}>
                <Text style={[styles.dateChipText, due === d.value && styles.dateChipTextSelected]}>{d.label}</Text>
              </Pressable>
            ))}
            <Pressable onPress={() => setDueOpen((v) => !v)} accessibilityRole="button" accessibilityLabel="Elegir fecha" accessibilityState={{ expanded: dueOpen, selected: due !== '' && !dueIsQuick }} style={[styles.dateChip, styles.dateChipTint]} testID="due-pick">
              <Calendar size={14} color={colors.ceruleanHover} strokeWidth={2} />
              <Text style={[styles.dateChipText, styles.dateChipTintText]}>{due !== '' && !dueIsQuick ? formatWeekdayDate(due) || due : 'Fecha'}</Text>
            </Pressable>
          </View>
          {dueOpen ? <Input testID="due" placeholder="AAAA-MM-DD" value={due} onChangeText={setDue} autoCapitalize="none" maxLength={10} accessibilityLabel="Fecha de vencimiento" /> : null}
        </View>

        <View style={styles.field}>
          <FieldLabel>Prioridad</FieldLabel>
          <SegmentedControl options={PRIORITIES} value={priority} onChange={setPriority} label="Prioridad" testID="priority" />
        </View>

        <SettingRow title="Iniciar al guardar" description="Pasa a Pendientes. No arranca el cronómetro." nativeID="start-now-label" control={<Switch value={startNow} onValueChange={setStartNow} label="Iniciar al guardar" testID="start-now" />} />
      </SheetFrame>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(15,27,45,0.55)' },
  field: { gap: 6 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  twoCols: { flexDirection: 'row', gap: 10 },
  inline: { gap: 10, marginTop: 4 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  swatch: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: 'transparent' },
  swatchSelected: { borderColor: colors.navy },
  swatchDot: { width: 20, height: 20, borderRadius: 10 },
  dateChip: { height: 34, paddingHorizontal: 10, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, flexDirection: 'row', alignItems: 'center', gap: 6 },
  dateChipSelected: { backgroundColor: colors.navy, borderColor: colors.navy },
  dateChipTint: { backgroundColor: colors.ceruleanTint, borderColor: colors.ceruleanTint },
  dateChipText: { fontFamily: fonts.text, fontSize: 13, color: colors.text },
  dateChipTextSelected: { color: colors.onNavy, fontFamily: fonts.textMedium },
  dateChipTintText: { color: colors.ceruleanHover, fontFamily: fonts.textSemiBold },
  footer: { gap: 8 },
  error: { fontFamily: fonts.text, fontSize: 13, color: colors.overdue },
});
