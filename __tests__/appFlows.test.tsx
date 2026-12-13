/**
 * The e2e flows in e2e/*.spec.ts, walked through the whole app with its real navigation under Jest.
 * Playwright runs them against the web build; this suite catches a broken flow or a renamed label
 * on every `npm test`, without a browser.
 */
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { FlatList } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import App from '../App';
import { KEYS, makeEnvelope, makeTransaction, readStored, seedStorage } from '../src/test-utils/renderScreen';
import { AppSettings, RecurringTransactionTemplate, Transaction, TransactionCategory } from '../src/types';

const food = makeEnvelope({ id: 'e1', name: 'Comida', limit: 100000 });
const trip = makeEnvelope({ id: 's1', name: 'Viaje', type: 'ahorro', limit: 500000 });
const home = makeEnvelope({ id: 'h1', name: 'Casa', limit: 300000 });

const press = (role: 'button' | 'radio', name: string | RegExp) => fireEvent.press(screen.getByRole(role, { name }));
const openMenuItem = async (label: string) => {
  await press('button', 'Más opciones');
  await press('button', label);
};
const transactions = async () => (await readStored<Transaction[]>(KEYS.transactions)) ?? [];

async function startApp() {
  await render(<App />);
  await screen.findByRole('button', { name: 'Más opciones' });
}

/** Opens an envelope from the main screen and waits for its detail screen. */
async function openEnvelope(name: string) {
  await fireEvent.press(screen.getByRole('button', { name: new RegExp(`^${name}`) }));
  await screen.findByRole('button', { name: '+ Nueva transacción' });
}

