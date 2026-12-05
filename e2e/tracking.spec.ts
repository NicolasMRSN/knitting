import { expect, test } from '@playwright/test'

test('avance le rang à chaque tap et le retrouve après un rechargement', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: /Rang 1/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Rang précédent' })).toBeDisabled()

  await page.getByRole('button', { name: 'Rang suivant ＋' }).click()
  await page.getByRole('button', { name: 'Rang suivant ＋' }).click()
  await expect(page.getByRole('heading', { name: /Rang 3/ })).toBeVisible()

  await page.reload()
  await expect(page.getByRole('heading', { name: /Rang 3/ })).toBeVisible()
  await page.getByRole('button', { name: 'Rang précédent' }).click()
  await expect(page.getByRole('heading', { name: /Rang 2/ })).toBeVisible()
})

test('crée un compteur et le retrouve après un rechargement', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '＋ Compteur' }).click()
  await page.getByRole('textbox', { name: 'Nom' }).fill('Torsades')
  await page.getByRole('button', { name: 'Ajouter', exact: true }).click()
  const tile = page.getByRole('region', { name: 'Compteurs' })
  await expect(tile.getByText('Torsades')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('region', { name: 'Compteurs' }).getByText('Torsades')).toBeVisible()
})
