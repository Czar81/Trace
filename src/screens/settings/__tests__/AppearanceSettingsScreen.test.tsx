jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { AppearanceSettingsScreen } from '../AppearanceSettingsScreen';
import { KEYS, readStored, renderScreen, seedStorage } from '../../../test-utils/renderScreen';
import { AppSettings } from '../../../types';
import { THEME_LIST } from '../../../theme/colors';

const storedSettings = () => readStored<AppSettings>(KEYS.settings);

describe('AppearanceSettingsScreen', () => {
  it('lists every theme and marks whether it is light or dark', async () => {
    await seedStorage({ settings: { themeId: 'midnight' } });
    await renderScreen(AppearanceSettingsScreen);
    expect(screen.getByText('Elige un tema')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /(Claro|Oscuro)$/ })).toHaveLength(THEME_LIST.length);
    expect(screen.getByRole('button', { name: 'Medianoche Oscuro' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Papel Claro' })).toBeTruthy();
  });

  it('saves the chosen theme in the settings', async () => {
    await seedStorage({ settings: { themeId: 'midnight' } });
    await renderScreen(AppearanceSettingsScreen);
    await fireEvent.press(screen.getByRole('button', { name: 'Papel Claro' }));
    await waitFor(async () => expect((await storedSettings())?.themeId).toBe('paper'));

    await fireEvent.press(screen.getByRole('button', { name: 'Grafito Oscuro' }));
    await waitFor(async () => expect((await storedSettings())?.themeId).toBe('graphite'));
    expect((await storedSettings())?.defaultCurrency).toBe('CRC');
  });

  it('falls back to the default theme for an unknown stored theme', async () => {
    await seedStorage({ settings: { themeId: 'gone' as any } });
    await renderScreen(AppearanceSettingsScreen);
    expect(screen.getByText('Apariencia')).toBeTruthy();
  });

  it('goes back', async () => {
    await seedStorage();
    const { navigation } = await renderScreen(AppearanceSettingsScreen);
    await fireEvent.press(screen.getByRole('button', { name: 'Volver' }));
    expect(navigation.goBack).toHaveBeenCalled();
  });
});
