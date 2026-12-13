jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
const mockLibrary = jest.fn();
jest.mock('expo-image-picker', () => ({
  MediaTypeOptions: { Images: 'Images' },
  launchImageLibraryAsync: (...args: unknown[]) => mockLibrary(...args),
}));

import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { IconPicker } from './IconPicker';
import { AppProviders, seedStorage } from '../../test-utils/renderScreen';

const renderPicker = async (props: Partial<React.ComponentProps<typeof IconPicker>> = {}) => {
  const handlers = { onSelectIcon: jest.fn(), onSelectImage: jest.fn(), onClose: jest.fn() };
  await render(
    <AppProviders>
      <IconPicker visible selectedIcon="cat" color="#4F7CFF" {...handlers} {...props} />
    </AppProviders>,
  );
  await screen.findByText('Iconos');
  return handlers;
};

describe('IconPicker', () => {
  beforeEach(async () => {
    mockLibrary.mockReset();
    await seedStorage();
  });

  it('lists icons by category and marks the selected one', async () => {
    await renderPicker();
    expect(screen.getByText('Animales')).toBeTruthy();
    expect(screen.getByText('Archivos')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ícono: cat' }).props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByRole('button', { name: 'Ícono: fish bowl' }).props.accessibilityState).toMatchObject({ selected: false });
  });

  it('picks an icon and closes', async () => {
    const { onSelectIcon, onClose } = await renderPicker();
    await fireEvent.press(screen.getByRole('button', { name: 'Ícono: dog' }));
    expect(onSelectIcon).toHaveBeenCalledWith('dog');
    expect(onClose).toHaveBeenCalled();
  });

  it('marks no icon when a custom image is in use', async () => {
    await renderPicker({ selectedImageUri: 'file:///img.png' });
    expect(screen.getByRole('button', { name: 'Ícono: cat' }).props.accessibilityState).toMatchObject({ selected: false });
  });

  it('uses an image from the gallery', async () => {
    mockLibrary.mockResolvedValueOnce({ canceled: false, assets: [{ uri: 'file:///picked.jpg' }] });
    const { onSelectImage, onClose } = await renderPicker();
    await fireEvent.press(screen.getByRole('button', { name: 'Subir imagen propia' }));
    await waitFor(() => expect(onSelectImage).toHaveBeenCalledWith('file:///picked.jpg'));
    expect(onClose).toHaveBeenCalled();
    expect(mockLibrary).toHaveBeenCalledWith(expect.objectContaining({ allowsEditing: true, aspect: [1, 1] }));
  });

  it('keeps the sheet open when the gallery is cancelled', async () => {
    mockLibrary.mockResolvedValueOnce({ canceled: true, assets: null });
    const { onSelectImage, onClose } = await renderPicker();
    await fireEvent.press(screen.getByRole('button', { name: 'Subir imagen propia' }));
    await waitFor(() => expect(mockLibrary).toHaveBeenCalled());
    expect(onSelectImage).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes from the backdrop', async () => {
    const { onClose, onSelectIcon } = await renderPicker();
    await fireEvent.press(screen.getByRole('button', { name: 'Cerrar' }));
    expect(onClose).toHaveBeenCalled();
    expect(onSelectIcon).not.toHaveBeenCalled();
  });

  it('renders nothing while hidden', async () => {
    await render(
      <AppProviders>
        <IconPicker visible={false} selectedIcon="cat" color="#fff" onSelectIcon={jest.fn()} onSelectImage={jest.fn()} onClose={jest.fn()} />
      </AppProviders>,
    );
    await waitFor(() => expect(screen.queryByText('Iconos')).toBeNull());
  });
});
