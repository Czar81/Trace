jest.mock('expo-local-authentication', () => ({
  SecurityLevel: { NONE: 0, SECRET: 1, BIOMETRIC_WEAK: 2, BIOMETRIC_STRONG: 3 },
  getEnrolledLevelAsync: jest.fn(),
  authenticateAsync: jest.fn(),
}));

import * as LocalAuthentication from 'expo-local-authentication';
import { authenticate, isDeviceAuthAvailable } from './deviceAuth';

const auth = LocalAuthentication as jest.Mocked<typeof LocalAuthentication>;

describe('isDeviceAuthAvailable', () => {
  it('is true once a PIN or biometric is enrolled', async () => {
    auth.getEnrolledLevelAsync.mockResolvedValueOnce(LocalAuthentication.SecurityLevel.SECRET);
    await expect(isDeviceAuthAvailable()).resolves.toBe(true);
  });

  it('is false with nothing enrolled or when the check fails', async () => {
    auth.getEnrolledLevelAsync.mockResolvedValueOnce(LocalAuthentication.SecurityLevel.NONE);
    await expect(isDeviceAuthAvailable()).resolves.toBe(false);
    auth.getEnrolledLevelAsync.mockRejectedValueOnce(new Error('no module'));
    await expect(isDeviceAuthAvailable()).resolves.toBe(false);
  });
});

describe('authenticate', () => {
  it('passes the prompt texts and returns whether it succeeded', async () => {
    auth.authenticateAsync.mockResolvedValueOnce({ success: true } as any);
    await expect(authenticate('Desbloquea', 'Cancelar')).resolves.toBe(true);
    expect(auth.authenticateAsync).toHaveBeenCalledWith({ promptMessage: 'Desbloquea', cancelLabel: 'Cancelar' });
    auth.authenticateAsync.mockResolvedValueOnce({ success: false, error: 'user_cancel' } as any);
    await expect(authenticate('a', 'b')).resolves.toBe(false);
  });

  it('returns false when the prompt throws', async () => {
    auth.authenticateAsync.mockRejectedValueOnce(new Error('busy'));
    await expect(authenticate('a', 'b')).resolves.toBe(false);
  });
});
