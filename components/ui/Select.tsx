import { Check, ChevronDown, Plus } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { normalizeText } from '@/lib/search';
import { colors, fonts, radius } from '@/theme/tokens';

export interface SelectOption {
  id: string;
  name: string;
}

export interface SelectProps {
  /** Etiqueta visible encima del control. */
  label: string;
  value: string | null;
  options: SelectOption[];
  onChange: (id: string | null) => void;
  /** Texto de la opción "ninguno" (p. ej. "Nadie"). Sin ella, el valor es obligatorio. */
  noneLabel?: string;
  placeholder?: string;
  /** "+ Nuevo" al final de la lista: crea y selecciona. Resuelve con el id creado o null si falló. */
  onCreate?: (name: string) => Promise<string | null>;
  createLabel?: string;
  createPlaceholder?: string;
  disabled?: boolean;
  /**
   * Autocompletar (P-019): un campo arriba de la lista filtra las opciones sin acentos ni mayúsculas
   * (`${testID}-search`); si lo escrito no coincide con ninguna y hay onCreate, se ofrece agregarlo
   * tal cual (`${testID}-add`).
   */
  searchable?: boolean;
  searchPlaceholder?: string;
  /** Base de los testID: `${testID}` (disparador), `${testID}-option-<id>`, `${testID}-new`, `-new-name`, `-new-save`. */
  testID: string;
}

