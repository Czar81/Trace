const mockSchedule = jest.fn();
const mockCancel = jest.fn();
const mockRequestPermissions = jest.fn();
jest.mock('expo-notifications', () => ({
  scheduleNotificationAsync: (...a: any[]) => mockSchedule(...a),
  cancelScheduledNotificationAsync: (...a: any[]) => mockCancel(...a),
  requestPermissionsAsync: (...a: any[]) => mockRequestPermissions(...a),
}));
let mockEnvironment = 'bare';
jest.mock('expo-constants', () => ({
  __esModule: true,
  get default() {
    return { executionEnvironment: mockEnvironment, expoConfig: {} };
  },
  ExecutionEnvironment: { Bare: 'bare', Standalone: 'standalone', StoreClient: 'storeClient' },
}));

import {
  cancelDebtReminder, cancelTemplateReminder, checkMinimumPayments, isExpoGo,
  requestNotificationPermissions, scheduleBillReminders, scheduleDebtReminders,
} from './notifications';
import { Envelope, RecurringTransactionTemplate, Transaction } from '../../types';

// Only Date is faked: promises and timers run as usual.
const NOW = new Date(2026, 0, 10, 9, 0, 0);
const ONLY_DATE = ['nextTick', 'setImmediate', 'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'queueMicrotask', 'hrtime', 'performance'] as const;

const template = (overrides: Partial<RecurringTransactionTemplate> = {}): RecurringTransactionTemplate => ({
  id: 'r1', envelopeId: 'e1', type: 'expense', amount: 15000, description: 'Internet', frequency: 'monthly',
  dayOfMonth: 20, isActive: true, lastGeneratedPeriod: null, reminderNotificationId: null, lastReminderScheduledPeriod: null,
  ...overrides,
});

const envelope = (overrides: Partial<Envelope> = {}): Envelope => ({
  id: 'e1', name: 'Comida', type: 'gasto', currency: 'CRC', limit: 0, isUnlimited: false, icon: 'x', color: '#000', ...overrides,
});

const debt = (overrides: Partial<Envelope> = {}) =>
  envelope({ id: 'd1', name: 'Tarjeta', type: 'deuda', limit: 100000, interestFrequency: 'mensual', dueDay: 20, ...overrides });

const payment = (amount: number, date: Date, overrides: Partial<Transaction> = {}): Transaction => ({
  id: `p${amount}`, envelopeId: 'd1', type: 'income', amount, description: 'Pago', date: date.toISOString(), isArchived: false, ...overrides,
});

let errorSpy: jest.SpyInstance;

beforeEach(() => {
  jest.useFakeTimers({ now: NOW, doNotFake: [...ONLY_DATE] });
  jest.clearAllMocks();
  mockSchedule.mockResolvedValue('notif-1');
  errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  jest.useRealTimers();
  errorSpy.mockRestore();
});

describe('environment', () => {
  it('is not Expo Go under the bare test runtime', () => {
    expect(isExpoGo).toBe(false);
  });
});

describe('requestNotificationPermissions', () => {
  it('asks the OS for permission', async () => {
    await requestNotificationPermissions();
    expect(mockRequestPermissions).toHaveBeenCalled();
  });

  it('logs instead of throwing when the request fails', async () => {
    mockRequestPermissions.mockRejectedValueOnce(new Error('denied'));
    await expect(requestNotificationPermissions()).resolves.toBeUndefined();
    expect(errorSpy).toHaveBeenCalledWith('Error requesting notification permissions', expect.any(Error));
  });
});

describe('cancelTemplateReminder', () => {
  it('returns a template without a reminder untouched', async () => {
    const t = template();
    expect(await cancelTemplateReminder(t)).toBe(t);
    expect(mockCancel).not.toHaveBeenCalled();
  });

  it('cancels the scheduled reminder and clears its bookkeeping', async () => {
    const result = await cancelTemplateReminder(template({ reminderNotificationId: 'n1', lastReminderScheduledPeriod: '2026-01' }));
    expect(mockCancel).toHaveBeenCalledWith('n1');
    expect(result).toMatchObject({ reminderNotificationId: null, lastReminderScheduledPeriod: null });
  });

  it('clears a stale period without an id, and still clears when cancelling fails', async () => {
    expect(await cancelTemplateReminder(template({ lastReminderScheduledPeriod: '2026-01' }))).toMatchObject({ lastReminderScheduledPeriod: null });
    expect(mockCancel).not.toHaveBeenCalled();

    mockCancel.mockRejectedValueOnce(new Error('gone'));
    expect(await cancelTemplateReminder(template({ reminderNotificationId: 'n1' }))).toMatchObject({ reminderNotificationId: null });
    expect(errorSpy).toHaveBeenCalledWith('Error cancelling bill reminder notification', expect.any(Error));
  });
});

describe('scheduleBillReminders', () => {
  it('does nothing while reminders are off', async () => {
    const templates = [template()];
    expect(await scheduleBillReminders(templates, [envelope()], false, 2)).toBe(templates);
    expect(mockSchedule).not.toHaveBeenCalled();
  });

  it('schedules a reminder lead days before the due date', async () => {
    const [result] = await scheduleBillReminders([template()], [envelope()], true, 2);
    expect(result).toMatchObject({ reminderNotificationId: 'notif-1', lastReminderScheduledPeriod: '2026-01' });
    const request = mockSchedule.mock.calls[0][0];
    expect(request.content).toEqual({ title: 'Factura próxima', body: '"Internet" (₡15,000.00) se generará en 2 días.' });
    expect(request.trigger).toEqual({ type: 'date', date: new Date(2026, 0, 18) });
  });

  it('uses the plain amount when the envelope is gone', async () => {
    await scheduleBillReminders([template({ envelopeId: 'missing' })], [], true, 2);
    expect(mockSchedule.mock.calls[0][0].content.body).toBe('"Internet" (15000) se generará en 2 días.');
  });

  it('skips inactive, already scheduled and past-due templates', async () => {
    const templates = [
      template({ id: 'inactive', isActive: false }),
      template({ id: 'done', lastReminderScheduledPeriod: '2026-01' }),
      template({ id: 'past', dayOfMonth: 11 }),
    ];
    const result = await scheduleBillReminders(templates, [envelope()], true, 2);
    expect(result).toEqual(templates);
    expect(mockSchedule).not.toHaveBeenCalled();
  });

  it('keeps the template unchanged when nothing was scheduled or scheduling failed', async () => {
    mockSchedule.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error('quota'));
    const templates = [template({ id: 'a' }), template({ id: 'b' })];
    const result = await scheduleBillReminders(templates, [envelope()], true, 2);
    expect(result).toEqual(templates);
    expect(errorSpy).toHaveBeenCalledWith('Error scheduling bill reminder notification', expect.any(Error));
  });
});

