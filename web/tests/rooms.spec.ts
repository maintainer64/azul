import { expect, test, APIRequestContext, Page } from '@playwright/test';

async function create(
  request: APIRequestContext,
  name: string,
  game: string,
  mode = 'online',
  priv = false,
) {
  const res = await request.post('/api/rooms', {
    data: {
      name,
      nickname: 'Ведущий',
      private: priv,
      settings: {
        game,
        mode,
        rules: game === 'azul' ? 'classic' : '',
        timer: 'off',
        seconds: 60,
        seats: mode === 'solo' ? ['human', 'hard'] : ['human', 'human'],
      },
    },
  });
  expect(res.status()).toBe(201);
  return res.json();
}

async function screens(page: Page, kind: string) {
  await page.evaluate(() => document.fonts.ready);
  for (const [width, height] of [
    [1440, 940],
    [1024, 768],
    [768, 1024],
    [390, 844],
    [320, 650],
  ]) {
    await page.setViewportSize({ width, height });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    ).toBeLessThanOrEqual(1);
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve(null))),
        ),
    );
    await page.screenshot({
      path: test.info().outputPath(kind + '-' + width + '.png'),
      fullPage: width > 720,
    });
  }
}
test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => {
    throw e;
  });
  await page.goto('/');
  await expect(page.locator('.room-starts .start')).toHaveCount(3);
  await expect(page.locator('nav [aria-current]')).toHaveText('Комнаты');
});

test('home offers each mode before picking a game', async ({ page }) => {
  await expect(page.locator('.spotlight .primary')).toBeEnabled();
  await screens(page, 'home');
  for (const [start, expected] of [
    ['Играть с ботами', 'С ботами'],
    ['Создать комнату', 'По сети'],
    ['За одним столом', 'За одним столом'],
  ]) {
    await page.getByRole('button', { name: start, exact: true }).click();
    await expect(page.locator('.picker')).toHaveCount(15);
    await page.locator('.picker').first().click();
    await expect(page.locator('dialog .segments [aria-pressed=true]')).toHaveText(expected);
    await page.keyboard.press('Escape');
  }
  await page.getByRole('button', { name: 'Играть с ботами' }).click();
  await page.locator('.picker').nth(1).click();
  await page.getByLabel('Место 2').selectOption('expert');
  await page.getByText('Начать игру').click();
  await expect(page.locator('.scoreboard')).toContainText('Эксперт');
  const url = page.url();
  await page.getByLabel('К комнатам').click();
  await expect(page.locator('.directory-row').first()).toContainText('Ваш ход');
  await page.locator('.directory-row').first().click();
  await expect(page).toHaveURL(url);
  await expect(page.locator('.action-bar')).toBeVisible();
  await page.getByLabel('К комнатам').click();
  await page.getByRole('button', { name: 'Игры', exact: true }).click();
  await expect(page.locator('.catalog .card')).toHaveCount(15);
  await expect(page.locator('.resume')).toBeVisible();
});

