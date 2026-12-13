jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

const mockSchedule = jest.fn();
const mockCancel = jest.fn();
jest.mock('expo-notifications', () => ({
  scheduleNotificationAsync: (...a: any[]) => mockSchedule(...a),
  cancelScheduledNotificationAsync: (...a: any[]) => mockCancel(...a),
  requestPermissionsAsync: jest.fn(),
}));

const mockGetInfo = jest.fn();
const mockDelete = jest.fn();
jest.mock('expo-file-system/legacy', () => ({
  documentDirectory: 'file:///docs/',
  getInfoAsync: (...a: any[]) => mockGetInfo(...a),
  deleteAsync: (...a: any[]) => mockDelete(...a),
  makeDirectoryAsync: jest.fn(),
  copyAsync: jest.fn(),
  readDirectoryAsync: jest.fn().mockResolvedValue([]),
  writeAsStringAsync: jest.fn(),
  EncodingType: { UTF8: 'utf8' },
}));

import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { renderHook, act, waitFor } from '@testing-library/react-native';
import { AppProvider, useAppData } from '../ExpenseContext';
import { DEFAULT_SETTINGS } from '../../services/storage/storage';
import { Envelope, RecurringTransactionTemplate, Transaction } from '../../types';

const wrapper = ({ children }: { children: React.ReactNode }) => React.createElement(AppProvider, null, children);

const envelope = (overrides: Partial<Envelope> = {}): Envelope => ({
  id: 'e1', name: 'Casa', type: 'gasto', currency: 'CRC', limit: 1000, isUnlimited: false, icon: 'home', color: '#fff',
  ...overrides,
});

const inDays = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d;
};

// A weekly template due ten days from now never comes due while a test runs.
const template = (overrides: Partial<RecurringTransactionTemplate> = {}): RecurringTransactionTemplate => ({
  id: 'r1', envelopeId: 'e1', type: 'expense', amount: 50, description: 'Internet', frequency: 'weekly', dayOfMonth: 1,
  dayOfWeek: inDays(10).getDay(), isActive: true, activeSince: new Date(2999, 0, 1).toISOString(),
  lastGeneratedPeriod: null, reminderNotificationId: null, lastReminderScheduledPeriod: null,
  ...overrides,
});

const tx = (overrides: Partial<Transaction> = {}): Transaction => ({
  id: 't1', envelopeId: 'e1', type: 'expense', amount: 10, description: 'x', date: new Date().toISOString(), isArchived: false,
  ...overrides,
});

const stored = async (key: string) => JSON.parse((await AsyncStorage.getItem(key)) ?? 'null');

async function setup(seed: { envelopes?: Envelope[]; transactions?: Transaction[]; templates?: RecurringTransactionTemplate[]; reminders?: boolean } = {}) {
  await AsyncStorage.setItem('@trace_envelopes', JSON.stringify(seed.envelopes ?? [envelope()]));
  if (seed.transactions) await AsyncStorage.setItem('@trace_transactions', JSON.stringify(seed.transactions));
  if (seed.templates) await AsyncStorage.setItem('@trace_recurring_templates', JSON.stringify(seed.templates));
  await AsyncStorage.setItem('@trace_settings', JSON.stringify({ ...DEFAULT_SETTINGS, billRemindersEnabled: !!seed.reminders, billReminderLeadDays: 1 }));
  const { result } = await renderHook(() => useAppData(), { wrapper });
  await waitFor(() => expect(result.current.isLoaded).toBe(true));
  mockSchedule.mockClear();
  mockCancel.mockClear();
  return result;
}

beforeEach(async () => {
  await AsyncStorage.clear();
  mockSchedule.mockReset();
  mockCancel.mockReset();
  mockGetInfo.mockReset().mockResolvedValue({ exists: true });
  mockDelete.mockReset();
});

