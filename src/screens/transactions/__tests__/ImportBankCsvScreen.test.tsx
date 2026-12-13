jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
const mockGetDocument = jest.fn();
jest.mock('expo-document-picker', () => ({ getDocumentAsync: (...args: unknown[]) => mockGetDocument(...args) }));
const mockReadFile = jest.fn();
jest.mock('expo-file-system/legacy', () => ({ readAsStringAsync: (uri: string) => mockReadFile(uri) }));

import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { ImportBankCsvScreen } from '../ImportBankCsvScreen';
import { KEYS, makeEnvelope, makeTransaction, readStored, renderScreen, seedStorage } from '../../../test-utils/renderScreen';
import { Transaction } from '../../../types';

const storedTransactions = async () => (await readStored<Transaction[]>(KEYS.transactions)) ?? [];

const food = makeEnvelope({ id: 'e1', name: 'Comida' });
const trip = makeEnvelope({ id: 's1', name: 'Viaje', type: 'ahorro' });
const loan = makeEnvelope({ id: 'd1', name: 'Préstamo', type: 'deuda' });
const categories = [{ id: 'c1', name: 'Supermercado' }, { id: 'c2', name: 'Otros gastos' }];
const incomeCategories = [{ id: 'i1', name: 'Salario' }, { id: 'i2', name: 'Otros ingresos' }];
const paymentMethods = [{ id: 'pm1', name: 'Efectivo' }, { id: 'pm2', name: 'Débito' }];
// Already in the app: the café line of the statement must be skipped as a duplicate.
const existingCafe = makeTransaction({ id: 'old', envelopeId: 'e1', type: 'expense', amount: 1500, description: 'Café', date: new Date(2026, 11, 7, 9).toISOString() });

const CSV = [
  'Fecha,Detalle,Monto',
  '05/12/2026,Supermercado,-25000',
  '06/12/2026,Salario,500000',
  '07/12/2026,Café,-1500',
  'sin fecha,Malo,abc',
  '08/12/2026,,-300',
].join('\n');

const pickCsv = async (text: string, name = 'estado.csv') => {
  mockGetDocument.mockResolvedValueOnce({ canceled: false, assets: [{ uri: 'file:///cache/' + name, name }] });
  mockReadFile.mockResolvedValueOnce(text);
  await fireEvent.press(screen.getByRole('button', { name: /Elegir archivo CSV|\.csv$/ }));
};
const pick = async (trigger: RegExp, option: string) => {
  await fireEvent.press(screen.getByRole('button', { name: trigger }));
  await fireEvent.press(screen.getByRole('button', { name: option }));
};
const importButton = () => screen.getByRole('button', { name: 'Importar' });

