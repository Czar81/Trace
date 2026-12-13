jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
const mockDeleteFile = jest.fn(async (_uri: string) => {});
jest.mock('expo-file-system/legacy', () => ({
  documentDirectory: 'file:///docs/',
  makeDirectoryAsync: jest.fn(async () => {}),
  copyAsync: jest.fn(async () => {}),
  getInfoAsync: jest.fn(async () => ({ exists: true })),
  deleteAsync: (uri: string) => mockDeleteFile(uri),
}));
const mockLibrary = jest.fn();
jest.mock('expo-image-picker', () => ({
  MediaTypeOptions: { Images: 'Images' },
  requestCameraPermissionsAsync: jest.fn(async () => ({ granted: true })),
  launchCameraAsync: jest.fn(async () => ({ canceled: true, assets: [] })),
  launchImageLibraryAsync: (...args: unknown[]) => mockLibrary(...args),
}));

import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { CreateTransactionScreen } from '../CreateTransactionScreen';
import { KEYS, makeEnvelope, makeTransaction, readStored, renderScreen, seedStorage } from '../../../test-utils/renderScreen';
import { Transaction } from '../../../types';

const storedTransactions = async () => (await readStored<Transaction[]>(KEYS.transactions)) ?? [];

const categories = [{ id: 'c1', name: 'Supermercado' }, { id: 'c2', name: 'Restaurantes' }];
const incomeCategories = [{ id: 'i1', name: 'Salario' }, { id: 'i2', name: 'Regalos' }];
const paymentMethods = [{ id: 'pm1', name: 'Efectivo' }, { id: 'pm2', name: 'Tarjeta' }];

const food = makeEnvelope({ id: 'e1', name: 'Comida', type: 'gasto' });
const fun = makeEnvelope({ id: 'e2', name: 'Ocio', type: 'gasto' });
const savings = makeEnvelope({ id: 's1', name: 'Viaje', type: 'ahorro', limit: 0 });
const debt = makeEnvelope({ id: 'd1', name: 'Tarjeta BCR', type: 'deuda', limit: 50000 });

const seedAll = (extra: Parameters<typeof seedStorage>[0] = {}) =>
  seedStorage({ envelopes: [food, fun, savings, debt], categories, incomeCategories, paymentMethods, ...extra });

/** Opens a dropdown by its trigger label and picks an option. */
const pick = async (triggerLabel: RegExp, option: string) => {
  await fireEvent.press(screen.getByRole('button', { name: triggerLabel }));
  await fireEvent.press(screen.getByRole('button', { name: option }));
};

