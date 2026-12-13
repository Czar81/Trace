jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { AssignIncomeScreen } from '../AssignIncomeScreen';
import { KEYS, makeEnvelope, readStored, renderScreen, seedStorage } from '../../../test-utils/renderScreen';
import { Transaction } from '../../../types';

const storedTransactions = async () => (await readStored<Transaction[]>(KEYS.transactions)) ?? [];

const envelopes = [
  makeEnvelope({ id: 'trip', name: 'Viaje', type: 'ahorro' }),
  makeEnvelope({ id: 'fund', name: 'Emergencias', type: 'ahorro' }),
  makeEnvelope({ id: 'usd', name: 'Dólares', type: 'ahorro', currency: 'USD' }),
  makeEnvelope({ id: 'food', name: 'Comida', type: 'gasto' }),
];
const incomeCategories = [
  { id: 'salary', name: 'Salario' },
  { id: 'extra', name: 'Extra' },
] as any;

const open = () => renderScreen(AssignIncomeScreen, undefined, 'AssignIncome');
const save = () => fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
const setTotal = (value: string) => fireEvent.changeText(screen.getByLabelText('Ingreso total (CRC)'), value);
const setPart = (name: string, value: string) => fireEvent.changeText(screen.getByLabelText(`Monto para ${name}`), value);

describe('AssignIncomeScreen', () => {
  beforeEach(() => seedStorage({ envelopes, incomeCategories }));

  it('only offers the savings envelopes of the chosen currency, sorted by name', async () => {
    await open();
    expect(screen.getByText('Repartir ingreso')).toBeTruthy();
    const names = screen.getAllByLabelText(/^Monto para /).map(input => input.props.accessibilityLabel);
    expect(names).toEqual(['Monto para Emergencias', 'Monto para Viaje']);
    expect(screen.queryByLabelText('Monto para Comida')).toBeNull();
  });

  it('splits an income across envelopes and records one income per envelope', async () => {
    const { navigation } = await open();
    await setTotal('100000');
    await fireEvent.changeText(screen.getByLabelText('Descripción'), '  Salario de octubre ');
    await setPart('Viaje', '30000');
    expect(screen.getByText('Por asignar')).toBeTruthy();
    expect(screen.getByText('₡70,000.00')).toBeTruthy();

    // "Resto" tops the envelope up with whatever is still unassigned.
    await fireEvent.press(screen.getAllByRole('button', { name: 'Resto' })[0]);
    expect(screen.getByLabelText('Monto para Emergencias').props.value).toBe('70000');
    expect(screen.getByText('₡0.00')).toBeTruthy();

    await save();
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    const saved = await storedTransactions();
    expect(saved).toHaveLength(2);
    expect(saved).toEqual(expect.arrayContaining([
      expect.objectContaining({ envelopeId: 'fund', type: 'income', amount: 70000, description: 'Salario de octubre', categoryId: 'salary' }),
      expect.objectContaining({ envelopeId: 'trip', type: 'income', amount: 30000, description: 'Salario de octubre', categoryId: 'salary' }),
    ]));
    expect(saved[0].date).toBe(saved[1].date);
  });

  it('uses a default description and the chosen category, skipping empty envelopes', async () => {
    const { navigation } = await open();
    await setTotal('5000');
    await setPart('Viaje', '2000');
    await fireEvent.press(screen.getByRole('button', { name: 'Categoría: Salario' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Extra' }));
    await save();

    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    expect(await storedTransactions()).toEqual([
      expect.objectContaining({ envelopeId: 'trip', amount: 2000, description: 'Ingreso repartido', categoryId: 'extra' }),
    ]);
  });

  it('asks for the total first', async () => {
    const { navigation } = await open();
    await setPart('Viaje', '100');
    await save();
    expect(screen.getByText('Ingresa el monto total.')).toBeTruthy();
    expect(navigation.goBack).not.toHaveBeenCalled();

    // Editing clears the error.
    await setTotal('100');
    expect(screen.queryByText('Ingresa el monto total.')).toBeNull();
  });

  it('asks to assign something to at least one envelope', async () => {
    await open();
    await setTotal('1000');
    await save();
    expect(screen.getByText('Asigna un monto a al menos un sobre.')).toBeTruthy();
    await setPart('Viaje', '10');
    expect(screen.queryByText('Asigna un monto a al menos un sobre.')).toBeNull();
  });

  it('refuses to assign more than the total', async () => {
    const { navigation } = await open();
    await setTotal('1000');
    await setPart('Viaje', '800');
    await setPart('Emergencias', '5a00');
    expect(screen.getByLabelText('Monto para Emergencias').props.value).toBe('500');
    expect(screen.getByText('Te pasaste por')).toBeTruthy();
    expect(screen.getByText('₡300.00')).toBeTruthy();

    // Nothing is left to fill with.
    await fireEvent.press(screen.getAllByRole('button', { name: 'Resto' })[1]);
    expect(screen.getByLabelText('Monto para Viaje').props.value).toBe('800');

    await save();
    expect(screen.getByText('Asignaste más que el ingreso total.')).toBeTruthy();
    expect(navigation.goBack).not.toHaveBeenCalled();
    expect(await storedTransactions()).toEqual([]);
  });

  it('leaves an empty envelope empty when there is nothing to fill', async () => {
    await open();
    await fireEvent.press(screen.getAllByRole('button', { name: 'Resto' })[0]);
    expect(screen.getByLabelText('Monto para Emergencias').props.value).toBe('');
  });

  it('switches currency, clearing the amounts and listing that currency only', async () => {
    const { navigation } = await open();
    await setTotal('1000');
    await setPart('Viaje', '500');
    await fireEvent.press(screen.getByRole('button', { name: /^Moneda: / }));
    await fireEvent.press(await screen.findByRole('button', { name: /USD/ }));

    expect(screen.getByLabelText('Monto para Dólares').props.value).toBe('');
    expect(screen.queryByLabelText('Monto para Viaje')).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Ingreso total (USD)'), '50');
    await setPart('Dólares', '50');
    await save();
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    expect(await storedTransactions()).toEqual([expect.objectContaining({ envelopeId: 'usd', amount: 50 })]);
  });

  it('explains when there are no savings envelopes in the currency', async () => {
    await seedStorage({ envelopes: [makeEnvelope({ id: 'food', type: 'gasto' })] });
    await open();
    expect(screen.getByText('No hay sobres de ahorro en esta moneda.')).toBeTruthy();
  });

  it('goes back without saving', async () => {
    const { navigation } = await open();
    await setTotal('1000');
    await fireEvent.press(screen.getByRole('button', { name: 'Volver' }));
    expect(navigation.goBack).toHaveBeenCalled();
    expect(await storedTransactions()).toEqual([]);
  });
});
