import { test, expect, seedApp } from './support/fixtures';

test('create an expense envelope with a budget', async ({ page }) => {
  await seedApp(page, {});
  await page.goto('/');

  await page.getByRole('button', { name: '+ Crear sobre' }).first().click();
  await page.getByLabel('Nombre', { exact: true }).fill('Comida');
  await page.getByLabel(/^Presupuesto/).fill('50000');
  await page.getByRole('button', { name: 'Guardar' }).click();

  await expect(page.getByRole('button', { name: /Comida/ })).toBeVisible();

  // Data survives a reload (AsyncStorage on web is localStorage).
  await page.reload();
  await expect(page.getByRole('button', { name: /Comida/ })).toBeVisible();
});

test('record an expense in an envelope', async ({ page }) => {
  await seedApp(page, { envelopes: [{ id: 'e1', name: 'Comida', limit: 100000 }] });
  await page.goto('/');

  await page.getByRole('button', { name: /Comida/ }).click();
  await page.getByRole('button', { name: '+ Nueva transacción' }).click();

  await page.getByLabel(/^Monto/).fill('12500');
  await page.getByLabel('Descripción', { exact: true }).fill('Supermercado');
  await page.getByRole('button', { name: 'Guardar' }).click();

  await expect(page.getByText('Supermercado')).toBeVisible();
});
