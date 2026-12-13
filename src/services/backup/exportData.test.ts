jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
const mockWrite = jest.fn();
const mockReadDir = jest.fn();
const mockDelete = jest.fn();
jest.mock('expo-file-system/legacy', () => ({
  documentDirectory: 'file:///docs/',
  writeAsStringAsync: (...a: any[]) => mockWrite(...a),
  readDirectoryAsync: (...a: any[]) => mockReadDir(...a),
  deleteAsync: (...a: any[]) => mockDelete(...a),
  EncodingType: { UTF8: 'utf8' },
}));
const mockIsAvailable = jest.fn();
const mockShare = jest.fn();
jest.mock('expo-sharing', () => ({
  isAvailableAsync: () => mockIsAvailable(),
  shareAsync: (...a: any[]) => mockShare(...a),
}));

import { Platform } from 'react-native';
import { BackupData, buildFullBackupJson, exportBackupJson, exportTransactionsCsv } from './exportData';
import { DEFAULT_SETTINGS } from '../storage/storage';
import { Envelope, RecurringTransactionTemplate } from '../../types';

const data = (overrides: Partial<BackupData> = {}): BackupData => ({
  envelopes: [], transactions: [], paymentMethods: [], categories: [], incomeCategories: [], recurringTemplates: [], settings: DEFAULT_SETTINGS,
  ...overrides,
});

let errorSpy: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  mockReadDir.mockResolvedValue([]);
  mockIsAvailable.mockResolvedValue(true);
  errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => errorSpy.mockRestore());

/** Runs `fn` as the web build, with just enough of a browser to download a file. */
async function asWeb(fn: (clicks: { href: string; download: string }[]) => Promise<void>) {
  const original = Platform.OS;
  const clicks: { href: string; download: string }[] = [];
  const g = globalThis as any;
  const saved = { document: g.document, createObjectURL: URL.createObjectURL, revokeObjectURL: URL.revokeObjectURL };
  Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
  g.document = {
    createElement: () => {
      const link: any = { href: '', download: '', remove: jest.fn() };
      link.click = () => clicks.push({ href: link.href, download: link.download });
      return link;
    },
    body: { appendChild: jest.fn() },
  };
  URL.createObjectURL = jest.fn(() => 'blob:trace') as any;
  URL.revokeObjectURL = jest.fn();
  try {
    await fn(clicks);
  } finally {
    Object.defineProperty(Platform, 'OS', { value: original, configurable: true });
    g.document = saved.document;
    URL.createObjectURL = saved.createObjectURL;
    URL.revokeObjectURL = saved.revokeObjectURL;
  }
}

describe('buildFullBackupJson', () => {
  it('keeps the backup shape unchanged and excludes the language preference', () => {
    const json = buildFullBackupJson({
      envelopes: [], transactions: [], paymentMethods: [], categories: [], incomeCategories: [], recurringTemplates: [], settings: DEFAULT_SETTINGS,
    }, new Date('2026-01-01T00:00:00.000Z'));
    const parsed = JSON.parse(json);

    expect(Object.keys(parsed).sort()).toEqual([
      'categories',
      'envelopes',
      'exportedAt',
      'incomeCategories',
      'paymentMethods',
      'recurringTemplates',
      'settings',
      'transactions',
      'version',
    ]);
    expect(Object.keys(parsed.settings)).not.toContain('language');
    expect(json).not.toContain('@trace_language');
  });
});

describe('buildFullBackupJson portability', () => {
  it('drops device-only reminder ids from templates and debt envelopes', () => {
    const template = { id: 'r1', reminderNotificationId: 'n1', lastReminderScheduledPeriod: '2026-01' } as RecurringTransactionTemplate;
    const debt = { id: 'd1', dueReminderNotificationId: 'n2', lastDueReminderScheduledPeriod: '2026-01' } as Envelope;
    const plain = { id: 'e1', name: 'Comida' } as Envelope;
    const parsed = JSON.parse(buildFullBackupJson(data({ recurringTemplates: [template], envelopes: [debt, plain] })));

    expect(parsed.recurringTemplates[0]).toMatchObject({ reminderNotificationId: null, lastReminderScheduledPeriod: null });
    expect(parsed.envelopes[0]).toMatchObject({ dueReminderNotificationId: null, lastDueReminderScheduledPeriod: null });
    expect(parsed.envelopes[1]).toEqual(plain);
    expect(parsed.version).toBe('1.0');
  });
});