describe('CreateTransactionScreen', () => {
  beforeEach(() => seedAll());

  it('creates an expense with every field and goes back', async () => {
    const { navigation } = await renderScreen(CreateTransactionScreen, { envelopeId: 'e1' });
    expect(screen.getByText('Nueva transacción')).toBeTruthy();
    expect(screen.getByText('Sobre: Comida · CRC')).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Monto (CRC)'), '12500');
    expect(screen.getByDisplayValue('12,500')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Descripción'), '  Almuerzo  ');
    await fireEvent.changeText(screen.getByLabelText('Notas (opcional)'), ' con el equipo ');
    await pick(/^Categoría: /, 'Restaurantes');
    await pick(/^Método de pago: /, 'Tarjeta');
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    const saved = await storedTransactions();
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      envelopeId: 'e1',
      type: 'expense',
      amount: 12500,
      description: 'Almuerzo',
      notes: 'con el equipo',
      categoryId: 'c2',
      paymentMethodId: 'pm2',
      receiptUris: [],
    });
    expect(saved[0].sourceSavingsEnvelopeId).toBeUndefined();
  });

  it('creates an income with an income category and a default description', async () => {
    const { navigation } = await renderScreen(CreateTransactionScreen, { envelopeId: 'e1' });
    await fireEvent.press(screen.getByRole('radio', { name: 'Ingreso' }));
    expect(screen.getByRole('radio', { name: 'Ingreso' }).props.accessibilityState).toMatchObject({ checked: true });
    // Payment method is only asked for expenses; the category list switches to income categories.
    expect(screen.queryByRole('button', { name: /^Método de pago: / })).toBeNull();
    expect(screen.getByRole('button', { name: 'Categoría: Salario' })).toBeTruthy();
    await pick(/^Categoría: /, 'Regalos');

    await fireEvent.changeText(screen.getByLabelText('Monto (CRC)'), '300000');
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    const saved = await storedTransactions();
    expect(saved[0]).toMatchObject({ type: 'income', amount: 300000, description: 'Ingreso', categoryId: 'i2' });
    expect(saved[0].paymentMethodId).toBeUndefined();
  });

  it('defaults an empty expense description to "Gasto"', async () => {
    const { navigation } = await renderScreen(CreateTransactionScreen, { envelopeId: 'e1' });
    await fireEvent.changeText(screen.getByLabelText('Monto (CRC)'), '500');
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    expect((await storedTransactions())[0]).toMatchObject({ description: 'Gasto', categoryId: 'c1', paymentMethodId: 'pm1' });
  });

  it.each([['empty', ''], ['zero', '0'], ['only a point', '.']])('does not save with an %s amount', async (_, amount) => {
    const { navigation } = await renderScreen(CreateTransactionScreen, { envelopeId: 'e1' });
    if (amount) await fireEvent.changeText(screen.getByLabelText('Monto (CRC)'), amount);
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    expect(navigation.goBack).not.toHaveBeenCalled();
    expect(await storedTransactions()).toEqual([]);
  });

  it('edits an existing transaction in place', async () => {
    const tx = makeTransaction({ id: 't1', envelopeId: 'e1', amount: 2000, description: 'Café', categoryId: 'c1', paymentMethodId: 'pm1', notes: 'viejo' });
    await seedAll({ transactions: [tx] });
    const { navigation } = await renderScreen(CreateTransactionScreen, { envelopeId: 'e1', transaction: tx });

    expect(screen.getByText('Editar transacción')).toBeTruthy();
    expect(screen.getByDisplayValue('Café')).toBeTruthy();
    expect(screen.getByDisplayValue('2,000')).toBeTruthy();
    // Splitting is only offered for new expenses.
    expect(screen.queryByLabelText('Dividir entre categorías o sobres')).toBeNull();

    await fireEvent.changeText(screen.getByLabelText('Monto (CRC)'), '2500');
    await fireEvent.changeText(screen.getByLabelText('Descripción'), 'Café grande');
    await fireEvent.changeText(screen.getByLabelText('Notas (opcional)'), '');
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    const saved = await storedTransactions();
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ id: 't1', amount: 2500, description: 'Café grande' });
    expect(saved[0].notes).toBeUndefined();
  });

  it('edits an income keeping it an income', async () => {
    const tx = makeTransaction({ id: 't9', type: 'income', amount: 1000, description: 'Venta', categoryId: 'i1' });
    await seedAll({ transactions: [tx] });
    const { navigation } = await renderScreen(CreateTransactionScreen, { envelopeId: 'e1', transaction: tx });
    expect(screen.getByRole('radio', { name: 'Ingreso' }).props.accessibilityState).toMatchObject({ checked: true });
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    expect((await storedTransactions())[0]).toMatchObject({ id: 't9', type: 'income', categoryId: 'i1' });
  });

  it('goes back without saving from the back button', async () => {
    const { navigation } = await renderScreen(CreateTransactionScreen, { envelopeId: 'e1' });
    await fireEvent.changeText(screen.getByLabelText('Monto (CRC)'), '500');
    await fireEvent.press(screen.getByRole('button', { name: 'Volver' }));
    expect(navigation.goBack).toHaveBeenCalled();
    expect(await storedTransactions()).toEqual([]);
  });

  it('renders nothing when the envelope does not exist', async () => {
    await renderScreen(CreateTransactionScreen, { envelopeId: 'ghost' });
    expect(screen.queryByText(/Sobre:/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Guardar' })).toBeNull();
  });

  it('shows placeholders when there are no categories or payment methods', async () => {
    await seedStorage({ envelopes: [food], categories: [], incomeCategories: [], paymentMethods: [] });
    await renderScreen(CreateTransactionScreen, { envelopeId: 'e1' });
    expect(screen.getByText('Agrega categorías en Configuración')).toBeTruthy();
    expect(screen.getByText('Agrega métodos en Configuración')).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: 'Ingreso' }));
    expect(screen.getByText('Agrega categorías de ingresos en Configuración')).toBeTruthy();
    expect(screen.getByPlaceholderText('Ej: Salario, Transferencia…')).toBeTruthy();
  });

  describe('concept suggestions', () => {
    const history = [
      makeTransaction({ id: 'h1', description: 'Almuerzo', amount: 4500, categoryId: 'c2', paymentMethodId: 'pm2', date: new Date(Date.now() - 86400000).toISOString() }),
      makeTransaction({ id: 'h2', description: 'Almuerzo', amount: 4000, categoryId: 'c1', paymentMethodId: 'pm1', date: new Date(Date.now() - 2 * 86400000).toISOString() }),
      makeTransaction({ id: 'h3', description: 'Alquiler', amount: 200000 }),
    ];

    it('prefills amount, category and payment method from a picked concept', async () => {
      await seedAll({ transactions: history });
      const { navigation } = await renderScreen(CreateTransactionScreen, { envelopeId: 'e1' });
      // With nothing typed, only concepts used at least twice are offered.
      expect(screen.getByRole('button', { name: 'Usar Almuerzo, ₡4,500.00' })).toBeTruthy();
      expect(screen.queryByText('Alquiler')).toBeNull();

      await fireEvent.press(screen.getByText('Almuerzo'));
      expect(screen.getByDisplayValue('Almuerzo')).toBeTruthy();
      expect(screen.getByDisplayValue('4,500')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Categoría: Restaurantes' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Método de pago: Tarjeta' })).toBeTruthy();

      await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
      await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
      expect((await storedTransactions()).find(t => !t.id.startsWith('h'))).toMatchObject({ amount: 4500, categoryId: 'c2', paymentMethodId: 'pm2' });
    });

    it('filters by the typed text and keeps an amount already entered', async () => {
      await seedAll({ transactions: history });
      await renderScreen(CreateTransactionScreen, { envelopeId: 'e1' });
      await fireEvent.changeText(screen.getByLabelText('Monto (CRC)'), '999');
      await fireEvent.changeText(screen.getByLabelText('Descripción'), 'alq');
      expect(screen.queryByText('Almuerzo')).toBeNull();
      await fireEvent.press(screen.getByText('Alquiler'));
      expect(screen.getByDisplayValue('Alquiler')).toBeTruthy();
      expect(screen.getByDisplayValue('999')).toBeTruthy();
    });

    it('offers income concepts and keeps the selection when the old category is gone', async () => {
      const income = [
        makeTransaction({ id: 'h4', type: 'income', description: 'Salario', amount: 800000, categoryId: 'i2', date: new Date(Date.now() - 86400000 * 30).toISOString() }),
        makeTransaction({ id: 'h5', type: 'income', description: 'Salario', amount: 900000, categoryId: 'gone', paymentMethodId: 'gone' }),
      ];
      await seedAll({ transactions: income });
      await renderScreen(CreateTransactionScreen, { envelopeId: 'e1' });
      expect(screen.queryByText('Salario')).toBeNull();
      await fireEvent.press(screen.getByRole('radio', { name: 'Ingreso' }));
      await fireEvent.press(screen.getByRole('button', { name: /^Usar Salario/ }));
      // The newest one wins; its category no longer exists, so the current pick stays.
      expect(screen.getByDisplayValue('900,000')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Categoría: Salario' })).toBeTruthy();
    });

    it('offers no suggestions while editing', async () => {
      await seedAll({ transactions: history });
      await renderScreen(CreateTransactionScreen, { envelopeId: 'e1', transaction: history[2] });
      expect(screen.queryByRole('button', { name: /^Usar / })).toBeNull();
    });
  });

  describe('funding from savings', () => {
    it('charges the expense to a savings envelope and previews its balance', async () => {
      await seedAll({ transactions: [makeTransaction({ id: 'dep', envelopeId: 's1', type: 'income', amount: 50000 })] });
      const { navigation } = await renderScreen(CreateTransactionScreen, { envelopeId: 'e1' });
      await fireEvent(screen.getByLabelText('Este gasto sale de un sobre de ahorro'), 'valueChange', true);

      expect(await screen.findByRole('button', { name: 'Sobre de ahorro: Viaje' })).toBeTruthy();
      expect(screen.getByText('Saldo actual del sobre de ahorro: ₡50,000.00')).toBeTruthy();
      await fireEvent.changeText(screen.getByLabelText('Monto (CRC)'), '20000');
      expect(screen.getByText('Saldo del sobre de ahorro después de este gasto: ₡30,000.00')).toBeTruthy();

      await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
      await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
      expect((await storedTransactions()).find(t => t.id !== 'dep')).toMatchObject({ amount: 20000, sourceSavingsEnvelopeId: 's1' });
    });

    it('asks to create a savings envelope when there is none', async () => {
      await seedStorage({ envelopes: [food], categories, paymentMethods });
      await renderScreen(CreateTransactionScreen, { envelopeId: 'e1' });
      await fireEvent(screen.getByLabelText('Este gasto sale de un sobre de ahorro'), 'valueChange', true);
      expect(screen.getByText('Crea un sobre de ahorro primero')).toBeTruthy();
    });

    it('turns the savings option off when switching to income', async () => {
      const { navigation } = await renderScreen(CreateTransactionScreen, { envelopeId: 'e1' });
      await fireEvent(screen.getByLabelText('Este gasto sale de un sobre de ahorro'), 'valueChange', true);
      await fireEvent.press(screen.getByRole('radio', { name: 'Ingreso' }));
      await fireEvent.press(screen.getByRole('radio', { name: 'Gasto' }));
      expect(screen.getByLabelText('Este gasto sale de un sobre de ahorro').props.value).toBe(false);
      await fireEvent.changeText(screen.getByLabelText('Monto (CRC)'), '100');
      await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
      await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
      expect((await storedTransactions())[0].sourceSavingsEnvelopeId).toBeUndefined();
    });

    it('is not offered on a savings envelope', async () => {
      await renderScreen(CreateTransactionScreen, { envelopeId: 's1' });
      expect(screen.queryByLabelText('Este gasto sale de un sobre de ahorro')).toBeNull();
    });
  });

  describe('debt envelopes', () => {
    it('records a payment and previews the pending balance', async () => {
      const { navigation } = await renderScreen(CreateTransactionScreen, { envelopeId: 'd1' });
      expect(screen.getByText('Abonar')).toBeTruthy();
      expect(screen.queryByRole('radio')).toBeNull();
      expect(screen.getByText('Saldo pendiente: ₡50,000.00')).toBeTruthy();
      expect(screen.getByPlaceholderText('Ej: Abono mensual, Pago a la deuda…')).toBeTruthy();
      expect(screen.queryByRole('button', { name: /^Categoría/ })).toBeNull();

      await fireEvent.changeText(screen.getByLabelText('Monto (CRC)'), '20000');
      expect(screen.getByText('Saldo pendiente después del abono: ₡30,000.00')).toBeTruthy();
      expect(screen.queryByText(/El abono supera/)).toBeNull();
      await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));

      await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
      const saved = await storedTransactions();
      expect(saved[0]).toMatchObject({ envelopeId: 'd1', type: 'income', amount: 20000, description: 'Abono a deuda' });
      expect(saved[0].categoryId).toBeUndefined();
      expect(saved[0].paymentMethodId).toBeUndefined();
    });

    it('warns when the payment exceeds the debt', async () => {
      await renderScreen(CreateTransactionScreen, { envelopeId: 'd1' });
      await fireEvent.changeText(screen.getByLabelText('Monto (CRC)'), '60000');
      expect(screen.getByText('Saldo a favor después del abono: ₡10,000.00')).toBeTruthy();
      expect(screen.getByText('El abono supera el saldo pendiente; el excedente quedará a favor.')).toBeTruthy();
    });

    it('shows a balance in favor when the debt is already overpaid', async () => {
      const paid = makeTransaction({ id: 'p1', envelopeId: 'd1', type: 'income', amount: 70000 });
      await seedAll({ transactions: [paid] });
      await renderScreen(CreateTransactionScreen, { envelopeId: 'd1' });
      expect(screen.getByText('Saldo a favor: ₡20,000.00')).toBeTruthy();
    });

    it('excludes the edited payment from the pending balance', async () => {
      const paid = makeTransaction({ id: 'p1', envelopeId: 'd1', type: 'income', amount: 10000, description: 'Abono' });
      await seedAll({ transactions: [paid] });
      const { navigation } = await renderScreen(CreateTransactionScreen, { envelopeId: 'd1', transaction: paid });
      expect(screen.getByText('Saldo pendiente después del abono: ₡40,000.00')).toBeTruthy();
      await fireEvent.changeText(screen.getByLabelText('Monto (CRC)'), '15000');
      await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
      await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
      expect((await storedTransactions())[0]).toMatchObject({ id: 'p1', amount: 15000, type: 'income' });
    });

    it('hides the preview for an unlimited debt', async () => {
      await seedAll({ envelopes: [makeEnvelope({ id: 'd2', name: 'Préstamo', type: 'deuda', isUnlimited: true })] });
      await renderScreen(CreateTransactionScreen, { envelopeId: 'd2' });
      expect(screen.queryByText(/Saldo pendiente/)).toBeNull();
    });
  });

  describe('split expenses', () => {
    const enableSplit = () => fireEvent(screen.getByLabelText('Dividir entre categorías o sobres'), 'valueChange', true);
    const partAmount = (n: number) => screen.getByLabelText(`Monto de la parte ${n}`);

    it('saves one expense per part across envelopes', async () => {
      const { navigation } = await renderScreen(CreateTransactionScreen, { envelopeId: 'e1' });
      await fireEvent.changeText(screen.getByLabelText('Monto (CRC)'), '10000');
      await fireEvent.changeText(screen.getByLabelText('Descripción'), 'Súper');
      await enableSplit();
      // The savings option is hidden while splitting; the first part starts with the whole amount.
      expect(screen.queryByLabelText('Este gasto sale de un sobre de ahorro')).toBeNull();
      expect(partAmount(1).props.value).toBe('10000');
      expect(partAmount(2).props.value).toBe('');
      expect(screen.getByText('Las partes suman el total')).toBeTruthy();

      await fireEvent.press(screen.getByRole('button', { name: /Repartir en partes iguales/ }));
      expect(partAmount(1).props.value).toBe('5000');
      expect(partAmount(2).props.value).toBe('5000');

      // Part 2 goes to another envelope (debts are not offered) and another category.
      const envelopeTriggers = screen.getAllByRole('button', { name: /^Sobre: / });
      await fireEvent.press(envelopeTriggers[1]);
      expect(screen.queryByRole('button', { name: 'Tarjeta BCR' })).toBeNull();
      await fireEvent.press(screen.getByRole('button', { name: 'Ocio' }));
      await fireEvent.press(screen.getAllByRole('button', { name: 'Categoría: Seleccionar categoría' })[0]);
      await fireEvent.press(screen.getByRole('button', { name: 'Restaurantes' }));

      await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
      await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
      const saved = await storedTransactions();
      expect(saved).toHaveLength(2);
      expect(saved).toEqual(expect.arrayContaining([
        expect.objectContaining({ envelopeId: 'e1', amount: 5000, categoryId: 'c1', description: 'Súper', paymentMethodId: 'pm1', type: 'expense' }),
        expect.objectContaining({ envelopeId: 'e2', amount: 5000, categoryId: 'c2', description: 'Súper', type: 'expense' }),
      ]));
    });

    it('keeps parts equal when the total changes, until a part is edited by hand', async () => {
      await renderScreen(CreateTransactionScreen, { envelopeId: 'e1' });
      await fireEvent.changeText(screen.getByLabelText('Monto (CRC)'), '9000');
      await enableSplit();
      await fireEvent.press(screen.getByRole('button', { name: 'Agregar parte' }));
      await fireEvent.press(screen.getByRole('button', { name: /Repartir en partes iguales/ }));
      expect([1, 2, 3].map(n => partAmount(n).props.value)).toEqual(['3000', '3000', '3000']);

      await fireEvent.changeText(screen.getByLabelText('Monto (CRC)'), '12000');
      await waitFor(() => expect(partAmount(1).props.value).toBe('4000'));

      // Removing a part re-splits as well; with two parts there is nothing left to remove.
      await fireEvent.press(screen.getByRole('button', { name: 'Quitar parte 3' }));
      await waitFor(() => expect(partAmount(1).props.value).toBe('6000'));
      expect(screen.queryByRole('button', { name: /Quitar parte/ })).toBeNull();

      await fireEvent.changeText(partAmount(1), '7a000');
      expect(partAmount(1).props.value).toBe('7000');
      expect(screen.getByText('Te pasaste por ₡1,000.00')).toBeTruthy();
      await fireEvent.changeText(screen.getByLabelText('Monto (CRC)'), '15000');
      expect(partAmount(1).props.value).toBe('7000');
      expect(screen.getByText('Faltan ₡2,000.00 por asignar')).toBeTruthy();
    });

    it('rejects parts without an amount', async () => {
      const { navigation } = await renderScreen(CreateTransactionScreen, { envelopeId: 'e1' });
      await fireEvent.changeText(screen.getByLabelText('Monto (CRC)'), '1000');
      await enableSplit();
      await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
      expect(await screen.findByText('Cada parte necesita un monto mayor a cero.')).toBeTruthy();
      // Editing a part clears the error.
      await fireEvent.changeText(partAmount(2), '200');
      expect(screen.queryByText('Cada parte necesita un monto mayor a cero.')).toBeNull();
      expect(navigation.goBack).not.toHaveBeenCalled();
    });

    it('rejects parts that do not add up to the total', async () => {
      const { navigation } = await renderScreen(CreateTransactionScreen, { envelopeId: 'e1' });
      await fireEvent.changeText(screen.getByLabelText('Monto (CRC)'), '1000');
      await enableSplit();
      await fireEvent.changeText(partAmount(2), '200');
      await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
      expect(await screen.findByText('Las partes deben sumar el monto total.')).toBeTruthy();
      expect(navigation.goBack).not.toHaveBeenCalled();
      expect(await storedTransactions()).toEqual([]);
    });

    it('cannot split equally before the total is known, and turning split off restores the single form', async () => {
      await renderScreen(CreateTransactionScreen, { envelopeId: 'e1' });
      await enableSplit();
      expect(screen.getByText('Escribe primero el monto total para repartirlo.')).toBeTruthy();
      expect(screen.getByRole('button', { name: /Repartir en partes iguales/ }).props.accessibilityState).toMatchObject({ disabled: true });
      await fireEvent(screen.getByLabelText('Dividir entre categorías o sobres'), 'valueChange', false);
      expect(screen.queryByLabelText('Monto de la parte 1')).toBeNull();
      expect(screen.getByLabelText('Este gasto sale de un sobre de ahorro')).toBeTruthy();
    });

    it('is not offered for income', async () => {
      await renderScreen(CreateTransactionScreen, { envelopeId: 'e1' });
      await fireEvent.press(screen.getByRole('radio', { name: 'Ingreso' }));
      expect(screen.queryByLabelText('Dividir entre categorías o sobres')).toBeNull();
    });
  });

  describe('receipt photos', () => {
    beforeEach(() => {
      mockDeleteFile.mockClear();
      mockLibrary.mockReset();
    });

    it('stores the picked photos and deletes one dropped before saving', async () => {
      mockLibrary.mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///cache/a.jpg' }, { uri: 'file:///cache/b.png' }] });
      const { navigation } = await renderScreen(CreateTransactionScreen, { envelopeId: 'e1' });
      await fireEvent.press(screen.getByRole('button', { name: 'Galería' }));
      expect(await screen.findByLabelText('Ver foto 2 del recibo')).toBeTruthy();

      await fireEvent.press(screen.getAllByRole('button', { name: 'Quitar foto' })[0]);
      await waitFor(() => expect(mockDeleteFile).toHaveBeenCalledTimes(1));
      expect(mockDeleteFile.mock.calls[0][0]).toMatch(/^file:\/\/\/docs\/receipts\/.*\.jpg$/);
      expect(screen.queryByLabelText('Ver foto 2 del recibo')).toBeNull();

      await fireEvent.changeText(screen.getByLabelText('Monto (CRC)'), '800');
      await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
      await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
      const saved = await storedTransactions();
      expect(saved[0].receiptUris).toHaveLength(1);
      expect(saved[0].receiptUris![0]).toMatch(/^file:\/\/\/docs\/receipts\/.*\.png$/);
      // Saved photos survive leaving the screen.
      await screen.unmount();
      expect(mockDeleteFile).toHaveBeenCalledTimes(1);
    });

    it('deletes photos added in a session that is abandoned', async () => {
      mockLibrary.mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///cache/c.jpg' }] });
      await renderScreen(CreateTransactionScreen, { envelopeId: 'e1' });
      await fireEvent.press(screen.getByRole('button', { name: 'Galería' }));
      expect(await screen.findByLabelText('Ver foto 1 del recibo')).toBeTruthy();
      await screen.unmount();
      await waitFor(() => expect(mockDeleteFile).toHaveBeenCalledTimes(1));
    });

    it('keeps a photo saved earlier when it is removed while editing', async () => {
      const uri = 'file:///docs/receipts/old.jpg';
      const tx = makeTransaction({ id: 't1', receiptUris: [uri] });
      await seedAll({ transactions: [tx] });
      const { navigation } = await renderScreen(CreateTransactionScreen, { envelopeId: 'e1', transaction: tx });
      await fireEvent.press(screen.getByRole('button', { name: 'Quitar foto' }));
      expect(mockDeleteFile).not.toHaveBeenCalled();
      await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
      await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
      expect((await storedTransactions())[0].receiptUris).toEqual([]);
    });
  });
});
