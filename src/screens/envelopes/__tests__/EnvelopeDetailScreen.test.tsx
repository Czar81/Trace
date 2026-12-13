jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { EnvelopeDetailScreen } from '../EnvelopeDetailScreen';
import { KEYS, makeEnvelope, makeTransaction, readStored, renderScreen, seedStorage } from '../../../test-utils/renderScreen';
import { Envelope, Transaction } from '../../../types';

const storedEnvelopes = () => readStored<Envelope[]>(KEYS.envelopes);
const storedTransactions = () => readStored<Transaction[]>(KEYS.transactions);

const DAY = 86_400_000;
/** A date in the previous month, so it is outside the default (current) period. */
const lastMonth = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth() - 1, 15, 12).toISOString();
};
/** Noon on the 15th of the current month, minus some minutes: always inside the default period. */
const monthsAgo = (n: number) => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth() - n, 10, 12).toISOString();
};
const thisMonth = (minutesBefore = 0) => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 15, 12, -minutesBefore).toISOString();
};
const monthName = (iso: string) => {
  const s = new Date(iso).toLocaleDateString('es', { month: 'long' });
  return s.charAt(0).toUpperCase() + s.slice(1);
};

const food = makeEnvelope({ id: 'food', name: 'Comida', limit: 10000 });
const openDetail = (envelopeId = 'food') => renderScreen(EnvelopeDetailScreen, { envelopeId }, 'EnvelopeDetail');

