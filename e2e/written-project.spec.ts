import { expect, test } from '@playwright/test'
import { makePdf } from './pdf'

test('crée un patron écrit avec son PDF, tourne les pages et retrouve tout après un rechargement', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: /Rang 1/ })).toBeVisible()
  await page.getByRole('button', { name: 'Mes projets' }).click()
  await page.getByRole('button', { name: 'Nouveau projet' }).click()

  await page.getByLabel('Nom du projet').fill('Pull e2e')
  await page.locator('.new-project input[type="file"]').setInputFiles({ name: 'patron.pdf', mimeType: 'application/pdf', buffer: makePdf(3) })
  await page.getByLabel('Nom de la section 1').fill('Corps')
  await page.getByLabel('Rangs de la section 1').fill('40')
  await page.getByRole('button', { name: 'Créer le projet' }).click()

  await expect(page.getByRole('img', { name: 'Page 1 sur 3 de patron' })).toBeVisible()
  await expect(page).toHaveTitle('Pull e2e — Knitting')
  await page.getByRole('button', { name: 'Page 3' }).click()
  await expect(page.getByRole('img', { name: 'Page 3 sur 3 de patron' })).toBeVisible()
  await page.getByRole('button', { name: 'Rang suivant ＋' }).click()

  await page.reload()
  await expect(page.getByRole('heading', { name: /Rang 2/ })).toBeVisible()
  await expect(page.getByRole('img', { name: 'Page 3 sur 3 de patron' })).toBeVisible()
})

test('renomme un projet', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: /Rang 1/ })).toBeVisible()
  await page.getByRole('button', { name: 'Modifier le projet' }).click()
  await page.getByLabel('Nom du projet').fill('Bonnet e2e')
  await page.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(page).toHaveTitle('Bonnet e2e — Knitting')
})
