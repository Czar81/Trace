import { buildTransactionsCsv, selectTransactionsForExport } from './transactionsCsv';
import { parseCsv } from './bankCsv';
import { translateDefault } from '../../i18n';
import { Envelope, Transaction } from '../../types';

const envelope = { id: 'e1', name: 'Comida', currency: 'CRC' } as Envelope;
const base: Transaction = {
  id: 't1', envelopeId: 'e1', type: 'expense', amount: 1500.5, description: 'Café, "grande"',
  date: new Date(2026, 9, 5, 12).toISOString(), isArchived: false,
};
const catalogs = {
  envelopes: [envelope, { ...envelope, id: 'e2', name: 'Ahorro' } as Envelope],
  categories: [{ id: 'c1', name: 'Salidas' }],
  incomeCategories: [],
  paymentMethods: [{ id: 'p1', name: 'Tarjeta' }],
  t: translateDefault,
} as unknown as Parameters<typeof buildTransactionsCsv>[1];

describe('buildTransactionsCsv', () => {
  it('writes a header, escapes quotes and commas, and starts with a BOM', () => {
    const csv = buildTransactionsCsv([{ ...base, categoryId: 'c1', paymentMethodId: 'p1' }], catalogs);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    const table = parseCsv(csv);
    expect(table.headers).toEqual(['date', 'type', 'amount', 'currency', 'envelope', 'category', 'payment_method', 'description', 'notes', 'archived']);
    expect(table.rows[0]).toEqual(['2026-10-05', 'expense', '1500.5', 'CRC', 'Comida', 'Salidas', 'Tarjeta', 'Café, "grande"', '', 'no']);
  });

  it('neutralises spreadsheet formulas in text fields', () => {
    const csv = buildTransactionsCsv([{ ...base, description: '=HYPERLINK("x")' }], catalogs);
    expect(parseCsv(csv).rows[0][7]).toBe(`'=HYPERLINK("x")`);
  });

  it('shows both sides of a transfer', () => {
    const csv = buildTransactionsCsv([{ ...base, type: 'transfer', toEnvelopeId: 'e2' }], catalogs);
    expect(parseCsv(csv).rows[0][4]).toBe('Comida → Ahorro');
  });
});

describe('selectTransactionsForExport', () => {
  const now = new Date(2026, 11, 12, 10);
  const tx = (id: string, date: Date, isArchived = false): Transaction => ({ ...base, id, date: date.toISOString(), isArchived });
  const all = [
    tx('old', new Date(2026, 3, 2)),
    tx('thisMonth', new Date(2026, 11, 3)),
    tx('archived', new Date(2026, 11, 1), true),
    tx('twoMonthsAgo', new Date(2026, 9, 15)),
    tx('laterThisMonth', new Date(2026, 11, 28)),
    tx('nextMonth', new Date(2027, 0, 2)),
  ];

  it('keeps the period and skips archived ones by default, newest first', () => {
    const ids = selectTransactionsForExport(all, { period: 'last-3-months', includeArchived: false }, now).map(t => t.id);
    expect(ids).toEqual(['laterThisMonth', 'thisMonth', 'twoMonthsAgo']);
  });

  it('includes the history when asked', () => {
    const ids = selectTransactionsForExport(all, { period: 'current-month', includeArchived: true }, now).map(t => t.id);
    expect(ids).toEqual(['laterThisMonth', 'thisMonth', 'archived']);
  });

  it('exports everything for all-time', () => {
    expect(selectTransactionsForExport(all, { period: 'all-time', includeArchived: true }, now)).toHaveLength(6);
  });

  it('marks archived rows in the CSV', () => {
    const csv = buildTransactionsCsv([tx('a', new Date(2026, 11, 1), true)], catalogs);
    expect(parseCsv(csv).rows[0][9]).toBe('yes');
  });
});
