import { expect, test, Page } from '@playwright/test';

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
  'Круг самоцветов',
  'Коралловый сад',
  'Лунная тропа',
  'Город террас',
  'Огни на воде',
  'Дикий край',
];

async function fit(page: Page) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(1);
}
async function capture(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(
    () =>
      new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(null)))),
  );
  await page.screenshot({
    path: test.info().outputPath(name + '.png'),
    animations: 'disabled',
    fullPage: name !== 'journal' && !(name.startsWith('library-') && page.viewportSize()!.width < 741),
  });
}
test.beforeEach(async ({ page }) => {
  page.on('pageerror', (error) => {
    throw error;
  });
  await page.goto('/games');
  await expect(page.locator('.card')).toHaveCount(games.length);
});

test('responsive collection, favorites, filters and rules', async ({ page }) => {
  for (const [width, height] of [
    [1440, 1000],
    [1024, 768],
    [768, 1024],
    [390, 844],
    [320, 690],
  ]) {
    await page.setViewportSize({ width, height });
    await fit(page);
    await capture(page, 'library-' + width);
  }
  await page.getByLabel('Избранное · Лоскуты').click();
  await page.reload();
  await page.getByRole('button', { name: 'Избранное', exact: true }).click();
  await expect(page.locator('.card')).toHaveCount(1);
  await page.getByLabel('Число игроков').selectOption('3');
  await expect(page.locator('.card')).toHaveCount(0);
  await page.getByText('Показать все игры').click();
  await page.locator('.cover').first().click();
  await capture(page, 'setup');
  await page.getByText('Правила').click();
  await expect(page.getByText(/Соберите горизонтальный/)).toBeVisible();
  await page.getByText('Понятно').click();
  await page.getByLabel('Место 2').selectOption('expert');
  await page.getByLabel('Добавить место').click();
  await expect(page.getByLabel('Место 3')).toHaveValue('normal');
  await fit(page);
});

for (const [index, game] of games.entries()) {
  test('play ' + game + ' on touch screens', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.getByLabel('Играть в «' + game + '»').click();
    await page.getByText('За одним столом').click();
    await page.getByText('Начать игру').click();
    await expect(page.locator('.action-bar')).toBeVisible();
    await fit(page);
    await capture(page, 'tablet');
    await page.getByText('Правила', { exact: true }).click();
    await expect(page.getByRole('dialog').locator('p')).not.toHaveCount(1);
    await page.keyboard.press('Escape');
    if (index === 0) {
      await page.locator('.factory button').first().click();
      await page.locator('.line:enabled').first().click();
    } else {
      await page.locator('.market button:enabled').last().click();
      if (index === 5 || index === 12) {
        await page.locator('.market button:enabled').nth(1).click();
        if (await page.locator('.rotate').count()) await page.locator('.rotate').click();
      }
      await page.locator('.play-grid button:enabled').first().click();
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await fit(page);
    await capture(page, 'mobile');
    for (const [width, height] of [
      [320, 568],
      [844, 390],
      [1024, 768],
      [1366, 850],
    ]) {
      await page.setViewportSize({ width, height });
      await fit(page);
      await expect(page.getByText('Подтвердить')).toBeEnabled();
      if (width === 844) {
        await expect(page.getByText('Подтвердить')).toBeInViewport({ ratio: 1 });
        await expect(page.locator('.board-zone')).toBeInViewport({ ratio: 1 });
        await capture(page, 'landscape');
      }
    }
    await capture(page, 'desktop');
    await page.getByText('Подтвердить').click();
    await expect(page.getByLabel('Отменить ход')).toBeEnabled();
    await page.getByLabel('Отменить ход').click();
    await expect(page.getByLabel('Отменить ход')).toBeDisabled();
    await page.reload();
    await expect(page.locator('.action-bar')).toBeVisible();
  });
}

