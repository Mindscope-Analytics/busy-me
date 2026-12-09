/** P-019: tipo de cliente, oportunidad y la regla "solo si el área usa campos comerciales". */
import { CLIENT_TYPE_LABELS, CLIENT_TYPES, clientLabel, commercialClient, commercialOpportunity, isClientType, normalizeOpportunity } from '../lib/clients';
import { fixtureAreas, fixtureClients, fixtureCommercialAreas, makeTask, TEST_AREA_B_ID, TEST_CLIENT_ID } from './supabase-app-mock';

const clients = new Map(fixtureClients.map((c) => [c.id, c]));
const [areaA, areaB] = fixtureCommercialAreas;

describe('clientes y oportunidad', () => {
  it('tipos EU · SI · OEM con sus etiquetas largas', () => {
    expect([...CLIENT_TYPES]).toEqual(['EU', 'SI', 'OEM']);
    expect(CLIENT_TYPE_LABELS).toEqual({ EU: 'EU (usuario final)', SI: 'SI (integrador)', OEM: 'OEM' });
    expect(isClientType('SI')).toBe(true);
    expect(isClientType('si')).toBe(false);
    expect(isClientType(null)).toBe(false);
  });
  it('normalizeOpportunity: una línea, recortada; vacío = null', () => {
    expect(normalizeOpportunity('  Oportunidad\nde ejemplo ')).toBe('Oportunidad de ejemplo');
    expect(normalizeOpportunity('   ')).toBeNull();
    expect(normalizeOpportunity(null)).toBeNull();
  });
  it('clientLabel: nombre · sigla, o solo el nombre si no tiene tipo', () => {
    expect(clientLabel(fixtureClients[0])).toBe('Cliente 1 · SI');
    expect(clientLabel(fixtureClients[1])).toBe('Cliente 2');
    expect(clientLabel(undefined)).toBeUndefined();
  });
  it('el cliente y la oportunidad solo cuentan si el área usa campos comerciales', () => {
    const task = makeTask({ id: 't', client_id: TEST_CLIENT_ID, opportunity: 'Oportunidad de ejemplo' });
    expect(commercialClient(task, areaA, clients)?.name).toBe('Cliente 1');
    expect(commercialOpportunity(task, areaA)).toBe('Oportunidad de ejemplo');
    // Misma tarea movida a un área sin campos comerciales: el dato sigue en la base pero no se muestra.
    const moved = { ...task, area_id: TEST_AREA_B_ID };
    expect(commercialClient(moved, areaB, clients)).toBeUndefined();
    expect(commercialOpportunity(moved, areaB)).toBeUndefined();
    // Área sin la columna (catálogo anterior a la migración) = no los usa.
    expect(commercialClient(task, fixtureAreas[0], clients)).toBeUndefined();
    expect(commercialClient(makeTask({ id: 'n' }), areaA, clients)).toBeUndefined();
  });
});