describe('EnvelopeDetailScreen', () => {
  beforeEach(() => seedStorage());

  // The swipeable rows build their gesture from Reanimated's mock, which gesture-handler flags as mixed worklets.
  const consoleError = console.error;
  beforeAll(() => {
    jest.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      if (typeof args[0] === 'string' && args[0].includes('callbacks in the gesture are worklets')) return;
      consoleError(...args);
    });
  });
  afterAll(() => jest.restoreAllMocks());

  it('renders nothing for an envelope that no longer exists', async () => {
    await seedStorage({ envelopes: [food] });
    await openDetail('gone');
    expect(screen.queryByText('Comida')).toBeNull();
    expect(screen.queryByText('Transacciones')).toBeNull();
  });

  it('shows the budget, what was spent and what is left', async () => {
    await seedStorage({
      envelopes: [food],
      transactions: [makeTransaction({ id: 't1', envelopeId: 'food', amount: 2500, description: 'Súper' })],
    });
    await openDetail();
    expect(screen.getByText('Comida')).toBeTruthy();
    expect(screen.getByText('CRC')).toBeTruthy();
    expect(screen.getByText('₡10,000.00')).toBeTruthy();
    expect(screen.getByText(' presupuesto')).toBeTruthy();
    expect(screen.getAllByText('₡2,500.00').length).toBeGreaterThanOrEqual(2); // spent + the row
    expect(screen.getByText(' gastado')).toBeTruthy();
    expect(screen.getByText('₡7,500.00')).toBeTruthy();
    expect(screen.getByText('disponibles')).toBeTruthy();
    expect(screen.getByText('Súper')).toBeTruthy();
  });

  it('marks an exceeded budget and an unlimited one', async () => {
    await seedStorage({
      envelopes: [food, makeEnvelope({ id: 'misc', name: 'Varios', isUnlimited: true, limit: 0 })],
      transactions: [
        makeTransaction({ id: 't1', envelopeId: 'food', amount: 12000 }),
        makeTransaction({ id: 't2', envelopeId: 'misc', amount: 300 }),
      ],
    });
    const first = await openDetail();
    expect(screen.getByText('excedidos')).toBeTruthy();
    expect(screen.getByText('₡2,000.00')).toBeTruthy();
    await first.unmount();

    await openDetail('misc');
    expect(screen.getByText('Presupuesto ilimitado')).toBeTruthy();
    expect(screen.getByText('gastados')).toBeTruthy();
  });

  describe('savings goals', () => {
    const goal = (overrides: Partial<Envelope>) =>
      makeEnvelope({ id: 'trip', name: 'Viaje', type: 'ahorro', limit: 100000, ...overrides });

    it('shows days left and the monthly amount for a future deadline', async () => {
      await seedStorage({
        envelopes: [goal({ goalDeadline: new Date(Date.now() + 90 * DAY).toISOString() })],
        transactions: [makeTransaction({ id: 'i1', envelopeId: 'trip', type: 'income', amount: 40000 })],
      });
      await openDetail('trip');
      expect(screen.getByText(' meta')).toBeTruthy();
      expect(screen.getByText(' falta')).toBeTruthy();
      expect(screen.getByText('₡60,000.00')).toBeTruthy();
      expect(screen.getByText('ahorrados')).toBeTruthy();
      expect(screen.getByText(/^Fecha límite: /)).toBeTruthy();
      expect(screen.getByText(/^Faltan \d+ días$/)).toBeTruthy();
      expect(screen.getByText(/^Ahorra ₡[\d,.]+ al mes para llegar$/)).toBeTruthy();
    });

    it('warns about an overdue goal', async () => {
      await seedStorage({ envelopes: [goal({ goalDeadline: new Date(Date.now() - 10 * DAY).toISOString() })] });
      await openDetail('trip');
      expect(screen.getByText(/^Venció hace \d+ días$/)).toBeTruthy();
    });

    it('celebrates a reached goal', async () => {
      await seedStorage({
        envelopes: [goal({ limit: 1000, goalDeadline: new Date(Date.now() + 30 * DAY).toISOString() })],
        transactions: [makeTransaction({ id: 'i1', envelopeId: 'trip', type: 'income', amount: 1000 })],
      });
      await openDetail('trip');
      expect(screen.getByText('¡Meta alcanzada!')).toBeTruthy();
    });

    it('shows an unlimited goal without a deadline block', async () => {
      await seedStorage({ envelopes: [goal({ isUnlimited: true, limit: 0, goalDeadline: new Date().toISOString() })] });
      await openDetail('trip');
      expect(screen.getByText('Meta ilimitada')).toBeTruthy();
      expect(screen.queryByText(/^Fecha límite/)).toBeNull();
    });
  });

  describe('debts', () => {
    const debt = (overrides: Partial<Envelope>) =>
      makeEnvelope({ id: 'card', name: 'Tarjeta', type: 'deuda', limit: 30000, ...overrides });

    it('shows what was paid, the interest and the minimum payment', async () => {
      await seedStorage({
        envelopes: [debt({ interestRate: 3.5, interestFrequency: 'mensual', dueDay: 15, minimumPayment: 5000 })],
        transactions: [makeTransaction({ id: 'p1', envelopeId: 'card', type: 'income', amount: 10000 })],
      });
      await openDetail('card');
      expect(screen.getByText(' deuda total')).toBeTruthy();
      expect(screen.getByText(' pagado')).toBeTruthy();
      expect(screen.getByText('₡20,000.00')).toBeTruthy();
      expect(screen.getByText('falta por pagar')).toBeTruthy();
      expect(screen.getByText(/^Interés 3.5% · /)).toBeTruthy();
      expect(screen.getByText('Pago mínimo: ₡5,000.00')).toBeTruthy();
      // The due day is part of the interest cycle when there is interest.
      expect(screen.queryByText('Vence el día 15')).toBeNull();
    });

    it('shows the due day of a debt without interest and flags overpayment', async () => {
      await seedStorage({
        envelopes: [debt({ limit: 1000, dueDay: 15 })],
        transactions: [makeTransaction({ id: 'p1', envelopeId: 'card', type: 'income', amount: 1500 })],
      });
      await openDetail('card');
      expect(screen.getByText('Vence el día 15')).toBeTruthy();
      expect(screen.getByText('excedido')).toBeTruthy();
      expect(screen.queryByText(/^Pago mínimo/)).toBeNull();
    });

    it('shows a debt without a total', async () => {
      await seedStorage({ envelopes: [debt({ isUnlimited: true, limit: 0, minimumPayment: 100 })] });
      await openDetail('card');
      expect(screen.getByText('Deuda sin monto total definido')).toBeTruthy();
      expect(screen.getByText('adeudado')).toBeTruthy();
      expect(screen.queryByText(/^Pago mínimo/)).toBeNull();
    });
  });

  it('navigates from the header and the new transaction button', async () => {
    await seedStorage({ envelopes: [food] });
    const { navigation } = await openDetail();

    await fireEvent.press(screen.getByRole('button', { name: 'Transferir' }));
    expect(navigation.navigate).toHaveBeenLastCalledWith('CreateTransfer', { envelopeId: 'food' });
    await fireEvent.press(screen.getByRole('button', { name: 'Editar sobre' }));
    expect(navigation.navigate).toHaveBeenLastCalledWith('CreateEnvelope', { envelopeType: 'gasto', envelope: food });
    await fireEvent.press(screen.getByRole('button', { name: '+ Nueva transacción' }));
    expect(navigation.navigate).toHaveBeenLastCalledWith('CreateTransaction', { envelopeId: 'food' });
    await fireEvent.press(screen.getByRole('button', { name: 'Volver' }));
    expect(navigation.goBack).toHaveBeenCalled();
  });

  it('resets the envelope after confirming, archiving its transactions', async () => {
    const other = makeEnvelope({ id: 'other', name: 'Otro' });
    await seedStorage({
      envelopes: [food, other],
      transactions: [
        makeTransaction({ id: 't1', envelopeId: 'food', amount: 2500, description: 'Súper' }),
        makeTransaction({ id: 't2', envelopeId: 'other', amount: 100 }),
      ],
    });
    await openDetail();

    await fireEvent.press(screen.getByRole('button', { name: 'Reiniciar sobre' }));
    expect(await screen.findByText(/Las transacciones actuales pasarán al historial/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByText(/Las transacciones actuales pasarán al historial/)).toBeNull());
    expect((await storedTransactions())!.every(t => !t.isArchived)).toBe(true);

    await fireEvent.press(screen.getByRole('button', { name: 'Reiniciar sobre' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Reiniciar' }));
    await waitFor(async () => expect((await storedTransactions())!.find(t => t.id === 't1')!.isArchived).toBe(true));
    expect((await storedTransactions())!.find(t => t.id === 't2')!.isArchived).toBe(false);
    expect(await screen.findByText('Sin transacciones aún.')).toBeTruthy();
    expect(screen.queryByText('Súper')).toBeNull();
  });

  it('deletes the envelope and its transactions after confirming and goes back', async () => {
    await seedStorage({
      envelopes: [food, makeEnvelope({ id: 'other', name: 'Otro' })],
      transactions: [
        makeTransaction({ id: 't1', envelopeId: 'food' }),
        makeTransaction({ id: 't2', envelopeId: 'other' }),
      ],
    });
    const { navigation } = await openDetail();

    await fireEvent.press(screen.getByRole('button', { name: 'Eliminar sobre' }));
    expect(await screen.findByText('Eliminar "Comida"')).toBeTruthy();
    expect(screen.getByText(/Esta acción no se puede deshacer/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Eliminar' }));

    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    expect((await storedEnvelopes())!.map(e => e.id)).toEqual(['other']);
    expect((await storedTransactions())!.map(t => t.id)).toEqual(['t2']);
  });

  it('describes each transaction and opens it for editing', async () => {
    const savings = makeEnvelope({ id: 'sav', name: 'Ahorro', type: 'ahorro' });
    const expense = makeTransaction({
      id: 'x1', envelopeId: 'food', amount: 1200, description: 'Almuerzo',
      categoryId: 'c1', paymentMethodId: 'pm1', notes: 'Con el equipo', sourceSavingsEnvelopeId: 'sav',
    });
    const outgoing = makeTransaction({ id: 'tr1', envelopeId: 'food', toEnvelopeId: 'sav', type: 'transfer', amount: 300, description: 'A ahorro' });
    const incoming = makeTransaction({ id: 'tr2', envelopeId: 'ghost', toEnvelopeId: 'food', type: 'transfer', amount: 400, description: 'De otro' });
    const income = makeTransaction({ id: 'in1', envelopeId: 'food', type: 'income', amount: 50, description: 'Reembolso' });
    await seedStorage({
      envelopes: [food, savings],
      categories: [{ id: 'c1', name: 'Restaurantes' } as any],
      paymentMethods: [{ id: 'pm1', name: 'Tarjeta débito' } as any],
      transactions: [expense, outgoing, incoming, income],
    });
    const { navigation } = await openDetail();

    expect(screen.getByText('Restaurantes · Tarjeta débito · Pago desde Ahorro')).toBeTruthy();
    expect(screen.getByText('Con el equipo')).toBeTruthy();
    expect(screen.getByText('→ Ahorro')).toBeTruthy();
    expect(screen.getByText('← sobre eliminado')).toBeTruthy();
    expect(screen.getByText('→ ₡300.00')).toBeTruthy();
    expect(screen.getByText('← ₡400.00')).toBeTruthy();
    expect(screen.getByText('₡50.00')).toBeTruthy();

    await fireEvent.press(screen.getByText('Almuerzo'));
    expect(navigation.navigate).toHaveBeenLastCalledWith('CreateTransaction', { envelopeId: 'food', transaction: expense });
    await fireEvent.press(screen.getByText('A ahorro'));
    expect(navigation.navigate).toHaveBeenLastCalledWith('CreateTransfer', { envelopeId: 'food', transaction: outgoing });
    await fireEvent.press(screen.getByText('De otro'));
    expect(navigation.navigate).toHaveBeenLastCalledWith('CreateTransfer', { envelopeId: 'ghost', transaction: incoming });
  });

  it('falls back to a generic name for a payment from a deleted savings envelope', async () => {
    await seedStorage({
      envelopes: [food],
      transactions: [makeTransaction({ id: 'x1', envelopeId: 'food', sourceSavingsEnvelopeId: 'gone' })],
    });
    await openDetail();
    expect(screen.getByText('Pago desde ahorro')).toBeTruthy();
  });

  it('opens and closes the receipts of a transaction', async () => {
    await seedStorage({
      envelopes: [food],
      transactions: [makeTransaction({ id: 'x1', envelopeId: 'food', receiptUris: ['file:///a.jpg', 'file:///b.jpg'] })],
    });
    await openDetail();
    expect(screen.getByText('2')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Ver recibo' }));
    expect(await screen.findByText('1 / 2')).toBeTruthy();
    const closes = screen.getAllByRole('button', { name: 'Cerrar' });
    await fireEvent.press(closes[closes.length - 1]);
    await waitFor(() => expect(screen.queryByText('1 / 2')).toBeNull());
  });

  it('filters by month with the month picker', async () => {
    const old = lastMonth();
    await seedStorage({
      envelopes: [food],
      transactions: [makeTransaction({ id: 'old', envelopeId: 'food', date: old, description: 'Antigua' })],
    });
    await openDetail();
    expect(screen.getByText('No hay transacciones en este período.')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: /\d{4}/ }));
    expect(await screen.findByText('Seleccione el mes que desea visualizar')).toBeTruthy();
    expect(screen.getByText(String(new Date(old).getFullYear()))).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: monthName(old) }));

    expect(await screen.findByText('Antigua')).toBeTruthy();
    expect(screen.queryByText('Seleccione el mes que desea visualizar')).toBeNull();
  });

  it('groups the month picker by year, newest first', async () => {
    const dates = [monthsAgo(1), monthsAgo(14), monthsAgo(2), monthsAgo(13)];
    await seedStorage({
      envelopes: [food],
      transactions: dates.map((date, i) => makeTransaction({ id: `t${i}`, envelopeId: 'food', date, description: `Gasto ${i}` })),
    });
    await openDetail();
    await fireEvent.press(screen.getByRole('button', { name: /\d{4}/ }));
    await screen.findByText('Seleccione el mes que desea visualizar');

    const years = [...new Set(dates.map(d => new Date(d).getFullYear()))].sort((a, b) => b - a);
    const shownYears = screen.getAllByText(/^\d{4}$/).map(node => Number(node.props.children));
    expect(shownYears).toEqual(years);
    // Within each year the months go newest first as well.
    const expected = [...dates].sort((a, b) => new Date(b).getTime() - new Date(a).getTime()).map(monthName);
    const cells = screen.getAllByText(new RegExp(`^(${[...new Set(expected)].join('|')})$`)).map(node => node.props.children);
    expect(cells).toEqual(expected);

    // The system back button closes the picker.
    let modal: any = screen.getByText('Seleccione el mes que desea visualizar');
    while (!modal.props.onRequestClose) modal = modal.parent;
    await act(async () => { modal.props.onRequestClose(); });
    await waitFor(() => expect(screen.queryByText('Seleccione el mes que desea visualizar')).toBeNull());
  });

  it('shows an empty month picker and closes it', async () => {
    await seedStorage({ envelopes: [food] });
    await openDetail();
    expect(screen.getByText('Sin transacciones aún.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: /\d{4}/ }));
    expect(await screen.findByText('Seleccione el mes que desea visualizar')).toBeTruthy();
    expect(screen.getAllByText('Sin transacciones aún.').length).toBe(2);
    await fireEvent.press(screen.getByRole('button', { name: 'Cerrar' }));
    await waitFor(() => expect(screen.queryByText('Seleccione el mes que desea visualizar')).toBeNull());
  });

  it('pages through more than ten transactions', async () => {
    await seedStorage({
      envelopes: [food],
      transactions: Array.from({ length: 12 }, (_, i) =>
        makeTransaction({ id: `t${i}`, envelopeId: 'food', description: `Gasto ${i}`, date: thisMonth(i) })),
    });
    await openDetail();
    // Newest first: the two oldest are on page 2.
    expect(screen.getByText('Gasto 0')).toBeTruthy();
    expect(screen.queryByText('Gasto 11')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: '2' }));
    expect(await screen.findByText('Gasto 11')).toBeTruthy();
    expect(screen.queryByText('Gasto 0')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: '1' }));
    expect(await screen.findByText('Gasto 0')).toBeTruthy();
  });

  describe('swipe to delete', () => {
    const seedTwo = () => seedStorage({
      envelopes: [food],
      transactions: [
        makeTransaction({ id: 't1', envelopeId: 'food', description: 'Primera', date: thisMonth(0) }),
        makeTransaction({ id: 't2', envelopeId: 'food', description: 'Segunda', date: thisMonth(5) }),
      ],
    });
    const deleteButtons = () => screen.getAllByRole('button', { name: 'Eliminar transacción' });

    it('hides the transaction and brings it back on undo', async () => {
      await seedTwo();
      await openDetail();
      await fireEvent.press(deleteButtons()[0]);
      expect(await screen.findByText('Transacción eliminada')).toBeTruthy();
      expect(screen.queryByText('Primera')).toBeNull();

      await fireEvent.press(screen.getByRole('button', { name: 'Deshacer' }));
      expect(await screen.findByText('Primera')).toBeTruthy();
      expect(screen.queryByText('Transacción eliminada')).toBeNull();
      expect(await storedTransactions()).toHaveLength(2);
    });

    it('commits the pending delete when another one starts and when leaving', async () => {
      await seedTwo();
      const { unmount } = await openDetail();
      await fireEvent.press(deleteButtons()[0]);
      expect(screen.queryByText('Primera')).toBeNull();
      await fireEvent.press(deleteButtons()[0]);
      await waitFor(async () => expect((await storedTransactions())!.map(t => t.id)).toEqual(['t2']));
      expect(screen.queryByText('Segunda')).toBeNull();

      await unmount();
      await waitFor(async () => expect(await storedTransactions()).toEqual([]));
    });

    it('commits the delete once the undo window passes', async () => {
      await seedTwo();
      await openDetail();
      jest.useFakeTimers();
      try {
        await fireEvent.press(deleteButtons()[0]);
        await act(async () => { await jest.advanceTimersByTimeAsync(4000); });
      } finally {
        jest.useRealTimers();
      }
      await waitFor(async () => expect((await storedTransactions())!.map(t => t.id)).toEqual(['t2']));
      await waitFor(() => expect(screen.queryByText('Transacción eliminada')).toBeNull());
    });
  });
});
