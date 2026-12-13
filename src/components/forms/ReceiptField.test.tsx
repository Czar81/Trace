jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('expo-file-system/legacy', () => ({
  documentDirectory: 'file:///docs/',
  makeDirectoryAsync: jest.fn(async () => {}),
  copyAsync: jest.fn(async () => {}),
}));
const mockPermission = jest.fn();
const mockCamera = jest.fn();
const mockLibrary = jest.fn();
jest.mock('expo-image-picker', () => ({
  MediaTypeOptions: { Images: 'Images' },
  requestCameraPermissionsAsync: () => mockPermission(),
  launchCameraAsync: (...args: unknown[]) => mockCamera(...args),
  launchImageLibraryAsync: (...args: unknown[]) => mockLibrary(...args),
}));

import React, { useState } from 'react';
import { Alert } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ReceiptField } from './ReceiptField';
import { AppProviders, seedStorage } from '../../test-utils/renderScreen';

const Harness = ({ initial, onChange }: { initial: string[]; onChange: jest.Mock }) => {
  const [uris, setUris] = useState(initial);
  return <ReceiptField value={uris} onChange={next => { setUris(next); onChange(next); }} />;
};

const renderField = async (initial: string[] = []) => {
  const onChange = jest.fn();
  await render(<AppProviders><Harness initial={initial} onChange={onChange} /></AppProviders>);
  await screen.findByText('Fotos del recibo (opcional)');
  return onChange;
};

describe('ReceiptField', () => {
  beforeEach(async () => {
    mockPermission.mockReset();
    mockCamera.mockReset();
    mockLibrary.mockReset();
    await seedStorage();
  });

  it('takes a photo and copies it into the receipts folder', async () => {
    mockPermission.mockResolvedValueOnce({ granted: true });
    mockCamera.mockResolvedValueOnce({ canceled: false, assets: [{ uri: 'file:///cache/shot.jpeg' }] });
    const onChange = await renderField();
    await fireEvent.press(screen.getByRole('button', { name: 'Tomar foto' }));
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
    expect(onChange.mock.calls[0][0]).toEqual([expect.stringMatching(/^file:\/\/\/docs\/receipts\/.+\.jpeg$/)]);
    expect(screen.getByRole('imagebutton', { name: 'Ver foto 1 del recibo' })).toBeTruthy();
  });

  it('explains when camera access is denied', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    mockPermission.mockResolvedValueOnce({ granted: false });
    const onChange = await renderField();
    await fireEvent.press(screen.getByRole('button', { name: 'Tomar foto' }));
    await waitFor(() => expect(alert).toHaveBeenCalledWith('Se necesita permiso de la cámara para tomar la foto.'));
    expect(mockCamera).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
    alert.mockRestore();
  });

  it('adds several photos from the gallery after the existing ones', async () => {
    mockLibrary.mockResolvedValueOnce({ canceled: false, assets: [{ uri: 'file:///cache/a.png' }, { uri: 'file:///cache/b' }] });
    const onChange = await renderField(['file:///docs/receipts/old.jpg']);
    await fireEvent.press(screen.getByRole('button', { name: 'Galería' }));
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
    const [next] = onChange.mock.calls[0];
    expect(next).toHaveLength(3);
    expect(next[0]).toBe('file:///docs/receipts/old.jpg');
    expect(next[1]).toMatch(/\.png$/);
    // Files without an image extension are stored as .jpg.
    expect(next[2]).toMatch(/\.jpg$/);
    expect(mockLibrary).toHaveBeenCalledWith(expect.objectContaining({ allowsMultipleSelection: true }));
  });

  it('ignores a cancelled pick', async () => {
    mockLibrary.mockResolvedValueOnce({ canceled: true, assets: [] });
    const onChange = await renderField();
    await fireEvent.press(screen.getByRole('button', { name: 'Galería' }));
    await waitFor(() => expect(mockLibrary).toHaveBeenCalled());
    expect(onChange).not.toHaveBeenCalled();
  });

  it('removes a photo', async () => {
    const onChange = await renderField(['file:///docs/receipts/1.jpg', 'file:///docs/receipts/2.jpg']);
    await fireEvent.press(screen.getAllByRole('button', { name: 'Quitar foto' })[0]);
    expect(onChange).toHaveBeenCalledWith(['file:///docs/receipts/2.jpg']);
    expect(screen.queryByRole('imagebutton', { name: 'Ver foto 2 del recibo' })).toBeNull();
  });

  it('opens a photo in the viewer and closes it', async () => {
    await renderField(['file:///docs/receipts/1.jpg', 'file:///docs/receipts/2.jpg']);
    expect(screen.queryByText('2 / 2')).toBeNull();
    await fireEvent.press(screen.getByRole('imagebutton', { name: 'Ver foto 2 del recibo' }));
    expect(screen.getByText('2 / 2')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByText('2 / 2')).toBeNull();
  });
});
