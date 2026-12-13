jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
// The native date picker cannot render under Jest: expose its props on a plain view.
jest.mock('@react-native-community/datetimepicker', () => {
  const { View } = require('react-native');
  return { __esModule: true, default: (props: object) => <View testID="date-picker" {...props} /> };
});

import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { ReportsScreen } from '../ReportsScreen';
import { makeEnvelope, makeTransaction, readStored, renderScreen, seedStorage } from '../../../test-utils/renderScreen';
import { ReportLayoutItem } from '../../../domain/reports/reports';

const LAYOUT_KEY = '@trace_report_layout';

const now = new Date();
const thisMonth = (day: number) => new Date(now.getFullYear(), now.getMonth(), day, 12).toISOString();
const twoYearsAgo = new Date(now.getFullYear() - 2, 0, 15, 12).toISOString();

const seed = () =>
  seedStorage({
    envelopes: [
      makeEnvelope({ id: 'e1', name: 'Comida', limit: 10000 }),
      makeEnvelope({ id: 'e2', name: 'Salario', type: 'ahorro', isUnlimited: true, limit: 0 }),
      makeEnvelope({ id: 'usd', name: 'Viajes', currency: 'USD', limit: 0, isUnlimited: true }),
    ],
    categories: [{ id: 'c1', name: 'Super' }],
    paymentMethods: [{ id: 'p1', name: 'Tarjeta' }],
    transactions: [
      makeTransaction({ id: 't1', envelopeId: 'e1', amount: 3000, description: 'Mercado', categoryId: 'c1', paymentMethodId: 'p1', date: thisMonth(1) }),
      makeTransaction({ id: 't2', envelopeId: 'e1', amount: 1000, description: '', date: thisMonth(1) }),
      makeTransaction({ id: 't3', envelopeId: 'e2', type: 'income', amount: 10000, description: 'Pago', date: thisMonth(1) }),
      makeTransaction({ id: 't4', envelopeId: 'e1', amount: 50000, description: 'Viejo', date: twoYearsAgo }),
      makeTransaction({ id: 't5', envelopeId: 'usd', amount: 25, description: 'Hotel', date: thisMonth(1) }),
    ],
  });

