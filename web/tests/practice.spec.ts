import { test, expect, Page } from '@playwright/test';

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
async function capture(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: test.info().outputPath(name + '.png'), animations: 'disabled' });
}
test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => {
    throw e;
  });
  await page.goto('/');
  await expect(page.locator('.start')).toHaveCount(3);
});

test('search by inspiration and try a move in every game without saving', async ({ page }) => {
  const ids = [
    'azul',
    'duel',
    'garden',
    'china',
    'north',
    'quilt',
    'cats',
    'valley',
    'glass',
    'stones',
    'coral',
    'moon',
    'city',
    'lights',
    'wild',
  ];
  const games = [
    'Азул',
    'Солнце и Луна',
    'Летний сад',
    'Синий фарфор',
    'Северная роспись',
    'Лоскуты',
    'Кошкин плед',
    'Заповедник',
    'Витраж',
    'Mandala Stones',
    'Риф',
    'Nova Luna',
    'Акрополис',
    'Lanterns',
    'Cascadia',
  ];
  let posts = 0;
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().endsWith('/api/rooms')) posts++;
  });
  for (const [i, id] of ids.entries()) {
    await page.setViewportSize({ width: i % 2 === 0 ? 390 : 320, height: i % 2 === 0 ? 844 : 568 });
    await page.getByRole('button', { name: 'Играть с ботами' }).tap();
    if (!i) await capture(page, 'picker');
    await page.locator('.game-picker').getByLabel('Поиск игры').fill(games[i]);
    await page.locator('.picker').first().tap();
    await expect(page.getByLabel('Место 2')).toHaveValue('normal');
    if (id === 'wild') await capture(page, 'setup-wild');
    await page.getByText('Пробный ход', { exact: true }).tap();
    const trial = page.locator('dialog.practice');
    await expect(trial.locator('.table.' + id)).toBeVisible();
    await expect(trial.locator('.action-bar .tip')).toBeInViewport();
    await trial.getByLabel('Подсказка').tap();
    await expect(trial.locator('.chosen')).not.toHaveCount(0);
    await expect(trial.getByText('Подтвердить')).toHaveCount(0);
    expect(await trial.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await capture(page, 'trial-' + id);
    await trial.getByLabel('Сбросить выбор').tap();
    await expect(trial.locator('.chosen')).toHaveCount(0);
    await expect(trial.locator('.stock button:enabled').first()).toBeInViewport({ ratio: 1 });
    await trial.getByLabel('Подсказка').tap();
    await trial.getByText('Готово').tap();
    await expect(page.getByLabel('Место 2')).toHaveValue('normal');
    await page.getByLabel('Закрыть').tap();
  }
  expect(posts).toBe(0);
  expect(await (await page.request.get('/api/journal')).json()).toEqual([]);
});

test('suggest, rotate and revise a city move on a phone before sending', async ({ page }) => {
  await page.getByText('Игры', { exact: true }).tap();
  await page.getByLabel('Поиск игры').fill('AKROPOLIS');
  await expect(page.locator('.catalog .card')).toHaveCount(1);
  await page.locator('.cover').tap();
  await page.getByText('За одним столом').tap();
  await page.getByText('Начать игру').tap();
  const revision = async () =>
    (await (await page.request.get(page.url().replace('/room/', '/api/rooms/'))).json()).revision;
  await expect(page.locator('.table.city')).toBeVisible();
  const initial = await revision();
  await page.locator('.market button').nth(1).tap();
  await page.getByLabel('Подсказка').tap();
  await expect(page.locator('.chosen')).toHaveCount(2);
  await page.getByLabel('Повернуть').tap();
  await expect(page.locator('.chosen')).toHaveCount(2);
  await page.locator('.play-grid button:enabled').last().tap();
  await page.locator('.scoreboard button').nth(1).tap();
  await expect(page.locator('.chosen')).toHaveCount(0);
  await page.getByText('Моё поле').tap();
  await expect(page.locator('.chosen')).toHaveCount(2);
  await capture(page, 'city-move');
  expect(await revision()).toBe(initial);
  await page.getByText('Подтвердить').tap();
  await expect.poll(revision).toBeGreaterThan(initial);
});

test('browse the six new games and change a selection without losing the mode', async ({ page }) => {
  await page.getByRole('button', { name: 'За одним столом' }).tap();
  await page.getByText('Новинки', { exact: true }).tap();
  await expect(page.locator('.picker')).toHaveCount(6);
  await page.locator('.picker').first().focus();
  await capture(page, 'new-games');
  await page.locator('.picker').last().tap();
  await page.getByText('К играм', { exact: true }).tap();
  await expect(page.locator('.picker')).toHaveCount(6);
  await expect(page.locator('.picker').last()).toBeFocused();
  await page.locator('.game-picker').getByText('Все', { exact: true }).tap();
  await page.locator('.picker').first().tap();
  await expect(page.locator('.setup .segments [aria-pressed=true]')).toHaveText('За одним столом');
  await page.setViewportSize({ width: 320, height: 568 });
  await page.getByText('Пробный ход', { exact: true }).tap();
  const practice = page.locator('.practice');
  await practice.getByLabel('Подсказка').tap();
  await expect(practice.getByLabel('Закрыть')).toBeInViewport({ ratio: 1 });
  await capture(page, 'compact-azul');
  await practice.getByLabel('Закрыть').tap();
  await expect(page.locator('.setup')).toBeVisible();
});

test('new games respond to a phone move and resume from the same position', async ({ page }) => {
  for (const [index, id] of ['stones', 'coral', 'moon', 'city', 'lights', 'wild'].entries()) {
    await page.getByRole('button', { name: 'Играть с ботами' }).tap();
    await page.getByText('Новинки', { exact: true }).tap();
    await page.locator('.picker').nth(index).tap();
    await page.getByLabel('Место 2').selectOption(['easy', 'normal', 'hard', 'expert'][index % 4]);
    await page.getByText('Начать игру').tap();
    await expect(page.locator('.table.' + id)).toBeVisible();
    const url = page.url();
    await page.getByLabel('Подсказка').tap();
    await page.getByText('Подтвердить').tap();
    await expect(page.locator('.game-head')).toContainText('Раунд 2 из');
    await expect(page.locator('.action-bar')).toContainText('Ваш ход');
    await page.getByLabel('К комнатам').tap();
    const row = page.locator('.directory-row').first();
    await expect(row).toContainText('Продолжить');
    await row.tap();
    await expect(page).toHaveURL(url);
    await expect(page.locator('.game-head')).toContainText('Раунд 2 из');
    await page.getByLabel('К комнатам').tap();
  }
});
