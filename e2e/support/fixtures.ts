import { test as base, expect, Page } from '@playwright/test';

/** Storage keys used by src/services/storage/storage.ts (AsyncStorage maps to localStorage on web). */
export const KEYS = {
  envelopes: '@trace_envelopes',
  transactions: '@trace_transactions',
  onboardingSeen: '@trace_onboarding_seen',
  language: '@trace_language',
  settings: '@trace_settings',
  categories: '@trace_categories',
  recurring: '@trace_recurring_templates',
} as const;

export type SeedEnvelope = {
  id: string;
  name: string;
  type?: 'gasto' | 'ahorro' | 'deuda';
  limit?: number;
  isUnlimited?: boolean;
};

export type SeedTransaction = {
  id: string;
  envelopeId: string;
  type?: 'expense' | 'income';
  amount: number;
  description: string;
  daysAgo?: number;
};

export type Seed = {
  envelopes?: SeedEnvelope[];
  transactions?: SeedTransaction[];
  /** Skip the first-run tutorial. Defaults to true. */
  skipOnboarding?: boolean;
};

export function buildStorage(seed: Seed, now = new Date()): Record<string, string> {
  const storage: Record<string, string> = {
    [KEYS.language]: JSON.stringify('es'),
  };
  if (seed.skipOnboarding !== false) storage[KEYS.onboardingSeen] = JSON.stringify(true);
  if (seed.envelopes) {
    storage[KEYS.envelopes] = JSON.stringify(
      seed.envelopes.map(e => ({
        currency: 'CRC',
        icon: 'shopping-cart',
        color: '#4F7CFF',
        type: 'gasto',
        limit: 0,
        isUnlimited: e.limit == null,
        ...e,
      })),
    );
  }
  if (seed.transactions) {
    storage[KEYS.transactions] = JSON.stringify(
      seed.transactions.map(({ daysAgo = 0, ...t }) => {
        const date = new Date(now);
        date.setDate(date.getDate() - daysAgo);
        return { type: 'expense', isArchived: false, ...t, date: date.toISOString() };
      }),
    );
  }
  return storage;
}

/** Writes seed data into localStorage before the app boots. */
export async function seedApp(page: Page, seed: Seed) {
  const storage = buildStorage(seed);
  await page.addInitScript(entries => {
    // Only seed on the first load of the test, so reloads keep what the app saved.
    if (sessionStorage.getItem('__trace_seeded')) return;
    localStorage.clear();
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
    sessionStorage.setItem('__trace_seeded', '1');
  }, storage);
}

export async function openMenuItem(page: Page, label: string) {
  await page.getByRole('button', { name: 'Más opciones' }).click();
  await page.getByRole('button', { name: label, exact: true }).click();
}

/** Reads what the app saved under a storage key (AsyncStorage on web is localStorage). */
export async function readStorage<T = unknown>(page: Page, key: string): Promise<T | null> {
  const raw = await page.evaluate(k => localStorage.getItem(k), key);
  return raw == null ? null : (JSON.parse(raw) as T);
}

export const test = base;
export { expect };
