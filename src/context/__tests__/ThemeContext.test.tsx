jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { AppProvider } from '../ExpenseContext';
import { ThemeProvider, useTheme } from '../ThemeContext';
import { KEYS, readStored, seedStorage } from '../../test-utils/renderScreen';
import { THEMES, THEME_LIST } from '../../theme/colors';
import { AppSettings } from '../../types';

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <AppProvider>
    <ThemeProvider>{children}</ThemeProvider>
  </AppProvider>
);

describe('ThemeContext', () => {
  it('throws when used outside a ThemeProvider', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    await expect(renderHook(() => useTheme())).rejects.toThrow('useTheme must be used within a ThemeProvider');
    jest.restoreAllMocks();
  });

  it('exposes the stored theme and saves a new one', async () => {
    await seedStorage({ settings: { themeId: 'paper' } });
    const { result } = await renderHook(() => useTheme(), { wrapper });
    await waitFor(() => expect(result.current.themeId).toBe('paper'));
    expect(result.current.isLight).toBe(true);
    expect(result.current.colors).toEqual(THEMES.paper.colors);
    expect(result.current.themeList).toBe(THEME_LIST);

    await act(async () => { await result.current.setThemeId('graphite'); });
    expect(result.current.themeId).toBe('graphite');
    expect((await readStored<AppSettings>(KEYS.settings))?.themeId).toBe('graphite');
  });
});
