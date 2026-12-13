jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { RecurringTransactionsScreen } from '../RecurringTransactionsScreen';
import { KEYS, makeEnvelope, makeTemplate, readStored, renderScreen, seedStorage } from '../../../test-utils/renderScreen';
import { AppSettings, RecurringTransactionTemplate } from '../../../types';

const storedTemplates = async () => (await readStored<RecurringTransactionTemplate[]>(KEYS.recurring)) ?? [];
const storedSettings = () => readStored<AppSettings>(KEYS.settings);

const home = makeEnvelope({ id: 'e1', name: 'Casa' });
const internet = makeTemplate({ id: 'r1', envelopeId: 'e1', description: 'Internet', amount: 15000, dayOfMonth: 28, isActive: true });
const gym = makeTemplate({ id: 'r2', envelopeId: 'gone', description: 'Gimnasio', amount: 20000, dayOfMonth: 5, isActive: false });

describe('RecurringTransactionsScreen', () => {
  beforeEach(() => seedStorage({ envelopes: [home], recurring: [internet, gym] }));

  it('shows an empty state and opens a new template', async () => {
    await seedStorage({ envelopes: [home] });
    const { navigation } = await renderScreen(RecurringTransactionsScreen);
    expect(screen.getByText('Recurrentes')).toBeTruthy();
    expect(screen.getByText('No tienes transacciones recurrentes todavía.')).toBeTruthy();
    expect(screen.queryByText('Recordatorios de facturas')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Nueva plantilla' }));
    expect(navigation.navigate).toHaveBeenCalledWith('CreateRecurringTransaction', {});
  });

  it('lists templates with envelope, amount, cadence and status', async () => {
    await renderScreen(RecurringTransactionsScreen);
    expect(screen.getByText('Casa')).toBeTruthy();
    expect(screen.getByText('₡15,000.00 · Día 28 de cada mes')).toBeTruthy();
    expect(screen.getByText('Activo')).toBeTruthy();
    expect(screen.getByText('Sobre eliminado')).toBeTruthy();
    expect(screen.getByText('Pausado')).toBeTruthy();
  });

  it('opens a template to edit it', async () => {
    const { navigation } = await renderScreen(RecurringTransactionsScreen);
    await fireEvent.press(screen.getByText('Casa'));
    expect(navigation.navigate).toHaveBeenCalledWith('CreateRecurringTransaction', { template: expect.objectContaining({ id: 'r1' }) });
  });

  it('pauses and resumes templates', async () => {
    await renderScreen(RecurringTransactionsScreen);
    await fireEvent.press(screen.getByRole('button', { name: 'Pausar' }));
    await waitFor(async () => expect((await storedTemplates()).find(t => t.id === 'r1')?.isActive).toBe(false));
    expect(await screen.findAllByText('Pausado')).toHaveLength(2);

    await fireEvent.press(screen.getAllByRole('button', { name: 'Reanudar' })[1]);
    await waitFor(async () => expect((await storedTemplates()).find(t => t.id === 'r2')?.isActive).toBe(true));
  });

  it('deletes a template after confirming', async () => {
    await renderScreen(RecurringTransactionsScreen);
    await fireEvent.press(screen.getAllByRole('button', { name: 'Eliminar plantilla' })[0]);
    expect(screen.getByText('¿Eliminar la plantilla recurrente "Internet"? Las transacciones ya generadas no se verán afectadas.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Eliminar' }));

    await waitFor(async () => expect((await storedTemplates()).map(t => t.id)).toEqual(['r2']));
    await waitFor(() => expect(screen.queryByText('Casa')).toBeNull());
  });

  it('keeps the template when the delete is cancelled', async () => {
    await renderScreen(RecurringTransactionsScreen);
    await fireEvent.press(screen.getAllByRole('button', { name: 'Eliminar plantilla' })[0]);
    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByText(/¿Eliminar la plantilla recurrente/)).toBeNull();
    expect(await storedTemplates()).toHaveLength(2);
  });

  it('turns bill reminders on and picks how many days ahead', async () => {
    // Loading expo-notifications under Jest warns that remote push is unavailable in Expo Go.
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    await renderScreen(RecurringTransactionsScreen);
    expect(screen.getByText('Avisa antes de que se genere una transacción recurrente')).toBeTruthy();
    expect(screen.queryByText('Días de anticipación')).toBeNull();

    await fireEvent(screen.getByLabelText('Recordatorios de facturas'), 'valueChange', true);
    expect(await screen.findByText('Días de anticipación')).toBeTruthy();
    expect(screen.getByText('Avisa 2 días antes de que se genere una transacción recurrente')).toBeTruthy();
    await waitFor(async () => expect((await storedSettings())?.billRemindersEnabled).toBe(true));

    await fireEvent.press(screen.getByRole('radio', { name: '1d' }));
    expect(await screen.findByText('Avisa 1 día antes de que se genere una transacción recurrente')).toBeTruthy();
    expect(screen.getByRole('radio', { name: '1d' }).props.accessibilityState).toMatchObject({ checked: true });
    await waitFor(async () => expect((await storedSettings())?.billReminderLeadDays).toBe(1));

    await fireEvent(screen.getByLabelText('Recordatorios de facturas'), 'valueChange', false);
    await waitFor(() => expect(screen.queryByText('Días de anticipación')).toBeNull());
    warn.mockRestore();
  });

  it('keeps a lead time saved from an older version selectable', async () => {
    await seedStorage({ envelopes: [home], recurring: [internet], settings: { billRemindersEnabled: true, billReminderLeadDays: 4 } });
    await renderScreen(RecurringTransactionsScreen);
    const chips = screen.getAllByRole('radio').map(c => within(c).getByText(/d$/).props.children);
    expect(chips).toEqual(['1d', '2d', '3d', '4d', '5d', '7d']);
    expect(screen.getByRole('radio', { name: '4d' }).props.accessibilityState).toMatchObject({ checked: true });
  });

  it('goes back', async () => {
    const { navigation } = await renderScreen(RecurringTransactionsScreen);
    await fireEvent.press(screen.getByRole('button', { name: 'Volver' }));
    expect(navigation.goBack).toHaveBeenCalled();
  });
});
