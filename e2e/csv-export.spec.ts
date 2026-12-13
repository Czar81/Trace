import { readFile } from 'node:fs/promises';
import { test, expect, seedApp, openMenuItem } from './support/fixtures';

test('export the current month to CSV from Data and backups', async ({ page }) => {
  await seedApp(page, {
    envelopes: [{ id: 'e1', name: 'Comida', limit: 100000 }],
    transactions: [
      { id: 't1', envelopeId: 'e1', amount: 5000, description: 'Panadería' },
      { id: 't2', envelopeId: 'e1', amount: 7000, description: 'Feria' },
      { id: 't3', envelopeId: 'e1', amount: 3000, description: 'Pulpería' },
    ],
  });
  await page.goto('/');

  await openMenuItem(page, 'Configuración');
  await page.getByRole('button', { name: /Datos y respaldos/ }).click();

  const exportButton = page.getByTestId('export-csv-button');
  await expect(exportButton).toContainText('Exportar 3 transacciones');

  const downloadPromise = page.waitForEvent('download');
  await exportButton.click();
  const download = await downloadPromise;

  expect(download.suggestedFilename()).toMatch(/\.csv$/);
  const csv = await readFile(await download.path(), 'utf8');
  for (const concept of ['Panadería', 'Feria', 'Pulpería']) expect(csv).toContain(concept);
});

test('the CSV button is disabled when the period has no transactions', async ({ page }) => {
  await seedApp(page, {
    envelopes: [{ id: 'e1', name: 'Comida', limit: 100000 }],
    transactions: [{ id: 't1', envelopeId: 'e1', amount: 5000, description: 'Viejo', daysAgo: 200 }],
  });
  await page.goto('/');

  await openMenuItem(page, 'Configuración');
  await page.getByRole('button', { name: /Datos y respaldos/ }).click();

  await expect(page.getByTestId('export-csv-button')).toContainText('No hay transacciones en este período');
  await page.getByRole('radio', { name: 'Todo' }).click();
  await expect(page.getByTestId('export-csv-button')).toContainText('Exportar 1 transacción');
});
