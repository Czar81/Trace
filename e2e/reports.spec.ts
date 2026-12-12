import { test, expect, seedApp, openMenuItem } from './fixtures';

test('reports open with seeded data', async ({ page }) => {
  await seedApp(page, {
    envelopes: [{ id: 'e1', name: 'Comida', limit: 100000 }],
    transactions: [
      { id: 't1', envelopeId: 'e1', amount: 40000, description: 'Supermercado' },
      { id: 't2', envelopeId: 'e1', type: 'income', amount: 250000, description: 'Salario' },
    ],
  });
  await page.goto('/');

  await openMenuItem(page, 'Reportes');
  await expect(page.getByText('Reportes').first()).toBeVisible();
  await expect(page.getByText(/Comida/).first()).toBeVisible();
});
