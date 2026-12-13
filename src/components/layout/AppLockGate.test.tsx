jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('expo-local-authentication', () => ({
  SecurityLevel: { NONE: 0, SECRET: 1, BIOMETRIC_WEAK: 2, BIOMETRIC_STRONG: 3 },
  getEnrolledLevelAsync: jest.fn(),
  authenticateAsync: jest.fn(),
}));

import React from 'react';
import { AppState, AppStateStatus, Text } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AppLockGate } from './AppLockGate';
import { AppProviders, seedStorage } from '../../test-utils/renderScreen';
import { RELOCK_GRACE_MS } from '../../services/device/appLock';

const auth = LocalAuthentication as jest.Mocked<typeof LocalAuthentication>;

let appStateHandlers: ((state: AppStateStatus) => void)[] = [];
let clock = 1_000_000;

const renderGate = () =>
  render(
    <AppProviders>
      <AppLockGate>
        <Text>Contenido privado</Text>
      </AppLockGate>
    </AppProviders>,
  );

const changeAppState = async (state: AppStateStatus) => {
  await act(async () => {
    appStateHandlers.forEach(handler => handler(state));
  });
};

describe('AppLockGate', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    appStateHandlers = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
      appStateHandlers.push(handler as (state: AppStateStatus) => void);
      return { remove: jest.fn() } as any;
    });
    jest.spyOn(Date, 'now').mockImplementation(() => clock);
  });

  afterEach(() => jest.restoreAllMocks());

  it('shows the app straight away when the lock is off', async () => {
    await seedStorage({ settings: { appLockEnabled: false } });
    await renderGate();
    expect(await screen.findByText('Contenido privado')).toBeTruthy();
    expect(auth.authenticateAsync).not.toHaveBeenCalled();
  });

  it('asks to unlock on open and shows the app once authenticated', async () => {
    await seedStorage({ settings: { appLockEnabled: true } });
    auth.authenticateAsync.mockResolvedValue({ success: true } as any);
    await renderGate();
    expect(await screen.findByText('Contenido privado')).toBeTruthy();
    expect(auth.authenticateAsync).toHaveBeenCalledWith({ promptMessage: 'Desbloquea Trace', cancelLabel: 'Cancelar' });
  });

  it('stays locked until the user retries successfully', async () => {
    await seedStorage({ settings: { appLockEnabled: true } });
    auth.authenticateAsync.mockResolvedValueOnce({ success: false } as any).mockResolvedValueOnce({ success: true } as any);
    await renderGate();

    expect(await screen.findByText('Bloqueo de la app')).toBeTruthy();
    expect(screen.queryByText('Contenido privado')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Desbloquear' }));
    expect(await screen.findByText('Contenido privado')).toBeTruthy();
    expect(auth.authenticateAsync).toHaveBeenCalledTimes(2);
  });

  it('ignores a tap while the prompt is still open', async () => {
    await seedStorage({ settings: { appLockEnabled: true } });
    let finish: (v: any) => void = () => {};
    auth.authenticateAsync.mockReturnValueOnce(new Promise(r => { finish = r; }) as any);
    await renderGate();
    await screen.findByText('Bloqueo de la app');

    // The prompt opened on launch has not answered yet.
    await fireEvent.press(screen.getByRole('button', { name: 'Desbloquear' }));
    expect(auth.authenticateAsync).toHaveBeenCalledTimes(1);
    await act(async () => finish({ success: true }));
    expect(await screen.findByText('Contenido privado')).toBeTruthy();
  });

  it('locks again after a long time in the background, but not after a short one', async () => {
    await seedStorage({ settings: { appLockEnabled: true } });
    auth.authenticateAsync.mockResolvedValue({ success: true } as any);
    await renderGate();
    await screen.findByText('Contenido privado');

    await changeAppState('background');
    clock += RELOCK_GRACE_MS - 1;
    await changeAppState('active');
    expect(screen.getByText('Contenido privado')).toBeTruthy();
    expect(auth.authenticateAsync).toHaveBeenCalledTimes(1);

    auth.authenticateAsync.mockResolvedValueOnce({ success: false } as any);
    await changeAppState('background');
    clock += RELOCK_GRACE_MS;
    await changeAppState('active');
    expect(await screen.findByRole('button', { name: 'Desbloquear' })).toBeTruthy();
    expect(screen.queryByText('Contenido privado')).toBeNull();
    await waitFor(() => expect(auth.authenticateAsync).toHaveBeenCalledTimes(2));
  });
});
