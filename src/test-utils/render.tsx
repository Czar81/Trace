import React from 'react';
import { render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { LanguageProvider } from '../context/LanguageContext';
import { AppProvider, useAppData } from '../context/ExpenseContext';
import { ThemeProvider } from '../context/ThemeContext';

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
