jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { CreateTransferScreen } from '../CreateTransferScreen';
import { KEYS, makeEnvelope, makeTransaction, readStored, renderScreen, seedStorage } from '../../../test-utils/renderScreen';
import { Transaction } from '../../../types';

const storedTransactions = async () => (await readStored<Transaction[]>(KEYS.transactions)) ?? [];

const food = makeEnvelope({ id: 'e1', name: 'Comida', type: 'gasto' });
const fun = makeEnvelope({ id: 'e2', name: 'Ocio', type: 'gasto' });
const trip = makeEnvelope({ id: 's1', name: 'Viaje', type: 'ahorro' });
const loan = makeEnvelope({ id: 'd1', name: 'Préstamo', type: 'deuda' });
const dollars = makeEnvelope({ id: 'u1', name: 'Dólares', type: 'ahorro', currency: 'USD' });
const deposit = makeTransaction({ id: 'dep', envelopeId: 'e1', type: 'income', amount: 30000 });

const pickFrom = async (name: string) => {
  await fireEvent.press(screen.getByRole('button', { name: /^Desde: / }));
  await fireEvent.press(screen.getByRole('button', { name }));
};
const pickTo = async (name: string) => {
  await fireEvent.press(screen.getByRole('button', { name: /^Hacia: / }));
  await fireEvent.press(screen.getByRole('button', { name }));
};
const save = () => fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));

