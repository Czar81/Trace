jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { useFirstSteps } from './useFirstSteps';
import { AppProviders, KEYS, makeEnvelope, makeTransaction, readStored, seedStorage } from '../../test-utils/renderScreen';

const renderFirstSteps = () => renderHook(() => useFirstSteps(), { wrapper: AppProviders });

describe('useFirstSteps', () => {
  it('starts open for a new user with nothing done', async () => {
    await seedStorage();
    await AsyncStorage.removeItem(KEYS.firstStepsState);
    const { result } = await renderFirstSteps();
    await waitFor(() => expect(result.current.state).toBe('open'));
    expect(result.current.progress).toEqual({
      createEnvelope: false, assignIncome: false, firstExpense: false, transfer: false, backup: false,
    });
  });

  it('derives progress from the stored data and the last backup', async () => {
    await seedStorage({
      envelopes: [makeEnvelope({ id: 'a' }), makeEnvelope({ id: 'b' })],
      transactions: [
        makeTransaction({ id: 't1', envelopeId: 'a', type: 'expense' }),
        makeTransaction({ id: 't2', envelopeId: 'a', toEnvelopeId: 'b', type: 'transfer' }),
      ],
    });
    await AsyncStorage.setItem('@trace_auto_backup_last_success_at', JSON.stringify(new Date().toISOString()));
    const { result } = await renderFirstSteps();
    await waitFor(() => expect(result.current.progress.backup).toBe(true));
    expect(result.current.state).toBe('closed');
    expect(result.current.progress).toMatchObject({ createEnvelope: true, assignIncome: false, firstExpense: true, transfer: true });
  });

  it('saves a state change and picks up backup changes on refresh', async () => {
    await seedStorage();
    const { result } = await renderFirstSteps();
    await waitFor(() => expect(result.current.state).toBe('closed'));

    await act(async () => { result.current.changeState('collapsed'); });
    expect(result.current.state).toBe('collapsed');
    await waitFor(async () => expect(await readStored(KEYS.firstStepsState)).toBe('collapsed'));

    expect(result.current.progress.backup).toBe(false);
    await AsyncStorage.setItem('@trace_auto_backup_enabled', JSON.stringify(true));
    await act(async () => { await result.current.refresh(); });
    expect(result.current.progress.backup).toBe(true);
  });
});
