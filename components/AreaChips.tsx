import { ScrollView, StyleSheet } from 'react-native';
import { AreaChip } from '@/components/ui';
import type { Area } from '@/lib/types';

/** Filtro por área: "Todas" + un chip por área con su punto de color. Oculto con menos de dos áreas. */
export function AreaChips({ areas, selected, onSelect }: { areas: Area[]; selected: string | null; onSelect: (id: string | null) => void }) {
  if (areas.length < 2) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} style={styles.scroll} testID="area-filter" accessibilityLabel="Filtrar por área">
      <AreaChip name="Todas" selected={selected === null} onPress={() => onSelect(null)} />
      {areas.map((a) => (
        <AreaChip key={a.id} name={a.name} color={a.color} selected={selected === a.id} onPress={() => onSelect(selected === a.id ? null : a.id)} />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({ scroll: { flexGrow: 0 }, row: { gap: 8 } });