describe('ReportsScreen', () => {
  it('summarises this month for the default currency', async () => {
    await seed();
    await renderScreen(ReportsScreen);

    expect(screen.getByText('Reportes')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Este mes', selected: true })).toBeTruthy();
    // Income 10,000, expenses 4,000, net 6,000, savings 60%, average 2,000 across 2 expenses.
    expect(screen.getAllByText('₡10,000.00').length).toBeGreaterThan(0);
    expect(screen.getAllByText('₡4,000.00').length).toBeGreaterThan(0);
    expect(screen.getByText('₡6,000.00')).toBeTruthy();
    expect(screen.getByLabelText('Tasa de ahorro: 60%')).toBeTruthy();
    expect(screen.getByText('₡2,000.00')).toBeTruthy();
    expect(screen.getByText('2')).toBeTruthy();

    // Sections.
    expect(screen.getByText('₡3,000.00 · 75%')).toBeTruthy();
    expect(screen.getByText('Super')).toBeTruthy();
    expect(screen.getByText('₡4,000.00 · 40% del límite')).toBeTruthy();
    expect(screen.getByText('Tarjeta')).toBeTruthy();
    expect(screen.getByText('Tendencia mensual (últimos 6 meses)')).toBeTruthy();
    expect(screen.getByText('Mercado')).toBeTruthy();
    // A transaction without a description is listed under its envelope's name.
    expect(screen.getAllByText('Comida').length).toBeGreaterThan(0);
    // The USD and old expenses are left out.
    expect(screen.queryByText('Hotel')).toBeNull();
    expect(screen.queryByText('Viejo')).toBeNull();
  });

  it('includes older transactions when switching to all time and back', async () => {
    await seed();
    await renderScreen(ReportsScreen);

    await fireEvent.press(screen.getByRole('button', { name: 'Todo' }));
    expect(screen.getByRole('button', { name: 'Todo', selected: true })).toBeTruthy();
    expect(screen.getByText('Viejo')).toBeTruthy();
    expect(screen.getAllByText('₡54,000.00').length).toBeGreaterThan(0);

    await fireEvent.press(screen.getByRole('button', { name: 'Este mes' }));
    expect(screen.queryByText('Viejo')).toBeNull();
  });

  it('cycles the report currency among the currencies in use', async () => {
    await seed();
    await renderScreen(ReportsScreen);

    await fireEvent.press(screen.getByRole('button', { name: 'Cambiar moneda de los reportes (actual: CRC)' }));
    expect(screen.getByRole('button', { name: 'Cambiar moneda de los reportes (actual: USD)' })).toBeTruthy();
    expect(screen.getByText('Hotel')).toBeTruthy();
    expect(screen.queryByText('Mercado')).toBeNull();
    // No income in USD, so there is no savings rate.
    expect(screen.getByLabelText('Tasa de ahorro: Sin ingresos en el periodo')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Cambiar moneda de los reportes (actual: USD)' }));
    expect(screen.getByText('Mercado')).toBeTruthy();
  });

  it('shows empty sections and no currency switch without data', async () => {
    await seedStorage();
    await renderScreen(ReportsScreen);

    expect(screen.getAllByText('Sin datos para este período')).toHaveLength(6);
    expect(screen.queryByRole('button', { name: /Cambiar moneda/ })).toBeNull();
    expect(screen.getByText('0')).toBeTruthy();
    expect(screen.getAllByText('—')).toHaveLength(2);
  });

  it('shows a negative net balance when spending more than earned', async () => {
    await seedStorage({
      envelopes: [makeEnvelope({ id: 'e1' })],
      transactions: [
        makeTransaction({ id: 'i', type: 'income', amount: 1000, date: thisMonth(1) }),
        makeTransaction({ id: 'x', amount: 3000, date: thisMonth(1) }),
      ],
    });
    await renderScreen(ReportsScreen);
    expect(screen.getByText('-₡2,000.00')).toBeTruthy();
    expect(screen.getByLabelText('Tasa de ahorro: -200%')).toBeTruthy();
  });

  it('applies a custom date range and rejects a start after the end', async () => {
    await seed();
    await renderScreen(ReportsScreen);

    await fireEvent.press(screen.getByRole('button', { name: 'Personalizado' }));
    expect(screen.getByRole('button', { name: 'Personalizado', selected: true })).toBeTruthy();
    expect(screen.queryByTestId('date-picker')).toBeNull();

    // Move the start date back far enough to include the old expense.
    await fireEvent.press(screen.getByText(/^Desde: /));
    await fireEvent(screen.getByTestId('date-picker'), 'change', {}, new Date(now.getFullYear() - 3, 0, 1));
    expect(screen.queryByTestId('date-picker')).toBeNull();
    expect(screen.getByText('Viejo')).toBeTruthy();

    // An end before the start shows the error and keeps the previous period.
    await fireEvent.press(screen.getByText(/^Hasta: /));
    await fireEvent(screen.getByTestId('date-picker'), 'change', {}, new Date(now.getFullYear() - 4, 0, 1));
    expect(screen.getByRole('alert')).toHaveTextContent('La fecha de inicio debe ser igual o anterior a la fecha de fin');
    expect(screen.getByText('Viejo')).toBeTruthy();

    // Dismissing the picker without a date changes nothing.
    await fireEvent.press(screen.getByText(/^Hasta: /));
    await fireEvent(screen.getByTestId('date-picker'), 'change', {}, undefined);
    expect(screen.queryByTestId('date-picker')).toBeNull();
    expect(screen.getByRole('alert')).toBeTruthy();

    // A valid end clears the error; going back to a preset hides the range.
    await fireEvent.press(screen.getByText(/^Hasta: /));
    await fireEvent(screen.getByTestId('date-picker'), 'change', {}, new Date(now.getFullYear() - 2, 5, 1));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('Viejo')).toBeTruthy();
    expect(screen.queryByText('Mercado')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Este mes' }));
    expect(screen.queryByText(/^Desde: /)).toBeNull();
    expect(screen.getByText('Mercado')).toBeTruthy();
  });

  it('hides, reorders and resets report sections and saves the layout', async () => {
    await seed();
    await renderScreen(ReportsScreen);

    await fireEvent.press(screen.getByRole('button', { name: 'Personalizar reportes' }));
    expect(screen.getByText('Mantén presionado el asa para arrastrar una sección.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Subir Gastos por categoría' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Bajar Transacciones más grandes' })).toBeDisabled();

    await fireEvent(screen.getByLabelText('Gastos por categoría'), 'valueChange', false);
    expect(screen.queryByRole('header', { name: 'Gastos por categoría' })).toBeNull();
    await waitFor(async () =>
      expect((await readStored<ReportLayoutItem[]>(LAYOUT_KEY))![0]).toEqual({ id: 'byCategory', visible: false }),
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Bajar Gastos por mes' }));
    await waitFor(async () =>
      expect((await readStored<ReportLayoutItem[]>(LAYOUT_KEY))!.map(i => i.id).slice(0, 3)).toEqual(['byCategory', 'byEnvelope', 'byMonth']),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Subir Gastos por mes' }));
    await waitFor(async () =>
      expect((await readStored<ReportLayoutItem[]>(LAYOUT_KEY))!.map(i => i.id).slice(0, 3)).toEqual(['byCategory', 'byMonth', 'byEnvelope']),
    );
    // A long press on the handle ends a drag, which saves the list as it is.
    await fireEvent(screen.getByRole('button', { name: 'Arrastrar Gastos por sobre' }), 'longPress');

    await fireEvent.press(screen.getByRole('button', { name: 'Restablecer' }));
    expect(screen.getByRole('header', { name: 'Gastos por categoría' })).toBeTruthy();
    await waitFor(async () => expect((await readStored<ReportLayoutItem[]>(LAYOUT_KEY))!.every(i => i.visible)).toBe(true));

    await fireEvent.press(screen.getByRole('button', { name: 'Cerrar personalización' }));
    expect(screen.queryByRole('button', { name: 'Restablecer' })).toBeNull();
  });

  it('loads a saved layout on open', async () => {
    await seed();
    const AsyncStorage = require('@react-native-async-storage/async-storage');
    await AsyncStorage.setItem(LAYOUT_KEY, JSON.stringify([{ id: 'topTransactions', visible: true }, { id: 'byCategory', visible: false }]));
    await renderScreen(ReportsScreen);

    await waitFor(() => expect(screen.queryByRole('header', { name: 'Gastos por categoría' })).toBeNull());
    expect(screen.getAllByRole('header')[0]).toHaveTextContent('Transacciones más grandes');
  });

  it('goes back from the header', async () => {
    await seed();
    const { navigation } = await renderScreen(ReportsScreen);
    await fireEvent.press(screen.getByRole('button', { name: 'Volver' }));
    expect(navigation.goBack).toHaveBeenCalled();
  });
});