test('find a room, join a free seat and continue from the filtered list', async ({
  page,
  browser,
  baseURL,
}) => {
  const host = await browser.newContext({ baseURL });
  await host.request.post('/api/session');
  const pub = await create(host.request, 'Вечер у моря', 'azul');
  await create(host.request, 'Семейный стол', 'cats');
  await create(host.request, 'Только по приглашению', 'duel', 'online', true);
  await create(page.request, 'Заповедник', 'valley', 'solo');
  await create(page.request, 'Друзья по субботам', 'glass', 'online', true);
  await page.reload();
  await expect(page.locator('.directory-row').first()).toContainText('Ваш ход');
  await expect(page.locator('.directory-list')).not.toContainText('Только по приглашению');
  await screens(page, 'rooms');
  await page.getByRole('button', { name: 'Мои комнаты' }).click();
  await expect(page.locator('.directory-row')).toHaveCount(2);
  await page.getByText('Есть места', { exact: true }).click();
  await expect(page.locator('.directory-list')).not.toContainText('Заповедник');
  const search = page.getByLabel('Поиск комнаты или игры');
  await search.fill('мОрЯ');
  await expect(page.locator('.directory-row')).toHaveCount(1);
  await search.fill('кошкин');
  await expect(page.locator('.directory-row')).toContainText('Семейный стол');
  await search.fill('нет совпадений');
  await page.getByText('Показать все комнаты').click();
  await expect(search).toHaveValue('');
  await page.locator('.directory-row').filter({ hasText: 'Вечер у моря' }).click();
  await page.getByLabel('Ваше имя').fill('Гость');
  await page.getByText('Занять место').click();
  await expect(page.locator('.lobby')).toContainText('Вечер у моря');
  await expect(page).toHaveURL('/room/' + pub.id);
  await page.getByText('Комнаты', { exact: true }).click();
  await page.locator('nav [aria-current]').waitFor();
  await page.getByRole('button', { name: 'Мои комнаты' }).click();
  await expect(page.locator('.directory-row').filter({ hasText: 'Вечер у моря' })).toContainText(
    'Открыть',
  );
  await host.close();
});

test('pasted room invitations preserve spectator permissions and stay on this server', async ({
  page,
  browser,
  baseURL,
}) => {
  const host = await browser.newContext({ baseURL });
  await host.request.post('/api/session');
  const room = await create(host.request, 'Лунный вечер', 'duel', 'online', true);
  await page.getByText('Войти по ссылке').click();
  const input = page.getByLabel('Ссылка игрока или зрителя');
  await input.fill('https://example.org/bad-link');
  await page.getByText('Открыть комнату').click();
  await expect(page.getByRole('alert')).toBeVisible();
  await input.fill('http://example.org/room/' + room.id + '?watch=' + room.watch);
  await page.getByText('Открыть комнату').click();
  await expect(page.locator('.lobby')).toContainText('Лунный вечер');
  await expect(page.getByText('Пригласить')).toHaveCount(0);
  await page.goto('/');
  await page.getByText('Войти по ссылке').click();
  await input.fill(baseURL + '/room/' + room.id + '?invite=' + room.invite);
  await page.getByText('Открыть комнату').click();
  await page.getByText('Занять место').click();
  await expect(page.getByText('Пригласить')).toBeVisible();
  await host.close();
});

test('preview a waiting and a running table without taking a seat or sending a move', async ({
  page,
  browser,
  baseURL,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const host = await browser.newContext({ baseURL });
  await host.request.post('/api/session');
  const pub = await create(host.request, 'Озеро', 'lights');
  const active = await create(page.request, 'Дикий край', 'wild', 'solo');
  await page.reload();
  await page.getByLabel('Превью · Озеро').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Свободно');
  await expect(dialog).toContainText('Ведущий');
  await expect(dialog.getByText('Войти', { exact: true })).toBeVisible();
  await dialog.getByLabel('Закрыть').click();
  expect((await (await host.request.get('/api/rooms/' + pub.id)).json()).revision).toBe(pub.revision);
  await page.getByLabel('Превью · Дикий край').click();
  await expect(dialog.locator('.play-grid button')).toHaveCount(25);
  await expect(dialog.locator('.play-grid button:enabled')).toHaveCount(0);
  await dialog.locator('.participants button').last().click();
  await expect(dialog.locator('.participants button').last()).toHaveAttribute('aria-pressed', 'true');
  await page.screenshot({ path: test.info().outputPath('room-preview.png') });
  await dialog.getByText('Продолжить').click();
  await expect(page).toHaveURL('/room/' + active.id);
  await expect(page.locator('.action-bar')).toContainText('Ваш ход');
  expect((await (await page.request.get('/api/rooms/' + active.id)).json()).revision).toBe(
    active.revision,
  );
  await host.close();
});
