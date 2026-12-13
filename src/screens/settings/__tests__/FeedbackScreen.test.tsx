jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import React from 'react';
import { Linking } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { FeedbackScreen } from '../FeedbackScreen';
import { AppProviders, createNavigation, makeEnvelope, readStored, seedStorage } from '../../../test-utils/renderScreen';
import { FEEDBACK_ENTRY_IDS, FEEDBACK_FORM_POST_URL, FEEDBACK_FORM_VIEW_URL } from '../../../services/feedback/feedbackForm';
import { recordError } from '../../../services/feedback/errorCapture';

const SENT_AT = '@trace_feedback_sent_at';

const mockFetch = jest.fn();

/** FeedbackScreen reads the navigation state while rendering, so it needs one before the first render. */
async function renderFeedback() {
  const navigation = createNavigation();
  navigation.getState.mockReturnValue({ index: 1, routes: [{ name: 'Settings' }, { name: 'Feedback' }] });
  await render(
    <AppProviders>
      <FeedbackScreen navigation={navigation as any} route={{ key: 'Feedback-1', name: 'Feedback' } as any} />
    </AppProviders>,
  );
  await screen.findByText('Tipo de comentario');
  return { navigation };
}

const sentBody = () => new URLSearchParams(mockFetch.mock.calls[0][1].body);

