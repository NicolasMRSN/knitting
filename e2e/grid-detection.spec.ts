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
  // « ＋ Grille » (rangée du haut, seul endroit où l'on en ajoute) lance la recherche tout de suite.
  await page.getByRole('button', { name: 'Ajouter une grille', exact: true }).click()

  // Une proposition, à ajuster aux coins ou à corriger : on la voit, elle n'est pas appliquée en silence (ADR-0007).
  await expect(page.getByText(/Grille trouvée automatiquement/)).toBeVisible({ timeout: 20_000 })
  await expect(page.getByRole('spinbutton', { name: 'Colonnes' })).toHaveValue('8')
  await expect(page.getByRole('spinbutton', { name: 'Rangs' })).toHaveValue('6')
  await expect(page.getByRole('region', { name: /Grille suivie/ })).toHaveCount(0)

  await page.getByRole('button', { name: 'Utiliser cette grille' }).click()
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
  await page.getByRole('button', { name: 'Ajouter une grille', exact: true }).click()
  await page.getByRole('button', { name: 'Utiliser cette grille' }).click({ timeout: 20_000 })
  await page.getByRole('button', { name: 'Ajouter une grille', exact: true }).click()
  await page.getByRole('button', { name: 'Utiliser cette grille' }).click({ timeout: 20_000 })
  await expect(page.getByRole('button', { name: 'Grille 1 · suivie' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Grille 2' })).toBeVisible()

  // 🪄 : la palette, puis toucher une case la colore.
  await page.getByRole('button', { name: 'Marqueurs magiques' }).click()
  await expect(page.getByRole('group', { name: 'Couleurs' })).toBeVisible()
  const view = page.getByRole('region', { name: 'Grille à colorier : Grille 1' }).getByTestId('notes-surface')
  await view.click()
  await expect(page.locator('.grid-mark')).toHaveCount(1)
  await page.getByRole('button', { name: 'Terminer' }).click()
  await expect(page.getByRole('region', { name: 'Notes et page du PDF' })).toBeVisible()
})

test('règle une ligne de la grille proposée, puis reconnaît les cases semblables avant de les colorer', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Mes projets' }).click()
  await page.getByRole('button', { name: 'Nouveau projet' }).click()
  await page.getByLabel('Nom du projet').fill('Lignes et cases')
  await page
    .locator('.new-project input[type="file"]')
    .setInputFiles({ name: 'diagramme.pdf', mimeType: 'application/pdf', buffer: makePdf(1, { columns: 8, rows: 6 }) })
  await page.getByRole('button', { name: 'Créer le projet' }).click()
  await expect(page.getByRole('img', { name: 'Page 1 sur 1 de diagramme' })).toBeVisible()

  // La proposition est de 8 colonnes : on coupe une case en deux, une ligne de plus, puis on valide.
  await page.getByRole('button', { name: 'Ajouter une grille', exact: true }).click()
  await expect(page.getByRole('spinbutton', { name: 'Colonnes' })).toHaveValue('8', { timeout: 20_000 })
  await page.getByRole('button', { name: 'Corriger une ligne mal placée' }).click()
  await expect(page.getByRole('status', { name: 'Ligne en cours' })).toHaveText('Ligne 1 / 7')
  await page.getByRole('button', { name: 'Ajouter une colonne ici' }).click()
  await expect(page.getByRole('spinbutton', { name: 'Colonnes' })).toHaveValue('9')
  await expect(page.getByRole('button', { name: 'Ligne 2 des colonnes' })).toBeVisible()
  await page.getByRole('button', { name: 'Utiliser cette grille' }).click()
  await expect(page.getByRole('status', { name: 'Colonne en cours' })).toHaveText('Colonne 1 / 9')

  // 🪄 : toucher une case, chercher les semblables : une proposition à valider, rien n'est coloré avant.
  await page.getByRole('button', { name: 'Marqueurs magiques' }).click()
  const view = page.getByRole('region', { name: 'Grille à colorier : Grille 1' }).getByTestId('notes-surface')
  await view.click()
  await expect(page.locator('.grid-mark')).toHaveCount(1)
  await page.getByRole('button', { name: /Reconnaître les cases semblables/ }).click()
  await expect(page.getByRole('status', { name: 'Cases trouvées' })).toContainText('cases trouvées', { timeout: 20_000 })
  await expect(page.locator('.grid-proposal').first()).toBeVisible()
  // La proposition s'affiche dans la couleur choisie, sans rien colorer avant de valider : « Annuler » la fait disparaître.
  await page.getByRole('button', { name: 'Annuler' }).click()
  await expect(page.locator('.grid-mark')).toHaveCount(1)
  await page.getByRole('button', { name: /Reconnaître les cases semblables/ }).click()
  await expect(page.locator('.grid-proposal').first()).toBeVisible({ timeout: 20_000 })
  await page.getByRole('button', { name: /Colorier en/ }).click()
  await expect(page.locator('.grid-proposal')).toHaveCount(0)
  expect(await page.locator('.grid-mark').count()).toBeGreaterThan(1)
})
