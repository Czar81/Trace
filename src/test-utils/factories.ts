import { Envelope, RecurringTransactionTemplate, Transaction } from '../types';

/** Builders for the app's data types. Pass only the fields a test cares about. */
export const makeEnvelope = (overrides: Partial<Envelope> = {}): Envelope => ({
  id: 'e1',
  name: 'Comida',
  type: 'gasto',
  currency: 'CRC',
  limit: 100000,
  isUnlimited: false,
  icon: 'shopping-cart',
  color: '#4F7CFF',
  ...overrides,
});

export const makeTransaction = (overrides: Partial<Transaction> = {}): Transaction => ({
  id: 't1',
  envelopeId: 'e1',
  type: 'expense',
  amount: 1000,
  description: 'Compra',
  date: new Date().toISOString(),
  isArchived: false,
  ...overrides,
});

export const makeTemplate = (overrides: Partial<RecurringTransactionTemplate> = {}): RecurringTransactionTemplate => ({
  id: 'r1',
  envelopeId: 'e1',
  type: 'expense',
  amount: 15000,
  description: 'Internet',
  frequency: 'monthly',
  dayOfMonth: 28,
  isActive: true,
  activeSince: new Date().toISOString(),
  lastGeneratedPeriod: null,
  reminderNotificationId: null,
  lastReminderScheduledPeriod: null,
  ...overrides,
});
