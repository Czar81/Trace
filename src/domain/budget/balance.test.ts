import { computeEnvelopeSpent } from './balance';
import { Transaction } from '../../types';

const tx = (id: string, type: Transaction['type'], amount: number, date: Date, extra: Partial<Transaction> = {}): Transaction => ({
  id, envelopeId: 'e1', type, amount, description: id, date: date.toISOString(), isArchived: false, ...extra,
});

describe('computeEnvelopeSpent', () => {
  const now = new Date(2026, 11, 12);

  it('counts only this period\'s expenses, so assigned income does not hide spending', () => {
    const transactions = [
      tx('income', 'income', 500, new Date(2026, 11, 2)),
      tx('lunch', 'expense', 120.1, new Date(2026, 11, 3)),
      tx('bus', 'expense', 179.9, new Date(2026, 11, 5)),
      tx('lastMonth', 'expense', 999, new Date(2026, 10, 28)),
      tx('archived', 'expense', 50, new Date(2026, 11, 4), { isArchived: true }),
      tx('otherEnvelope', 'expense', 70, new Date(2026, 11, 4), { envelopeId: 'e2' }),
    ];
    expect(computeEnvelopeSpent('e1', transactions, now)).toBe(300);
  });
});
