jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

// The native date picker cannot render under Jest: expose its props on a plain view.
jest.mock('@react-native-community/datetimepicker', () => {
  const { View } = require('react-native');
  return { __esModule: true, default: (props: object) => <View testID="date-picker" {...props} /> };
});

import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { CreateRecurringTransactionScreen } from '../CreateRecurringTransactionScreen';
import { KEYS, makeEnvelope, makeTemplate, readStored, renderScreen, seedStorage } from '../../../test-utils/renderScreen';
import { RecurringTransactionTemplate } from '../../../types';

const storedTemplates = async () => (await readStored<RecurringTransactionTemplate[]>(KEYS.recurring)) ?? [];

const categories = [{ id: 'c1', name: 'Servicios' }, { id: 'c2', name: 'Hogar' }];
const incomeCategories = [{ id: 'i1', name: 'Salario' }, { id: 'i2', name: 'Alquileres' }];
const paymentMethods = [{ id: 'pm1', name: 'Efectivo' }, { id: 'pm2', name: 'Tarjeta' }];
const home = makeEnvelope({ id: 'e1', name: 'Casa', type: 'gasto' });
const trip = makeEnvelope({ id: 's1', name: 'Viaje', type: 'ahorro' });
const loan = makeEnvelope({ id: 'd1', name: 'Préstamo', type: 'deuda' });

const seedAll = (extra: Parameters<typeof seedStorage>[0] = {}) =>
  seedStorage({ envelopes: [home, trip, loan], categories, incomeCategories, paymentMethods, ...extra });

const pick = async (trigger: RegExp, option: string) => {
  await fireEvent.press(screen.getByRole('button', { name: trigger }));
  await fireEvent.press(screen.getByRole('button', { name: option }));
};
const pickDay = async (day: number) => {
  await fireEvent.press(screen.getByText(/Selecciona un día|Día \d+ de cada mes/));
  await fireEvent.press(screen.getByRole('button', { name: String(day) }));
};
const save = () => fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));