describe('FeedbackScreen', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    (globalThis as any).fetch = mockFetch;
    mockFetch.mockResolvedValue({ status: 200 });
    await seedStorage({ envelopes: [makeEnvelope()] });
  });

  it('asks for a message before sending', async () => {
    await renderFeedback();
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar' }));
    expect(await screen.findByText('Escribe tu comentario para poder enviarlo.')).toBeTruthy();
    expect(mockFetch).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Aceptar' }));
    await waitFor(() => expect(screen.queryByText('Escribe tu comentario para poder enviarlo.')).toBeNull());
  });

  it('rejects an invalid email', async () => {
    await renderFeedback();
    await fireEvent.changeText(screen.getByLabelText('Cuéntanos'), 'No guarda');
    await fireEvent.changeText(screen.getByLabelText('Tu correo (opcional)'), 'nope');
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar' }));
    expect(await screen.findByText('Revisa el correo: no parece válido.')).toBeTruthy();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('sends a bug report with its steps, records the send and goes back', async () => {
    recordError(new TypeError('x is undefined'));
    const { navigation } = await renderFeedback();
    expect(screen.getByRole('button', { name: 'Error', selected: true })).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: '¿En qué pantalla?: No aplica' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Reportes' }));
    await fireEvent.changeText(screen.getByLabelText('Cuéntanos'), 'No carga');
    await fireEvent.changeText(screen.getByLabelText('Pasos para reproducirlo'), '1. Abrir');
    await fireEvent.changeText(screen.getByLabelText('Tu correo (opcional)'), 'yo@correo.com');
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar' }));

    expect(await screen.findByText('Recibimos tu comentario.')).toBeTruthy();
    expect(mockFetch).toHaveBeenCalledWith(FEEDBACK_FORM_POST_URL, expect.objectContaining({ method: 'POST' }));
    const body = sentBody();
    expect(body.get(FEEDBACK_ENTRY_IDS.kind!)).toBe('Bug');
    expect(body.get(FEEDBACK_ENTRY_IDS.screen!)).toBe('Reports');
    expect(body.get(FEEDBACK_ENTRY_IDS.message!)).toBe('No carga');
    expect(body.get(FEEDBACK_ENTRY_IDS.steps!)).toBe('1. Abrir');
    expect(body.get(FEEDBACK_ENTRY_IDS.email!)).toBe('yo@correo.com');
    const tech = body.get(FEEDBACK_ENTRY_IDS.tech!)!;
    expect(tech).toContain('envelopes: 1');
    expect(tech).toContain('origin_screen: Settings');
    expect(tech).toContain('last_error: TypeError: x is undefined');
    expect(await readStored<number[]>(SENT_AT)).toHaveLength(1);

    await fireEvent.press(screen.getByRole('button', { name: 'Aceptar' }));
    expect(navigation.goBack).toHaveBeenCalled();
  });

  it('sends an idea without steps', async () => {
    await renderFeedback();
    await fireEvent.press(screen.getByRole('button', { name: 'Idea o mejora' }));
    expect(screen.queryByLabelText('Pasos para reproducirlo')).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Cuéntanos'), 'Modo oscuro');
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar' }));
    await screen.findByText('¡Gracias!');
    expect(sentBody().get(FEEDBACK_ENTRY_IDS.kind!)).toBe('Idea or improvement');
    expect(sentBody().has(FEEDBACK_ENTRY_IDS.steps!)).toBe(false);
  });

  it('keeps the text when the form rejects the answer', async () => {
    mockFetch.mockResolvedValue({ status: 500 });
    const { navigation } = await renderFeedback();
    await fireEvent.changeText(screen.getByLabelText('Cuéntanos'), 'Falla');
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar' }));

    expect(await screen.findByText('No se pudo enviar')).toBeTruthy();
    expect(await readStored(SENT_AT)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Aceptar' }));
    expect(navigation.goBack).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue('Falla')).toBeTruthy();
  });

  it('reports a network failure', async () => {
    mockFetch.mockRejectedValue(new Error('offline'));
    await renderFeedback();
    await fireEvent.changeText(screen.getByLabelText('Cuéntanos'), 'Falla');
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar' }));
    expect(await screen.findByText('Revisa tu conexión e inténtalo de nuevo. Tu texto sigue aquí.')).toBeTruthy();
  });

  it('limits sends to one a minute and five a day', async () => {
    await AsyncStorage.setItem(SENT_AT, JSON.stringify([Date.now() - 1000]));
    await renderFeedback();
    await fireEvent.changeText(screen.getByLabelText('Cuéntanos'), 'Otra vez');
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar' }));
    expect(await screen.findByText('Ya enviaste un comentario hace poco. Espera un minuto para enviar otro.')).toBeTruthy();
    expect(mockFetch).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Aceptar' }));

    const hour = 60 * 60 * 1000;
    await AsyncStorage.setItem(SENT_AT, JSON.stringify([1, 2, 3, 4, 5].map(h => Date.now() - h * hour)));
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar' }));
    expect(await screen.findByText('Llegaste al límite de comentarios por hoy. Inténtalo mañana.')).toBeTruthy();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('opens the form in the browser when it is not configured', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    const saved = FEEDBACK_ENTRY_IDS.tech;
    FEEDBACK_ENTRY_IDS.tech = null;
    try {
      await renderFeedback();
      await fireEvent.changeText(screen.getByLabelText('Cuéntanos'), 'Hola');
      await fireEvent.press(screen.getByRole('button', { name: 'Enviar' }));
      expect(openURL).toHaveBeenCalledWith(FEEDBACK_FORM_VIEW_URL);
      expect(mockFetch).not.toHaveBeenCalled();
    } finally {
      FEEDBACK_ENTRY_IDS.tech = saved;
      openURL.mockRestore();
    }
  });

  it('previews the technical info that will be sent', async () => {
    await renderFeedback();
    await fireEvent.press(screen.getByRole('button', { name: 'Ver lo que se enviará' }));
    expect(screen.getByText(/language: es/)).toBeTruthy();
    expect(screen.getByText(/default_currency: CRC/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Ocultar' }));
    expect(screen.queryByText(/language: es/)).toBeNull();
  });

  it('goes back from the header', async () => {
    const { navigation } = await renderFeedback();
    await fireEvent.press(screen.getByRole('button', { name: 'Volver' }));
    expect(navigation.goBack).toHaveBeenCalled();
  });
});