describe('checkMinimumPayments', () => {
  const today = NOW;

  it('does nothing while reminders are off', async () => {
    const list = [debt({ minimumPayment: 5000, dueDay: 5 })];
    expect(await checkMinimumPayments(list, [], false, today)).toBe(list);
  });

  it('alerts once per cycle when the payments fall short of the minimum', async () => {
    // Cycle on Jan 5 has been reached; the window runs from Dec 5.
    const list = [debt({ minimumPayment: 5000, dueDay: 5 })];
    const transactions = [
      payment(2000, new Date(2025, 11, 20)),
      payment(9000, new Date(2025, 11, 1)), // before the window
      payment(9000, new Date(2026, 0, 6)), // after the cycle date
      payment(9000, new Date(2025, 11, 21), { isArchived: true }),
      payment(9000, new Date(2025, 11, 21), { type: 'expense' }),
      payment(9000, new Date(2025, 11, 21), { envelopeId: 'other' }),
    ];
    const [result] = await checkMinimumPayments(list, transactions, true, today);
    expect(mockSchedule).toHaveBeenCalledWith({
      content: { title: 'Pago mínimo no cubierto', body: 'El pago mínimo de "Tarjeta" no se cubrió este período.' },
      trigger: null,
    });
    expect(result.lastMinPaymentCheckPeriod).toBe('2026-01');

    mockSchedule.mockClear();
    await checkMinimumPayments([result], transactions, true, today);
    expect(mockSchedule).not.toHaveBeenCalled();
  });

  it('marks the cycle checked without alerting when the minimum was paid', async () => {
    const [result] = await checkMinimumPayments([debt({ minimumPayment: 5000, dueDay: 5 })], [payment(5000, new Date(2025, 11, 20))], true, today);
    expect(mockSchedule).not.toHaveBeenCalled();
    expect(result.lastMinPaymentCheckPeriod).toBe('2026-01');
  });

  it('skips envelopes without a minimum, non-debts and cycles not yet reached', async () => {
    const list = [
      envelope(),
      debt({ id: 'nomin', dueDay: 5 }),
      debt({ id: 'zero', minimumPayment: 0, dueDay: 5 }),
      debt({ id: 'unlimited', isUnlimited: true, minimumPayment: 5000, dueDay: 5 }),
      debt({ id: 'later', minimumPayment: 5000, dueDay: 25 }),
    ];
    expect(await checkMinimumPayments(list, [], true, today)).toEqual(list);
    expect(mockSchedule).not.toHaveBeenCalled();
  });

  it('still records the check when the alert cannot be sent', async () => {
    mockSchedule.mockRejectedValueOnce(new Error('quota'));
    const [result] = await checkMinimumPayments([debt({ minimumPayment: 5000, dueDay: 5 })], [], true, today);
    expect(result.lastMinPaymentCheckPeriod).toBe('2026-01');
    expect(errorSpy).toHaveBeenCalledWith('Error scheduling minimum payment notification', expect.any(Error));
  });
});

