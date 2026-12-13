jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { CategoriesSettingsScreen } from '../CategoriesSettingsScreen';
import { KEYS, readStored, renderScreen, seedStorage } from '../../../test-utils/renderScreen';
import { TransactionCategory } from '../../../types';

const stored = (key: string) => readStored<TransactionCategory[]>(key);

describe('CategoriesSettingsScreen', () => {
  beforeEach(() =>
    seedStorage({
      categories: [{ id: 'c1', name: 'Super' }, { id: 'c2', name: 'Gasolina' }],
      incomeCategories: [{ id: 'inc-1', name: 'Salario' }],
    }),
  );

  it('lists expense and income categories in their own groups', async () => {
    await renderScreen(CategoriesSettingsScreen);
    expect(screen.getByText('Categorías existentes')).toBeTruthy();
    expect(screen.getByText('Categorías de ingresos existentes')).toBeTruthy();
    expect(screen.getByText('Gastos')).toBeTruthy();
    expect(screen.getByText('Ingresos')).toBeTruthy();
    expect(screen.getByText('Super')).toBeTruthy();
    expect(screen.getByText('Salario')).toBeTruthy();
  });

  it('adds a trimmed expense category with the add button', async () => {
    await renderScreen(CategoriesSettingsScreen);
    const input = screen.getByLabelText('Agregar categoría');
    await fireEvent.changeText(input, '  Ropa  ');
    await fireEvent.press(screen.getAllByRole('button', { name: 'Agregar' })[0]);

    await waitFor(async () => expect((await stored(KEYS.categories))!.map(c => c.name)).toEqual(['Super', 'Gasolina', 'Ropa']));
    expect(screen.getByText('Ropa')).toBeTruthy();
    expect(input).toHaveDisplayValue('');
  });

  it('adds an income category from the keyboard with a prefixed id', async () => {
    await renderScreen(CategoriesSettingsScreen);
    const input = screen.getByLabelText('Agregar categoría de ingreso');
    await fireEvent.changeText(input, 'Bonos');
    await fireEvent(input, 'submitEditing');

    await waitFor(async () => expect(await stored(KEYS.incomeCategories)).toHaveLength(2));
    const added = (await stored(KEYS.incomeCategories))![1];
    expect(added.name).toBe('Bonos');
    expect(added.id).toMatch(/^inc-/);
    expect((await stored(KEYS.categories))).toHaveLength(2);
  });

  it('ignores a blank name', async () => {
    await renderScreen(CategoriesSettingsScreen);
    await fireEvent.changeText(screen.getByLabelText('Agregar categoría'), '   ');
    await fireEvent.press(screen.getAllByRole('button', { name: 'Agregar' })[0]);
    expect(await stored(KEYS.categories)).toHaveLength(2);
  });

  it('deletes a category after confirming', async () => {
    await renderScreen(CategoriesSettingsScreen);
    await fireEvent.press(screen.getByRole('button', { name: 'Eliminar "Gasolina"' }));
    expect(screen.getByText('Esta acción no se puede deshacer.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Eliminar' }));

    await waitFor(async () => expect((await stored(KEYS.categories))!.map(c => c.id)).toEqual(['c1']));
    await waitFor(() => expect(screen.queryByText('Gasolina')).toBeNull());
  });

  it('keeps a category when the delete is cancelled', async () => {
    await renderScreen(CategoriesSettingsScreen);
    await fireEvent.press(screen.getByRole('button', { name: 'Eliminar "Salario"' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByText('Esta acción no se puede deshacer.')).toBeNull());
    expect(await stored(KEYS.incomeCategories)).toHaveLength(1);
    expect(screen.getByText('Salario')).toBeTruthy();
  });

  it('deletes an income category', async () => {
    await renderScreen(CategoriesSettingsScreen);
    await fireEvent.press(screen.getByRole('button', { name: 'Eliminar "Salario"' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Eliminar' }));
    await waitFor(async () => expect(await stored(KEYS.incomeCategories)).toEqual([]));
  });

  it('opens the help and goes back', async () => {
    const { navigation } = await renderScreen(CategoriesSettingsScreen);
    await fireEvent.press(screen.getByRole('button', { name: 'Ayuda' }));
    expect(screen.getByText(/Las categorías te ayudan a ver en qué gastas/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Volver' }));
    expect(navigation.goBack).toHaveBeenCalled();
  });
});
