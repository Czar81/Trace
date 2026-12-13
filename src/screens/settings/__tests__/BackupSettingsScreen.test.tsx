jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

const mockWrite = jest.fn();
const mockReadDir = jest.fn();
const mockDelete = jest.fn();
const mockReadFile = jest.fn();
jest.mock('expo-file-system/legacy', () => ({
  documentDirectory: 'file:///docs/',
  writeAsStringAsync: (...a: any[]) => mockWrite(...a),
  readDirectoryAsync: (...a: any[]) => mockReadDir(...a),
  deleteAsync: (...a: any[]) => mockDelete(...a),
  readAsStringAsync: (...a: any[]) => mockReadFile(...a),
  EncodingType: { UTF8: 'utf8' },
  StorageAccessFramework: { createFileAsync: jest.fn(), readDirectoryAsync: jest.fn(), requestDirectoryPermissionsAsync: jest.fn() },
}));
const mockIsAvailable = jest.fn();
const mockShare = jest.fn();
jest.mock('expo-sharing', () => ({
  isAvailableAsync: () => mockIsAvailable(),
  shareAsync: (...a: any[]) => mockShare(...a),
}));
const mockGetDocument = jest.fn();
jest.mock('expo-document-picker', () => ({ getDocumentAsync: (...a: any[]) => mockGetDocument(...a) }));
// Backup folders only exist on Android; let each test choose.
let mockCanUseFolder = false;
const mockPickFolder = jest.fn();
jest.mock('../../../services/backup/autoBackup', () => {
  const actual = jest.requireActual('../../../services/backup/autoBackup');
  // Defined as a getter (not spread) so it is read when the screen renders.
  return Object.defineProperties(
    { ...actual, __esModule: true, pickBackupFolder: () => mockPickFolder() },
    { canUseBackupFolder: { get: () => mockCanUseFolder } },
  );
});

import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { BackupSettingsScreen } from '../BackupSettingsScreen';
import { KEYS, makeEnvelope, makeTransaction, readStored, renderScreen, seedStorage } from '../../../test-utils/renderScreen';
import { Transaction } from '../../../types';

const AUTO = {
  enabled: '@trace_auto_backup_enabled',
  interval: '@trace_auto_backup_interval_days',
  lastSuccess: '@trace_auto_backup_last_success_at',
  lastError: '@trace_auto_backup_last_error',
  folder: '@trace_auto_backup_folder_uri',
};

const seedAuto = async (values: Partial<Record<keyof typeof AUTO, unknown>>) => {
  await AsyncStorage.multiSet(Object.entries(values).map(([k, v]) => [AUTO[k as keyof typeof AUTO], JSON.stringify(v)]));
};

const recent = new Date().toISOString();

const seedData = () =>
  seedStorage({
    envelopes: [makeEnvelope({ id: 'e1', name: 'Comida' })],
    categories: [{ id: 'c1', name: 'Super' }],
    transactions: [
      makeTransaction({ id: 't1', amount: 1000, description: 'Pan' }),
      makeTransaction({ id: 't2', amount: 2000, description: 'Leche', isArchived: true, archivedAt: recent }),
    ],
  });

const accept = async () => {
  await fireEvent.press(screen.getByRole('button', { name: 'Aceptar' }));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Aceptar' })).toBeNull());
};

