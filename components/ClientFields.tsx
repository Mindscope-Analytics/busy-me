import { StyleSheet, View } from 'react-native';
import { FieldLabel, SegmentedControl, Select } from '@/components/ui';
import { CLIENT_TYPES } from '@/lib/clients';
import type { Client, ClientType } from '@/lib/types';

const TYPE_OPTIONS = CLIENT_TYPES.map((t) => ({ value: t as ClientType | '', label: t }));

export interface ClientFieldsProps {
  clients: Client[];
  clientId: string | null;
  onChange: (id: string | null) => void;
  /** Alta desde el selector: resuelve con el id creado o null si falló. Sin ella no se ofrece agregar. */
  onCreate?: (name: string) => Promise<string | null>;
  /** Fija o corrige el tipo del cliente elegido (se guarda en el cliente: vale para todas sus tareas). */
  onTypeChange: (clientId: string, type: ClientType | null) => void;
}

/**
 * Campos comerciales de una tarea (P-019): Cliente con autocompletar y "agregar nuevo" (catálogo
 * del usuario) y, con un cliente elegido, su tipo en chips EU · SI · OEM. El tipo se precarga del
 * catálogo; tocar otro lo corrige y tocar el mismo lo quita.
 */
export function ClientFields({ clients, clientId, onChange, onCreate, onTypeChange }: ClientFieldsProps) {
  const client = clients.find((c) => c.id === clientId);
  return (
    <View style={styles.block} testID="client-fields">
      <View style={styles.row}>
        <Select label="Cliente" value={client ? client.id : null} options={clients} onChange={onChange} noneLabel="Sin cliente" onCreate={onCreate} createPlaceholder="Nombre del cliente" searchable searchPlaceholder="Buscar o escribir un cliente" testID="client" />
      </View>
      {client ? (
        <View style={styles.field}>
          <FieldLabel>Tipo de cliente</FieldLabel>
          <SegmentedControl options={TYPE_OPTIONS} value={client.client_type ?? ''} onChange={(t) => onTypeChange(client.id, t === '' || t === client.client_type ? null : t)} label="Tipo de cliente" testID="client-type" />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: 10 },
  row: { flexDirection: 'row' },
  field: { gap: 6 },
});
