import { test, expect, seedApp, openMenuItem, readStorage, KEYS } from './support/fixtures';

type StoredTemplate = { envelopeId: string; amount: number; description: string; frequency: string; dayOfMonth: number; isActive: boolean };

test('create a monthly recurring expense and pause it', async ({ page }) => {
  await seedApp(page, { envelopes: [{ id: 'e1', name: 'Casa', limit: 300000 }] });
  await page.goto('/');

  await openMenuItem(page, 'Recurrentes');
  await expect(page.getByText('No tienes transacciones recurrentes todavía.')).toBeVisible();
  await page.getByRole('button', { name: 'Nueva plantilla' }).click();

  await page.getByLabel(/^Monto/).fill('25000');
  await page.getByText('Selecciona un día').click();
  await page.getByRole('button', { name: '15', exact: true }).click();
  await expect(page.getByText('Día 15 de cada mes')).toBeVisible();
  await page.getByLabel('Descripción', { exact: true }).fill('Internet');
  await page.getByRole('button', { name: 'Guardar' }).click();

  // The list shows each template by its envelope, amount, cadence and status.
  await expect(page.getByText('Activo')).toBeVisible();
  await expect(page.getByText('₡25,000.00 · Día 15 de cada mes').filter({ visible: true })).toBeVisible();
  let saved = await readStorage<StoredTemplate[]>(page, KEYS.recurring);
  expect(saved).toEqual([
    expect.objectContaining({ envelopeId: 'e1', amount: 25000, description: 'Internet', frequency: 'monthly', dayOfMonth: 15, isActive: true }),
  ]);

  await page.getByRole('button', { name: 'Pausar', exact: true }).click();
  await expect(page.getByText('Pausado')).toBeVisible();
  saved = await readStorage<StoredTemplate[]>(page, KEYS.recurring);
  expect(saved?.[0].isActive).toBe(false);
});
