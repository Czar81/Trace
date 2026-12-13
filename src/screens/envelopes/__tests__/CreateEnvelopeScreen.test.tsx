jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { CreateEnvelopeScreen } from '../CreateEnvelopeScreen';
import { KEYS, makeEnvelope, readStored, renderScreen, seedStorage } from '../../../test-utils/renderScreen';
import { Envelope } from '../../../types';

const storedEnvelopes = () => readStored<Envelope[]>(KEYS.envelopes);

describe('CreateEnvelopeScreen', () => {
  beforeEach(() => seedStorage());

  it('creates an expense envelope with a budget and goes back', async () => {
    const { navigation } = await renderScreen(CreateEnvelopeScreen, { envelopeType: 'gasto' });
    expect(screen.getByText('Nuevo sobre · Gasto')).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Nombre'), '  Comida  ');
    await fireEvent.changeText(screen.getByLabelText('Presupuesto (CRC)'), '50000');
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    const saved = await storedEnvelopes();
    expect(saved).toHaveLength(1);
    expect(saved![0]).toMatchObject({ name: 'Comida', type: 'gasto', limit: 50000, isUnlimited: false, currency: 'CRC' });
  });

  it('does nothing when the name is empty', async () => {
    const { navigation } = await renderScreen(CreateEnvelopeScreen, { envelopeType: 'gasto' });
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    expect(navigation.goBack).not.toHaveBeenCalled();
    expect((await storedEnvelopes()) ?? []).toEqual([]);
  });

  it('rejects a budget that is only a decimal point', async () => {
    const { navigation } = await renderScreen(CreateEnvelopeScreen, { envelopeType: 'gasto' });
    await fireEvent.changeText(screen.getByLabelText('Nombre'), 'Comida');
    await fireEvent.changeText(screen.getByLabelText('Presupuesto (CRC)'), '.');
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Ingresa un monto válido mayor o igual a 0')).toBeTruthy();
    expect(navigation.goBack).not.toHaveBeenCalled();
  });

  it('saves an unlimited savings envelope without a goal', async () => {
    await renderScreen(CreateEnvelopeScreen, { envelopeType: 'ahorro' });
    expect(screen.getByText('Nuevo sobre · Ahorro')).toBeTruthy();
    expect(screen.getByText('Fecha límite (opcional)')).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Nombre'), 'Viaje');
    await fireEvent(screen.getByLabelText('Ahorro ilimitado'), 'valueChange', true);
    expect(screen.queryByLabelText('Meta de ahorro (CRC)')).toBeNull();
    expect(screen.queryByText('Fecha límite (opcional)')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(async () => expect(await storedEnvelopes()).toHaveLength(1));
    expect((await storedEnvelopes())![0]).toMatchObject({ name: 'Viaje', type: 'ahorro', isUnlimited: true, limit: 0 });
  });

  it('saves the debt details of a debt envelope', async () => {
    await renderScreen(CreateEnvelopeScreen, { envelopeType: 'deuda' });
    expect(screen.getByText('Nuevo sobre · Deuda')).toBeTruthy();
    expect(screen.getByText('Detalles de la deuda')).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Nombre'), 'Tarjeta');
    await fireEvent.changeText(screen.getByLabelText('Monto total de la deuda (CRC)'), '300000');
    await fireEvent.changeText(screen.getByLabelText('Tasa de interés (opcional)'), '3.5');
    await fireEvent.changeText(screen.getByLabelText('Pago mínimo (opcional) (CRC)'), '20000');
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(async () => expect(await storedEnvelopes()).toHaveLength(1));
    expect((await storedEnvelopes())![0]).toMatchObject({
      name: 'Tarjeta',
      type: 'deuda',
      limit: 300000,
      interestRate: 3.5,
      interestFrequency: 'mensual',
      minimumPayment: 20000,
    });
  });

  it('edits an existing envelope in place', async () => {
    const envelope = makeEnvelope({ id: 'e1', name: 'Comida', limit: 1000 });
    await seedStorage({ envelopes: [envelope] });
    const { navigation } = await renderScreen(CreateEnvelopeScreen, { envelopeType: 'gasto', envelope });

    expect(screen.getByText('Editar sobre')).toBeTruthy();
    expect(screen.getByDisplayValue('Comida')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Nombre'), 'Supermercado');
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    const saved = await storedEnvelopes();
    expect(saved).toHaveLength(1);
    expect(saved![0]).toMatchObject({ id: 'e1', name: 'Supermercado', limit: 1000 });
  });

  it('goes back without saving from the back button', async () => {
    const { navigation } = await renderScreen(CreateEnvelopeScreen, { envelopeType: 'gasto' });
    await fireEvent.press(screen.getByRole('button', { name: 'Volver' }));
    expect(navigation.goBack).toHaveBeenCalled();
    expect((await storedEnvelopes()) ?? []).toEqual([]);
  });
});
