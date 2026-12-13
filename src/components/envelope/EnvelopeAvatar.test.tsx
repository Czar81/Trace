jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import { render, screen, waitFor } from '@testing-library/react-native';
import { EnvelopeAvatar } from './EnvelopeAvatar';
import { AppProviders, seedStorage } from '../../test-utils/renderScreen';

const renderAvatar = async (props: Partial<React.ComponentProps<typeof EnvelopeAvatar>> = {}) => {
  await render(
    <AppProviders>
      <EnvelopeAvatar icon="car" color="#4F7CFF" {...props} />
    </AppProviders>,
  );
  await waitFor(() => expect(screen.toJSON()).not.toBeNull());
};

/** Collects every host node of the rendered tree. */
const nodes = (): any[] => {
  const out: any[] = [];
  const walk = (n: any) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(walk);
    out.push(n);
    walk(n.children);
  };
  walk(screen.toJSON());
  return out;
};

/** The gradient's two stop colors as 0xRRGGBB (react-native-svg passes them down as packed ints). */
const gradientStops = () => {
  const gradient = nodes().find(n => n.type === 'RNSVGLinearGradient')!.props.gradient as number[];
  return [gradient[1], gradient[3]].map(c => (c >>> 0) & 0xffffff);
};

describe('EnvelopeAvatar', () => {
  beforeEach(() => seedStorage());

  it('sizes the avatar and builds a darker gradient from the progress color', async () => {
    await renderAvatar({ size: 60, progress: 0.5, progressColor: '#808080' });
    expect(nodes().some(n => n.props?.style?.width === 60 && n.props.style.height === 60)).toBe(true);
    // 0x80 * 0.75 = 96 = 0x60
    expect(gradientStops()).toEqual([0x808080, 0x606060]);
  });

  it('keeps a non-hex progress color as the gradient end', async () => {
    await renderAvatar({ progressColor: 'red', progress: 2 });
    expect(gradientStops()).toEqual([0xff0000, 0xff0000]);
  });

  it('falls back to the theme green when no progress color is given', async () => {
    await renderAvatar({ progress: -1 });
    const [from, to] = gradientStops();
    expect(from).toBeGreaterThan(0);
    expect(to).toBeLessThan(from);
  });

  it('shows the envelope picture instead of the icon when it has one', async () => {
    await renderAvatar({ imageUri: 'file:///photo.jpg', size: 40, borderRadius: 10 });
    const images = nodes().filter(n => n.props?.source?.uri === 'file:///photo.jpg');
    expect(images).toHaveLength(1);
    expect(images[0].props.style).toMatchObject({ borderRadius: 6 });
  });
});
