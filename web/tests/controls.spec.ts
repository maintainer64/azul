import { test, expect, Locator, Page } from '@playwright/test';

async function center(element: Locator) {
  await expect(element).toBeInViewport();
  const box = (await element.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function localTable(page: Page, index: number) {
  await page.goto('/games');
  await page.locator('.cover').nth(index).click();
  await page.getByText('За одним столом').click();
  await page.getByText('Начать игру').click();
  await expect(page.locator('.action-bar')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

async function revision(page: Page) {
  const room = await page.request.get(page.url().replace('/room/', '/api/rooms/'));
  return (await room.json()).revision;
}

test('drag a piece with the mouse, cancel and confirm separately', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 820 });
  await localTable(page, 1);
  const start = await revision(page);
  const piece = page.locator('.market button').first();
  const from = await center(piece);
  async function begin() {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 17, from.y + 25, { steps: 4 });
    await expect(page.locator('.drag-tile')).toBeVisible();
  }
  await begin();
  await page.mouse.move(20, 20);
  await page.mouse.up();
  await expect(page.locator('.drag-tile,.selected,.chosen')).toHaveCount(0);
  await begin();
  const dest = await center(page.locator('.play-grid button:enabled').first());
  await page.mouse.move(dest.x, dest.y, { steps: 10 });
  await expect(page.locator('.play-grid .chosen')).toHaveCount(1);
  await page.mouse.up();
  await expect(page.locator('.action-bar')).toContainText('3 из 3');
  expect(await revision(page)).toBe(start);
  await page.getByText('Подтвердить').click();
  await expect.poll(() => revision(page)).toBeGreaterThan(start);
});

test.describe('phone controls', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  test('quick start, profile persistence, table menu and resume', async ({ page }) => {
    await page.goto('/');
    await page.getByLabel('Профиль').tap();
    await page.getByLabel('Заяц').tap();
    await page.getByLabel('Имя в новых партиях').fill('Ника');
    await page.getByText('Сохранить').tap();
    await page.reload();
    await expect(page.getByLabel('Профиль')).toContainText('Ника');
    await page.getByLabel('Профиль').tap();
    await expect(page.getByLabel('Заяц')).toHaveAttribute('aria-pressed', 'true');
    await page.getByLabel('Закрыть').tap();
    await expect(page.locator('.spotlight h1')).toHaveText('Азул');
    await page.getByLabel('Другая игра').tap();
    await expect(page.locator('.spotlight h1')).not.toHaveText('Азул');
    const game = await page.locator('.spotlight h1').innerText();
    await page.getByText('Играть сейчас').tap();
    await expect(page.locator('.game-head h2')).toHaveText(game);
    await expect(page.locator('.scoreboard button')).toHaveCount(2);
    await expect(page.locator('.scoreboard')).toContainText('Средний');
    await expect(page.locator('.scoreboard')).toContainText('Ника');
    const room = page.url();
    await page.getByLabel('Меню стола').tap();
    await page.getByText('Развернуть поле').tap();
    await expect(page.locator('.scoreboard')).toBeHidden();
    await page.getByLabel('Меню стола').tap();
    await page.getByText('Показать игроков').tap();
    await expect(page.locator('.scoreboard')).toBeVisible();
    await page.getByLabel('К комнатам').tap();
    await page.getByLabel('Посмотреть поле').tap();
    await expect(page.locator('dialog .board-zone')).toBeVisible();
    await page.getByLabel('Закрыть').tap();
    await page.locator('.spotlight .primary').tap();
    await expect(page).toHaveURL(room);
  });
  test('drag from a factory with touch, then revise with taps', async ({ page }) => {
    await localTable(page, 0);
    const start = await revision(page);
    const from = await center(page.locator('.factory button').first());
    const dest = await center(page.locator('.line').nth(3));
    const session = await page.context().newCDPSession(page);
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
    for (let i = 1; i <= 8; i++) {
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [
          { x: from.x + ((dest.x - from.x) * i) / 8, y: from.y + ((dest.y - from.y) * i) / 8 },
        ],
      });
    }
    await expect(page.locator('.drag-tile')).toBeVisible();
    // Finish the placement gesture over the visible preview. Releasing while
    // still moving can make Chromium treat the next tap as stopping a fling.
    const row = page.getByLabel('Ряд 4', { exact: true });
    await expect(row).toHaveAttribute('aria-pressed', 'true');
    await row.locator('.ghost').first().evaluate(async (tile) => {
      await Promise.all(tile.getAnimations().map((animation) => animation.finished));
    });
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await session.detach();
    await expect(page.locator('.drag-tile')).toHaveCount(0);
    await expect(page.locator('.action-bar')).toContainText('Ряд 4');
    const next = page.getByLabel('Ряд 5', { exact: true });
    await next.tap();
    await expect(next).toHaveAttribute('aria-pressed', 'true');
    await expect(row).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('.action-bar')).toContainText('Ряд 5');
    await page.getByLabel('Сбросить выбор').tap();
    await expect(page.locator('.line.chosen,.selected')).toHaveCount(0);
    expect(await revision(page)).toBe(start);
  });
});
