import { StyleSheet, View } from 'react-native';
import { AreaChip } from '@/components/ui';
import type { Area } from '@/lib/types';

/**
 * Filtro por área: "Todas" + un chip por área con su punto de color. Oculto con menos de dos
 * áreas. Los chips hacen wrap en varias líneas (P-013): ningún área queda oculta ni truncada.
 */
export function AreaChips({ areas, selected, onSelect }: { areas: Area[]; selected: string | null; onSelect: (id: string | null) => void }) {
  if (areas.length < 2) return null;
  return (
    <View style={styles.wrap} testID="area-filter" accessibilityLabel="Filtrar por área">
      <AreaChip name="Todas" selected={selected === null} onPress={() => onSelect(null)} />
      {areas.map((a) => (
        <AreaChip key={a.id} name={a.name} color={a.color} selected={selected === a.id} onPress={() => onSelect(selected === a.id ? null : a.id)} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({ wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' } });
