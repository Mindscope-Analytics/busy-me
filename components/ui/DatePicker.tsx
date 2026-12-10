import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { Sheet } from '@/components/ui/Sheet';
import { longDateLabel, monthGrid, monthLabel, shiftMonth, WEEKDAYS_ES, yearMonthOf, type YearMonth } from '@/lib/calendar';
import { formatWeekdayDate, toBusinessDate } from '@/lib/time';
import { colors, fonts, radius } from '@/theme/tokens';

export interface CalendarMonthProps {
  /** 'YYYY-MM-DD' seleccionada. */
  value: string | null;
  onSelect: (ymd: string) => void;
  /** Selección múltiple: días marcados además de `value` (P-019, "Agregar días"). */
  selectedDays?: string[];
  /** Hoy (America/Mexico_City). Resaltado con borde cerulean. */
  today: string;
  /** Último día elegible ('YYYY-MM-DD'); los posteriores se deshabilitan. */
  max?: string;
  testID: string;
}

/**
 * Calendario mensual: semana que empieza en lunes, nombres en español, hoy con borde cerulean,
 * seleccionado en cerulean, navegación de mes. Una sola implementación JS (web y Android).
 */
export function CalendarMonth({ value, onSelect, selectedDays, today, max, testID }: CalendarMonthProps) {
  const [ym, setYm] = useState<YearMonth>(() => yearMonthOf(value ?? today));
  useEffect(() => {
    if (value) setYm(yearMonthOf(value));
  }, [value]);
  const rows = monthGrid(ym);
  return (
    <View style={styles.calendar} testID={testID}>
      <View style={styles.monthBar}>
        <IconButton icon={ChevronLeft} label="Mes anterior" variant="subtle" size={36} onPress={() => setYm((m) => shiftMonth(m, -1))} testID={`${testID}-prev`} />
        <Text style={styles.monthTitle} accessibilityRole="header" testID={`${testID}-month`}>
          {monthLabel(ym)}
        </Text>
        <IconButton icon={ChevronRight} label="Mes siguiente" variant="subtle" size={36} onPress={() => setYm((m) => shiftMonth(m, 1))} testID={`${testID}-next`} />
      </View>
      <View style={styles.week}>
        {WEEKDAYS_ES.map((d) => (
          <Text key={d} style={styles.weekday}>
            {d}
          </Text>
        ))}
      </View>
      {rows.map((row, i) => (
        <View key={i} style={styles.week}>
          {row.map((ymd, j) => {
            if (!ymd) return <View key={`e-${j}`} style={styles.cell} />;
            const selected = ymd === value || (selectedDays?.includes(ymd) ?? false);
            const isToday = ymd === today;
            const disabled = max !== undefined && ymd > max;
            return (
              <Pressable
                key={ymd}
                onPress={() => onSelect(ymd)}
                disabled={disabled}
                accessibilityRole="button"
                accessibilityLabel={longDateLabel(ymd)}
                accessibilityState={{ selected, disabled }}
                hitSlop={2}
                testID={`${testID}-day-${ymd}`}
                style={[styles.cell, styles.day, isToday && styles.today, selected && styles.selected, disabled && styles.disabled]}
              >
                <Text style={[styles.dayText, isToday && styles.todayText, selected && styles.selectedText]}>{Number(ymd.slice(8))}</Text>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

export interface DatePickerProps {
  value: string | null;
  onChange: (ymd: string | null) => void;
  /** Título de la hoja y nombre accesible del control. */
  label: string;
  placeholder?: string;
  /** Ofrece "Sin fecha". */
  clearable?: boolean;
  /** Último día elegible ('YYYY-MM-DD'). */
  max?: string;
  /** chip: chip tintado compacto (Vence). field: control ancho con etiqueta, como Select. */
  variant?: 'chip' | 'field';
  /** Hoy en America/Mexico_City; inyectable en tests. */
  today?: string;
  disabled?: boolean;
  /** Base de los testID: `${testID}` (disparador), `${testID}-calendar`, `-calendar-day-<ymd>`, `-clear`. */
  testID: string;
}

/** Selector de fecha: al tocar el chip abre un calendario (hoja inferior en celular, diálogo en escritorio). */
export function DatePicker({ value, onChange, label, placeholder = 'Fecha', clearable, max, variant = 'chip', today, disabled, testID }: DatePickerProps) {
  const [open, setOpen] = useState(false);
  const todayYmd = today ?? toBusinessDate(new Date());
  const display = value ? formatWeekdayDate(value) || value : placeholder;
  const chip = variant === 'chip';
  return (
    <View style={!chip && styles.field}>
      {!chip ? (
        <Text style={styles.label} nativeID={`${testID}-label`}>
          {label}
        </Text>
      ) : null}
      <Pressable
        onPress={() => setOpen(true)}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value ? longDateLabel(value) : placeholder}`}
        accessibilityState={{ expanded: open, selected: !!value, disabled: !!disabled }}
        testID={testID}
        style={({ pressed }) => [chip ? styles.chip : styles.trigger, chip && value && styles.chipSelected, pressed && styles.pressed, disabled && styles.disabled]}
      >
        <Calendar size={14} color={chip ? colors.ceruleanHover : colors.textSecondary} strokeWidth={2} />
        <Text style={[chip ? styles.chipText : styles.triggerText, !chip && !value && styles.placeholder]} numberOfLines={1}>
          {display}
        </Text>
      </Pressable>
      <Sheet visible={open} onClose={() => setOpen(false)} title={label} testID={`${testID}-sheet`} scroll={false}>
        <CalendarMonth
          value={value}
          today={todayYmd}
          max={max}
          testID={`${testID}-calendar`}
          onSelect={(ymd) => {
            onChange(ymd);
            setOpen(false);
          }}
        />
        <View style={styles.actions}>
          {clearable ? (
            <Button
              label="Sin fecha"
              variant="ghost"
              size="sm"
              onPress={() => {
                onChange(null);
                setOpen(false);
              }}
              testID={`${testID}-clear`}
            />
          ) : (
            <View />
          )}
          <Button
            label="Hoy"
            variant="tint"
            size="sm"
            disabled={max !== undefined && todayYmd > max}
            onPress={() => {
              onChange(todayYmd);
              setOpen(false);
            }}
            testID={`${testID}-today`}
          />
        </View>
      </Sheet>
    </View>
  );
}

const CELL = 40;

const styles = StyleSheet.create({
  field: { gap: 6, flex: 1, minWidth: 0 },
  label: { fontFamily: fonts.textSemiBold, fontSize: 12, lineHeight: 16, color: colors.textSecondary },
  chip: { height: 34, paddingHorizontal: 10, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.ceruleanTint, backgroundColor: colors.ceruleanTint, flexDirection: 'row', alignItems: 'center', gap: 6 },
  chipSelected: { borderColor: colors.cerulean },
  chipText: { fontFamily: fonts.textSemiBold, fontSize: 13, color: colors.ceruleanHover },
  trigger: { height: 44, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', gap: 8 },
  triggerText: { fontFamily: fonts.text, fontSize: 14, color: colors.text, flexShrink: 1 },
  placeholder: { color: colors.textSecondary },
  pressed: { opacity: 0.8 },
  disabled: { opacity: 0.5 },
  calendar: { gap: 4 },
  monthBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  monthTitle: { fontFamily: fonts.textSemiBold, fontSize: 15, color: colors.text },
  week: { flexDirection: 'row', justifyContent: 'space-between' },
  weekday: { width: CELL, textAlign: 'center', fontFamily: fonts.textMedium, fontSize: 11, color: colors.textSecondary, textTransform: 'uppercase', paddingVertical: 4 },
  cell: { width: CELL, height: CELL },
  day: { borderRadius: CELL / 2, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'transparent' },
  dayText: { fontFamily: fonts.text, fontSize: 14, color: colors.text },
  today: { borderColor: colors.cerulean },
  todayText: { color: colors.ceruleanHover, fontFamily: fonts.textSemiBold },
  selected: { backgroundColor: colors.cerulean, borderColor: colors.cerulean },
  selectedText: { color: colors.white, fontFamily: fonts.textSemiBold },
  actions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 },
});