/** Selector: botón que abre una lista (Sheet) con las opciones y "+ Nuevo" dentro de la lista. */
export function Select({ label, value, options, onChange, noneLabel, placeholder = 'Elegir…', onCreate, createLabel = '+ Nuevo', createPlaceholder = 'Nombre', disabled, searchable, searchPlaceholder = 'Buscar…', testID }: SelectProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const needle = searchable ? normalizeText(query) : '';
  const shown = needle ? options.filter((o) => normalizeText(o.name).includes(needle)) : options;
  const exact = needle !== '' && options.some((o) => normalizeText(o.name) === needle);
  const current = options.find((o) => o.id === value);
  const display = current?.name ?? (value === null && noneLabel ? noneLabel : placeholder);

  function close() {
    setOpen(false);
    setDraft(null);
    setQuery('');
  }
  function pick(id: string | null) {
    onChange(id);
    close();
  }
  async function create(nameToCreate: string | null = draft) {
    if (!onCreate || nameToCreate === null || nameToCreate.trim() === '' || busy) return;
    setBusy(true);
    try {
      const id = await onCreate(nameToCreate.trim());
      if (id) pick(id);
    } finally {
      setBusy(false); // aunque onCreate lance, "Guardar" vuelve a habilitarse (claude-review PR 12)
    }
  }

  return (
    <View style={styles.field}>
      <Text style={styles.label} nativeID={`${testID}-label`}>
        {label}
      </Text>
      <Pressable
        onPress={() => setOpen(true)}
        disabled={disabled}
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${display}`}
        accessibilityState={{ expanded: open, disabled: !!disabled }}
        style={({ pressed }) => [styles.trigger, pressed && styles.pressed, disabled && styles.disabled]}
      >
        <Text style={[styles.value, !current && !(value === null && noneLabel) && styles.placeholder]} numberOfLines={1}>
          {display}
        </Text>
        <ChevronDown size={14} color={colors.textSecondary} strokeWidth={2} />
      </Pressable>

      <Sheet visible={open} onClose={close} title={label} testID={`${testID}-list`} scroll>
        <View style={styles.list}>
          {searchable ? (
            <TextInput
              style={styles.search}
              placeholder={searchPlaceholder}
              placeholderTextColor={colors.textSecondary}
              value={query}
              onChangeText={setQuery}
              maxLength={120}
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel={searchPlaceholder}
              testID={`${testID}-search`}
            />
          ) : null}
          {noneLabel && !needle ? <Option label={noneLabel} selected={value === null} onPress={() => pick(null)} testID={`${testID}-option-none`} /> : null}
          {shown.map((o) => (
            <Option key={o.id} label={o.name} selected={o.id === value} onPress={() => pick(o.id)} testID={`${testID}-option-${o.id}`} />
          ))}
          {options.length === 0 && !noneLabel ? <Text style={styles.empty}>Ninguno todavía.</Text> : null}
          {needle && shown.length === 0 ? <Text style={styles.empty}>Ninguno coincide.</Text> : null}
          {onCreate && needle && !exact ? (
            <Pressable onPress={() => void create(query)} disabled={busy} accessibilityRole="button" accessibilityLabel={`Agregar ${query.trim()}`} testID={`${testID}-add`} style={({ pressed }) => [styles.option, styles.create, pressed && styles.pressed]}>
              <Plus size={16} color={colors.ceruleanHover} strokeWidth={2} />
              <Text style={styles.createText} numberOfLines={1}>
                {busy ? 'Guardando…' : `Agregar «${query.trim()}»`}
              </Text>
            </Pressable>
          ) : onCreate && !needle ? (
            draft === null ? (
              <Pressable onPress={() => setDraft('')} accessibilityRole="button" accessibilityLabel={createLabel} testID={`${testID}-new`} style={({ pressed }) => [styles.option, styles.create, pressed && styles.pressed]}>
                <Plus size={16} color={colors.ceruleanHover} strokeWidth={2} />
                <Text style={styles.createText}>{createLabel.replace(/^\+\s*/, '')}</Text>
              </Pressable>
            ) : (
              <View style={styles.createForm}>
                <TextInput
                  style={styles.input}
                  placeholder={createPlaceholder}
                  placeholderTextColor={colors.textSecondary}
                  value={draft}
                  onChangeText={setDraft}
                  maxLength={80}
                  autoFocus
                  onSubmitEditing={() => void create()}
                  accessibilityLabel={createPlaceholder}
                  testID={`${testID}-new-name`}
                />
                <View style={styles.createActions}>
                  <Button label="Cancelar" variant="ghost" onPress={() => setDraft(null)} />
                  <Button label={busy ? 'Guardando…' : 'Guardar'} variant="primary" onPress={() => void create()} disabled={busy || draft.trim() === ''} testID={`${testID}-new-save`} />
                </View>
              </View>
            )
          ) : null}
        </View>
      </Sheet>
    </View>
  );
}

function Option({ label, selected, onPress, testID }: { label: string; selected: boolean; onPress: () => void; testID: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected }} testID={testID} style={({ pressed }) => [styles.option, pressed && styles.pressed]}>
      <Text style={[styles.optionText, selected && styles.optionTextSelected]} numberOfLines={1}>
        {label}
      </Text>
      {selected ? <Check size={16} color={colors.ceruleanHover} strokeWidth={2.2} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6, flex: 1, minWidth: 0 },
  label: { fontFamily: fonts.textSemiBold, fontSize: 12, lineHeight: 16, color: colors.textSecondary },
  trigger: { height: 44, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  value: { fontFamily: fonts.text, fontSize: 14, color: colors.text, flexShrink: 1 },
  placeholder: { color: colors.textSecondary },
  pressed: { opacity: 0.8 },
  disabled: { opacity: 0.5 },
  list: { gap: 2 },
  option: { minHeight: 44, borderRadius: radius.sm, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  optionText: { fontFamily: fonts.text, fontSize: 15, color: colors.text, flexShrink: 1 },
  optionTextSelected: { fontFamily: fonts.textSemiBold },
  search: { height: 44, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, marginBottom: 6, fontFamily: fonts.text, fontSize: 15, color: colors.text, backgroundColor: colors.surface },
  empty: { fontFamily: fonts.text, fontSize: 13, color: colors.textSecondary, paddingHorizontal: 12, paddingVertical: 8 },
  create: { justifyContent: 'flex-start', borderTopWidth: 1, borderTopColor: colors.divider, borderRadius: 0, marginTop: 4, paddingTop: 4 },
  createText: { fontFamily: fonts.textSemiBold, fontSize: 14, color: colors.ceruleanHover },
  createForm: { gap: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.divider, marginTop: 4 },
  input: { height: 46, borderRadius: radius.md, borderWidth: 2, borderColor: colors.cerulean, paddingHorizontal: 12, fontFamily: fonts.text, fontSize: 15, color: colors.text, backgroundColor: colors.surface },
  createActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
});
