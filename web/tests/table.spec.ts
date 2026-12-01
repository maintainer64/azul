import { test, expect, devices } from '@playwright/test';
import type { Page } from '@playwright/test';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';
import type { Room } from '../src/model';

function useEnglish() {
  localStorage.setItem('azul-language-preference', 'en');
}

test.beforeEach(async ({ context }) => {
  await context.addInitScript(useEnglish);
});

test('live table supports keyboard preview, legal drops and rival inspection', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.route('**/api/rooms', route => route.request().method() === 'GET' ? route.fulfill({ json: [] }) : route.continue());
  await page.goto('/lobby');
  await expect(page.getByRole('heading', { name: 'Lobby' })).toBeVisible();
  await expect(page.getByText('No visible rooms yet.')).toBeVisible();
  await expect(page.locator('a[href="/demo"]')).toHaveCount(0);
  const lobby = await page.screenshot({ animations: 'disabled' });
  await page.reload();
  await expect(page.getByText('No visible rooms yet.')).toBeVisible();
  expect((await page.screenshot({ animations: 'disabled' })).equals(lobby)).toBe(true);
  await info.attach('desktop lobby', { body: lobby, contentType: 'image/png' });
  await page.getByRole('link', { name: 'Create room' }).click();
  await startTable(page, 'Tile workshop', 'classic', 'off', 4);
  await expect(page.locator('.tray')).toHaveCount(10);
  const leftDish = (await page.locator('[data-tray="0"]').boundingBox())!;
  const center = (await page.locator('.tray.center').boundingBox())!;
  const rightDish = (await page.locator('[data-tray="3"]').boundingBox())!;
  const bottomDish = (await page.locator('[data-tray="8"]').boundingBox())!;
  const ownBoard = (await page.locator('.own').boundingBox())!;
  expect(leftDish.x + leftDish.width).toBeLessThan(center.x);
  expect(center.x + center.width).toBeLessThan(rightDish.x);
  expect(bottomDish.y).toBeGreaterThan(center.y);
  expect(ownBoard.y).toBeGreaterThan(bottomDish.y + bottomDish.height);
  const tile = page.locator('.tile-group:enabled').first();
  await tile.focus();
  await page.keyboard.press('Enter');
  const floor = page.getByRole('button', { name: 'Floor line', exact: true });
  await floor.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText(/Tiles placed 0 · Tiles to floor [1-4]/)).toBeVisible();
  await page.getByRole('button', { name: 'Other boards · Bot 2' }).click();
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Bot 2' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Confirm move' })).toBeEnabled();

  const before = await readRoom(page);
  await tile.scrollIntoViewIfNeeded();
  const from = (await tile.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2 + 11, from.y + from.height / 2, { steps: 3 });
  await expect(page.locator('.drag-preview')).toBeVisible();
  await page.mouse.move(6, 70, { steps: 5 });
  await page.mouse.up();
  expect((await readRoom(page)).revision).toBe(before.revision);
  await expect(page.locator('.drag-preview')).toHaveCount(0);

  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2 + 11, from.y + from.height / 2, { steps: 3 });
  const row = page.locator('.own [data-drop-row="0"]');
  await expect(row).toBeVisible();
  const to = (await row.boundingBox())!;
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 });
  await expect(row).toHaveClass(/targeted/);
  await expect(row.locator('.ghost')).toHaveCount(1);
  await page.mouse.up();
  await expect.poll(async () => (await readRoom(page)).game!.boards[0].count[0]).toBe(1);
  await info.attach('desktop table', { body: await page.screenshot({ animations: 'disabled', fullPage: true }), contentType: 'image/png' });
});

