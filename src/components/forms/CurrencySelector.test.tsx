jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { CurrencySelector } from './CurrencySelector';
import { AppProviders, seedStorage } from '../../test-utils/renderScreen';
import { Currency } from '../../types';

const renderSelector = async (props: Partial<React.ComponentProps<typeof CurrencySelector>> = {}) => {
  const onSelect = jest.fn();
  await render(<AppProviders><CurrencySelector value="CRC" onSelect={onSelect} {...props} /></AppProviders>);
  await screen.findByRole('button');
  return onSelect;
};

describe('CurrencySelector', () => {
  it('lists currencies in the app language and searches them', async () => {
    await seedStorage();
    const onSelect = await renderSelector({ label: 'Moneda' });
    expect(screen.getByRole('button', { name: 'Moneda: ₡ CRC — Colón costarricense' })).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: /^Moneda: / }));
    await fireEvent.changeText(screen.getByLabelText('Buscar…'), 'dólar');
    expect(screen.queryByRole('button', { name: '€ EUR — Euro' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: '$ USD — Dólar estadounidense' }));
    expect(onSelect).toHaveBeenCalledWith('USD');
  });

  it('uses English names when the app is in English', async () => {
    await seedStorage({ language: 'en' });
    await renderSelector({ label: 'Currency', value: 'USD' });
    expect(screen.getByRole('button', { name: 'Currency: $ USD — US dollar' })).toBeTruthy();
  });

  it('shows symbol and code in compact mode, or the raw code when unknown', async () => {
    await seedStorage();
    await renderSelector({ label: 'Moneda', compact: true, value: 'EUR' });
    expect(screen.getByText('€ EUR')).toBeTruthy();
    await screen.unmount();

    await renderSelector({ label: 'Moneda', compact: true, value: 'XYZ' as Currency });
    expect(screen.getByText('Seleccionar…')).toBeTruthy();
  });
});
