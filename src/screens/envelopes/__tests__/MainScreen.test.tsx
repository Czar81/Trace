jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import AsyncStorage from '@react-native-async-storage/async-storage';
import { Dimensions, FlatList } from 'react-native';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { MainScreen } from '../MainScreen';
import { KEYS, makeEnvelope, makeTransaction, readStored, renderScreen, seedStorage } from '../../../test-utils/renderScreen';
import { Envelope } from '../../../types';

const storedEnvelopes = () => readStored<Envelope[]>(KEYS.envelopes);

const openFirstSteps = () => AsyncStorage.setItem(KEYS.firstStepsState, JSON.stringify('open'));

describe('MainScreen', () => {
  beforeEach(() => seedStorage());
  // The pager never gets a layout under Jest, so FlatList cannot locate the page to scroll to.
  beforeEach(() => { jest.spyOn(FlatList.prototype, 'scrollToIndex').mockImplementation(() => {}); });
  afterEach(() => jest.restoreAllMocks());

  it('shows the empty state of every tab and a zero total', async () => {
    await renderScreen(MainScreen);
    expect(screen.getByText('TRACE')).toBeTruthy();
    expect(screen.getByText(/Aún no tienes sobres de gasto/)).toBeTruthy();
    expect(screen.getByText(/Aún no tienes sobres de ahorro/)).toBeTruthy();
    expect(screen.getByText(/Aún no tienes deudas registradas/)).toBeTruthy();
    expect(screen.getByText('Total disponible')).toBeTruthy();
    expect(screen.getByText('₡0.00')).toBeTruthy();
  });

  it('creates an envelope of the active tab from the call to action', async () => {
    const { navigation } = await renderScreen(MainScreen);
    await fireEvent.press(screen.getByRole('button', { name: '+ Crear sobre' }));
    expect(navigation.navigate).toHaveBeenCalledWith('CreateEnvelope', { envelopeType: 'gasto' });

    await fireEvent.press(screen.getByRole('tab', { name: 'Ahorros' }));
    expect(screen.getByText('Total ahorrado')).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Ahorros' }).props.accessibilityState).toMatchObject({ selected: true });
    await fireEvent.press(screen.getByRole('button', { name: '+ Crear sobre' }));
    expect(navigation.navigate).toHaveBeenLastCalledWith('CreateEnvelope', { envelopeType: 'ahorro' });

    await fireEvent.press(screen.getByRole('tab', { name: 'Deudas' }));
    expect(screen.getByText('Total por pagar')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: '+ Crear sobre' }));
    expect(navigation.navigate).toHaveBeenLastCalledWith('CreateEnvelope', { envelopeType: 'deuda' });
  });

  it('lists envelopes with their remaining amount and opens one', async () => {
    await seedStorage({
      envelopes: [
        makeEnvelope({ id: 'food', name: 'Comida', limit: 10000 }),
        makeEnvelope({ id: 'trip', name: 'Viaje', type: 'ahorro', limit: 50000 }),
        makeEnvelope({ id: 'card', name: 'Tarjeta', type: 'deuda', limit: 30000 }),
      ],
      transactions: [
        makeTransaction({ id: 't1', envelopeId: 'food', amount: 2500 }),
        makeTransaction({ id: 't2', envelopeId: 'trip', type: 'income', amount: 5000 }),
        makeTransaction({ id: 't3', envelopeId: 'card', type: 'income', amount: 10000 }),
      ],
    });
    const { navigation } = await renderScreen(MainScreen);

    expect(screen.getByText('Comida')).toBeTruthy();
    expect(screen.getByText('disponibles')).toBeTruthy();
    expect(screen.getByText('ahorrados')).toBeTruthy();
    expect(screen.getByText('falta por pagar')).toBeTruthy();
    // 10000 budget - 2500 spent, also the tab total.
    expect(screen.getAllByText('₡7,500.00').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('₡20,000.00')).toBeTruthy();
    expect(screen.queryByText(/Aún no tienes sobres de gasto/)).toBeNull();

    await fireEvent.press(screen.getByText('Viaje'));
    expect(navigation.navigate).toHaveBeenCalledWith('EnvelopeDetail', { envelopeId: 'trip' });
  });

  it('flags exceeded and unlimited envelopes', async () => {
    await seedStorage({
      envelopes: [
        makeEnvelope({ id: 'food', name: 'Comida', limit: 1000 }),
        makeEnvelope({ id: 'misc', name: 'Varios', isUnlimited: true, limit: 0 }),
        makeEnvelope({ id: 'card', name: 'Tarjeta', type: 'deuda', limit: 1000 }),
        makeEnvelope({ id: 'loan', name: 'Préstamo', type: 'deuda', isUnlimited: true, limit: 0 }),
        makeEnvelope({ id: 'jar', name: 'Alcancía', type: 'ahorro', isUnlimited: true, limit: 0 }),
      ],
      transactions: [
        makeTransaction({ id: 't1', envelopeId: 'food', amount: 3000 }),
        makeTransaction({ id: 't2', envelopeId: 'misc', amount: 400 }),
        makeTransaction({ id: 't3', envelopeId: 'card', type: 'income', amount: 1500 }),
      ],
    });
    await renderScreen(MainScreen);

    expect(screen.getByText('excedidos')).toBeTruthy();
    expect(screen.getByText('gastados')).toBeTruthy();
    expect(screen.getByText('excedido')).toBeTruthy();
    expect(screen.getByText('adeudado')).toBeTruthy();
    expect(screen.getByText('Total excedido')).toBeTruthy();
  });

  it('follows the pager when it is swiped to another tab', async () => {
    await renderScreen(MainScreen);
    const page = Dimensions.get('window').width;
    let pager: any = screen.getByText(/Aún no tienes sobres de gasto/);
    while (!pager.props.horizontal) pager = pager.parent;
    const swipeTo = async (x: number, event: 'momentumScrollEnd' | 'scrollEndDrag') =>
      fireEvent(pager, event, { nativeEvent: { contentOffset: { x, y: 0 } } });

    await swipeTo(page * 2, 'scrollEndDrag');
    expect(screen.getByText('Total por pagar')).toBeTruthy();
    await swipeTo(page, 'momentumScrollEnd');
    expect(screen.getByText('Total ahorrado')).toBeTruthy();
    // Same page again changes nothing.
    await swipeTo(page, 'scrollEndDrag');
    await swipeTo(page, 'momentumScrollEnd');
    expect(screen.getByText('Total ahorrado')).toBeTruthy();
    // An overscroll past the last page falls back to the first tab.
    await swipeTo(page * 5, 'momentumScrollEnd');
    expect(screen.getByText('Total disponible')).toBeTruthy();
    await swipeTo(page * 5, 'scrollEndDrag');
    expect(screen.getByText('Total disponible')).toBeTruthy();
  });

  it('opens the menu and navigates to its entries', async () => {
    const { navigation } = await renderScreen(MainScreen);

    for (const [label, route] of [['Reportes', 'Reports'], ['Recurrentes', 'Recurring'], ['Configuración', 'Settings']] as const) {
      await fireEvent.press(screen.getByRole('button', { name: 'Más opciones' }));
      await fireEvent.press(await screen.findByRole('button', { name: label }));
      expect(navigation.navigate).toHaveBeenLastCalledWith(route);
    }
  });

  it('closes the menu from the backdrop without navigating', async () => {
    const { navigation } = await renderScreen(MainScreen);
    await fireEvent.press(screen.getByRole('button', { name: 'Más opciones' }));
    let backdrop: any = await screen.findByRole('button', { name: 'Reportes' });
    while (backdrop.props.accessible !== false) backdrop = backdrop.parent;
    await fireEvent.press(backdrop);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Reportes' })).toBeNull());

    await fireEvent.press(screen.getByRole('button', { name: 'Más opciones' }));
    let modal: any = await screen.findByRole('button', { name: 'Reportes' });
    while (!modal.props.onRequestClose) modal = modal.parent;
    await act(async () => { modal.props.onRequestClose(); });
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Reportes' })).toBeNull());
    expect(navigation.navigate).not.toHaveBeenCalled();
  });

  it('navigates from the header buttons', async () => {
    const { navigation } = await renderScreen(MainScreen);
    await fireEvent.press(screen.getByRole('button', { name: 'Asignar ingreso' }));
    expect(navigation.navigate).toHaveBeenLastCalledWith('AssignIncome');
    await fireEvent.press(screen.getByRole('button', { name: 'Buscar' }));
    expect(navigation.navigate).toHaveBeenLastCalledWith('Search');
  });

  it('moves an envelope up and down with the accessibility actions', async () => {
    await seedStorage({
      envelopes: [
        makeEnvelope({ id: 'a', name: 'Alfa' }),
        makeEnvelope({ id: 'b', name: 'Beta' }),
        makeEnvelope({ id: 'c', name: 'Gamma' }),
        makeEnvelope({ id: 's', name: 'Ahorro', type: 'ahorro' }),
      ],
    });
    await renderScreen(MainScreen);

    const actionsOf = (name: string) => (screen.getByRole('button', { name: new RegExp(`^${name}`) }).props.accessibilityActions ?? []).map((a: any) => a.label);
    expect(actionsOf('Alfa')).toEqual(['Bajar Alfa']);
    expect(actionsOf('Beta')).toEqual(['Subir Beta', 'Bajar Beta']);
    expect(actionsOf('Gamma')).toEqual(['Subir Gamma']);

    await fireEvent(screen.getByRole('button', { name: /^Gamma/ }), 'accessibilityAction', { nativeEvent: { actionName: 'moveUp' } });
    await waitFor(async () => expect((await storedEnvelopes())!.map(e => e.id)).toEqual(['a', 'c', 'b', 's']));

    await fireEvent(screen.getByRole('button', { name: /^Alfa/ }), 'accessibilityAction', { nativeEvent: { actionName: 'moveDown' } });
    await waitFor(async () => expect((await storedEnvelopes())!.map(e => e.id)).toEqual(['c', 'a', 'b', 's']));
  });

  it('keeps the order when a row is long pressed and dropped in place', async () => {
    await seedStorage({ envelopes: [makeEnvelope({ id: 'a', name: 'Alfa' }), makeEnvelope({ id: 'b', name: 'Beta' })] });
    await renderScreen(MainScreen);
    await fireEvent(screen.getByRole('button', { name: /^Beta/ }), 'longPress');
    await waitFor(async () => expect((await storedEnvelopes())!.map(e => e.id)).toEqual(['a', 'b']));
  });

  describe('first steps card', () => {
    beforeEach(openFirstSteps);

    it('shows the checklist and routes every step', async () => {
      const { navigation } = await renderScreen(MainScreen);
      const cards = await screen.findAllByText('Primeros pasos · 0 de 5');
      expect(cards.length).toBeGreaterThan(0);

      const pressStep = async (title: string) => fireEvent.press(screen.getAllByRole('button', { name: new RegExp(title) })[0]);
      await pressStep('Crea tu primer sobre');
      expect(navigation.navigate).toHaveBeenLastCalledWith('CreateEnvelope', { envelopeType: 'gasto' });
      await pressStep('Asigna un ingreso');
      expect(navigation.navigate).toHaveBeenLastCalledWith('AssignIncome');
      // Without envelopes, the first expense needs an envelope first.
      await pressStep('Registra tu primer gasto');
      expect(navigation.navigate).toHaveBeenLastCalledWith('CreateEnvelope', { envelopeType: 'gasto' });
      await pressStep('Prueba una transferencia');
      expect(navigation.navigate).toHaveBeenLastCalledWith('CreateTransfer');
      await pressStep('Activa un respaldo');
      expect(navigation.navigate).toHaveBeenLastCalledWith('BackupSettings');
    });

    it('records the first expense in the first envelope and ticks done steps', async () => {
      await seedStorage({
        envelopes: [makeEnvelope({ id: 'food' })],
        transactions: [makeTransaction({ id: 'i1', envelopeId: 'food', type: 'income', amount: 10 })],
      });
      await openFirstSteps();
      const { navigation } = await renderScreen(MainScreen);
      expect((await screen.findAllByText('Primeros pasos · 2 de 5')).length).toBeGreaterThan(0);
      await fireEvent.press(screen.getAllByRole('button', { name: /Registra tu primer gasto/ })[0]);
      expect(navigation.navigate).toHaveBeenLastCalledWith('CreateTransaction', { envelopeId: 'food' });
    });

    it('hides the checklist and stores the choice', async () => {
      await renderScreen(MainScreen);
      await fireEvent.press((await screen.findAllByRole('button', { name: 'Ocultar' }))[0]);
      expect((await screen.findAllByText('Ver')).length).toBeGreaterThan(0);
      await waitFor(async () => expect(await readStored(KEYS.firstStepsState)).toBe('collapsed'));
    });

    it('refreshes the backup step when the screen regains focus', async () => {
      const { navigation } = await renderScreen(MainScreen);
      await screen.findAllByText('Primeros pasos · 0 de 5');
      await AsyncStorage.setItem('@trace_auto_backup_enabled', JSON.stringify(true));
      const calls = navigation.addListener.mock.calls as unknown as [string, () => void][];
      const onFocus = calls.find(([event]) => event === 'focus')![1];
      await act(async () => { onFocus(); });
      expect((await screen.findAllByText('Primeros pasos · 1 de 5')).length).toBeGreaterThan(0);
    });
  });
});
