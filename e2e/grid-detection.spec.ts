import { expect, test } from '@playwright/test'
import { makePdf } from './pdf'

test('repère une grille tracée sur la page du PDF et la propose, sans l’imposer', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: /Rang 1/ })).toBeVisible()
  await page.getByRole('button', { name: 'Mes projets' }).click()
  await page.getByRole('button', { name: 'Nouveau projet' }).click()

  await page.getByLabel('Nom du projet').fill('Grille e2e')
  await page
    .locator('.new-project input[type="file"]')
    .setInputFiles({ name: 'diagramme.pdf', mimeType: 'application/pdf', buffer: makePdf(1, { columns: 8, rows: 6 }) })
  await page.getByLabel('Nom de la section 1').fill('Corps')
  await page.getByLabel('Rangs de la section 1').fill('20')
  await page.getByRole('button', { name: 'Créer le projet' }).click()

  await expect(page.getByRole('img', { name: 'Page 1 sur 1 de diagramme' })).toBeVisible()
  await page.getByRole('button', { name: 'Ajouter une grille à cette page' }).click()

  // Une proposition, à valider ou corriger : on la voit, elle n'est pas appliquée en silence (ADR-0007).
  await expect(page.getByText('8 colonnes × 6 rangs')).toBeVisible({ timeout: 20_000 })
})