describe('CreateRecurringTransactionScreen', () => {
  beforeEach(() => seedAll());

  it('creates a monthly expense template with category, method and savings source', async () => {
    const { navigation } = await renderScreen(CreateRecurringTransactionScreen, {});
    expect(screen.getByText('Nueva recurrente')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sobre: Casa (CRC)' })).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Monto (CRC)'), '25000');
    await pickDay(15);
    expect(screen.getByText('Día 15 de cada mes')).toBeTruthy();
    expect(screen.getByText(/^Próximo cobro: /)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Descripción'), ' Internet ');
    await pick(/^Categoría: /, 'Hogar');
    await pick(/^Método de pago: /, 'Tarjeta');
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Este gasto sale de un sobre de ahorro' }));
    expect(await screen.findByRole('button', { name: 'Sobre de ahorro: Viaje' })).toBeTruthy();
    await save();

    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    const saved = await storedTemplates();
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      envelopeId: 'e1',
      type: 'expense',
      amount: 25000,
      description: 'Internet',
      frequency: 'monthly',
      dayOfMonth: 15,
      categoryId: 'c2',
      paymentMethodId: 'pm2',
      sourceSavingsEnvelopeId: 's1',
      isActive: true,
    });
    expect(saved[0].month).toBeUndefined();
    expect(saved[0].dayOfWeek).toBeUndefined();
  });

  it('asks for a day of the month', async () => {
    const { navigation } = await renderScreen(CreateRecurringTransactionScreen, {});
    await fireEvent.changeText(screen.getByLabelText('Monto (CRC)'), '100');
    await save();
    expect(await screen.findByText('Ingresa un día entre 1 y 31')).toBeTruthy();
    expect(navigation.goBack).not.toHaveBeenCalled();
    // Closing the day sheet keeps the error; picking a day clears it.
    await fireEvent.press(screen.getByText('Selecciona un día'));
    expect(screen.getByText('Los días 29, 30 y 31 pasan al último día en los meses más cortos')).toBeTruthy();
    await fireEvent.press(screen.getAllByRole('button', { name: 'Cerrar' }).at(-1)!);
    expect(screen.queryByText('Los días 29, 30 y 31 pasan al último día en los meses más cortos')).toBeNull();
    expect(screen.getByText('Ingresa un día entre 1 y 31')).toBeTruthy();
    await pickDay(3);
    expect(screen.queryByText('Ingresa un día entre 1 y 31')).toBeNull();
  });

  it('does not save without an amount', async () => {
    const { navigation } = await renderScreen(CreateRecurringTransactionScreen, {});
    await pickDay(3);
    await save();
    expect(navigation.goBack).not.toHaveBeenCalled();
    expect(await storedTemplates()).toEqual([]);
  });

  it('creates an annual income template with a month and default description', async () => {
    const { navigation } = await renderScreen(CreateRecurringTransactionScreen, {});
    await fireEvent.press(screen.getByRole('button', { name: 'Ingreso' }));
    expect(screen.queryByRole('button', { name: /^Método de pago: / })).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.getByPlaceholderText('Ej: Salario, Renta…')).toBeTruthy();
    await pick(/^Categoría: /, 'Alquileres');
    await pick(/^Frecuencia: /, 'Anual');
    await pick(/^Mes: /, 'Marzo');
    await pickDay(31);
    await fireEvent.changeText(screen.getByLabelText('Monto (CRC)'), '500000');
    await save();

    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    const saved = (await storedTemplates())[0];
    expect(saved).toMatchObject({ type: 'income', frequency: 'annual', month: 3, dayOfMonth: 31, description: 'Ingreso', categoryId: 'i2' });
    expect(saved.paymentMethodId).toBeUndefined();
    expect(saved.sourceSavingsEnvelopeId).toBeUndefined();
  });

  it('creates a weekly template on the weekday of the first occurrence', async () => {
    const { navigation } = await renderScreen(CreateRecurringTransactionScreen, {});
    await pick(/^Frecuencia: /, 'Semanal');
    expect(screen.getByText('Primera ocurrencia')).toBeTruthy();
    expect(screen.queryByText('Día del mes')).toBeNull();

    const nextFriday = new Date();
    nextFriday.setDate(nextFriday.getDate() + ((5 - nextFriday.getDay() + 7) % 7 || 7));
    await fireEvent.press(screen.getByText(new RegExp(String(new Date().getFullYear()))));
    await fireEvent(screen.getByTestId('date-picker'), 'onChange', { type: 'set' }, nextFriday);

    await fireEvent.changeText(screen.getByLabelText('Monto (CRC)'), '8000');
    await fireEvent.changeText(screen.getByLabelText('Descripción'), 'Feria');
    await save();
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    const saved = (await storedTemplates())[0];
    expect(saved).toMatchObject({ frequency: 'weekly', dayOfWeek: 5, dayOfMonth: 1, description: 'Feria' });
    expect(saved.anchorDate).toBeUndefined();
  });

  it('creates a biweekly template anchored to the first occurrence', async () => {
    const { navigation } = await renderScreen(CreateRecurringTransactionScreen, {});
    await pick(/^Frecuencia: /, 'Quincenal (cada 2 semanas)');
    await fireEvent.changeText(screen.getByLabelText('Monto (CRC)'), '8000');
    await save();
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    const saved = (await storedTemplates())[0];
    expect(saved.frequency).toBe('biweekly');
    expect(saved.dayOfWeek).toBe(new Date().getDay());
    expect(new Date(saved.anchorDate!).toDateString()).toBe(new Date().toDateString());
  });

  it('switching frequency clears a day error', async () => {
    await renderScreen(CreateRecurringTransactionScreen, {});
    await fireEvent.changeText(screen.getByLabelText('Monto (CRC)'), '100');
    await save();
    expect(await screen.findByText('Ingresa un día entre 1 y 31')).toBeTruthy();
    await pick(/^Frecuencia: /, 'Anual');
    expect(screen.queryByText('Ingresa un día entre 1 y 31')).toBeNull();
  });

  it('edits a template keeping its paused state', async () => {
    const template = makeTemplate({ id: 'r1', envelopeId: 'e1', amount: 15000, description: 'Internet', dayOfMonth: 28, isActive: false, categoryId: 'c1', paymentMethodId: 'pm1' });
    await seedAll({ recurring: [template] });
    const { navigation } = await renderScreen(CreateRecurringTransactionScreen, { template });
    expect(screen.getByText('Editar recurrente')).toBeTruthy();
    expect(screen.getByDisplayValue('15,000')).toBeTruthy();
    expect(screen.getByText('Día 28 de cada mes')).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Monto (CRC)'), '17000');
    await pick(/^Sobre: /, 'Viaje (CRC)');
    // The savings source is only for expense envelopes.
    expect(screen.queryByRole('checkbox')).toBeNull();
    await save();

    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    const saved = await storedTemplates();
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ id: 'r1', amount: 17000, envelopeId: 's1', isActive: false, dayOfMonth: 28 });
  });

  it('opens a weekly template on its weekday and a biweekly one on its anchor', async () => {
    const weekly = makeTemplate({ id: 'w1', frequency: 'weekly', dayOfWeek: 3, dayOfMonth: 1 });
    await seedAll({ recurring: [weekly] });
    await renderScreen(CreateRecurringTransactionScreen, { template: weekly });
    expect(screen.getByText(/^miércoles/)).toBeTruthy();
    await screen.unmount();

    const anchor = new Date(2026, 5, 10);
    const biweekly = makeTemplate({ id: 'b1', frequency: 'biweekly', anchorDate: anchor.toISOString(), dayOfWeek: anchor.getDay(), dayOfMonth: 1 });
    await seedAll({ recurring: [biweekly] });
    const { navigation } = await renderScreen(CreateRecurringTransactionScreen, { template: biweekly });
    expect(screen.getByText(/10 de junio de 2026/)).toBeTruthy();
    await save();
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    expect(new Date((await storedTemplates())[0].anchorDate!).toDateString()).toBe(anchor.toDateString());
  });

  it('shows hints when catalogs are empty and there are no savings envelopes', async () => {
    await seedStorage({ envelopes: [home], categories: [], incomeCategories: [], paymentMethods: [] });
    await renderScreen(CreateRecurringTransactionScreen, {});
    expect(screen.getByText('Agrega categorías en Configuración')).toBeTruthy();
    expect(screen.getByText('Agrega métodos en Configuración')).toBeTruthy();
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Este gasto sale de un sobre de ahorro' }));
    expect(screen.getByText('Crea un sobre de ahorro primero')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Ingreso' }));
    expect(screen.getByText('Agrega categorías de ingresos en Configuración')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Gasto' }));
    expect(screen.getByRole('button', { name: 'Gasto' }).props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByText('Agrega métodos en Configuración')).toBeTruthy();
  });

  it('renders nothing without envelopes', async () => {
    await seedStorage({ envelopes: [] });
    await renderScreen(CreateRecurringTransactionScreen, {});
    expect(screen.queryByText('Nueva recurrente')).toBeNull();
  });

  it('goes back from the back button', async () => {
    const { navigation } = await renderScreen(CreateRecurringTransactionScreen, {});
    await fireEvent.press(screen.getByRole('button', { name: 'Volver' }));
    expect(navigation.goBack).toHaveBeenCalled();
    expect(await storedTemplates()).toEqual([]);
  });
});