test.describe('mobile', () => {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = devices['Pixel 7'];
  test.use({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch });
  test('compact phone keeps factories and move confirmation within reach', async ({ page }, info) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/create');
    await startTable(page, 'Pocket table', 'classic', 'off', 4);
    await expect(page.locator('.site-head')).toBeHidden();
    await expect(page.locator('.factory-grid')).toBeInViewport({ ratio: .8 });
    await expect(page.locator('.own [data-visual-row="0"]')).toBeInViewport();
    await page.locator('.tile-group:enabled').first().tap();
    await page.locator('.own [data-drop-row="0"]').tap();
    const confirm = page.getByRole('button', { name: 'Confirm move' });
    await expect(confirm).toBeInViewport({ ratio: 1 });
    await info.attach('Compact phone', { body: await page.screenshot({ animations:'disabled' }), contentType:'image/png' });
    await confirm.tap();
    await expect.poll(async () => (await readRoom(page)).game!.boards[0].count[0]).toBe(1);
  });

  test('opens a rival board without resetting the touch selection', async ({ page }, info) => {
    await page.goto('/lobby');
    await expect(page.locator('.site-head')).toBeVisible();
    await page.getByRole('link', { name: 'Create room' }).click();
    await startTable(page, 'Mobile workshop', 'classic', 'off', 4);
    await expect(page.locator('.site-head')).toBeHidden();
    await page.getByRole('button', { name: 'Game menu' }).tap();
    await expect(page.getByRole('dialog').getByRole('button', { name: 'Settings' })).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'How to play' }).tap();
    await expect(page.getByRole('heading', { name: 'How to take a turn' })).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).tap();
    await page.addStyleTag({ content: '* { -webkit-tap-highlight-color: transparent !important; }' });
    await page.locator('.tile-group:enabled').first().tap();
    await page.getByRole('button', { name: 'Floor line', exact: true }).tap();
    const own = page.locator('.own');
    const capture = async () => {
      await own.evaluate(el => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
      return own.screenshot({ animations: 'disabled' });
    };
    const selected = await capture();
    await page.getByRole('button', { name: 'Other boards · Bot 4' }).tap();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('button', { name: 'Back to table' }).tap();
    await expect(page.getByRole('button', { name: 'Confirm move' })).toBeEnabled();
    const returned = await capture();
    const before = PNG.sync.read(selected);
    const after = PNG.sync.read(returned);
    expect([after.width, after.height]).toEqual([before.width, before.height]);
    const changed = pixelmatch(before.data, after.data, null, before.width, before.height);
    const difference = changed / (before.width * before.height);
    if (difference > .01) {
      await info.attach('before rival inspection', { body: selected, contentType: 'image/png' });
      await info.attach('after rival inspection', { body: returned, contentType: 'image/png' });
    }
    expect(difference).toBeLessThanOrEqual(.01);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(412);
    await info.attach('mobile table', { body: await page.screenshot({ animations: 'disabled', fullPage: true }), contentType: 'image/png' });
    await page.locator('.market').evaluate(el => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
    const tile = page.locator('.tile-group:enabled').first();
    const from = (await tile.boundingBox())!;
    const start = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
    const touch = await page.context().newCDPSession(page);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: start.x + 12, y: start.y }] });
    await expect(page.locator('.drag-preview')).toBeVisible();
    const row = page.locator('.own [data-drop-row="0"]');
    const to = (await row.boundingBox())!;
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: to.x + to.width / 2, y: to.y + to.height / 2 }] });
    await expect(row).toHaveClass(/targeted/);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(async () => (await readRoom(page)).game!.boards[0].count[0]).toBe(1);
    await touch.detach();
  });
});

