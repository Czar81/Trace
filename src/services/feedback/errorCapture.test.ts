type Handler = (error: unknown, isFatal?: boolean) => void;

/** Loads a fresh copy of the module, since it remembers whether it was installed. */
const load = () => {
  let mod!: typeof import('./errorCapture');
  jest.isolateModules(() => {
    mod = require('./errorCapture');
  });
  return mod;
};

describe('errorCapture', () => {
  const g = globalThis as any;
  let savedErrorUtils: unknown;
  beforeEach(() => { savedErrorUtils = g.ErrorUtils; });
  afterEach(() => { g.ErrorUtils = savedErrorUtils; });

  it('remembers the last error as text', () => {
    const { recordError, getLastError } = load();
    expect(getLastError()).toBeNull();
    recordError(new RangeError('bad index'));
    expect(getLastError()).toBe('RangeError: bad index');
    recordError('plain string');
    expect(getLastError()).toBe('plain string');
  });

  it('records uncaught errors and still calls the previous handler, installing only once', () => {
    let current: Handler | null = null;
    const previous = jest.fn();
    const setGlobalHandler = jest.fn((h: Handler) => { current = h; });
    g.ErrorUtils = { getGlobalHandler: () => previous, setGlobalHandler };
    const { installErrorCapture, getLastError } = load();

    installErrorCapture();
    installErrorCapture();
    expect(setGlobalHandler).toHaveBeenCalledTimes(1);

    const error = new Error('boom');
    current!(error, true);
    expect(getLastError()).toBe('Error: boom');
    expect(previous).toHaveBeenCalledWith(error, true);
  });

  it('does nothing without ErrorUtils', () => {
    g.ErrorUtils = undefined;
    const { installErrorCapture, getLastError } = load();
    expect(() => installErrorCapture()).not.toThrow();
    expect(getLastError()).toBeNull();
  });
});