test('finish against a bot, see private history and rematch', async ({ page, browser, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.cover').nth(1).click();
  await page.getByLabel('Место 2').selectOption('expert');
  await page.getByText('Начать игру').click();
  await expect(page.locator('.scoreboard')).toContainText('Эксперт');
  const roomId = page.url().split('/').pop();
  for (let i = 0; i < 8; i++) {
    await expect(page.locator('.game-head')).toContainText('Раунд ' + (i + 1) + ' из 8');
    await expect(page.locator('.action-bar')).toContainText('Ваш ход');
    await page.locator('.market button').first().click();
    await page.locator('.play-grid button:enabled').first().click();
    await page.getByText('Подтвердить').click();
    if (i === 2) await page.reload();
  }
  await expect(page.locator('.victory')).toBeVisible();
  await capture(page, 'result');
  await page.getByText('Журнал', { exact: true }).click();
  await expect(page.locator('.entry')).toHaveCount(1);
  await expect(page.locator('.entry .winner')).not.toHaveCount(0);
  await fit(page);
  await capture(page, 'journal');
  await expect(page.locator('.stats b').first()).toHaveText('1');
  await page.getByLabel('Выбор игры').selectOption('azul');
  await expect(page.locator('.entry')).toHaveCount(0);
  await page.getByLabel('Выбор игры').selectOption('duel');
  await expect(page.locator('.entry')).toHaveCount(1);
  await page.setViewportSize({ width: 1440, height: 900 });
  await capture(page, 'journal-desktop');
  await page.getByRole('button', { name: 'К столу' }).click();
  await page.getByText('Реванш').click();
  await expect(page.locator('.action-bar')).toContainText('Ваш ход');
  await page.getByLabel('К комнатам').click();
  await expect(page.locator('.directory-row').filter({ hasText: 'Солнце и Луна' })).toContainText(
    'Продолжить',
  );
  await page.getByText('Журнал', { exact: true }).click();
  await expect(page.locator('.entry')).toHaveCount(1);
  await expect(page.getByText('Продолжить')).toBeVisible();
  const other = await browser.newContext({ baseURL });
  expect((await (await other.request.get('/api/journal')).json()).some((e) => e.room === roomId)).toBe(
    false,
  );
  await other.close();
});

test('private room, mixed seats, guest and spectator', async ({ page, browser, baseURL }) => {
  await page.getByText('Комнаты', { exact: true }).click();
  await page.getByText('Создать комнату', { exact: true }).click();
  await page.locator('.picker').nth(2).click();
  await page.getByLabel('Ваше имя').fill('Ведущий');
  await page.getByLabel('Добавить место').click();
  await page.getByLabel('Место 3').selectOption('hard');
  await page.getByRole('dialog').getByText('Создать комнату', { exact: true }).click();
  await expect(page.locator('.lobby')).toContainText('Свободное место');
  const url = page.url();
  const room = await (await page.request.get(url.replace('/room/', '/api/rooms/'))).json();
  const other = await browser.newContext({
    baseURL,
    hasTouch: true,
    viewport: { width: 820, height: 1180 },
  });
  const guest = await other.newPage();
  await guest.goto(url + '?invite=' + room.invite);
  await guest.getByLabel('Ваше имя').fill('Гость');
  await guest.getByText('Занять место').tap();
  await expect(page.locator('.lobby')).toContainText('Гость');
  await page.getByText('Начать игру').click();
  await expect(guest.locator('.scoreboard')).toContainText('Сложный');
  await page.locator('.market button').first().click();
  await page.locator('.play-grid button:enabled').first().click();
  await page.getByText('Подтвердить').click();
  await expect(guest.locator('.action-bar')).toContainText('Ваш ход');
  await guest.locator('.market button').first().tap();
  await guest.locator('.play-grid button:enabled').last().tap();
  await guest.getByText('Подтвердить').tap();
  await expect(page.locator('.action-bar')).toContainText('Ваш ход');
  const watch = await other.newPage();
  await watch.goto(url + '?watch=' + room.watch);
  await expect(watch.locator('.action-bar')).toContainText('Наблюдение');
  await expect(watch.getByText('Подтвердить')).toHaveCount(0);
  await page.getByLabel('Отменить ход').click();
  await guest.locator('.vote').getByText('Да', { exact: true }).tap();
  await expect(guest.locator('.action-bar')).toContainText('Ваш ход');
  await other.close();
});

test('four seats, gray wall and hard timer on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await page.locator('.cover').first().click();
  await page.getByText('За одним столом').click();
  await page.getByLabel('Добавить место').click();
  await page.getByLabel('Добавить место').click();
  await page.getByLabel('Ваше имя').fill('И'.repeat(24));
  await page.getByText('Параметры партии').click();
  await page.getByLabel('Стена').selectOption('gray');
  await page.getByLabel('Таймер').selectOption('hard');
  await page.getByText('Начать игру').click();
  await expect(page.locator('.factory')).toHaveCount(9);
  await expect(page.getByText('Серая стена')).toBeVisible();
  await fit(page);
  await capture(page, 'gray');
  await page.setViewportSize({ width: 844, height: 390 });
  await fit(page);
});

