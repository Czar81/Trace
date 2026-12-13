import { test, expect, seedApp } from './support/fixtures';

const seed = {
  envelopes: [{ id: 'e1', name: 'Comida', limit: 100000 }],
  transactions: [
    { id: 't1', envelopeId: 'e1', amount: 4500, description: 'Almuerzo oficina' },
    { id: 't2', envelopeId: 'e1', amount: 12000, description: 'Supermercado' },
    { id: 't3', envelopeId: 'e1', amount: 3000, description: 'Almuerzo feria', daysAgo: 3 },
  ],
};

test('search transactions by description', async ({ page }) => {
  await seedApp(page, seed);
  await page.goto('/');

  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  await expect(page.getByText('Busca por descripción o usa los filtros para encontrar una transacción.')).toBeVisible();

  await page.getByRole('textbox', { name: 'Buscar' }).fill('almuerzo');
  await expect(page.getByRole('button', { name: /^Almuerzo oficina, Gasto/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Almuerzo feria, Gasto/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Supermercado, Gasto/ })).toHaveCount(0);
});

test('a search with no matches shows the empty state and can be cleared', async ({ page }) => {
  await seedApp(page, seed);
  await page.goto('/');

  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  await page.getByRole('textbox', { name: 'Buscar' }).fill('zzz');
  await expect(page.getByText('No se encontraron transacciones.')).toBeVisible();

  await page.getByRole('button', { name: 'Borrar búsqueda' }).click();
  await expect(page.getByRole('textbox', { name: 'Buscar' })).toHaveValue('');
  await expect(page.getByText('Busca por descripción o usa los filtros para encontrar una transacción.')).toBeVisible();
});

test('open a search result to edit it', async ({ page }) => {
  await seedApp(page, seed);
  await page.goto('/');

  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  await page.getByRole('textbox', { name: 'Buscar' }).fill('super');
  await page.getByRole('button', { name: /^Supermercado, Gasto/ }).click();
  await expect(page.getByLabel('Descripción', { exact: true })).toHaveValue('Supermercado');
});
