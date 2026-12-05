import { expect, test } from '@playwright/test'
import { makePdf } from './pdf'

// CLAUDE.md règle 3 : tout ce qui sert à tricoter fonctionne sans réseau.
test('s’ouvre et sert à tricoter sans réseau, PDF compris', async ({ page, context }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: /Rang 1/ })).toBeVisible()
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))

  await page.getByLabel('Ajouter un PDF').setInputFiles({ name: 'patron.pdf', mimeType: 'application/pdf', buffer: makePdf(2) })
  await expect(page.getByRole('img', { name: 'Page 1 sur 2 de patron' })).toBeVisible()
  // Recharger une fois en ligne : la page est alors contrôlée par le service worker.
  await page.reload()
  await expect(page.getByRole('heading', { name: /Rang 1/ })).toBeVisible()

  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: /Rang 1/ })).toBeVisible()
  await expect(page.getByRole('img', { name: 'Page 1 sur 2 de patron' })).toBeVisible()
  await page.getByRole('button', { name: 'Rang suivant ＋' }).click()
  await expect(page.getByRole('heading', { name: /Rang 2/ })).toBeVisible()
})