describe('exportBackupJson', () => {
  it('writes the backup, removes older manual exports and opens the share sheet', async () => {
    mockReadDir.mockResolvedValue(['trace_backup_1.json', 'trace_backup_2.txt', 'trace-auto-backup-x.json']);
    await exportBackupJson(data());

    const [uri, json, options] = mockWrite.mock.calls[0];
    expect(uri).toMatch(/^file:\/\/\/docs\/trace_backup_\d+\.json$/);
    expect(JSON.parse(json).settings).toEqual(DEFAULT_SETTINGS);
    expect(options).toEqual({ encoding: 'utf8' });
    expect(mockDelete).toHaveBeenCalledTimes(1);
    expect(mockDelete).toHaveBeenCalledWith('file:///docs/trace_backup_1.json', { idempotent: true });
    expect(mockShare).toHaveBeenCalledWith(uri, { UTI: 'public.json', mimeType: 'application/json' });
  });

  it('still shares when old exports cannot be listed', async () => {
    mockReadDir.mockRejectedValue(new Error('no dir'));
    await exportBackupJson(data());
    expect(errorSpy).toHaveBeenCalledWith('Error pruning old exports', expect.any(Error));
    expect(mockShare).toHaveBeenCalled();
  });

  it('rejects when sharing is unavailable or the file cannot be written', async () => {
    mockIsAvailable.mockResolvedValue(false);
    await expect(exportBackupJson(data())).rejects.toThrow('Sharing is not available on this device');
    expect(mockShare).not.toHaveBeenCalled();

    mockWrite.mockRejectedValueOnce(new Error('disk full'));
    await expect(exportBackupJson(data())).rejects.toThrow('disk full');
  });

  it('downloads the file in the web build', async () => {
    await asWeb(async clicks => {
      await exportBackupJson(data());
      expect(clicks).toEqual([{ href: 'blob:trace', download: expect.stringMatching(/^trace_backup_\d+\.json$/) }]);
    });
    expect(mockWrite).not.toHaveBeenCalled();
    expect(mockShare).not.toHaveBeenCalled();
  });
});

describe('exportTransactionsCsv', () => {
  it('writes the CSV, removes older CSV exports and opens the share sheet', async () => {
    mockReadDir.mockResolvedValue(['trace_transactions_1.csv', 'trace_backup_1.json']);
    await exportTransactionsCsv('a,b\n1,2');

    const [uri, csv] = mockWrite.mock.calls[0];
    expect(uri).toMatch(/^file:\/\/\/docs\/trace_transactions_\d+\.csv$/);
    expect(csv).toBe('a,b\n1,2');
    expect(mockDelete).toHaveBeenCalledTimes(1);
    expect(mockDelete).toHaveBeenCalledWith('file:///docs/trace_transactions_1.csv', { idempotent: true });
    expect(mockShare).toHaveBeenCalledWith(uri, { UTI: 'public.comma-separated-values-text', mimeType: 'text/csv' });
  });

  it('logs a pruning error and still shares', async () => {
    mockReadDir.mockRejectedValue(new Error('no dir'));
    await exportTransactionsCsv('x');
    expect(errorSpy).toHaveBeenCalledWith('Error pruning old CSV exports', expect.any(Error));
    expect(mockShare).toHaveBeenCalled();
  });

  it('rejects when sharing is unavailable', async () => {
    mockIsAvailable.mockResolvedValue(false);
    await expect(exportTransactionsCsv('x')).rejects.toThrow('Sharing is not available on this device');
  });

  it('downloads the CSV in the web build', async () => {
    await asWeb(async clicks => {
      await exportTransactionsCsv('a,b');
      expect(clicks[0].download).toMatch(/^trace_transactions_\d+\.csv$/);
    });
    expect(mockWrite).not.toHaveBeenCalled();
  });
});