describe('recurring template actions', () => {
  it('adds a template first, with a rounded amount, and schedules its reminder', async () => {
    mockSchedule.mockResolvedValue('n-1');
    const result = await setup({ templates: [template({ id: 'old' })], reminders: true });
    const { id, lastGeneratedPeriod, reminderNotificationId, lastReminderScheduledPeriod, activeSince, ...fields } = template({ amount: 12.345 });

    await act(async () => { await result.current.addRecurringTemplate(fields); });

    const [added, old] = result.current.recurringTemplates;
    expect(old.id).toBe('old');
    expect(added).toMatchObject({ amount: 12.35, description: 'Internet', lastGeneratedPeriod: null, reminderNotificationId: 'n-1' });
    expect(added.id).not.toBe('old');
    expect(new Date(added.activeSince!).getTime()).toBeLessThanOrEqual(Date.now());
    // The existing template got its reminder on load; only the new one is scheduled now.
    expect(mockSchedule).toHaveBeenCalledTimes(1);
    expect((await stored('@trace_recurring_templates'))[0].reminderNotificationId).toBe('n-1');
  });

  it('adds a template without scheduling while reminders are off', async () => {
    const result = await setup();
    const { id, lastGeneratedPeriod, reminderNotificationId, lastReminderScheduledPeriod, ...fields } = template();
    await act(async () => { await result.current.addRecurringTemplate(fields); });
    expect(result.current.recurringTemplates).toHaveLength(1);
    expect(result.current.recurringTemplates[0].reminderNotificationId).toBeNull();
    expect(mockSchedule).not.toHaveBeenCalled();
  });

  it('ignores an update for an unknown template', async () => {
    const result = await setup({ templates: [template()] });
    await act(async () => { await result.current.updateRecurringTemplate('missing', { amount: 1 }); });
    expect(result.current.recurringTemplates).toEqual([template()]);
  });

  it('keeps the pending reminder when an unrelated field changes', async () => {
    const result = await setup({ templates: [template({ reminderNotificationId: 'n-1', lastReminderScheduledPeriod: 'x' })] });
    await act(async () => { await result.current.updateRecurringTemplate('r1', { paymentMethodId: 'p1' }); });
    expect(mockCancel).not.toHaveBeenCalled();
    expect(result.current.recurringTemplates[0]).toMatchObject({ paymentMethodId: 'p1', reminderNotificationId: 'n-1' });
  });

  it('restarts the schedule when a paused template is reactivated or its frequency changes', async () => {
    const result = await setup({
      templates: [
        template({ id: 'paused', isActive: false, lastGeneratedPeriod: '2026-W01' }),
        template({ id: 'monthly', frequency: 'monthly', dayOfMonth: inDays(10).getDate(), lastGeneratedPeriod: '2026-01', reminderNotificationId: 'n-2' }),
      ],
    });

    await act(async () => { await result.current.updateRecurringTemplate('paused', { isActive: true }); });
    const reactivated = result.current.recurringTemplates.find(t => t.id === 'paused')!;
    expect(reactivated.lastGeneratedPeriod).toBeNull();
    expect(new Date(reactivated.activeSince!).getFullYear()).toBe(new Date().getFullYear());

    await act(async () => { await result.current.updateRecurringTemplate('monthly', { frequency: 'weekly', amount: 9.999 }); });
    const switched = result.current.recurringTemplates.find(t => t.id === 'monthly')!;
    expect(switched).toMatchObject({ frequency: 'weekly', amount: 10, lastGeneratedPeriod: null, reminderNotificationId: null });
    expect(mockCancel).toHaveBeenCalledWith('n-2');
  });

  it('deletes a template and cancels its reminder', async () => {
    const result = await setup({ templates: [template({ reminderNotificationId: 'n-1' }), template({ id: 'r2' })] });
    await act(async () => { await result.current.deleteRecurringTemplate('r1'); });
    expect(mockCancel).toHaveBeenCalledWith('n-1');
    expect(result.current.recurringTemplates.map(t => t.id)).toEqual(['r2']);
    expect((await stored('@trace_recurring_templates')).map((t: any) => t.id)).toEqual(['r2']);

    await act(async () => { await result.current.deleteRecurringTemplate('missing'); });
    expect(result.current.recurringTemplates.map(t => t.id)).toEqual(['r2']);
  });
});