describe('app flows', () => {
  const consoleError = console.error;
  beforeEach(() => {
    // The main screen's tab pager never gets a layout under Jest.
    jest.spyOn(FlatList.prototype, 'scrollToIndex').mockImplementation(() => {});
    // Swipeable rows build their gesture from Reanimated's mock, which gesture-handler flags as mixed worklets.
    jest.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      if (typeof args[0] === 'string' && args[0].includes('callbacks in the gesture are worklets')) return;
      consoleError(...args);
    });
  });
  afterEach(() => jest.restoreAllMocks());

  it('records an income in an envelope', async () => {
    await seedStorage({ envelopes: [food] });
    await startApp();
    await openEnvelope('Comida');
    await press('button', '+ Nueva transacción');

    await press('radio', 'Ingreso');
    await fireEvent.changeText(screen.getByLabelText('Monto (CRC)'), '20000');
    await fireEvent.changeText(screen.getByLabelText('Descripción'), 'Reembolso');
    await press('button', 'Guardar');

    expect(await screen.findByText('Reembolso')).toBeTruthy();
    expect(await transactions()).toEqual([expect.objectContaining({ envelopeId: 'e1', type: 'income', amount: 20000, description: 'Reembolso' })]);
  });

  it('edits the description of an expense', async () => {
    await seedStorage({ envelopes: [food], transactions: [makeTransaction({ id: 't1', envelopeId: 'e1', amount: 5000, description: 'Panadería' })] });
    await startApp();
    await openEnvelope('Comida');
    await fireEvent.press(screen.getByText('Panadería'));

    await fireEvent.changeText(await screen.findByLabelText('Descripción'), 'Panadería del barrio');
    await press('button', 'Guardar');

    expect(await screen.findByText('Panadería del barrio')).toBeTruthy();
    expect(await transactions()).toEqual([expect.objectContaining({ id: 't1', amount: 5000, description: 'Panadería del barrio' })]);
  });

  it('does not save an expense without an amount', async () => {
    await seedStorage({ envelopes: [food] });
    await startApp();
    await openEnvelope('Comida');
    await press('button', '+ Nueva transacción');
    await fireEvent.changeText(screen.getByLabelText('Descripción'), 'Sin monto');
    await press('button', 'Guardar');

    expect(screen.getByLabelText('Monto (CRC)')).toBeTruthy();
    expect(await transactions()).toHaveLength(0);
  });

  it('moves money between envelopes with a transfer', async () => {
    await seedStorage({ envelopes: [food, trip] });
    await startApp();
    await openEnvelope('Comida');
    await press('button', 'Transferir');
    await press('button', 'Hacia: Sobre de destino');
    await press('button', 'Viaje (CRC)');
    await fireEvent.changeText(screen.getByLabelText('Monto (CRC)'), '10000');
    await fireEvent.changeText(screen.getByLabelText('Nota (opcional)'), 'Ahorro mensual');
    await press('button', 'Guardar');

    expect(await screen.findByText('Ahorro mensual')).toBeTruthy();
    expect(await transactions()).toEqual([
      expect.objectContaining({ type: 'transfer', envelopeId: 'e1', toEnvelopeId: 's1', amount: 10000, description: 'Ahorro mensual' }),
    ]);
  });

  describe('search', () => {
    const seedSearch = () =>
      seedStorage({
        envelopes: [food],
        transactions: [
          makeTransaction({ id: 't1', amount: 4500, description: 'Almuerzo oficina' }),
          makeTransaction({ id: 't2', amount: 12000, description: 'Supermercado' }),
          makeTransaction({ id: 't3', amount: 3000, description: 'Almuerzo feria', date: new Date(Date.now() - 3 * 86400000).toISOString() }),
        ],
      });
    const hint = 'Busca por descripción o usa los filtros para encontrar una transacción.';

    it('finds transactions by description', async () => {
      await seedSearch();
      await startApp();
      await press('button', 'Buscar');
      expect(await screen.findByText(hint)).toBeTruthy();

      await fireEvent.changeText(screen.getByLabelText('Buscar'), 'almuerzo');
      expect(screen.getByRole('button', { name: /^Almuerzo oficina, Gasto/ })).toBeTruthy();
      expect(screen.getByRole('button', { name: /^Almuerzo feria, Gasto/ })).toBeTruthy();
      expect(screen.queryByRole('button', { name: /^Supermercado, Gasto/ })).toBeNull();
    });

    it('shows the empty state and clears the search', async () => {
      await seedSearch();
      await startApp();
      await press('button', 'Buscar');
      await fireEvent.changeText(await screen.findByLabelText('Buscar'), 'zzz');
      expect(screen.getByText('No se encontraron transacciones.')).toBeTruthy();

      await press('button', 'Borrar búsqueda');
      expect(screen.getByLabelText('Buscar').props.value).toBe('');
      expect(screen.getByText(hint)).toBeTruthy();
    });

    it('opens a result to edit it', async () => {
      await seedSearch();
      await startApp();
      await press('button', 'Buscar');
      await fireEvent.changeText(await screen.findByLabelText('Buscar'), 'super');
      await press('button', /^Supermercado, Gasto/);
      expect(await screen.findByDisplayValue('Supermercado')).toBeTruthy();
    });
  });

  it('creates a monthly recurring expense and pauses it', async () => {
    await seedStorage({ envelopes: [home] });
    await startApp();
    await openMenuItem('Recurrentes');
    expect(await screen.findByText('No tienes transacciones recurrentes todavía.')).toBeTruthy();
    await press('button', 'Nueva plantilla');

    await fireEvent.changeText(await screen.findByLabelText('Monto (CRC)'), '25000');
    await fireEvent.press(screen.getByText('Selecciona un día'));
    await press('button', '15');
    expect(screen.getByText('Día 15 de cada mes')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Descripción'), 'Internet');
    await press('button', 'Guardar');

    // The list shows each template by its envelope, amount, cadence and status.
    expect(await screen.findByText('Activo')).toBeTruthy();
    expect(screen.getByText('₡25,000.00 · Día 15 de cada mes')).toBeTruthy();
    const templates = () => readStored<RecurringTransactionTemplate[]>(KEYS.recurring);
    expect(await templates()).toEqual([
      expect.objectContaining({ envelopeId: 'h1', amount: 25000, description: 'Internet', frequency: 'monthly', dayOfMonth: 15, isActive: true }),
    ]);

    await press('button', 'Pausar');
    expect(await screen.findByText('Pausado')).toBeTruthy();
    await waitFor(async () => expect((await templates())?.[0].isActive).toBe(false));
  });

  describe('settings', () => {
    it('switches the language to English and keeps it on the next launch', async () => {
      await seedStorage({});
      const first = await render(<App />);
      await screen.findByRole('button', { name: 'Más opciones' });
      await openMenuItem('Configuración');
      await press('radio', 'English');
      expect(await screen.findByRole('radio', { name: 'English', checked: true })).toBeTruthy();
      await waitFor(async () => expect(await readStored(KEYS.language)).toBe('en'));
      await first.unmount();

      await render(<App />);
      expect(await screen.findByRole('button', { name: '+ Create Envelope' })).toBeTruthy();
    });

    it('chooses a light theme', async () => {
      await seedStorage({});
      await startApp();
      await openMenuItem('Configuración');
      await press('button', /Apariencia/);
      await press('button', 'Papel Claro');
      await waitFor(async () => expect((await readStored<AppSettings>(KEYS.settings))?.themeId).toBe('paper'));
    });

    it('adds an expense category', async () => {
      await seedStorage({});
      await startApp();
      await openMenuItem('Configuración');
      await press('button', /Categorías/);
      await fireEvent.changeText(await screen.findByLabelText('Agregar categoría'), 'Mascotas');
      await fireEvent.press(screen.getAllByRole('button', { name: 'Agregar' })[0]);

      expect(await screen.findByText('Mascotas')).toBeTruthy();
      await waitFor(async () =>
        expect(((await readStored<TransactionCategory[]>(KEYS.categories)) ?? []).map(c => c.name)).toContain('Mascotas'),
      );
    });
  });

  afterAll(() => AsyncStorage.clear());
});