test('portrait and landscape collection keeps the last game reachable', async ({ page }) => {
  for (const [width, height] of [
    [320, 680],
    [768, 1024],
    [1024, 768],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(page.locator('header')).toHaveCount(1);
    await expect(page.locator('.card')).toHaveCount(games.length);
    const last = page.locator('.cover').last();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
    if (width === 768) await page.screenshot({ path: test.info().outputPath('last.png') });
    await last.click();
    await expect(page.getByRole('dialog')).toContainText('Дикий край');
    await page.keyboard.press('Escape');
  }
});

test('choose a group on a small phone and reach the last row', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await page.locator('.cover').first().click();
  await page.getByText('За одним столом').click();
  await page.getByLabel('Добавить место').click();
  await page.getByLabel('Добавить место').click();
  await page.getByText('Начать игру').click();
  await page.locator('.factory button').first().click();
  const bar = await page.locator('.action-bar').boundingBox();
  const floor = await page.getByLabel('На пол', { exact: true }).boundingBox();
  expect(floor!.y + floor!.height).toBeLessThan(bar!.y);
  await page.evaluate(
    () =>
      new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(null)))),
  );
  await page.screenshot({ path: test.info().outputPath('after-select.png') });
});

test('navigate and play with the keyboard and reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1024, height: 768 });
  const card = page.getByLabel('Играть в «Лоскуты»');
  await card.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByLabel('Закрыть')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByText('Правила')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Понятно')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByText('Правила')).toBeFocused();
  await page.getByText('Начать игру').press('Enter');
  await expect(page.locator('.market .shape')).toHaveCount(4);
  await page.locator('.market button').first().press('Space');
  await page.locator('.play-grid button:enabled').first().press('Space');
  await page.getByText('Подтвердить').press('Enter');
  await expect(page.getByLabel('Отменить ход')).toBeEnabled();
  await expect(page.locator('.market .shape')).toHaveCount(4);
});

test('complete a gray-wall round including the center and manual placement', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.locator('.cover').first().click();
  await page.getByText('За одним столом').click();
  await page.getByText('Параметры партии').click();
  await page.getByLabel('Стена').selectOption('gray');
  await page.getByText('Начать игру').click();
  await expect(page.locator('.factory')).toHaveCount(5);
  const snapshot = () =>
    page.request.get(page.url().replace('/room/', '/api/rooms/')).then((r) => r.json());
  let sawWall = false;
  let sawMiddle = false;
  for (let i = 0; i < 26; i++) {
    const r = await snapshot();
    if (r.game.round === 2) break;
    if (r.game.phase === 'wall') {
      sawWall = true;
      await page.locator('.wall button:enabled').first().click();
    } else {
      const middle = await page.locator('.middle button').count();
      if (middle) sawMiddle = true;
      await page
        .locator(middle ? '.middle button' : '.factory button')
        .first()
        .click();
      const row = page.locator('.line:enabled').first();
      if (await row.count()) await row.click();
      else await page.getByLabel('На пол', { exact: true }).click();
    }
    await page.getByText('Подтвердить').click();
    await expect(page.locator('.action-bar .icon')).toHaveCount(0);
    await expect.poll(async () => (await snapshot()).revision).toBeGreaterThan(r.revision);
  }
  expect(sawWall).toBe(true);
  expect(sawMiddle).toBe(true);
  await expect(page.locator('.game-head')).toContainText('Раунд 2');
});
