import { Pencil, Trash2 } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ScreenShell } from '@/components/ScreenShell';
import { AreaChip, Button, Card, Empty, FieldLabel, IconButton, Input, SectionHeader, SegmentedControl, Select, SettingRow, Switch } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { useBoard } from '@/hooks/useBoard';
import { STALE_TIMER_HOUR_OPTIONS, type OverlapMode } from '@/lib/board';
import { CLIENT_TYPE_LABELS, CLIENT_TYPES } from '@/lib/clients';
import { confirmAsync } from '@/lib/confirm';
import { MONTHS_ES } from '@/lib/calendar';
import * as q from '@/lib/queries';
import type { Area, Client, ClientType } from '@/lib/types';
import { useIsDesktop } from '@/theme/responsive';
import { AREA_PALETTE, colors, fonts, type } from '@/theme/tokens';

const MONTH_OPTIONS = MONTHS_ES.map((name, i) => ({ id: String(i + 1), name }));
const staleOption = (h: number) => ({ id: String(h), name: `${h} horas` });
const OVERLAP_OPTIONS: { value: OverlapMode; label: string }[] = [
  { value: 'split', label: 'Repartir el tiempo' },
  { value: 'full', label: 'Contar completo' },
];
const CLIENT_TYPE_OPTIONS = CLIENT_TYPES.map((t) => ({ value: t as ClientType | '', label: CLIENT_TYPE_LABELS[t] }));