describe('cancelDebtReminder', () => {
  it('returns an envelope without a reminder untouched', async () => {
    const d = debt();
    expect(await cancelDebtReminder(d)).toBe(d);
  });

  it('cancels and clears the due-date reminder, even when cancelling fails', async () => {
    expect(await cancelDebtReminder(debt({ dueReminderNotificationId: 'n1', lastDueReminderScheduledPeriod: '2026-01' })))
      .toMatchObject({ dueReminderNotificationId: null, lastDueReminderScheduledPeriod: null });
    expect(mockCancel).toHaveBeenCalledWith('n1');

    mockCancel.mockRejectedValueOnce(new Error('gone'));
    expect(await cancelDebtReminder(debt({ dueReminderNotificationId: 'n2' }))).toMatchObject({ dueReminderNotificationId: null });
    expect(errorSpy).toHaveBeenCalledWith('Error cancelling debt due-date reminder notification', expect.any(Error));

    expect(await cancelDebtReminder(debt({ lastDueReminderScheduledPeriod: '2026-01' }))).toMatchObject({ lastDueReminderScheduledPeriod: null });
  });
});

describe('scheduleDebtReminders', () => {
  it('does nothing while reminders are off', async () => {
    const list = [debt()];
    expect(await scheduleDebtReminders(list, [], false, 2)).toBe(list);
  });

  it('reminds of the minimum payment before the due date', async () => {
    const [result] = await scheduleDebtReminders([debt({ minimumPayment: 20000 })], [], true, 3);
    expect(result).toMatchObject({ dueReminderNotificationId: 'notif-1', lastDueReminderScheduledPeriod: '2026-01' });
    expect(mockSchedule.mock.calls[0][0]).toEqual({
      content: { title: 'Vencimiento de deuda próximo', body: '"Tarjeta" vence en 3 días (₡20,000.00).' },
      trigger: { type: 'date', date: new Date(2026, 0, 17) },
    });
  });

  it('reminds of what is still owed when there is no minimum', async () => {
    await scheduleDebtReminders([debt({ limit: 100000 })], [payment(30000, new Date(2026, 0, 2))], true, 2);
    expect(mockSchedule.mock.calls[0][0].content.body).toBe('"Tarjeta" vence en 2 días (₡70,000.00).');
  });

  it('skips non-debts, scheduled cycles and reminder dates already past', async () => {
    const list = [
      envelope(),
      debt({ id: 'done', lastDueReminderScheduledPeriod: '2026-01' }),
      debt({ id: 'soon', dueDay: 11 }),
    ];
    expect(await scheduleDebtReminders(list, [], true, 2)).toEqual(list);
    expect(mockSchedule).not.toHaveBeenCalled();
  });

  it('keeps the envelope unchanged when nothing was scheduled or scheduling failed', async () => {
    mockSchedule.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error('quota'));
    const list = [debt({ id: 'a' }), debt({ id: 'b' })];
    expect(await scheduleDebtReminders(list, [], true, 2)).toEqual(list);
    expect(errorSpy).toHaveBeenCalledWith('Error scheduling debt due-date reminder notification', expect.any(Error));
  });
});

describe('in Expo Go', () => {
  it('turns every helper into a no-op', async () => {
    mockEnvironment = 'storeClient';
    try {
      let mod!: typeof import('./notifications');
      jest.isolateModules(() => {
        mod = require('./notifications');
      });
      expect(mod.isExpoGo).toBe(true);
      await mod.requestNotificationPermissions();
      const t = template({ reminderNotificationId: 'n1' });
      expect(await mod.cancelTemplateReminder(t)).toMatchObject({ reminderNotificationId: null });
      expect(await mod.scheduleBillReminders([template()], [], true, 2)).toEqual([template()]);
      expect(await mod.checkMinimumPayments([debt({ minimumPayment: 1, dueDay: 5 })], [], true, NOW)).toHaveLength(1);
      expect(await mod.cancelDebtReminder(debt({ dueReminderNotificationId: 'n1' }))).toMatchObject({ dueReminderNotificationId: null });
      expect(await mod.scheduleDebtReminders([debt()], [], true, 2)).toEqual([debt()]);
      expect(mockSchedule).not.toHaveBeenCalled();
      expect(mockCancel).not.toHaveBeenCalled();
      expect(mockRequestPermissions).not.toHaveBeenCalled();
    } finally {
      mockEnvironment = 'bare';
    }
  });
});
