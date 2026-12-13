jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('expo-local-authentication', () => ({
  SecurityLevel: { NONE: 0, SECRET: 1, BIOMETRIC_WEAK: 2, BIOMETRIC_STRONG: 3 },
  getEnrolledLevelAsync: jest.fn(),
  authenticateAsync: jest.fn(),
}));

import * as LocalAuthentication from 'expo-local-authentication';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { SettingsScreen } from '../SettingsScreen';
import { KEYS, readStored, renderScreen, seedStorage } from '../../../test-utils/renderScreen';
import { AppSettings } from '../../../types';

const auth = LocalAuthentication as jest.Mocked<typeof LocalAuthentication>;
const storedSettings = () => readStored<AppSettings>(KEYS.settings);

describe('SettingsScreen', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await seedStorage();
  });

  it.each([
    ['Apariencia', 'AppearanceSettings'],
    ['Categorías', 'CategoriesSettings'],
    ['Métodos de pago', 'PaymentMethodsSettings'],
    ['Datos y respaldos', 'BackupSettings'],
    ['Enviar feedback', 'Feedback'],
  ])('opens %s', async (title, route) => {
    const { navigation } = await renderScreen(SettingsScreen);
    // "Datos y respaldos" is both a section header and a row; the row is the button.
    await fireEvent.press(screen.getByRole('button', { name: new RegExp(`^${title}`) }));
    expect(navigation.navigate).toHaveBeenCalledWith(route);
  });

  it('shows the settings sections and goes back', async () => {
    const { navigation } = await renderScreen(SettingsScreen);
    for (const section of ['General', 'Finanzas', 'Seguridad', 'Ayuda']) expect(screen.getByText(section)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Volver' }));
    expect(navigation.goBack).toHaveBeenCalled();
  });

  it('changes the default currency', async () => {
    await renderScreen(SettingsScreen);
    await fireEvent.press(screen.getByRole('button', { name: /^Moneda por defecto: / }));
    await fireEvent.changeText(screen.getByLabelText('Buscar…'), 'Dólar');
    await fireEvent.press(screen.getByText('$ USD — Dólar estadounidense'));
    await waitFor(async () => expect((await storedSettings())?.defaultCurrency).toBe('USD'));
    expect(screen.getByText('$ USD')).toBeTruthy();
  });

  it('switches the app language', async () => {
    await renderScreen(SettingsScreen);
    expect(screen.getByRole('radio', { name: 'Español' })).toBeChecked();
    await fireEvent.press(screen.getByRole('radio', { name: 'English' }));
    await waitFor(async () => expect(await readStored(KEYS.language)).toBe('en'));
    expect(await screen.findByRole('radio', { name: 'English', checked: true })).toBeTruthy();
  });

  it('turns the app lock on after authenticating', async () => {
    auth.getEnrolledLevelAsync.mockResolvedValue(LocalAuthentication.SecurityLevel.BIOMETRIC_STRONG);
    auth.authenticateAsync.mockResolvedValue({ success: true } as any);
    await renderScreen(SettingsScreen);

    await fireEvent(screen.getByLabelText('Bloqueo de la app'), 'valueChange', true);
    await waitFor(async () => expect((await storedSettings())?.appLockEnabled).toBe(true));
    expect(auth.authenticateAsync).toHaveBeenCalledWith({ promptMessage: 'Desbloquea Trace', cancelLabel: 'Cancelar' });
    expect(screen.getByLabelText('Bloqueo de la app')).toHaveProp('value', true);
  });

  it('keeps the lock off when authentication fails or throws', async () => {
    auth.getEnrolledLevelAsync.mockResolvedValue(LocalAuthentication.SecurityLevel.SECRET);
    auth.authenticateAsync.mockResolvedValueOnce({ success: false } as any).mockRejectedValueOnce(new Error('boom'));
    await renderScreen(SettingsScreen);

    await fireEvent(screen.getByLabelText('Bloqueo de la app'), 'valueChange', true);
    await fireEvent(screen.getByLabelText('Bloqueo de la app'), 'valueChange', true);
    await waitFor(() => expect(auth.authenticateAsync).toHaveBeenCalledTimes(2));
    expect((await storedSettings())?.appLockEnabled).toBeFalsy();
  });

  it('explains that the lock needs a device PIN or biometrics', async () => {
    auth.getEnrolledLevelAsync.mockResolvedValue(LocalAuthentication.SecurityLevel.NONE);
    await renderScreen(SettingsScreen);

    await fireEvent(screen.getByLabelText('Bloqueo de la app'), 'valueChange', true);
    expect(await screen.findByText('Configura una huella, un rostro o un PIN en los ajustes del teléfono para usar el bloqueo.')).toBeTruthy();
    expect(auth.authenticateAsync).not.toHaveBeenCalled();
    // The info dialog has a single Aceptar button.
    expect(screen.queryByRole('button', { name: 'Cancelar' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Aceptar' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Aceptar' })).toBeNull());
  });

  it('treats an error checking the device as no lock available', async () => {
    auth.getEnrolledLevelAsync.mockRejectedValue(new Error('no module'));
    await renderScreen(SettingsScreen);
    await fireEvent(screen.getByLabelText('Bloqueo de la app'), 'valueChange', true);
    expect(await screen.findByText(/Configura una huella/)).toBeTruthy();
    // Tapping outside also closes it.
    await fireEvent.press(screen.getByRole('button', { name: 'Cerrar' }));
    await waitFor(() => expect(screen.queryByText(/Configura una huella/)).toBeNull());
  });

  it('asks to authenticate before turning the lock off', async () => {
    await seedStorage({ settings: { appLockEnabled: true } });
    auth.authenticateAsync.mockResolvedValueOnce({ success: false } as any).mockResolvedValueOnce({ success: true } as any);
    await renderScreen(SettingsScreen);

    await fireEvent(screen.getByLabelText('Bloqueo de la app'), 'valueChange', false);
    await waitFor(() => expect(auth.authenticateAsync).toHaveBeenCalledTimes(1));
    expect((await storedSettings())?.appLockEnabled).toBe(true);

    await fireEvent(screen.getByLabelText('Bloqueo de la app'), 'valueChange', false);
    await waitFor(async () => expect((await storedSettings())?.appLockEnabled).toBe(false));
    expect(auth.getEnrolledLevelAsync).not.toHaveBeenCalled();
  });
});