/** Ajustes: CRUD de áreas (nombre, color, track_by_type, campos comerciales), solicitantes y tipos por área; catálogo de clientes con su tipo (P-019); mes de inicio del año fiscal (P-017); umbral del aviso de cronómetro olvidado (P-018). */
export default function SettingsScreen() {
  const desktop = useIsDesktop();
  const { user, signOut } = useAuth();
  const { catalogs, settings, act, error } = useBoard();
  const [selected, setSelected] = useState<string | null>(null);
  const [newAreaName, setNewAreaName] = useState('');
  const area = catalogs.areas.find((a) => a.id === selected) ?? catalogs.areas[0];
  // Un valor guardado fuera de la lista (la base acepta 1–48) también se muestra.
  const staleOptions = [...new Set([...STALE_TIMER_HOUR_OPTIONS, settings.staleTimerHours])].sort((a, b) => a - b).map(staleOption);

  async function addArea() {
    const ok = await act(() => q.createArea({ name: newAreaName, color: AREA_PALETTE[catalogs.areas.length % AREA_PALETTE.length], track_by_type: false }));
    if (ok) setNewAreaName('');
  }

  return (
    <ScreenShell testID="settings-screen" maxWidth={720}>
      <Text style={desktop ? type.h1Desktop : type.h1} accessibilityRole="header">
        Ajustes
      </Text>
      {error ? (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}

      <View style={styles.section}>
        <SectionHeader title="Áreas" count={catalogs.areas.length} />
        {catalogs.areas.length === 0 ? (
          <>
            <Empty text="Sin áreas todavía." />
            <Button label="Crear Trabajo, Personal y Estudios" variant="primary" onPress={() => void act(() => q.createDefaultAreas())} style={styles.selfStart} />
          </>
        ) : null}
        <View style={styles.wrap}>
          {catalogs.areas.map((a) => (
            <AreaChip key={a.id} name={a.name} color={a.color} shape="rounded" selected={area?.id === a.id} onPress={() => setSelected(a.id)} testID={`settings-area-${a.name}`} />
          ))}
        </View>
        <View style={styles.row}>
          <Input style={styles.grow} placeholder="Nueva área" value={newAreaName} onChangeText={setNewAreaName} maxLength={60} onSubmitEditing={() => void addArea()} accessibilityLabel="Nueva área" testID="new-area-name" />
          <Button label="Añadir" variant="primary" size="lg" onPress={() => void addArea()} disabled={newAreaName.trim() === ''} testID="add-area" />
        </View>
        {area ? <AreaEditor key={area.id} area={area} /> : null}
      </View>

      {catalogs.areas.some((a) => a.uses_commercial_fields) ? (
        <View style={styles.section} testID="clients-section">
          <SectionHeader title="Clientes" count={catalogs.clients.length} />
          <Card padding={14} style={styles.editor}>
            <Text style={type.caption}>Catálogo de las áreas con campos comerciales. El tipo se guarda en el cliente y vale para todas sus tareas: EU (usuario final), SI (integrador) u OEM.</Text>
            <ClientList clients={catalogs.clients} />
          </Card>
        </View>
      ) : null}

      <View style={styles.section}>
        <SectionHeader title="Reporte" />
        <Card padding={14} style={styles.editor}>
          <Select label="Mes en que empieza el año fiscal" value={String(settings.fiscalStartMonth)} options={MONTH_OPTIONS} onChange={(id) => id && void act(() => q.updateFiscalStartMonth(Number(id)))} testID="fiscal-start-month" />
          <Text style={type.caption}>Define los trimestres de «Q actual» en Completadas. Con octubre, Q1 va de octubre a diciembre y el año fiscal toma el nombre del año en que termina.</Text>
          <View style={styles.field}>
            <FieldLabel>Al traslapar tareas</FieldLabel>
            <SegmentedControl options={OVERLAP_OPTIONS} value={settings.overlapMode} onChange={(m) => m !== settings.overlapMode && void act(() => q.updateOverlapMode(m))} label="Al traslapar tareas" testID="overlap-mode" />
          </View>
          <Text style={type.caption} testID="overlap-mode-help">
            {settings.overlapMode === 'full'
              ? 'Cada tarea cuenta su tiempo completo aunque corra a la vez que otra: un día puede sumar más horas que las del reloj.'
              : 'Cuando dos tareas corren a la vez, el tiempo se reparte entre ellas: dos tareas juntas durante una hora cuentan 30 min cada una.'}{' '}
            Aplica a todo el reporte, también a periodos pasados.
          </Text>
        </Card>
      </View>

      <View style={styles.section}>
        <SectionHeader title="Cronómetro" />
        <Card padding={14} style={styles.editor}>
          <Select label="Avisar si un cronómetro lleva abierto" value={String(settings.staleTimerHours)} options={staleOptions} onChange={(id) => id && void act(() => q.updateStaleTimerHours(Number(id)))} testID="stale-timer-hours" />
          <Text style={type.caption}>La tarjeta de la tarea activa pregunta «¿lo dejaste prendido?» y deja corregir la hora de fin. Por defecto, 10 horas.</Text>
        </Card>
      </View>

      <View style={styles.section}>
        <SectionHeader title="Cuenta" />
        <Card padding={14} style={styles.account}>
          <Text style={type.body}>{user?.email}</Text>
          <Button label="Cerrar sesión" variant="secondary" size="sm" onPress={() => void signOut()} testID="sign-out" />
        </Card>
      </View>
    </ScreenShell>
  );
}

function AreaEditor({ area }: { area: Area }) {
  const { catalogs, act } = useBoard();
  const [name, setName] = useState(area.name);
  const lastSaved = useRef(area.name);
  function saveName() {
    if (name === lastSaved.current) return; // Enter + blur en el mismo render → un solo update
    lastSaved.current = name;
    void act(() => q.updateArea(area.id, { name }));
  }
  const requesters = catalogs.requesters.filter((r) => r.area_id === area.id);
  const workTypes = catalogs.workTypes.filter((w) => w.area_id === area.id);

  async function remove() {
    if (await confirmAsync('Borrar área', `Se borra "${area.name}" con sus solicitantes y tipos. Si tiene tareas, no se puede borrar.`, 'Borrar')) {
      await act(() => q.deleteArea(area.id));
    }
  }

  return (
    <Card padding={14} style={styles.editor} testID="area-editor">
      <View style={styles.field}>
        <FieldLabel>Nombre</FieldLabel>
        <Input value={name} onChangeText={setName} maxLength={60} onBlur={saveName} onSubmitEditing={saveName} accessibilityLabel="Nombre del área" testID="area-name" />
      </View>
      <View style={styles.field}>
        <FieldLabel>Color</FieldLabel>
        <View style={styles.wrap} accessibilityRole="radiogroup" accessibilityLabel="Color del área">
          {AREA_PALETTE.map((c, i) => (
            <Pressable key={c} onPress={() => void act(() => q.updateArea(area.id, { color: c }))} accessibilityRole="radio" accessibilityLabel={`Color ${i + 1}`} accessibilityState={{ checked: area.color === c }} hitSlop={6} style={[styles.swatch, area.color === c && styles.swatchSelected]} testID={`area-color-${i + 1}`}>
              <View style={[styles.swatchDot, { backgroundColor: c }]} />
            </Pressable>
          ))}
        </View>
      </View>
      <SettingRow title="Clasificar tareas por tipo de trabajo" description="Pide un tipo al crear tareas y muestra las horas del área en Ahora." control={<Switch value={area.track_by_type} onValueChange={(v) => void act(() => q.updateArea(area.id, { track_by_type: v }))} label="Clasificar tareas por tipo de trabajo" testID="track-by-type" />} />

      <SettingRow title="Esta área usa campos comerciales" description="Pide Cliente, tipo de cliente (EU · SI · OEM) y oportunidad en sus tareas, y los desglosa en el reporte." control={<Switch value={!!area.uses_commercial_fields} onValueChange={(v) => void act(() => q.updateArea(area.id, { uses_commercial_fields: v }))} label="Esta área usa campos comerciales" testID="uses-commercial" />} />

      <CatalogList title="Solicitantes" items={requesters} onAdd={(n) => act(() => q.createRequester(area.id, n))} onRename={(id, n) => act(() => q.renameRequester(id, n))} onDelete={(id) => act(() => q.deleteRequester(id))} testID="requesters" />
      {area.track_by_type ? (
        <CatalogList title="Tipos de trabajo" items={workTypes} onAdd={(n) => act(() => q.createWorkType(area.id, n))} onRename={(id, n) => act(() => q.renameWorkType(id, n))} onDelete={(id) => act(() => q.deleteWorkType(id))} testID="work-types" />
      ) : null}

      <Button label="Borrar área" variant="danger" size="sm" onPress={() => void remove()} style={styles.selfStart} testID="delete-area" />
    </Card>
  );
}

/** Catálogo de clientes: alta, renombrar, borrar y tipo con la etiqueta completa. */
function ClientList({ clients }: { clients: Client[] }) {
  const { act } = useBoard();
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  async function add() {
    if (await act(() => q.createClient(draft))) setDraft('');
  }
  async function remove(c: Client) {
    if (await confirmAsync('Borrar cliente', `Se borra "${c.name}" del catálogo. Sus tareas se conservan, sin cliente.`, 'Borrar')) await act(() => q.deleteClient(c.id));
  }
  return (
    <View style={styles.field} testID="clients">
      {clients.length === 0 ? <Empty text="Ninguno todavía." /> : null}
      {clients.map((c) => (
        <View key={c.id} style={styles.clientBlock} testID={`client-row-${c.id}`}>
          <View style={styles.itemRow}>
            {editing?.id === c.id ? (
              <>
                <Input style={styles.grow} value={editing.name} onChangeText={(v) => setEditing({ id: c.id, name: v })} maxLength={120} autoFocus accessibilityLabel={`Nuevo nombre de ${c.name}`} />
                <Button
                  label="Guardar"
                  variant="primary"
                  onPress={async () => {
                    if (await act(() => q.updateClient(c.id, { name: editing.name }))) setEditing(null);
                  }}
                />
                <Button label="Cancelar" variant="ghost" onPress={() => setEditing(null)} />
              </>
            ) : (
              <>
                <Text style={[type.body, styles.grow]} numberOfLines={1}>
                  {c.name}
                </Text>
                <IconButton icon={Pencil} label={`Renombrar ${c.name}`} variant="ghost" size={36} onPress={() => setEditing({ id: c.id, name: c.name })} />
                <IconButton icon={Trash2} label={`Borrar ${c.name}`} variant="ghost" size={36} onPress={() => void remove(c)} />
              </>
            )}
          </View>
          <SegmentedControl options={CLIENT_TYPE_OPTIONS} value={c.client_type ?? ''} onChange={(t) => void act(() => q.updateClient(c.id, { client_type: t === '' || t === c.client_type ? null : t }))} label={`Tipo de ${c.name}`} testID={`client-type-${c.id}`} />
        </View>
      ))}
      <View style={styles.row}>
        <Input style={styles.grow} placeholder="Nuevo cliente" value={draft} onChangeText={setDraft} maxLength={120} onSubmitEditing={() => void add()} accessibilityLabel="Nuevo cliente" testID="new-client-name" />
        <Button label="Añadir" size="lg" onPress={() => void add()} disabled={draft.trim() === ''} testID="add-client" />
      </View>
    </View>
  );
}

function CatalogList({
  title,
  items,
  onAdd,
  onRename,
  onDelete,
  testID,
}: {
  title: string;
  items: { id: string; name: string }[];
  onAdd: (name: string) => Promise<boolean>;
  onRename: (id: string, name: string) => Promise<boolean>;
  onDelete: (id: string) => Promise<boolean>;
  testID: string;
}) {
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  async function add() {
    if (await onAdd(draft)) setDraft('');
  }
  return (
    <View style={styles.field} testID={testID}>
      <FieldLabel>{title}</FieldLabel>
      {items.length === 0 ? <Empty text="Ninguno todavía." /> : null}
      {items.map((it) => (
        <View key={it.id} style={styles.itemRow}>
          {editing?.id === it.id ? (
            <>
              <Input style={styles.grow} value={editing.name} onChangeText={(v) => setEditing({ id: it.id, name: v })} maxLength={80} autoFocus accessibilityLabel={`Nuevo nombre de ${it.name}`} />
              <Button
                label="Guardar"
                variant="primary"
                onPress={async () => {
                  if (await onRename(it.id, editing.name)) setEditing(null);
                }}
              />
              <Button label="Cancelar" variant="ghost" onPress={() => setEditing(null)} />
            </>
          ) : (
            <>
              <Text style={[type.body, styles.grow]} numberOfLines={1}>
                {it.name}
              </Text>
              <IconButton icon={Pencil} label={`Renombrar ${it.name}`} variant="ghost" size={36} onPress={() => setEditing({ id: it.id, name: it.name })} />
              <IconButton icon={Trash2} label={`Borrar ${it.name}`} variant="ghost" size={36} onPress={() => void onDelete(it.id)} />
            </>
          )}
        </View>
      ))}
      <View style={styles.row}>
        <Input style={styles.grow} placeholder={`Nuevo en ${title.toLowerCase()}`} value={draft} onChangeText={setDraft} maxLength={80} onSubmitEditing={() => void add()} accessibilityLabel={`Nuevo en ${title.toLowerCase()}`} />
        <Button label="Añadir" size="lg" onPress={() => void add()} disabled={draft.trim() === ''} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 10 },
  field: { gap: 6 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, paddingLeft: 12, borderRadius: 10, backgroundColor: colors.background },
  grow: { flex: 1 },
  clientBlock: { gap: 6 },
  editor: { gap: 14 },
  swatch: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: 'transparent' },
  swatchSelected: { borderColor: colors.navy },
  swatchDot: { width: 22, height: 22, borderRadius: 11 },
  account: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  selfStart: { alignSelf: 'flex-start' },
  error: { fontFamily: fonts.text, fontSize: 14, color: colors.overdue },
});
