import { test, expect, seedApp } from './support/fixtures';

test('first run shows the tutorial and skipping it lands on the envelopes', async ({ page }) => {
  await seedApp(page, { skipOnboarding: false });
  await page.goto('/');

  await expect(page.getByText('Bienvenido a Trace')).toBeVisible();
  await page.getByRole('button', { name: 'Omitir' }).click();

  await expect(page.getByRole('button', { name: '+ Crear sobre' }).first()).toBeVisible();

  // The tutorial is only shown once.
  await page.reload();
  await expect(page.getByRole('button', { name: '+ Crear sobre' }).first()).toBeVisible();
  await expect(page.getByText('Bienvenido a Trace')).toHaveCount(0);
});

test('the tutorial can be followed page by page', async ({ page }) => {
  await seedApp(page, { skipOnboarding: false });
  await page.goto('/');

  for (const title of ['Bienvenido a Trace', 'Registra tus movimientos', 'Entiende tus números']) {
    await expect(page.getByText(title)).toBeVisible();
    await page.getByRole('button', { name: 'Siguiente' }).click();
  }
  await expect(page.getByText('Tus datos son tuyos')).toBeVisible();
  await page.getByRole('button', { name: 'Empezar' }).click();

  await expect(page.getByRole('button', { name: '+ Crear sobre' }).first()).toBeVisible();
});
