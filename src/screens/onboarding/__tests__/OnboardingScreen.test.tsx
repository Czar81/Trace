jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import { Dimensions } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { OnboardingScreen } from '../OnboardingScreen';
import { AppProviders, seedStorage } from '../../../test-utils/renderScreen';

const renderOnboarding = async () => {
  const onFinish = jest.fn();
  await render(
    <AppProviders>
      <OnboardingScreen onFinish={onFinish} />
    </AppProviders>,
  );
  await screen.findByText('Bienvenido a Trace');
  return onFinish;
};

const indicator = () => screen.getByLabelText(/^Página \d de 4$/).props.accessibilityLabel;

describe('OnboardingScreen', () => {
  beforeEach(() => seedStorage());

  it('pages through every slide and finishes on the last one', async () => {
    const onFinish = await renderOnboarding();
    expect(screen.getByText('Registra tus movimientos')).toBeTruthy();
    expect(screen.getByText('Entiende tus números')).toBeTruthy();
    expect(screen.getByText('Tus datos son tuyos')).toBeTruthy();
    expect(indicator()).toBe('Página 1 de 4');

    for (const page of [2, 3, 4]) {
      await fireEvent.press(screen.getByRole('button', { name: 'Siguiente' }));
      expect(indicator()).toBe(`Página ${page} de 4`);
    }
    // The last page offers to start and no longer offers to skip.
    expect(screen.queryByRole('button', { name: 'Siguiente' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Omitir' })).toBeNull();
    expect(onFinish).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: 'Empezar' }));
    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  it('can be skipped from the first page', async () => {
    const onFinish = await renderOnboarding();
    await fireEvent.press(screen.getByRole('button', { name: 'Omitir' }));
    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  it('follows a swipe to another page', async () => {
    await renderOnboarding();
    const width = Dimensions.get('window').width;
    let pager: any = screen.getByText('Bienvenido a Trace');
    while (!pager.props.horizontal) pager = pager.parent;

    await fireEvent(pager, 'momentumScrollEnd', { nativeEvent: { contentOffset: { x: width * 3, y: 0 } } });
    expect(indicator()).toBe('Página 4 de 4');
    expect(screen.getByRole('button', { name: 'Empezar' })).toBeTruthy();

    await fireEvent(pager, 'momentumScrollEnd', { nativeEvent: { contentOffset: { x: width, y: 0 } } });
    expect(indicator()).toBe('Página 2 de 4');
    expect(screen.getByRole('button', { name: 'Omitir' })).toBeTruthy();
  });
});