describe('BackupSettingsScreen', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    mockCanUseFolder = false;
    mockReadDir.mockResolvedValue([]);
    mockIsAvailable.mockResolvedValue(true);
    await seedData();
  });

  afterEach(() => jest.restoreAllMocks());

  it('opens the bank CSV import and goes back', async () => {
    const { navigation } = await renderScreen(BackupSettingsScreen);
    await fireEvent.press(screen.getByRole('button', { name: /^Importar estado de cuenta/ }));
    expect(navigation.navigate).toHaveBeenCalledWith('ImportBankCsv');
    await fireEvent.press(screen.getByRole('button', { name: 'Volver' }));
    expect(navigation.goBack).toHaveBeenCalled();
  });

  it('exports a JSON backup and shares it', async () => {
    mockReadDir.mockResolvedValue(['trace_backup_1.json', 'other.json']);
    await renderScreen(BackupSettingsScreen);
    await fireEvent.press(screen.getByRole('button', { name: /^Exportar backup/ }));

    expect(await screen.findByText('Backup exportado correctamente.')).toBeTruthy();
    const [uri, json] = mockWrite.mock.calls[0];
    expect(uri).toMatch(/^file:\/\/\/docs\/trace_backup_\d+\.json$/);
    expect(JSON.parse(json).transactions).toHaveLength(2);
    // Older manual exports are removed; unrelated files are kept.
    expect(mockDelete).toHaveBeenCalledWith('file:///docs/trace_backup_1.json', { idempotent: true });
    expect(mockDelete).toHaveBeenCalledTimes(1);
    expect(mockShare).toHaveBeenCalledWith(uri, { UTI: 'public.json', mimeType: 'application/json' });
    await accept();
  });

  it('reports an export that cannot be shared', async () => {
    mockIsAvailable.mockResolvedValue(false);
    jest.spyOn(console, 'error').mockImplementation(() => {});
    await renderScreen(BackupSettingsScreen);
    await fireEvent.press(screen.getByRole('button', { name: /^Exportar backup/ }));
    expect(await screen.findByText('No se pudo exportar el backup. Inténtalo de nuevo.')).toBeTruthy();
    expect(mockShare).not.toHaveBeenCalled();
  });

  it('restores a picked backup file', async () => {
    const backup = {
      envelopes: [makeEnvelope({ id: 'b1', name: 'Viaje' })],
      transactions: [makeTransaction({ id: 'bt', envelopeId: 'b1', amount: 5 })],
      paymentMethods: [{ id: 'p1', name: 'Efectivo' }],
      categories: [],
      incomeCategories: [],
      recurringTemplates: [],
      settings: { defaultCurrency: 'CRC', billRemindersEnabled: false, billReminderLeadDays: 2, themeId: 'midnight' },
      exportedAt: recent,
      version: '1.0',
    };
    mockGetDocument.mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///picked.json' }] });
    mockReadFile.mockResolvedValue(JSON.stringify(backup));
    await renderScreen(BackupSettingsScreen);

    await fireEvent.press(screen.getByRole('button', { name: /^Importar backup/ }));
    expect(await screen.findByText('Importación exitosa')).toBeTruthy();
    expect(screen.getByText(/^Backup restaurado: 1 sobres, 1 transacciones/)).toBeTruthy();
    expect(mockReadFile).toHaveBeenCalledWith('file:///picked.json');
    await waitFor(async () => expect((await readStored<Transaction[]>(KEYS.transactions))!.map(t => t.id)).toEqual(['bt']));
  });

  it('reports a cancelled import', async () => {
    mockGetDocument.mockResolvedValue({ canceled: true });
    await renderScreen(BackupSettingsScreen);
    await fireEvent.press(screen.getByRole('button', { name: /^Importar backup/ }));
    expect(await screen.findByText('Error de importación')).toBeTruthy();
    expect(screen.getByText('Importación cancelada')).toBeTruthy();
    expect(await readStored<Transaction[]>(KEYS.transactions)).toHaveLength(2);
  });

  it('exports the transactions of the chosen period as CSV', async () => {
    await renderScreen(BackupSettingsScreen);
    expect(screen.getByRole('radio', { name: 'Mes' })).toBeChecked();
    const button = screen.getByTestId('export-csv-button');
    expect(button).toHaveTextContent('Exportar 1 transacción');

    // Including the history adds the archived transaction.
    await fireEvent(screen.getByLabelText('Incluir historial'), 'valueChange', true);
    expect(button).toHaveTextContent('Exportar 2 transacciones');
    await fireEvent.press(screen.getByRole('radio', { name: 'Todo' }));
    expect(screen.getByRole('radio', { name: 'Todo' })).toBeChecked();

    await fireEvent.press(button);
    await waitFor(() => expect(mockShare).toHaveBeenCalled());
    const [uri, csv] = mockWrite.mock.calls[0];
    expect(uri).toMatch(/^file:\/\/\/docs\/trace_transactions_\d+\.csv$/);
    expect(csv).toContain('Pan');
    expect(csv).toContain('Leche');
    expect(mockShare.mock.calls[0][1]).toEqual({ UTI: 'public.comma-separated-values-text', mimeType: 'text/csv' });
  });

  it('reports a CSV export that fails', async () => {
    mockWrite.mockRejectedValueOnce(new Error('disk full'));
    jest.spyOn(console, 'error').mockImplementation(() => {});
    await renderScreen(BackupSettingsScreen);
    await fireEvent.press(screen.getByTestId('export-csv-button'));
    expect(await screen.findByText('No se pudo exportar el CSV. Inténtalo de nuevo.')).toBeTruthy();
    expect(screen.getByTestId('export-csv-button')).not.toBeDisabled();
  });

  it('disables the CSV export when the period has no transactions', async () => {
    await seedStorage({ envelopes: [makeEnvelope()], transactions: [] });
    await renderScreen(BackupSettingsScreen);
    const button = screen.getByTestId('export-csv-button');
    expect(button).toHaveTextContent('No hay transacciones en este período');
    expect(button).toBeDisabled();
    await fireEvent.press(button);
    expect(mockWrite).not.toHaveBeenCalled();
  });

  it('turns automatic backups on and picks an interval', async () => {
    await renderScreen(BackupSettingsScreen);
    expect(screen.getByText('Crea copias de seguridad periódicas al abrir la app')).toBeTruthy();
    expect(screen.queryByText('Cada')).toBeNull();

    await fireEvent(screen.getByLabelText('Backups automáticos'), 'valueChange', true);
    expect(screen.getByText('Se crea un backup al abrir la app cada 7 días')).toBeTruthy();
    expect(screen.getByText('Aún no hay backups automáticos')).toBeTruthy();
    await waitFor(async () => expect(await readStored(AUTO.enabled)).toBe(true));

    await fireEvent.press(screen.getByRole('radio', { name: '1d' }));
    expect(screen.getByText('Se crea un backup al abrir la app cada 1 día')).toBeTruthy();
    expect(screen.getByRole('radio', { name: '1d' })).toBeChecked();
    await waitFor(async () => expect(await readStored(AUTO.interval)).toBe(1));
  });

  it('shares the latest automatic backup and shows the last error', async () => {
    await seedAuto({ enabled: true, interval: 30, lastSuccess: recent, lastError: 'Sin espacio' });
    mockReadDir.mockResolvedValue(['trace-auto-backup-2026-01-01.json', 'trace-auto-backup-2026-02-01.json']);
    await renderScreen(BackupSettingsScreen);

    expect(await screen.findByText(`Último backup: ${new Date(recent).toLocaleDateString()}`)).toBeTruthy();
    expect(screen.getByText('El último backup automático falló: Sin espacio')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: /^Último backup/ }));
    await waitFor(() =>
      expect(mockShare).toHaveBeenCalledWith('file:///docs/trace-auto-backup-2026-02-01.json', { UTI: 'public.json', mimeType: 'application/json' }),
    );
  });

  it('explains when there is no automatic backup to share or it cannot be opened', async () => {
    await seedAuto({ enabled: true, lastSuccess: recent });
    await renderScreen(BackupSettingsScreen);
    await fireEvent.press(await screen.findByRole('button', { name: /^Último backup/ }));
    expect(await screen.findByText('No hay un backup automático disponible para compartir.')).toBeTruthy();
    await accept();

    mockReadDir.mockResolvedValue(['trace-auto-backup-2026-01-01.json']);
    mockShare.mockRejectedValueOnce(new Error('no app'));
    await fireEvent.press(screen.getByRole('button', { name: /^Último backup/ }));
    expect(await screen.findByText('No se pudo abrir el backup automático.')).toBeTruthy();
  });

  it('picks and removes a backup folder where folders are supported', async () => {
    mockCanUseFolder = true;
    mockPickFolder.mockResolvedValueOnce(null).mockResolvedValueOnce('content://tree/primary%3ADocuments%2FTrace');
    await seedAuto({ enabled: true, lastSuccess: recent });
    await renderScreen(BackupSettingsScreen);

    const folderRow = await screen.findByRole('button', { name: /^Copiar también a una carpeta/ });
    expect(screen.getByText('Elige una carpeta del teléfono que no se borre al desinstalar')).toBeTruthy();
    // Cancelling the picker keeps no folder.
    await fireEvent.press(folderRow);
    await waitFor(() => expect(mockPickFolder).toHaveBeenCalledTimes(1));
    expect(await readStored(AUTO.folder)).toBeNull();

    await fireEvent.press(folderRow);
    expect(await screen.findByText('Carpeta: Documents/Trace')).toBeTruthy();
    expect(screen.getByText(/se copia en la carpeta elegida/)).toBeTruthy();
    await waitFor(async () => expect(await readStored(AUTO.folder)).toBe('content://tree/primary%3ADocuments%2FTrace'));

    await fireEvent.press(screen.getByRole('button', { name: 'Quitar carpeta' }));
    expect(await screen.findByText('Elige una carpeta del teléfono que no se borre al desinstalar')).toBeTruthy();
    await waitFor(async () => expect(await readStored(AUTO.folder)).toBeNull());
  });

  it('logs a folder picker error without changing the folder', async () => {
    mockCanUseFolder = true;
    mockPickFolder.mockRejectedValue(new Error('denied'));
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    await seedAuto({ enabled: true, lastSuccess: recent });
    await renderScreen(BackupSettingsScreen);
    await fireEvent.press(await screen.findByRole('button', { name: /^Copiar también a una carpeta/ }));
    await waitFor(() => expect(error).toHaveBeenCalledWith('Error picking backup folder', expect.any(Error)));
    expect(screen.getByText('Elige una carpeta del teléfono que no se borre al desinstalar')).toBeTruthy();
  });

  it('resets every envelope after confirming', async () => {
    await renderScreen(BackupSettingsScreen);
    await fireEvent.press(screen.getByRole('button', { name: /^Resetear todos los sobres/ }));
    expect(screen.getByText(/Es irreversible\./)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }));
    expect((await readStored<Transaction[]>(KEYS.transactions))!.find(t => t.id === 't1')!.isArchived).toBe(false);

    await fireEvent.press(screen.getByRole('button', { name: /^Resetear todos los sobres/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Resetear' }));
    expect(await screen.findByText('Todos los sobres han sido reiniciados.')).toBeTruthy();
    const stored = await readStored<Transaction[]>(KEYS.transactions);
    expect(stored!.every(t => t.isArchived)).toBe(true);
  });
});
