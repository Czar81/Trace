import { test, expect, seedApp, openMenuItem, readStorage, KEYS } from './support/fixtures';

test('switch the language to English and keep it after a reload', async ({ page }) => {
  await seedApp(page, {});
  await page.goto('/');

  await openMenuItem(page, 'Configuración');
  await page.getByRole('radio', { name: 'English' }).click();
  // react-native-web drops accessibilityState, so the radio has no aria-checked on web.
  // Check that the screen switched to English and the choice was saved instead.
  await expect(page.getByText('Language', { exact: true })).toBeVisible();
  await expect.poll(() => readStorage(page, KEYS.language)).toBe('en');

  await page.reload();
  await expect(page.getByRole('button', { name: '+ Create Envelope' }).first()).toBeVisible();
});

test('choose a light theme', async ({ page }) => {
  await seedApp(page, {});
  await page.goto('/');

  await openMenuItem(page, 'Configuración');
  await page.getByRole('button', { name: /Apariencia/ }).click();
  await page.getByRole('button', { name: 'Papel Claro' }).click();

  await expect.poll(async () => (await readStorage<{ themeId: string }>(page, KEYS.settings))?.themeId).toBe('paper');
});

test('add an expense category', async ({ page }) => {
  await seedApp(page, {});
  await page.goto('/');

  await openMenuItem(page, 'Configuración');
  await page.getByRole('button', { name: /Categorías/ }).click();
  await page.getByLabel('Agregar categoría', { exact: true }).fill('Mascotas');
  await page.getByRole('button', { name: 'Agregar', exact: true }).first().click();

  await expect(page.getByText('Mascotas').filter({ visible: true })).toBeVisible();
  await expect
    .poll(async () => ((await readStorage<{ name: string }[]>(page, KEYS.categories)) ?? []).map(c => c.name))
    .toContain('Mascotas');
});
