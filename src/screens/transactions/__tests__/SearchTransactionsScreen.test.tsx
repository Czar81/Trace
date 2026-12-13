jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
// The native date picker cannot render under Jest: expose its props on a plain view.
jest.mock('@react-native-community/datetimepicker', () => {
  const { View } = require('react-native');
  return { __esModule: true, default: (props: object) => <View testID="date-picker" {...props} /> };
});
const mockExport = jest.fn(async (_csv: string) => {});
jest.mock('../../../services/backup/exportData', () => ({
  exportTransactionsCsv: (csv: string) => mockExport(csv),
}));

import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { SearchTransactionsScreen } from '../SearchTransactionsScreen';
import { makeEnvelope, makeTransaction, renderScreen, seedStorage } from '../../../test-utils/renderScreen';

const DAY = 86400000;
const daysAgo = (n: number) => new Date(Date.now() - n * DAY);

const food = makeEnvelope({ id: 'e1', name: 'Comida' });
const trip = makeEnvelope({ id: 's1', name: 'Viaje', type: 'ahorro' });
const categories = [{ id: 'c1', name: 'Supermercado' }, { id: 'c2', name: 'Restaurantes' }];
const incomeCategories = [{ id: 'i1', name: 'Salario' }];
const paymentMethods = [{ id: 'pm1', name: 'Efectivo' }, { id: 'pm2', name: 'Tarjeta' }];
const transactions = [
  makeTransaction({ id: 't1', description: 'Almuerzo oficina', amount: 4500, categoryId: 'c2', paymentMethodId: 'pm2', date: daysAgo(1).toISOString() }),
  makeTransaction({ id: 't2', description: 'Súper semanal', amount: 32000, categoryId: 'c1', paymentMethodId: 'pm1', date: daysAgo(10).toISOString() }),
  makeTransaction({ id: 't3', description: 'Salario', type: 'income', amount: 800000, categoryId: 'i1', date: daysAgo(20).toISOString() }),
  makeTransaction({ id: 't4', description: 'Ahorro viaje', type: 'transfer', envelopeId: 'e1', toEnvelopeId: 's1', amount: 10000, date: daysAgo(3).toISOString() }),
  makeTransaction({ id: 't5', description: 'Almuerzo perdido', amount: 3000, envelopeId: 'gone', categoryId: 'zz', paymentMethodId: 'zz', date: daysAgo(2).toISOString() }),
  makeTransaction({ id: 't6', description: 'Almuerzo archivado', amount: 1000, isArchived: true, date: daysAgo(1).toISOString() }),
];

const results = () => screen.queryAllByRole('button', { name: /^[^:]+, (Gasto|Ingreso|Transferir), / });
const search = (text: string) => fireEvent.changeText(screen.getByLabelText('Buscar'), text);
const showFilters = () => fireEvent.press(screen.getByRole('button', { name: 'Mostrar filtros' }));

