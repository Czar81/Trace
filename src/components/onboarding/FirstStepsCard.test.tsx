jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import { fireEvent, render, screen } from '@testing-library/react-native';
import { FirstStepsCard } from './FirstStepsCard';
import { AppProviders, seedStorage } from '../../test-utils/renderScreen';
import { FirstStepId } from '../../domain/onboarding/firstSteps';
import { FirstStepsState } from '../../services/storage/storage';

const NONE: Record<FirstStepId, boolean> = { createEnvelope: false, assignIncome: false, firstExpense: false, transfer: false, backup: false };
const ALL: Record<FirstStepId, boolean> = { createEnvelope: true, assignIncome: true, firstExpense: true, transfer: true, backup: true };

const renderCard = async (state: FirstStepsState, progress = NONE) => {
  const onStepPress = jest.fn();
  const onStateChange = jest.fn();
  await render(
    <AppProviders>
      <FirstStepsCard progress={progress} state={state} onStepPress={onStepPress} onStateChange={onStateChange} />
    </AppProviders>,
  );
  return { onStepPress, onStateChange };
};

describe('FirstStepsCard', () => {
  beforeEach(() => seedStorage());

  it('lists the pending steps with their hint and action', async () => {
    const { onStepPress, onStateChange } = await renderCard('open', { ...NONE, createEnvelope: true });
    expect(await screen.findByText('Primeros pasos · 1 de 5')).toBeTruthy();

    const done = screen.getByRole('button', { name: /Crea tu primer sobre/ });
    expect(done.props.accessibilityState).toMatchObject({ checked: true });
    expect(screen.queryByText('Crear')).toBeNull();
    expect(screen.queryByText('Por ejemplo «Comida» con un presupuesto')).toBeNull();

    const pending = screen.getByRole('button', { name: /Prueba una transferencia/ });
    expect(pending.props.accessibilityState).toMatchObject({ checked: false });
    expect(screen.getByText('Mueve dinero de un sobre a otro')).toBeTruthy();
    expect(screen.getByText('Probar')).toBeTruthy();

    await fireEvent.press(pending);
    expect(onStepPress).toHaveBeenCalledWith('transfer');
    await fireEvent.press(screen.getByRole('button', { name: 'Ocultar' }));
    expect(onStateChange).toHaveBeenCalledWith('collapsed');
  });

  it('shows a one-line summary when collapsed and opens again', async () => {
    const { onStateChange } = await renderCard('collapsed', { ...NONE, backup: true, transfer: true });
    expect(await screen.findByText('Primeros pasos · 2 de 5')).toBeTruthy();
    expect(screen.queryByText('Prueba una transferencia')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: /Ver/ }));
    expect(onStateChange).toHaveBeenCalledWith('open');
  });

  it('celebrates when every step is done and closes for good', async () => {
    const { onStateChange } = await renderCard('open', ALL);
    expect(await screen.findByText('¡Listo, ya conoces Trace!')).toBeTruthy();
    expect(screen.queryByText('Crea tu primer sobre')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Cerrar' }));
    expect(onStateChange).toHaveBeenCalledWith('closed');
  });

  it('shows the finished card even when it was collapsed', async () => {
    await renderCard('collapsed', ALL);
    expect(await screen.findByText('¡Listo, ya conoces Trace!')).toBeTruthy();
  });

  it('renders nothing when closed', async () => {
    await renderCard('closed');
    expect(screen.queryByText(/Primeros pasos/)).toBeNull();
    expect(screen.queryByText('¡Listo, ya conoces Trace!')).toBeNull();
  });
});
