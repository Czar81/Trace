jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { PaymentMethodsSettingsScreen } from '../PaymentMethodsSettingsScreen';
import { KEYS, readStored, renderScreen, seedStorage } from '../../../test-utils/renderScreen';
import { PaymentMethod } from '../../../types';

const stored = () => readStored<PaymentMethod[]>(KEYS.paymentMethods);

describe('PaymentMethodsSettingsScreen', () => {
  beforeEach(() => seedStorage({ paymentMethods: [{ id: 'p1', name: 'Efectivo' }] }));

  it('lists the payment methods without category groups', async () => {
    await renderScreen(PaymentMethodsSettingsScreen);
    expect(screen.getByText('Métodos de pago')).toBeTruthy();
    expect(screen.getByText('Métodos de pago existentes')).toBeTruthy();
    expect(screen.getByText('Efectivo')).toBeTruthy();
    expect(screen.queryByText('Ingresos')).toBeNull();
  });

  it('adds a payment method', async () => {
    await renderScreen(PaymentMethodsSettingsScreen);
    await fireEvent.changeText(screen.getByLabelText('Agregar método de pago'), 'Tarjeta');
    await fireEvent.press(screen.getByRole('button', { name: 'Agregar' }));
    await waitFor(async () => expect((await stored())!.map(p => p.name)).toEqual(['Efectivo', 'Tarjeta']));
    expect(screen.getByText('Tarjeta')).toBeTruthy();
  });

  it('deletes a payment method after confirming', async () => {
    await renderScreen(PaymentMethodsSettingsScreen);
    await fireEvent.press(screen.getByRole('button', { name: 'Eliminar "Efectivo"' }));
    expect(screen.getByText('Eliminar "Efectivo"')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Eliminar' }));
    await waitFor(async () => expect(await stored()).toEqual([]));
  });

  it('closes the delete dialog from the scrim without deleting', async () => {
    await renderScreen(PaymentMethodsSettingsScreen);
    await fireEvent.press(screen.getByRole('button', { name: 'Eliminar "Efectivo"' }));
    await fireEvent.press(screen.getAllByRole('button', { name: 'Cerrar' })[0]);
    await waitFor(() => expect(screen.queryByText('Esta acción no se puede deshacer.')).toBeNull());
    expect(await stored()).toHaveLength(1);
  });
});
