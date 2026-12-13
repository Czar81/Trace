jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import { fireEvent, render, screen } from '@testing-library/react-native';
import { SummaryCard } from './SummaryCard';
import { AppProviders, makeEnvelope, seedStorage } from '../../test-utils/renderScreen';
import { Currency, Envelope, EnvelopeType } from '../../types';
import { daysUntilNextCutoff } from '../../domain/budget/summaryProgress';

type Props = {
  type: EnvelopeType;
  totals: { currency: Currency; total: number }[];
  envelopes: Envelope[];
  balances?: Record<string, number>;
  label?: string;
};

const renderCard = async ({ type, totals, envelopes, balances = {}, label = 'Total' }: Props) => {
  const result = await render(
    <AppProviders>
      <SummaryCard
        type={type}
        label={label}
        totals={totals}
        envelopes={envelopes}
        getEnvelopeBalance={id => balances[id] ?? 0}
      />
    </AppProviders>,
  );
  await screen.findByText(label);
  return result;
};

/** Style of the progress bar fill, the only view sized by a percentage. */
const fillColor = () => findByWidth(screen.toJSON());

function findByWidth(node: any): any {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findByWidth(child);
      if (found) return found;
    }
    return null;
  }
  const style = Array.isArray(node.props?.style) ? Object.assign({}, ...node.props.style.flat().filter(Boolean)) : node.props?.style;
  if (typeof style?.width === 'string' && style.width.endsWith('%')) return style;
  return findByWidth(node.children);
}

describe('SummaryCard', () => {
  beforeEach(() => seedStorage());

  it('shows the spending progress of budgets with a limit', async () => {
    await renderCard({
      type: 'gasto',
      totals: [{ currency: 'CRC', total: 6000 }],
      envelopes: [makeEnvelope({ id: 'a', limit: 10000 }), makeEnvelope({ id: 'u', isUnlimited: true, limit: 0 })],
      balances: { a: -4000, u: -999 },
      label: 'Total disponible',
    });
    expect(screen.getByText('₡6,000.00')).toBeTruthy();
    expect(screen.getByText(/₡4,000.00/)).toBeTruthy();
    expect(screen.getByText('de ₡10,000.00')).toBeTruthy();
    expect(screen.getByText('gastado este mes')).toBeTruthy();
    expect(screen.getByText('40% usado')).toBeTruthy();
    const days = daysUntilNextCutoff(new Date());
    expect(screen.getByText(days === 1 ? 'queda 1 día' : `quedan ${days} días`)).toBeTruthy();
    expect(fillColor()).toMatchObject({ width: '40%' });
  });

  it('colors the bar by how much of the budget is used', async () => {
    const run = async (spent: number) => {
      const { unmount } = await renderCard({
        type: 'gasto',
        totals: [{ currency: 'CRC', total: 100 - spent }],
        envelopes: [makeEnvelope({ id: 'a', limit: 100 })],
        balances: { a: -spent },
      });
      const style = fillColor();
      await unmount();
      return style.backgroundColor;
    };
    const low = await run(50);
    const warn = await run(80);
    const high = await run(95);
    expect(new Set([low, warn, high]).size).toBe(3);
  });

  it('shows a negative total in red without a sign', async () => {
    await renderCard({
      type: 'gasto',
      totals: [{ currency: 'CRC', total: -500 }],
      envelopes: [makeEnvelope({ id: 'a', limit: 1000 })],
      balances: { a: -1500 },
      label: 'Total excedido',
    });
    expect(screen.getByText('₡500.00')).toBeTruthy();
    expect(screen.getByText('100% usado')).toBeTruthy();
  });

  it('shows the total spent when no budget has a limit', async () => {
    await renderCard({
      type: 'gasto',
      totals: [{ currency: 'CRC', total: 0 }],
      envelopes: [makeEnvelope({ id: 'u', isUnlimited: true, limit: 0 })],
      balances: { u: -1234 },
    });
    expect(screen.getByText(/₡1,234.00/)).toBeTruthy();
    expect(screen.getByText('gastado este mes')).toBeTruthy();
    expect(screen.queryByText(/usado/)).toBeNull();
  });

  it('shows nothing on the left for an empty tab', async () => {
    await renderCard({ type: 'gasto', totals: [{ currency: 'CRC', total: 0 }], envelopes: [] });
    expect(screen.getByText('₡0.00')).toBeTruthy();
    expect(screen.queryByText('gastado este mes')).toBeNull();
  });

  it('shows savings goals progress and what is missing', async () => {
    await renderCard({
      type: 'ahorro',
      totals: [{ currency: 'CRC', total: 2500 }],
      envelopes: [makeEnvelope({ id: 's', type: 'ahorro', limit: 10000 })],
      balances: { s: 2500 },
    });
    expect(screen.getByText('entre todas tus metas')).toBeTruthy();
    expect(screen.getByText('25% de tus metas')).toBeTruthy();
    expect(screen.getByText('faltan ₡7,500.00')).toBeTruthy();
  });

  it('shows the paid part of debts', async () => {
    await renderCard({
      type: 'deuda',
      totals: [{ currency: 'CRC', total: 15000 }],
      envelopes: [makeEnvelope({ id: 'd', type: 'deuda', limit: 20000 })],
      balances: { d: 5000 },
    });
    expect(screen.getByText('pagado de tus deudas con límite')).toBeTruthy();
    expect(screen.getByText('25% pagado')).toBeTruthy();
    expect(screen.getByText('faltan ₡15,000.00')).toBeTruthy();
  });

  it('switches between currencies with the chips', async () => {
    await renderCard({
      type: 'ahorro',
      totals: [{ currency: 'CRC', total: 1000 }, { currency: 'USD', total: 20 }],
      envelopes: [
        makeEnvelope({ id: 'c', type: 'ahorro', limit: 4000 }),
        makeEnvelope({ id: 'u', type: 'ahorro', currency: 'USD', limit: 100 }),
      ],
      balances: { c: 1000, u: 20 },
    });
    expect(screen.getByText('₡1,000.00')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'CRC' }).props.accessibilityState).toMatchObject({ selected: true });

    await fireEvent.press(screen.getByRole('button', { name: 'USD' }));
    expect(screen.getByText('$20.00')).toBeTruthy();
    expect(screen.getByText('20% de tus metas')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'USD' }).props.accessibilityState).toMatchObject({ selected: true });
  });

  it('shows no chips for a single currency', async () => {
    await renderCard({ type: 'deuda', totals: [{ currency: 'CRC', total: 0 }], envelopes: [] });
    expect(screen.queryByRole('button', { name: 'CRC' })).toBeNull();
  });
});