describe('CreateTransferScreen', () => {
  beforeEach(() => seedStorage({ envelopes: [food, fun, trip, loan, dollars], transactions: [deposit] }));

  it('moves money between two envelopes and previews both balances', async () => {
    const { navigation } = await renderScreen(CreateTransferScreen, { envelopeId: 'e1' });
    expect(screen.getByText('Transferir')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Desde: Comida (CRC)' })).toBeTruthy();

    // Envelopes are grouped by type and the source is not offered as destination.
    await fireEvent.press(screen.getByRole('button', { name: 'Hacia: Sobre de destino' }));
    expect(screen.getByText('Ahorros')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Comida (CRC)' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Viaje (CRC)' }));

    expect(screen.getByText('Comida: ₡30,000.00')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Monto (CRC)'), '10000');
    expect(screen.getByText('Comida: ₡20,000.00')).toBeTruthy();
    expect(screen.getByText('Viaje: ₡10,000.00')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Nota (opcional)'), ' Ahorro mensual ');
    await fireEvent.changeText(screen.getByLabelText('Notas (opcional)'), ' extra ');
    await save();

    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    const transfer = (await storedTransactions()).find(t => t.type === 'transfer');
    expect(transfer).toMatchObject({ envelopeId: 'e1', toEnvelopeId: 's1', amount: 10000, description: 'Ahorro mensual', notes: 'extra' });
  });

  it('uses a default description', async () => {
    const { navigation } = await renderScreen(CreateTransferScreen, {});
    expect(screen.getByRole('button', { name: 'Hacia: Selecciona primero el origen' })).toBeTruthy();
    await pickFrom('Ocio (CRC)');
    await pickTo('Comida (CRC)');
    await fireEvent.changeText(screen.getByLabelText('Monto (CRC)'), '500');
    await save();
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    const transfer = (await storedTransactions()).find(t => t.type === 'transfer');
    expect(transfer).toMatchObject({ envelopeId: 'e2', toEnvelopeId: 'e1', description: 'Transferencia' });
    expect(transfer!.notes).toBeUndefined();
  });

  it('asks for a valid amount', async () => {
    const { navigation } = await renderScreen(CreateTransferScreen, { envelopeId: 'e1' });
    await pickTo('Ocio (CRC)');
    await save();
    expect(await screen.findByText('Ingresa un monto válido.')).toBeTruthy();
    expect(navigation.goBack).not.toHaveBeenCalled();
  });

  it('asks for a destination', async () => {
    const { navigation } = await renderScreen(CreateTransferScreen, { envelopeId: 'e1' });
    await fireEvent.changeText(screen.getByLabelText('Monto (CRC)'), '100');
    await save();
    expect(await screen.findByText('Selecciona el sobre de origen y el de destino.')).toBeTruthy();
    expect(navigation.goBack).not.toHaveBeenCalled();
    expect((await storedTransactions()).filter(t => t.type === 'transfer')).toEqual([]);
  });

  it('clears the destination when it is picked as the source', async () => {
    await renderScreen(CreateTransferScreen, { envelopeId: 'e1' });
    await pickTo('Ocio (CRC)');
    await pickFrom('Ocio (CRC)');
    expect(screen.getByRole('button', { name: 'Hacia: Sobre de destino' })).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Monto (CRC)'), '100');
    await save();
    expect(await screen.findByText('Selecciona el sobre de origen y el de destino.')).toBeTruthy();
  });

  it('rejects the same envelope as source and destination', async () => {
    // A transfer edited from storage can point at itself; the form refuses to save it.
    const self = makeTransaction({ id: 'x1', type: 'transfer', envelopeId: 'e1', toEnvelopeId: 'e1', amount: 100 });
    await seedStorage({ envelopes: [food, fun], transactions: [self] });
    const { navigation } = await renderScreen(CreateTransferScreen, { envelopeId: 'e1', transaction: self });
    await save();
    expect(await screen.findByText('El sobre de origen y destino deben ser diferentes.')).toBeTruthy();
    expect(navigation.goBack).not.toHaveBeenCalled();
  });

  it('rejects envelopes in different currencies', async () => {
    await renderScreen(CreateTransferScreen, { envelopeId: 'e1' });
    await pickTo('Dólares (USD)');
    expect(screen.queryByText(/^Comida: /)).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Monto (CRC)'), '100');
    await save();
    expect(await screen.findByText('Los sobres deben tener la misma moneda.')).toBeTruthy();
  });

  it('shows the error from the store when the source no longer exists', async () => {
    const { navigation } = await renderScreen(CreateTransferScreen, { envelopeId: 'ghost' });
    await pickTo('Ocio (CRC)');
    await fireEvent.changeText(screen.getByLabelText('Monto (CRC)'), '100');
    await save();
    expect(await screen.findByText('Sobre no encontrado.')).toBeTruthy();
    expect(navigation.goBack).not.toHaveBeenCalled();
    expect((await storedTransactions()).filter(t => t.type === 'transfer')).toEqual([]);
  });

  it('edits an existing transfer', async () => {
    const transfer = makeTransaction({ id: 'tr1', type: 'transfer', envelopeId: 'e1', toEnvelopeId: 'e2', amount: 4000, description: 'Cubrir', notes: 'n' });
    await seedStorage({ envelopes: [food, fun, trip], transactions: [deposit, transfer] });
    const { navigation } = await renderScreen(CreateTransferScreen, { envelopeId: 'e1', transaction: transfer });
    expect(screen.getByText('Editar transferencia')).toBeTruthy();
    expect(screen.getByDisplayValue('4,000')).toBeTruthy();
    expect(screen.getByDisplayValue('Cubrir')).toBeTruthy();

    await pickTo('Viaje (CRC)');
    await fireEvent.changeText(screen.getByLabelText('Monto (CRC)'), '4500');
    await fireEvent.changeText(screen.getByLabelText('Notas (opcional)'), '');
    await save();

    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    const saved = (await storedTransactions()).find(t => t.id === 'tr1');
    expect(saved).toMatchObject({ envelopeId: 'e1', toEnvelopeId: 's1', amount: 4500, description: 'Cubrir' });
    expect(saved!.notes).toBeUndefined();
  });

  it('keeps editing a transfer whose destination was deleted', async () => {
    const orphan = makeTransaction({ id: 'tr2', type: 'transfer', envelopeId: 'e1', toEnvelopeId: undefined, amount: 700, description: 'Viejo' });
    await seedStorage({ envelopes: [food, fun], transactions: [orphan] });
    const { navigation } = await renderScreen(CreateTransferScreen, { envelopeId: 'e1', transaction: orphan });
    expect(screen.getByRole('button', { name: 'Hacia: Sobre eliminado' })).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Nota (opcional)'), '');
    await save();
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    const saved = (await storedTransactions()).find(t => t.id === 'tr2');
    expect(saved).toMatchObject({ amount: 700, description: 'Transferencia' });
    expect(saved!.toEnvelopeId).toBeUndefined();
  });

  it('reports a transfer that disappeared while editing', async () => {
    const gone = makeTransaction({ id: 'tr3', type: 'transfer', envelopeId: 'e1', toEnvelopeId: 'e2', amount: 100 });
    await seedStorage({ envelopes: [food, fun] });
    const { navigation } = await renderScreen(CreateTransferScreen, { envelopeId: 'e1', transaction: gone });
    await save();
    expect(await screen.findByText('Transferencia no encontrada.')).toBeTruthy();
    expect(navigation.goBack).not.toHaveBeenCalled();
  });

  it('goes back from the back button', async () => {
    const { navigation } = await renderScreen(CreateTransferScreen, { envelopeId: 'e1' });
    await fireEvent.press(screen.getByRole('button', { name: 'Volver' }));
    expect(navigation.goBack).toHaveBeenCalled();
  });
});
