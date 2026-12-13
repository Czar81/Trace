// jest.config maps every lucide icon to one stub module, so mocking one icon spies on all of them.
jest.mock('lucide-react-native/icons/box', () => ({ __esModule: true, default: jest.fn(() => null) }));

import { render } from '@testing-library/react-native';
import IconStub from 'lucide-react-native/icons/box';
import { CATEGORIZED_ICONS, EnvelopeIcon, ICON_LIST } from './EnvelopeIcon';

const icon = IconStub as unknown as jest.Mock;

describe('EnvelopeIcon', () => {
  beforeEach(() => icon.mockClear());

  it('lists every icon of the picker once', () => {
    expect(ICON_LIST.length).toBe(CATEGORIZED_ICONS.reduce((n, c) => n + c.icons.length, 0));
    expect(new Set(ICON_LIST).size).toBe(ICON_LIST.length);
    expect(ICON_LIST).toContain('box');
  });

  it('passes the size and color to each icon of the picker', async () => {
    for (const name of ICON_LIST) {
      icon.mockClear();
      const { unmount } = await render(<EnvelopeIcon name={name} size={30} color="#123456" />);
      expect(icon).toHaveBeenCalledTimes(1);
      expect(icon.mock.calls[0][0]).toEqual({ size: 30, color: '#123456' });
      await unmount();
    }
  });

  it('still draws icons that older envelopes saved but the picker no longer offers', async () => {
    expect(ICON_LIST).not.toContain('utensils');
    await render(<EnvelopeIcon name="utensils" size={18} color="#000000" />);
    expect(icon).toHaveBeenCalledTimes(1);
    expect(icon.mock.calls[0][0]).toEqual({ size: 18, color: '#000000' });
  });

  it('falls back to a default icon, size and color for an unknown name', async () => {
    await render(<EnvelopeIcon name="not-an-icon" />);
    expect(icon).toHaveBeenCalledTimes(1);
    expect(icon.mock.calls[0][0]).toEqual({ size: 22, color: '#FFFFFF' });
  });
});
