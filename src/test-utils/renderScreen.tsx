import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { LanguageProvider } from '../context/LanguageContext';
import { AppProvider, useAppData } from '../context/ExpenseContext';
import { ThemeProvider } from '../context/ThemeContext';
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

export function createNavigation() {
  return {
    navigate: jest.fn(),
    goBack: jest.fn(),
    replace: jest.fn(),
    push: jest.fn(),
    pop: jest.fn(),
    popToTop: jest.fn(),
    reset: jest.fn(),
    dispatch: jest.fn(),
    setOptions: jest.fn(),
    setParams: jest.fn(),
    canGoBack: jest.fn(() => true),
    isFocused: jest.fn(() => true),
    getParent: jest.fn(),
    getState: jest.fn(),
    getId: jest.fn(),
    addListener: jest.fn(() => jest.fn()),
    removeListener: jest.fn(),
  };
}

export type MockNavigation = ReturnType<typeof createNavigation>;

/** Renders children only once the stored data has loaded, like App.tsx does. */
const WhenLoaded = ({ children }: { children: React.ReactNode }) => {
  const { isLoaded } = useAppData();
  return isLoaded ? <>{children}</> : null;
};

const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <SafeAreaProvider initialMetrics={METRICS}>
      <LanguageProvider>
        <AppProvider>
          <ThemeProvider>
            <WhenLoaded>{children}</WhenLoaded>
          </ThemeProvider>
        </AppProvider>
      </LanguageProvider>
    </SafeAreaProvider>
  );
}

/**
 * Renders a screen inside the real providers, backed by the AsyncStorage mock.
 * Call seedStorage first. Resolves once the screen is on screen.
 */
export async function renderScreen<P extends object | undefined>(
  Component: React.ComponentType<any>,
  params?: P,
  name = 'Screen',
) {
  const navigation = createNavigation();
  const route = { key: `${name}-1`, name, params };
  const result = await render(
    <AppProviders>
      <Component navigation={navigation} route={route} />
    </AppProviders>,
  );
  await waitFor(() => expect(screen.toJSON()).not.toBeNull());
  return { ...result, navigation, route };
}
