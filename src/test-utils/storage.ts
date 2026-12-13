import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  AppSettings,
  Envelope,
  PaymentMethod,
  RecurringTransactionTemplate,
  Transaction,
  TransactionCategory,
} from '../types';

/** AsyncStorage keys used by src/services/storage/storage.ts. */
export const KEYS = {
  envelopes: '@trace_envelopes',
  transactions: '@trace_transactions',
  paymentMethods: '@trace_payment_methods',
  categories: '@trace_categories',
  incomeCategories: '@trace_income_categories',
  settings: '@trace_settings',
  recurring: '@trace_recurring_templates',
  language: '@trace_language',
  onboardingSeen: '@trace_onboarding_seen',
  firstStepsState: '@trace_first_steps_state',
} as const;

export type Seed = {
  envelopes?: Envelope[];
  transactions?: Transaction[];
  paymentMethods?: PaymentMethod[];
  categories?: TransactionCategory[];
  incomeCategories?: TransactionCategory[];
  settings?: Partial<AppSettings>;
  recurring?: RecurringTransactionTemplate[];
  /** Defaults to 'es', the language the e2e suite and most labels below use. */
  language?: 'es' | 'en';
};

/** Clears storage and writes the seed in the format the app saves it. */
export async function seedStorage(seed: Seed = {}) {
  await AsyncStorage.clear();
  const entries: [string, string][] = [
    [KEYS.language, JSON.stringify(seed.language ?? 'es')],
    [KEYS.onboardingSeen, JSON.stringify(true)],
    // Keep the first-steps card out of the way unless a test opts in.
    [KEYS.firstStepsState, JSON.stringify('closed')],
  ];
  if (seed.envelopes) entries.push([KEYS.envelopes, JSON.stringify(seed.envelopes)]);
  if (seed.transactions) entries.push([KEYS.transactions, JSON.stringify(seed.transactions)]);
  if (seed.paymentMethods) entries.push([KEYS.paymentMethods, JSON.stringify(seed.paymentMethods)]);
  if (seed.categories) entries.push([KEYS.categories, JSON.stringify(seed.categories)]);
  if (seed.incomeCategories) entries.push([KEYS.incomeCategories, JSON.stringify(seed.incomeCategories)]);
  if (seed.recurring) entries.push([KEYS.recurring, JSON.stringify(seed.recurring)]);
  if (seed.settings) {
    entries.push([
      KEYS.settings,
      JSON.stringify({ defaultCurrency: 'CRC', billRemindersEnabled: false, billReminderLeadDays: 2, themeId: 'midnight', ...seed.settings }),
    ]);
  }
  await AsyncStorage.multiSet(entries);
}

export async function readStored<T>(key: string): Promise<T | null> {
  const raw = await AsyncStorage.getItem(key);
  return raw == null ? null : (JSON.parse(raw) as T);
}