describe('transaction actions', () => {
  it('adds a transaction dated now when no date is given', async () => {
    const result = await setup();
    const before = Date.now();
    await act(async () => {
      await result.current.addTransaction({ envelopeId: 'e1', type: 'expense', amount: 3.333, description: 'Café', date: '' });
    });
    const [added] = result.current.transactions;
    expect(added).toMatchObject({ amount: 3.33, isArchived: false, description: 'Café' });
    expect(new Date(added.date).getTime()).toBeGreaterThanOrEqual(before - 1000);
  });

  it('does nothing when adding an empty batch', async () => {
    const result = await setup({ transactions: [tx()] });
    const before = result.current.transactions;
    await act(async () => { await result.current.addTransactions([]); });
    expect(result.current.transactions).toBe(before);
    expect(before.map(t => t.id)).toEqual(['t1']);
  });

  it('removes receipt photos that no transaction uses any more', async () => {
    const a = 'file:///docs/receipts/a.jpg';
    const b = 'file:///docs/receipts/b.jpg';
    const result = await setup({
      transactions: [tx({ id: 't1', receiptUris: [a, b] }), tx({ id: 't2', receiptUris: [b] })],
    });

    // b is still used by t2, so only a goes.
    await act(async () => { await result.current.updateTransaction('t1', { receiptUris: [], amount: 5.555 }); });
    expect(result.current.transactions.find(t => t.id === 't1')).toMatchObject({ receiptUris: [], amount: 5.56 });
    expect(mockDelete).toHaveBeenCalledTimes(1);
    expect(mockDelete).toHaveBeenCalledWith(a, { idempotent: true });

    await act(async () => { await result.current.deleteTransaction('t2'); });
    expect(mockDelete).toHaveBeenLastCalledWith(b, { idempotent: true });
    expect(result.current.transactions.map(t => t.id)).toEqual(['t1']);
  });

  it('leaves receipts alone when the update does not touch them', async () => {
    const result = await setup({ transactions: [tx({ receiptUris: ['file:///docs/receipts/a.jpg'] })] });
    await act(async () => { await result.current.updateTransaction('t1', { description: 'Pan' }); });
    expect(mockDelete).not.toHaveBeenCalled();
    expect(result.current.transactions[0].description).toBe('Pan');
  });

  it('resets one envelope, moving only its transactions to the history', async () => {
    const result = await setup({
      envelopes: [envelope(), envelope({ id: 'e2' })],
      transactions: [tx({ id: 'a' }), tx({ id: 'b', envelopeId: 'e2' })],
    });
    await act(async () => { await result.current.resetEnvelope('e1'); });
    const byId = Object.fromEntries(result.current.transactions.map(t => [t.id, t]));
    expect(byId.a.isArchived).toBe(true);
    expect(byId.a.archivedAt).toBeDefined();
    expect(byId.b.isArchived).toBe(false);
  });
});

describe('transfers', () => {
  const envelopes = [envelope({ id: 'a' }), envelope({ id: 'b', type: 'ahorro' }), envelope({ id: 'usd', currency: 'USD' })];

  it('creates a valid transfer', async () => {
    const result = await setup({ envelopes });
    let response: any;
    await act(async () => {
      response = await result.current.addTransfer({ envelopeId: 'a', toEnvelopeId: 'b', amount: 100, description: 'Ahorro' });
    });
    expect(response).toEqual({ success: true });
    expect(result.current.transactions[0]).toMatchObject({ type: 'transfer', envelopeId: 'a', toEnvelopeId: 'b', amount: 100 });
  });

  it.each([
    ['a', 'a', 'El sobre de origen y destino deben ser diferentes.'],
    ['a', 'usd', 'Los sobres deben tener la misma moneda.'],
    ['a', 'gone', 'Sobre no encontrado.'],
  ])('rejects a transfer from %s to %s', async (from, to, error) => {
    const result = await setup({ envelopes });
    let response: any;
    await act(async () => {
      response = await result.current.addTransfer({ envelopeId: from, toEnvelopeId: to, amount: 1, description: 'x' });
    });
    expect(response).toEqual({ success: false, error });
    expect(result.current.transactions).toEqual([]);
  });

  it('rejects updates to a missing transfer or into an invalid destination', async () => {
    const result = await setup({ envelopes, transactions: [tx({ id: 't1', envelopeId: 'a', toEnvelopeId: 'b', type: 'transfer' })] });
    let response: any;
    await act(async () => { response = await result.current.updateTransfer('nope', { amount: 1 }); });
    expect(response).toEqual({ success: false, error: 'Transferencia no encontrada.' });

    await act(async () => { response = await result.current.updateTransfer('t1', { toEnvelopeId: 'usd' }); });
    expect(response).toEqual({ success: false, error: 'Los sobres deben tener la misma moneda.' });
    expect(result.current.transactions[0].toEnvelopeId).toBe('b');

    await act(async () => { response = await result.current.updateTransfer('t1', { amount: 70 }); });
    expect(response).toEqual({ success: true });
    expect(result.current.transactions[0]).toMatchObject({ amount: 70, toEnvelopeId: 'b' });
  });

  it('rejects editing a transfer without destination whose source is gone', async () => {
    const result = await setup({ envelopes, transactions: [tx({ id: 't1', envelopeId: 'deleted', type: 'transfer' })] });
    let response: any;
    await act(async () => { response = await result.current.updateTransfer('t1', { amount: 5 }); });
    expect(response).toEqual({ success: false, error: 'Sobre no encontrado.' });
  });
});
