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

  // « ＋ Grille » ne cherche rien : le cadre se règle à la main, la reconnaissance se demande.
  await expect(page.getByRole('button', { name: 'Utiliser cette grille' })).toBeVisible()
  await page.getByRole('button', { name: /Reconnaître la grille/ }).click()

  // Une proposition, à valider ou corriger : on la voit, elle n'est pas appliquée en silence (ADR-0007).
  await expect(page.getByText('8 colonnes × 6 rangs')).toBeVisible({ timeout: 20_000 })
  await expect(page.getByRole('region', { name: /Grille suivie/ })).toHaveCount(0)

  await page.getByRole('button', { name: 'Utiliser', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Grille suivie : Grille 1' })).toBeVisible()
  await expect(page.getByRole('status', { name: 'Colonne en cours' })).toHaveText('Colonne 1 / 8')
  // Les notes restent sous le conteneur de la grille.
  await expect(page.getByRole('region', { name: 'Notes et page du PDF' })).toBeVisible()
})

test('plusieurs grilles sur un PDF, des cases colorées une à une, un patron sans nombre de rangs', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Mes projets' }).click()
  await page.getByRole('button', { name: 'Nouveau projet' }).click()
  await page.getByLabel('Nom du projet').fill('Deux grilles')
  await page
    .locator('.new-project input[type="file"]')
    .setInputFiles({ name: 'diagramme.pdf', mimeType: 'application/pdf', buffer: makePdf(1, { columns: 8, rows: 6 }) })
  await page.getByRole('button', { name: 'Créer le projet' }).click()

  // Aucun nombre de rangs : le rang se compte sans fin.
  await expect(page.getByRole('heading', { name: 'Rang 1' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Rang 1' })).not.toContainText('/')
  await page.getByRole('button', { name: 'Rang suivant ＋' }).click()
  await expect(page.getByRole('heading', { name: 'Rang 2' })).toBeVisible()

  await expect(page.getByRole('img', { name: 'Page 1 sur 1 de diagramme' })).toBeVisible()
  await page.getByRole('button', { name: 'Ajouter une grille à cette page' }).click()
  await page.getByRole('button', { name: 'Utiliser cette grille' }).click()
  await page.getByRole('button', { name: 'Ajouter une grille', exact: true }).click()
  await page.getByRole('button', { name: 'Utiliser cette grille' }).click()
  await expect(page.getByRole('button', { name: 'Grille 1 · suivie' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Grille 2' })).toBeVisible()

  // 🪄 : la palette, puis toucher une case la colore.
  await page.getByRole('button', { name: 'Marqueurs magiques' }).click()
  await expect(page.getByRole('group', { name: 'Couleurs' })).toBeVisible()
  const view = page.getByRole('region', { name: 'Grille suivie : Grille 1' }).getByTestId('notes-surface')
  await view.click()
  await expect(page.locator('.grid-mark')).toHaveCount(1)
  await page.getByRole('button', { name: 'Terminer' }).click()
  await expect(page.getByRole('region', { name: 'Notes et page du PDF' })).toBeVisible()
})