describe('ImportBankCsvScreen', () => {
  beforeEach(async () => {
    mockGetDocument.mockReset();
    mockReadFile.mockReset();
    await seedStorage({ envelopes: [food, trip, loan], categories, incomeCategories, paymentMethods, transactions: [existingCafe] });
  });

  it('previews a statement and imports its new movements', async () => {
    await renderScreen(ImportBankCsvScreen);
    expect(screen.getByText('Importar CSV del banco')).toBeTruthy();
    await pickCsv(CSV);

    expect(await screen.findByRole('button', { name: 'estado.csv' })).toBeTruthy();
    expect(mockReadFile).toHaveBeenCalledWith('file:///cache/estado.csv');
    // Columns are guessed from the headers.
    expect(screen.getByRole('button', { name: 'Columna de fecha: Fecha' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Columna de descripción: Detalle' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Columna de monto: Monto' })).toBeTruthy();
    // Nothing to import until an envelope is chosen.
    expect(importButton().props.accessibilityState).toMatchObject({ disabled: true });

    await fireEvent.press(screen.getByRole('button', { name: 'Sobre destino: Selecciona un sobre' }));
    expect(screen.queryByRole('button', { name: 'Préstamo (CRC)' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Comida (CRC)' }));

    expect(screen.getByText('3 movimientos para importar')).toBeTruthy();
    expect(screen.getByText('Gastos: ₡25,300.00')).toBeTruthy();
    expect(screen.getByText('Ingresos: ₡500,000.00')).toBeTruthy();
    expect(screen.getByText('1 ya existen y se omiten')).toBeTruthy();
    expect(screen.getByText('1 filas sin fecha o monto válido se omiten')).toBeTruthy();

    await pick(/^Categoría de gastos: /, 'Otros gastos');
    await pick(/^Categoría de ingresos: /, 'Otros ingresos');
    await pick(/^Método de pago: /, 'Débito');
    await fireEvent.press(importButton());

    expect(await screen.findByText('Se importaron 3 movimientos.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Elegir archivo CSV' })).toBeTruthy();
    expect(screen.queryByText('3 movimientos para importar')).toBeNull();

    const imported = (await storedTransactions()).filter(t => t.id !== 'old');
    expect(imported).toHaveLength(3);
    expect(imported).toEqual(expect.arrayContaining([
      expect.objectContaining({ envelopeId: 'e1', type: 'expense', amount: 25000, description: 'Supermercado', categoryId: 'c2', paymentMethodId: 'pm2' }),
      expect.objectContaining({ envelopeId: 'e1', type: 'income', amount: 500000, description: 'Salario', categoryId: 'i2' }),
      // A row without description gets the default concept.
      expect.objectContaining({ type: 'expense', amount: 300, description: 'Gasto' }),
    ]));
    const income = imported.find(t => t.type === 'income')!;
    expect(income.paymentMethodId).toBeUndefined();
    expect(new Date(income.date).getDate()).toBe(6);
  });

  it('inverts signs for banks that show expenses as positive', async () => {
    await renderScreen(ImportBankCsvScreen);
    await pickCsv(CSV);
    await pick(/^Sobre destino: /, 'Viaje (CRC)');
    expect(screen.getByText('Ingresos: ₡500,000.00')).toBeTruthy();

    await fireEvent(screen.getByLabelText('Invertir signos'), 'valueChange', true);
    expect(screen.getByText('Gastos: ₡500,000.00')).toBeTruthy();
    expect(screen.getByText('Ingresos: ₡26,800.00')).toBeTruthy();
    expect(screen.queryByText(/ya existen/)).toBeNull();

    await fireEvent.press(importButton());
    expect(await screen.findByText('Se importaron 4 movimientos.')).toBeTruthy();
    const salary = (await storedTransactions()).find(t => t.description === 'Salario')!;
    expect(salary).toMatchObject({ envelopeId: 's1', type: 'expense', amount: 500000, categoryId: 'c1', paymentMethodId: 'pm1' });
  });

  it('lets the user map columns that could not be guessed', async () => {
    await renderScreen(ImportBankCsvScreen);
    await pickCsv(['A;B;', '2026-12-01;Luz;-12000'].join('\n'));
    expect(await screen.findByRole('button', { name: 'Columna de fecha: Selecciona la columna' })).toBeTruthy();
    await pick(/^Sobre destino: /, 'Comida (CRC)');
    expect(importButton().props.accessibilityState).toMatchObject({ disabled: true });

    await pick(/^Columna de fecha: /, 'A');
    await pick(/^Columna de descripción: /, 'B');
    // A text column as amount leaves nothing to import.
    await pick(/^Columna de monto: /, 'B');
    expect(screen.getByText('0 movimientos para importar')).toBeTruthy();
    expect(screen.getByText('1 filas sin fecha o monto válido se omiten')).toBeTruthy();
    expect(importButton().props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(importButton());
    expect(screen.queryByText(/Se importaron/)).toBeNull();

    // A column without a header is offered by its position.
    await pick(/^Columna de monto: /, '#3');
    expect(screen.getByText('1 movimientos para importar')).toBeTruthy();
    await fireEvent.press(importButton());
    expect(await screen.findByText('Se importaron 1 movimientos.')).toBeTruthy();
    expect((await storedTransactions()).find(t => t.description === 'Luz')).toMatchObject({ type: 'expense', amount: 12000 });
  });

  it('does nothing when the picker is cancelled', async () => {
    await renderScreen(ImportBankCsvScreen);
    mockGetDocument.mockResolvedValueOnce({ canceled: true, assets: null });
    await fireEvent.press(screen.getByRole('button', { name: 'Elegir archivo CSV' }));
    await waitFor(() => expect(mockGetDocument).toHaveBeenCalled());
    expect(mockReadFile).not.toHaveBeenCalled();
    expect(screen.queryByText('Columna de fecha')).toBeNull();
  });

  it('reports an empty file', async () => {
    await renderScreen(ImportBankCsvScreen);
    await pickCsv('Fecha,Detalle,Monto\n');
    expect(await screen.findByText('El archivo está vacío o no se pudo leer como CSV.')).toBeTruthy();
    expect(screen.queryByText('Columna de fecha')).toBeNull();
  });

  it('reports a file that cannot be read, and clears the error on the next pick', async () => {
    await renderScreen(ImportBankCsvScreen);
    mockGetDocument.mockResolvedValueOnce({ canceled: false, assets: [{ uri: 'file:///x.csv', name: 'x.csv' }] });
    mockReadFile.mockRejectedValueOnce(new Error('denied'));
    await fireEvent.press(screen.getByRole('button', { name: 'Elegir archivo CSV' }));
    expect(await screen.findByText('No se pudo abrir el archivo.')).toBeTruthy();

    await pickCsv(CSV);
    await waitFor(() => expect(screen.queryByText('No se pudo abrir el archivo.')).toBeNull());
    expect(screen.getByText('Columna de fecha')).toBeTruthy();
  });

  it('goes back', async () => {
    const { navigation } = await renderScreen(ImportBankCsvScreen);
    await fireEvent.press(screen.getByRole('button', { name: 'Volver' }));
    expect(navigation.goBack).toHaveBeenCalled();
  });
});