describe('SearchTransactionsScreen', () => {
  beforeEach(async () => {
    mockExport.mockClear();
    await seedStorage({ envelopes: [food, trip], categories, incomeCategories, paymentMethods, transactions });
  });

  it('shows a hint until something is searched', async () => {
    await renderScreen(SearchTransactionsScreen);
    expect(screen.getByText('Busca por descripción o usa los filtros para encontrar una transacción.')).toBeTruthy();
    expect(results()).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Limpiar filtros' })).toBeNull();
  });

  it('finds transactions by description, newest first, skipping archived ones', async () => {
    await renderScreen(SearchTransactionsScreen);
    await search('ALMUERZO');
    const rows = results();
    expect(rows).toHaveLength(2);
    expect(rows[0].props.accessibilityLabel).toBe('Almuerzo oficina, Gasto, ₡4,500.00, Comida, Restaurantes, Tarjeta');
    expect(rows[1].props.accessibilityLabel).toBe('Almuerzo perdido, Gasto, ₡3,000.00, Sobre eliminado, Sin categoría, Sin método');
  });

  it('labels incomes and transfers', async () => {
    await renderScreen(SearchTransactionsScreen);
    await search('salario');
    expect(screen.getByRole('button', { name: 'Salario, Ingreso, ₡800,000.00, Comida, Salario, Sin método' })).toBeTruthy();
    await search('viaje');
    expect(screen.getByRole('button', { name: 'Ahorro viaje, Transferir, ₡10,000.00, Comida → Viaje' })).toBeTruthy();
    expect(screen.getByText('Comida → Viaje')).toBeTruthy();
  });

  it('shows an empty state when nothing matches', async () => {
    await renderScreen(SearchTransactionsScreen);
    await search('zzz');
    expect(screen.getByText('No se encontraron transacciones.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Exportar/ })).toBeNull();
  });

  it('clears the search text with the clear button', async () => {
    await renderScreen(SearchTransactionsScreen);
    await search('súper');
    expect(results()).toHaveLength(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Borrar búsqueda' }));
    expect(screen.getByLabelText('Buscar').props.value).toBe('');
    expect(results()).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Borrar búsqueda' })).toBeNull();
  });

  it('opens a transaction or a transfer to edit it', async () => {
    const { navigation } = await renderScreen(SearchTransactionsScreen);
    await search('súper');
    await fireEvent.press(screen.getByText('Súper semanal'));
    expect(navigation.navigate).toHaveBeenCalledWith('CreateTransaction', { envelopeId: 'e1', transaction: expect.objectContaining({ id: 't2' }) });
    await search('viaje');
    await fireEvent.press(screen.getByText('Ahorro viaje'));
    expect(navigation.navigate).toHaveBeenCalledWith('CreateTransfer', { envelopeId: 'e1', transaction: expect.objectContaining({ id: 't4' }) });
  });

  it('filters by category and payment method and counts active filters', async () => {
    await renderScreen(SearchTransactionsScreen);
    await showFilters();
    expect(screen.getByRole('button', { name: 'Ocultar filtros' }).props.accessibilityState).toMatchObject({ expanded: true });

    await fireEvent.press(screen.getByRole('button', { name: 'Todas las categorías' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Restaurantes' }));
    expect(results().map(r => r.props.accessibilityLabel.split(',')[0])).toEqual(['Almuerzo oficina']);
    expect(screen.getByText('1')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Todos los métodos' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Efectivo' }));
    expect(screen.getByText('No se encontraron transacciones.')).toBeTruthy();
    expect(screen.getByText('2')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Limpiar filtros' }));
    expect(screen.getByText('Busca por descripción o usa los filtros para encontrar una transacción.')).toBeTruthy();
    expect(screen.queryByText('2')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Ocultar filtros' }));
    expect(screen.queryByLabelText('Monto mín.')).toBeNull();
  });

  it('filters by amount range, ignoring values that are not numbers', async () => {
    await renderScreen(SearchTransactionsScreen);
    await showFilters();
    await fireEvent.changeText(screen.getByLabelText('Monto mín.'), '4000');
    await fireEvent.changeText(screen.getByLabelText('Monto máx.'), '40000');
    expect(results().map(r => r.props.accessibilityLabel.split(',')[0])).toEqual(['Almuerzo oficina', 'Ahorro viaje', 'Súper semanal']);
    await fireEvent.changeText(screen.getByLabelText('Monto mín.'), '30000');
    await fireEvent.changeText(screen.getByLabelText('Monto máx.'), 'abc');
    expect(results().map(r => r.props.accessibilityLabel.split(',')[0])).toEqual(['Súper semanal', 'Salario']);
  });

  it('filters by a date range', async () => {
    await renderScreen(SearchTransactionsScreen);
    await showFilters();
    await fireEvent.press(screen.getByText('Desde'));
    await fireEvent(screen.getByTestId('date-picker'), 'onChange', { type: 'set' }, daysAgo(12));
    await fireEvent.press(screen.getByText('Hasta'));
    await fireEvent(screen.getByTestId('date-picker'), 'onChange', { type: 'set' }, daysAgo(2));
    expect(results().map(r => r.props.accessibilityLabel.split(',')[0])).toEqual(['Almuerzo perdido', 'Ahorro viaje', 'Súper semanal']);
  });

  it('exports the results to CSV', async () => {
    await renderScreen(SearchTransactionsScreen);
    await search('almuerzo');
    await fireEvent.press(screen.getByRole('button', { name: 'Exportar 2 resultados a CSV' }));
    await waitFor(() => expect(mockExport).toHaveBeenCalledTimes(1));
    const csv = mockExport.mock.calls[0][0];
    expect(csv).toContain('Almuerzo oficina');
    expect(csv).toContain('Almuerzo perdido');
    expect(csv).not.toContain('Súper semanal');
  });

  it('tells the user when the export fails', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    mockExport.mockRejectedValueOnce(new Error('disk full'));
    await renderScreen(SearchTransactionsScreen);
    await search('almuerzo');
    await fireEvent.press(screen.getByRole('button', { name: 'Exportar 2 resultados a CSV' }));
    expect(await screen.findByText('No se pudo exportar el CSV. Inténtalo de nuevo.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Aceptar' }));
    await waitFor(() => expect(screen.queryByText('No se pudo exportar el CSV. Inténtalo de nuevo.')).toBeNull());
    error.mockRestore();
  });

  it('goes back', async () => {
    const { navigation } = await renderScreen(SearchTransactionsScreen);
    await fireEvent.press(screen.getByRole('button', { name: 'Volver' }));
    expect(navigation.goBack).toHaveBeenCalled();
  });
});
