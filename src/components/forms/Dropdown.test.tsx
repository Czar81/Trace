jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import React, { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Dropdown, DropdownOption } from './Dropdown';
import { AppProviders, seedStorage } from '../../test-utils/renderScreen';

const fruits: DropdownOption[] = [
  { label: 'Manzana', value: 'apple' },
  { label: 'Banano', value: 'banana' },
  { label: 'Cereza', value: 'cherry' },
];

/** Keeps the selection in state so the trigger reflects each pick, like the screens do. */
const Harness = ({ onSelect = jest.fn(), initial = '', ...props }: Partial<React.ComponentProps<typeof Dropdown>> & { initial?: string }) => {
  const [value, setValue] = useState(initial);
  return (
    <Dropdown
      options={fruits}
      {...props}
      value={value}
      onSelect={v => { setValue(v); onSelect(v); }}
    />
  );
};

const renderDropdown = async (props: React.ComponentProps<typeof Harness> = {}) => {
  await render(<AppProviders><Harness {...props} /></AppProviders>);
  await screen.findByRole('button');
};

describe('Dropdown', () => {
  beforeEach(() => seedStorage());

  it('shows the default placeholder and picks an option', async () => {
    const onSelect = jest.fn();
    await renderDropdown({ label: 'Fruta', onSelect });
    expect(screen.getByText('Fruta')).toBeTruthy();
    const trigger = screen.getByRole('button', { name: 'Fruta: Seleccionar…' });

    await fireEvent.press(trigger);
    // The sheet repeats the label as its title.
    expect(screen.getAllByText('Fruta')).toHaveLength(2);
    await fireEvent.press(screen.getByRole('button', { name: 'Banano' }));

    expect(onSelect).toHaveBeenCalledWith('banana');
    expect(screen.getByRole('button', { name: 'Fruta: Banano' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cereza' })).toBeNull();
  });

  it('marks the selected option and closes from the backdrop without picking', async () => {
    const onSelect = jest.fn();
    await renderDropdown({ label: 'Fruta', initial: 'cherry', placeholder: 'Elige', onSelect });
    await fireEvent.press(screen.getByRole('button', { name: 'Fruta: Cereza' }));
    expect(screen.getByRole('button', { name: 'Cereza' }).props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByRole('button', { name: 'Manzana' }).props.accessibilityState).toMatchObject({ selected: false });
    await fireEvent.press(screen.getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('button', { name: 'Manzana' })).toBeNull();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('uses a custom placeholder and has no accessible label without a label', async () => {
    await renderDropdown({ placeholder: 'Elige una fruta' });
    expect(screen.getByText('Elige una fruta')).toBeTruthy();
    expect(screen.getByRole('button').props.accessibilityLabel).toBeUndefined();
  });

  it('groups options under section headers', async () => {
    const grouped: DropdownOption[] = [
      { label: 'Comida', value: 'e1', group: 'Gastos' },
      { label: 'Viaje', value: 's1', group: 'Ahorros' },
      { label: 'Casa', value: 'e2', group: 'Gastos' },
    ];
    await renderDropdown({ label: 'Sobre', options: grouped });
    await fireEvent.press(screen.getByRole('button', { name: 'Sobre: Seleccionar…' }));
    expect(screen.getByText('Gastos')).toBeTruthy();
    expect(screen.getByText('Ahorros')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Casa' }));
    expect(screen.getByRole('button', { name: 'Sobre: Casa' })).toBeTruthy();
  });

  it('filters searchable options and resets the search after a pick', async () => {
    await renderDropdown({ label: 'Fruta', searchable: true });
    await fireEvent.press(screen.getByRole('button', { name: 'Fruta: Seleccionar…' }));
    await fireEvent.changeText(screen.getByLabelText('Buscar…'), 'AN');
    expect(screen.getByRole('button', { name: 'Manzana' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Banano' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cereza' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Banano' }));

    await fireEvent.press(screen.getByRole('button', { name: 'Fruta: Banano' }));
    expect(screen.getByLabelText('Buscar…').props.value).toBe('');
    expect(screen.getByRole('button', { name: 'Cereza' })).toBeTruthy();
  });

  it('shows the short label in compact mode and keeps the label for the sheet only', async () => {
    await renderDropdown({ label: 'Moneda', compact: true, compactLabel: 'MAN', initial: 'apple' });
    expect(screen.getByText('MAN')).toBeTruthy();
    expect(screen.queryByText('Moneda')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Moneda: Manzana' }));
    expect(screen.getByText('Moneda')).toBeTruthy();
  });

  it('shows the full label in compact mode without a short label', async () => {
    await renderDropdown({ label: 'Moneda', compact: true, initial: 'apple' });
    expect(screen.getByText('Manzana')).toBeTruthy();
  });
});
