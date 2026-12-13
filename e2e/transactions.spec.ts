import { test, expect, seedApp, readStorage, KEYS } from './support/fixtures';

type StoredTransaction = { id: string; type: string; amount: number; description: string; envelopeId: string; toEnvelopeId?: string };

test('record an income in an envelope', async ({ page }) => {
  await seedApp(page, { envelopes: [{ id: 'e1', name: 'Comida', limit: 100000 }] });
  await page.goto('/');

  await page.getByRole('button', { name: /Comida/ }).click();
  await page.getByRole('button', { name: '+ Nueva transacción' }).click();

  await page.getByRole('radio', { name: 'Ingreso' }).click();
  await page.getByLabel(/^Monto/).fill('20000');
  await page.getByLabel('Descripción', { exact: true }).fill('Reembolso');
  await page.getByRole('button', { name: 'Guardar' }).click();

  await expect(page.getByText('Reembolso').filter({ visible: true })).toBeVisible();
  const saved = await readStorage<StoredTransaction[]>(page, KEYS.transactions);
  expect(saved).toEqual([expect.objectContaining({ envelopeId: 'e1', type: 'income', amount: 20000, description: 'Reembolso' })]);
});

test('edit the description of an expense', async ({ page }) => {
  await seedApp(page, {
    envelopes: [{ id: 'e1', name: 'Comida', limit: 100000 }],
    transactions: [{ id: 't1', envelopeId: 'e1', amount: 5000, description: 'Panadería' }],
  });
  await page.goto('/');

  await page.getByRole('button', { name: /Comida/ }).click();
  await page.getByText('Panadería').filter({ visible: true }).click();
  await page.getByLabel('Descripción', { exact: true }).fill('Panadería del barrio');
  await page.getByRole('button', { name: 'Guardar' }).click();

  await expect(page.getByText('Panadería del barrio').filter({ visible: true })).toBeVisible();
  const saved = await readStorage<StoredTransaction[]>(page, KEYS.transactions);
  expect(saved).toEqual([expect.objectContaining({ id: 't1', amount: 5000, description: 'Panadería del barrio' })]);
});

test('an expense without an amount is not saved', async ({ page }) => {
  await seedApp(page, { envelopes: [{ id: 'e1', name: 'Comida', limit: 100000 }] });
  await page.goto('/');

  await page.getByRole('button', { name: /Comida/ }).click();
  await page.getByRole('button', { name: '+ Nueva transacción' }).click();
  await page.getByLabel('Descripción', { exact: true }).fill('Sin monto');
  await page.getByRole('button', { name: 'Guardar' }).click();

  // Still on the form, and nothing was written.
  await expect(page.getByLabel(/^Monto/)).toBeVisible();
  expect((await readStorage<StoredTransaction[]>(page, KEYS.transactions)) ?? []).toHaveLength(0);
});

test('move money between envelopes with a transfer', async ({ page }) => {
  await seedApp(page, {
    envelopes: [
      { id: 'e1', name: 'Comida', limit: 100000 },
      { id: 's1', name: 'Viaje', type: 'ahorro', limit: 500000 },
    ],
  });
  await page.goto('/');

  await page.getByRole('button', { name: /Comida/ }).click();
  await page.getByRole('button', { name: 'Transferir' }).click();
  await page.getByRole('button', { name: 'Hacia: Sobre de destino' }).click();
  await page.getByRole('button', { name: 'Viaje (CRC)' }).click();
  await page.getByLabel(/^Monto/).fill('10000');
  await page.getByLabel('Nota (opcional)', { exact: true }).fill('Ahorro mensual');
  await page.getByRole('button', { name: 'Guardar' }).click();

  await expect(page.getByText('Ahorro mensual').filter({ visible: true })).toBeVisible();
  const saved = await readStorage<StoredTransaction[]>(page, KEYS.transactions);
  expect(saved).toEqual([
    expect.objectContaining({ type: 'transfer', envelopeId: 'e1', toEnvelopeId: 's1', amount: 10000, description: 'Ahorro mensual' }),
  ]);
});
