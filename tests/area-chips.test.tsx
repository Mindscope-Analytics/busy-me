/** P-013: el filtro de áreas hace wrap en celular; con 4 nombres largos a 390 px todas se ven completas. */
import { render, screen } from '@testing-library/react-native';
import { ScrollView } from 'react-native';
import { AreaChips } from '../components/AreaChips';

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: jest.fn(() => ({ width: 390, height: 844, scale: 2, fontScale: 1 })) }));

const areas = [
  { id: 'a1', name: 'Área de operaciones regionales', color: '#2E6FF2', track_by_type: true, sort_order: 0 },
  { id: 'a2', name: 'Área de proyectos especiales', color: '#12A594', track_by_type: false, sort_order: 1 },
  { id: 'a3', name: 'Área de investigación aplicada', color: '#8B5CF6', track_by_type: false, sort_order: 2 },
  { id: 'a4', name: 'Área de administración general', color: '#E8590C', track_by_type: false, sort_order: 3 },
];

describe('AreaChips', () => {
  it('a 390 px los chips hacen wrap (sin scroll horizontal) y ningún nombre se trunca', () => {
    render(<AreaChips areas={areas} selected={null} onSelect={jest.fn()} />);
    const filter = screen.getByTestId('area-filter');
    const style = Object.assign({}, ...[filter.props.style].flat(Infinity).filter(Boolean)) as Record<string, unknown>;
    expect(style.flexDirection).toBe('row');
    expect(style.flexWrap).toBe('wrap');
    expect(screen.UNSAFE_queryByType(ScrollView)).toBeNull();
    for (const a of areas) {
      const text = screen.getByText(a.name);
      expect(text).toBeTruthy();
      expect(text.props.numberOfLines).toBeUndefined();
    }
    expect(screen.getAllByRole('button')).toHaveLength(5); // Todas + 4
  });
});
