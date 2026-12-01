import { expect, test } from '@playwright/test';

test('Russian is the default and the English selection survives reloads', async ({ context, page }) => {
  await context.addInitScript(() => localStorage.setItem('azul-language', 'en'));
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await expect(page.getByRole('radio', { name: 'Играть с ботом' })).toBeVisible();

  const language = page.getByRole('combobox', { name: 'Язык / Language' });
  await expect(language.locator('option')).toHaveText(['RU', 'EN']);
  await expect(language).toHaveValue('ru');
  await language.selectOption('en');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('radio', { name: 'Play with a bot' })).toBeVisible();
});