test('private room, reserved seat, reconnect, undo and spectator', async ({ page, browser }) => {
  await page.goto('/create');
  await page.getByLabel('Room name').fill('Kiln');
  await page.getByLabel('Nickname').fill('Inês');
  await page.getByLabel('Seat 2').selectOption('human');
  await page.getByRole('radio', { name: '3', exact: true }).check();
  await page.getByLabel('Seat 3').selectOption('easy');
  await page.getByRole('radio', { name: 'Invite only' }).check();
  await page.getByRole('button', { name: 'Create room' }).click();
  await expect(page.getByRole('heading', { name: 'Kiln' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start match' })).toBeDisabled();
  const invite = await page.getByLabel('Invite link').inputValue();
  const watch = await page.getByLabel('Spectator link').inputValue();
  const guestContext = await browser.newContext();
  await guestContext.addInitScript(useEnglish);
  const guest = await guestContext.newPage();
  await guest.goto(invite);
  await guest.getByLabel('Nickname').fill('Beatriz');
  await guest.getByRole('button', { name: 'Join room' }).click();
  await expect(guest.getByRole('heading', { name: 'Kiln' })).toBeVisible();
  await expect(guest.getByText('Room chat')).toHaveCount(0);
  await page.getByRole('button', { name: 'Start match' }).click();
  await expect(guest.getByRole('heading', { name: 'Factory table' })).toBeVisible();
  await guest.reload();
  await expect(guest.getByRole('heading', { name: 'Beatriz', exact: true })).toBeVisible();
  await expect.poll(async () => (await readRoom(page)).game!.current).not.toBe(2);
  const position = await readRoom(page);
  const activePage = position.game!.current === 0 ? page : guest;
  const rivalPage = activePage === page ? guest : page;
  await expect(activePage.getByText('Your turn')).toBeVisible();
  const before = (await readRoom(activePage)).game!;
  await activePage.locator('.tile-group:enabled').first().click();
  await activePage.getByRole('button', { name: 'Floor line', exact: true }).click();
  await activePage.getByRole('button', { name: 'Confirm move' }).click();
  await expect.poll(async () => {
    const state = await readRoom(activePage);
    return state.undoAvailable && state.game!.current !== 2;
  }).toBe(true);
  await activePage.locator('.match-services > summary').click();
  await rivalPage.locator('.match-services > summary').click();
  await activePage.getByRole('button', { name: 'Request undo' }).click();
  await rivalPage.getByRole('button', { name: 'Decline' }).click();
  await expect(activePage.getByRole('button', { name: 'Request undo' })).toBeVisible();
  await activePage.getByRole('button', { name: 'Request undo' }).click();
  await rivalPage.getByRole('button', { name: 'Accept' }).click();
  await expect(activePage.getByText('Your turn')).toBeVisible();
  expect((await readRoom(activePage)).game).toEqual(before);
  const spectator = await guestContext.newPage();
  await spectator.goto(watch);
  await expect(spectator.getByRole('heading', { name: 'Factory table' })).toBeVisible();
  await expect(spectator.locator('.tile-group:enabled')).toHaveCount(0);
  await expect(spectator.getByText('Room chat')).toHaveCount(0);
  await guestContext.close();
});

async function readRoom(page: Page): Promise<Room> {
  const { pathname } = new URL(page.url());
  const response = await page.request.get('/api' + pathname);
  return response.json();
}

test('gray wall placement and a finished-match rematch', async ({ page }) => {
  test.setTimeout(95_000);
  await createSolo(page, 'Gray glaze', 'gray', 'off');
  const previous = (await readRoom(page)).gameId;
  await driveGame(page, true);
  const cell = page.getByRole('button', { name: /^Wall [1-5], [1-5]$/ }).first();
  await expect(cell).toBeVisible();
  await cell.click();
  await expect(page.getByRole('button', { name: 'Confirm move' })).toBeEnabled();
  await page.locator('.own [data-wall-source]').dragTo(cell);
  await expect.poll(async () => (await readRoom(page)).game!.boards[0].wall.flat().filter(Boolean).length).toBeGreaterThan(0);
  await driveGame(page, false);
  await expect(page.getByRole('heading', { name: /^Winner/ })).toBeVisible();
  await page.getByRole('button', { name: 'Rematch', exact: true }).click();
  await expect.poll(async () => (await readRoom(page)).gameId).not.toBe(previous);
  await page.locator('.match-services > summary').click();
  await expect(page.getByText('Match results')).toBeVisible();
});

test('soft time expires in place and hard time applies a move', async ({ page, context }) => {
  await page.request.post('/api/session', { data: {} });
  const hard = await context.newPage();
  await Promise.all([
    createSolo(page, 'Soft glaze', 'classic', 'soft'),
    createSolo(hard, 'Hard glaze', 'classic', 'hard'),
  ]);
  await expect(page.getByText('Your turn')).toBeVisible();
  await expect(hard.getByText('Your turn')).toBeVisible();
  const firstSoft = (await readRoom(page)).game;
  const firstHard = (await readRoom(hard)).revision;
  await expect(page.locator('.clock.over')).toBeVisible({ timeout: 38_000 });
  expect((await readRoom(page)).game).toEqual(firstSoft);
  await expect.poll(async () => (await readRoom(hard)).revision, { timeout: 8_000 }).toBeGreaterThan(firstHard);
  await page.locator('.tile-group:enabled').first().click();
  await page.getByRole('button', { name: 'Floor line', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm move' }).click();
  await expect.poll(async () => (await readRoom(page)).undoAvailable).toBe(true);
});

async function createSolo(page: Page, name: string, rules: string, timer: string) {
  await page.goto('/create');
  await startTable(page, name, rules, timer);
}

async function startTable(page: Page, name: string, rules: string, timer: string, seats = 2) {
  await page.getByLabel('Room name').fill(name);
  await page.getByLabel('Nickname').fill('Ceramist');
  await page.getByRole('radio', { name: rules === 'gray' ? 'Gray' : 'Classic', exact: true }).check();
  await page.getByRole('radio', { name: timer === 'off' ? 'No timer' : timer === 'hard' ? 'Hard' : 'Soft', exact: true }).check();
  if (timer !== 'off') await page.getByRole('radio', { name: '30 sec', exact: true }).check();
  await page.getByRole('radio', { name: String(seats), exact: true }).check();
  for (let i = 2; i <= seats; i++) await page.getByLabel('Seat ' + i, { exact: true }).selectOption('easy');
  await page.getByRole('button', { name: 'Create room' }).click();
  await page.getByRole('button', { name: 'Start match' }).click();
  await expect(page.getByRole('heading', { name: 'Factory table' })).toBeVisible();
  await expect(page.getByText('Your turn')).toBeVisible();
}

async function driveGame(page: Page, stopAtWall: boolean) {
  await page.evaluate(stop => new Promise<void>((resolve, reject) => {
    const url = new URL('/api' + location.pathname + '/ws', location.origin);
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new WebSocket(url);
    let done = false;
    let sent = 0;
    socket.onclose = () => { if (!done) reject(new Error('Game driver disconnected')); };
    socket.onmessage = event => {
      const data = JSON.parse(event.data) as { type: string; snapshot?: Room; error?: string };
      if (data.error) { done = true; socket.close(); reject(new Error(data.error)); return; }
      const view = data.snapshot;
      const game = view?.game;
      if (!game || !view || view.revision === sent) return;
      if (game.phase === 'finished' || (stop && game.phase === 'wall' && game.current === view.seat)) {
        done = true; socket.close(); resolve(); return;
      }
      const moves = game.legal;
      if (!moves?.length) return;
      const worth = (action: NonNullable<typeof moves>[number]) => {
        if (action.kind === 'wall') return 1;
        const b = game.boards[game.current];
        const available = (action.source === 9 ? game.middle : game.factories[action.source])[action.color - 1];
        if (action.row === 5) return -5 * available;
        const need = action.row + 1 - b.count[action.row];
        const fits = Math.min(need, available);
        return fits * 3 - (available - fits) * 5 + (fits === need ? 5 : 0);
      };
      const action = [...moves].sort((a, b) => worth(b) - worth(a))[0];
      sent = view.revision;
      const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), x => x.toString(16).padStart(2, '0')).join('');
      socket.send(JSON.stringify({ kind: 'move', id, revision: sent, action }));
    };
  }), stopAtWall);
}
