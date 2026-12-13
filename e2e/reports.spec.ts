import { test, expect, seedApp, openMenuItem } from './support/fixtures';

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
  // The envelopes screen stays mounted (hidden) under the stack, so only look at visible text.
  await expect(page.getByText('Reportes').filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText('Comida').filter({ visible: true }).first()).toBeVisible();
});
