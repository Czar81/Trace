import React from 'react';
import { Dimensions, Text } from 'react-native';
import * as Haptics from 'expo-haptics';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { ActionMenu } from './ActionMenu';
import { ConfirmDialog } from './ConfirmDialog';
import { EmptyState } from './EmptyState';
import { HelpButton } from './HelpButton';
import { ReceiptViewer } from './ReceiptViewer';
import { MENU_ENTERING, SHEET_ENTERING } from './menuMotion';

jest.mock('expo-haptics', () => ({
  notificationAsync: jest.fn(),
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}));
jest.mock('../../context/LanguageContext', () => ({
  useTranslation: () => ({ t: require('../../i18n').translateDefault }),
}));
jest.mock('../../context/ThemeContext', () => ({
  useTheme: () => {
    const { THEMES, DEFAULT_THEME_ID } = require('../../theme/colors');
    return { colors: THEMES[DEFAULT_THEME_ID].colors };
  },
}));

beforeEach(() => jest.clearAllMocks());

describe('menuMotion', () => {
  it('defines the menu and sheet entrance animations', () => {
    expect(MENU_ENTERING).toBeDefined();
    expect(SHEET_ENTERING).toBeDefined();
  });
});

describe('ActionMenu', () => {
  it('closes the menu and runs the pressed item', async () => {
    const onClose = jest.fn();
    const edit = jest.fn();
    const remove = jest.fn();
    await render(
      <ActionMenu
        visible
        onClose={onClose}
        items={[
          { label: 'Editar', onPress: edit, icon: <Text>icono</Text> },
          { label: 'Eliminar', onPress: remove, destructive: true },
        ]}
      />,
    );
    expect(screen.getByText('icono')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Eliminar' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledTimes(1);
    expect(edit).not.toHaveBeenCalled();
  });

  it('closes from the scrim without running an item', async () => {
    const onClose = jest.fn();
    const edit = jest.fn();
    await render(<ActionMenu visible onClose={onClose} items={[{ label: 'Editar', onPress: edit }]} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Cerrar' }));
    expect(onClose).toHaveBeenCalled();
    expect(edit).not.toHaveBeenCalled();
  });

  it('renders nothing while hidden', async () => {
    await render(<ActionMenu visible={false} onClose={jest.fn()} items={[{ label: 'Editar', onPress: jest.fn() }]} />);
    expect(screen.queryByText('Editar')).toBeNull();
  });
});

describe('ConfirmDialog', () => {
  it('uses the default labels and calls back on confirm and cancel', async () => {
    const onConfirm = jest.fn();
    const onCancel = jest.fn();
    await render(<ConfirmDialog visible title="¿Seguro?" onConfirm={onConfirm} onCancel={onCancel} />);
    expect(screen.getByText('¿Seguro?')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Confirmar' }));
    expect(onConfirm).toHaveBeenCalled();
    expect(Haptics.notificationAsync).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onCancel).toHaveBeenCalled();
  });

  it('gives a warning haptic on a destructive confirm', async () => {
    const onConfirm = jest.fn();
    await render(<ConfirmDialog visible destructive title="Borrar" message="No se puede deshacer" confirmLabel="Borrar todo" onConfirm={onConfirm} onCancel={jest.fn()} />);
    expect(screen.getByText('No se puede deshacer')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Borrar todo' }));
    expect(Haptics.notificationAsync).toHaveBeenCalledWith('warning');
    expect(onConfirm).toHaveBeenCalled();
  });

  it('still confirms when haptics are unavailable', async () => {
    (Haptics.notificationAsync as jest.Mock).mockImplementation(() => {
      throw new Error('no haptics');
    });
    const onConfirm = jest.fn();
    await render(<ConfirmDialog visible destructive title="Borrar" onConfirm={onConfirm} onCancel={jest.fn()} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Confirmar' }));
    expect(onConfirm).toHaveBeenCalled();
  });

  it('hides the cancel button for an empty cancel label', async () => {
    await render(<ConfirmDialog visible title="Listo" cancelLabel="" confirmLabel="Aceptar" onConfirm={jest.fn()} onCancel={jest.fn()} />);
    expect(screen.getAllByRole('button').map(b => b.props.accessibilityLabel ?? '')).not.toContain('Cancelar');
    expect(screen.queryByText('Cancelar')).toBeNull();
    expect(screen.getByRole('button', { name: 'Aceptar' })).toBeTruthy();
  });
});

describe('EmptyState', () => {
  it('shows a message, a hint and a call to action', async () => {
    const onPress = jest.fn();
    await render(<EmptyState message="Sin sobres" hint="Crea el primero" ctaLabel="Crear sobre" onPress={onPress} />);
    expect(screen.getByText('Sin sobres')).toBeTruthy();
    expect(screen.getByText('Crea el primero')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Crear sobre' }));
    expect(onPress).toHaveBeenCalled();
  });

  it('shows no button without a handler', async () => {
    await render(<EmptyState message="Sin datos" ctaLabel="Crear" />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByText('Crear')).toBeNull();
  });
});

describe('HelpButton', () => {
  it('opens the help text and closes it', async () => {
    await render(<HelpButton title="help.reports.title" body="help.reports.body" />);
    expect(screen.queryByText(/Aquí ves en qué gastas/)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Ayuda' }));
    expect(screen.getByText('Reportes')).toBeTruthy();
    expect(screen.getByText(/Aquí ves en qué gastas/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Entendido' }));
    expect(screen.queryByText(/Aquí ves en qué gastas/)).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Ayuda' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByText(/Aquí ves en qué gastas/)).toBeNull();
  });
});

describe('ReceiptViewer', () => {
  const uris = ['file:///r1.jpg', 'file:///r2.jpg', 'file:///r3.jpg'];

  it('pages through several receipts with a counter', async () => {
    await render(<ReceiptViewer uris={uris} initialIndex={1} onClose={jest.fn()} />);
    expect(screen.getByText('2 / 3')).toBeTruthy();
    const { container } = screen;
    const pages = container.queryAll(node => node.props.pagingEnabled === true && typeof node.type === 'string')[0];
    const { width } = Dimensions.get('window');
    await fireEvent(pages, 'momentumScrollEnd', { nativeEvent: { contentOffset: { x: width * 2, y: 0 } } });
    expect(screen.getByText('3 / 3')).toBeTruthy();
  });

  it('closes from the close button', async () => {
    const onClose = jest.fn();
    await render(<ReceiptViewer uris={['file:///r1.jpg']} onClose={onClose} />);
    expect(screen.queryByText(/\//)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Cerrar' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('is hidden without receipts', async () => {
    await render(<ReceiptViewer uris={[]} onClose={jest.fn()} />);
    expect(screen.queryByRole('button', { name: 'Cerrar' })).toBeNull();
  });
});
