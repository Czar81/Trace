import {
  buildFeedbackBody, isFeedbackConfigured, isValidFeedbackEmail, getAppVersion, getDeviceDescription, submitFeedback,
  FEEDBACK_KINDS, FEEDBACK_SCREENS, FEEDBACK_FORM_POST_URL, FORM_KIND_LABELS, FORM_SCREEN_LABELS, FeedbackInput,
} from './feedbackForm';

const IDS = {
  kind: 'entry.1', screen: 'entry.2', message: 'entry.3', steps: 'entry.4',
  email: 'entry.5', version: 'entry.6', device: 'entry.7', tech: 'entry.8',
};

const input: FeedbackInput = {
  kind: 'bug', screen: 'budgets', message: ' No guarda & falla ', steps: '1. Abrir\n2. Guardar',
  email: ' a@b.co ', version: '3.5.0', device: 'Google Pixel 7, android 14', tech: 'language: es',
};

describe('buildFeedbackBody', () => {
  it('maps neutral codes to the form option text and url-encodes values', () => {
    const body = new URLSearchParams(buildFeedbackBody(input, IDS));
    expect(body.get('entry.1')).toBe('Bug');
    expect(body.get('entry.2')).toBe('Budgets');
    expect(body.get('entry.3')).toBe('No guarda & falla');
    expect(body.get('entry.4')).toBe('1. Abrir\n2. Guardar');
    expect(body.get('entry.5')).toBe('a@b.co');
    expect(body.get('entry.6')).toBe('3.5.0');
    expect(body.get('entry.8')).toBe('language: es');
  });

  it('drops steps unless the feedback is a bug', () => {
    const body = new URLSearchParams(buildFeedbackBody({ ...input, kind: 'idea' }, IDS));
    expect(body.has('entry.4')).toBe(false);
  });

  it('omits empty optional fields and fields without an entry id', () => {
    const body = new URLSearchParams(buildFeedbackBody({ ...input, email: '', tech: '' }, { ...IDS, device: null as never }));
    expect(body.has('entry.5')).toBe(false);
    expect(body.has('entry.8')).toBe(false);
    expect(body.has('entry.7')).toBe(false);
  });
});

describe('feedback options', () => {
  it('have a form label for every kind and screen', () => {
    for (const kind of FEEDBACK_KINDS) expect(FORM_KIND_LABELS[kind]).toBeTruthy();
    for (const screen of FEEDBACK_SCREENS) expect(FORM_SCREEN_LABELS[screen]).toBeTruthy();
  });

  it('is configured once every question id is set', () => {
    expect(isFeedbackConfigured()).toBe(true);
  });
});

describe('isValidFeedbackEmail', () => {
  it('accepts empty or well-formed emails only', () => {
    expect(isValidFeedbackEmail('')).toBe(true);
    expect(isValidFeedbackEmail('a@b.co')).toBe(true);
    expect(isValidFeedbackEmail('nope')).toBe(false);
  });
});

describe('app and device description', () => {
  const { Platform } = require('react-native');

  it('reads the app version from the Expo config', () => {
    const versionWith = (expoConfig: unknown) => {
      let version = '';
      jest.isolateModules(() => {
        jest.doMock('expo-constants', () => ({ __esModule: true, default: { expoConfig } }));
        version = require('./feedbackForm').getAppVersion();
      });
      jest.dontMock('expo-constants');
      return version;
    };
    expect(versionWith({ version: '9.9.9' })).toBe('9.9.9');
    expect(versionWith(undefined)).toBe('');
    expect(typeof getAppVersion()).toBe('string');
  });

  it('describes the device model and OS, or only the OS without a model', () => {
    const saved = Object.getOwnPropertyDescriptor(Platform, 'constants');
    try {
      Object.defineProperty(Platform, 'constants', { value: { Brand: 'Google', Model: 'Pixel 7', Release: '14' }, configurable: true });
      expect(getDeviceDescription()).toBe(`Google Pixel 7, ${Platform.OS} 14`);
      Object.defineProperty(Platform, 'constants', { value: {}, configurable: true });
      expect(getDeviceDescription()).toBe(`${Platform.OS} ${Platform.Version}`);
    } finally {
      Object.defineProperty(Platform, 'constants', saved!);
    }
  });
});

describe('submitFeedback', () => {
  const g = globalThis as any;
  let savedFetch: unknown;
  beforeEach(() => { savedFetch = g.fetch; });
  afterEach(() => { g.fetch = savedFetch; });

  it('posts the form-encoded answers and accepts any non-error response', async () => {
    g.fetch = jest.fn().mockResolvedValue({ status: 302 });
    await expect(submitFeedback(input)).resolves.toBe(true);
    const [url, options] = g.fetch.mock.calls[0];
    expect(url).toBe(FEEDBACK_FORM_POST_URL);
    expect(options).toMatchObject({ method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
    expect(options.body).toBe(buildFeedbackBody(input));
    expect(options.signal).toBeDefined();
  });

  it('fails on an error status or a network error', async () => {
    g.fetch = jest.fn().mockResolvedValue({ status: 400 });
    await expect(submitFeedback(input)).resolves.toBe(false);
    g.fetch = jest.fn().mockRejectedValue(new Error('offline'));
    await expect(submitFeedback(input)).resolves.toBe(false);
  });

  it('aborts a request that takes too long', async () => {
    jest.useFakeTimers();
    try {
      g.fetch = jest.fn((_url: string, { signal }: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')))));
      const result = submitFeedback(input);
      jest.advanceTimersByTime(15000);
      await expect(result).resolves.toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });
});
