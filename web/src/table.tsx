import { createEffect, createMemo, createSignal, For, on, onCleanup, Show } from 'solid-js';
import {
  ArrowLeft,
  Ellipsis,
  Moon,
  RotateCcw,
  Sun,
  Trophy,
  Undo2,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
} from 'lucide-solid';
import { chime, go, levels, Room, Send, spec, sound, setSound } from './model';
import { Art, Avatar, Rules, Share, Modal } from './ui';
import { Turn } from './turn';

function Clock(p: { deadline: string; now: string }) {
  const [tick, setTick] = createSignal(Date.now());
  const timer = setInterval(() => setTick(Date.now()), 500);
  onCleanup(() => clearInterval(timer));
  const end = createMemo(() => Date.parse(p.deadline) + Date.now() - Date.parse(p.now));
  const seconds = () => Math.ceil((end() - tick()) / 1000);
  return (
    <span classList={{ late: seconds() <= 5 }}>
      {seconds() < 0 ? '+' : ''}
      {Math.floor(Math.abs(seconds()) / 60)}∶{String(Math.abs(seconds()) % 60).padStart(2, '0')}
    </span>
  );
}

export function Table(p: { room: Room; send: Send; busy: boolean }) {
  const room = () => p.room;
  const pos = () => room().game!;
  const id = () => room().settings.game;
  const g = () => spec(id());
  const over = () => pos().phase === 'finished';
  const legal = () => pos().legal ?? [];
  const mine = () => !!legal().length;
  const actor = () => pos().current;
  const self = () => (room().seat < 0 || room().settings.mode === 'local' ? actor() : room().seat);
  const [seen, setSeen] = createSignal<number>();
  const [tools, setTools] = createSignal(false);
  const [focus, setFocus] = createSignal(false);
  const view = () => seen() ?? self();
  createEffect(
    on(
      () => room().revision,
      () => setSeen(),
    ),
  );
  const status = () =>
    room().seat < 0
      ? 'Наблюдение'
      : room().settings.mode === 'local' && mine()
        ? 'Ходит ' + room().players[actor()].name
        : mine()
          ? 'Ваш ход'
          : 'Ход соперника';
  return (
    <div class={'table live ' + id()} classList={{ focus: focus() && !over() }}>
      <div class="game-head">
        <button class="icon" title="К комнатам" aria-label="К комнатам" onClick={() => go('/')}>
          <ArrowLeft />
        </button>
        <Art id={id()} />
        <div class="title">
          <h2>{g().name}</h2>
          <span>
            Раунд {pos().round}
            {g().rounds ? ' из ' + g().rounds : ''}
            <Show when={!room().deadline.startsWith('0001')}>
              {' '}
              · <Clock deadline={room().deadline} now={room().serverTime} />
            </Show>
          </span>
        </div>
        <Show when={room().seat >= 0 && !over()}>
          <button
            class="text-btn undo"
            disabled={!room().undoAvailable || p.busy || !!room().undoVote}
            onClick={() => p.send('undo', { accept: true })}
            aria-label="Отменить ход"
          >
            <Undo2 />
            <span>Отменить ход</span>
          </button>
        </Show>
        <Rules game={g()} />
        <button class="icon more" aria-label="Меню стола" onClick={() => setTools(true)}>
          <Ellipsis />
        </button>
      </div>
      <Show when={tools()}>
        <Modal title="Меню стола" close={() => setTools(false)}>
          <div class="table-tools">
            <Show when={!over()}>
              <button
                class="text-btn"
                onClick={() => {
                  setFocus(!focus());
                  setTools(false);
                  window.scrollTo(0, 0);
                }}
              >
                {focus() ? <Minimize /> : <Maximize />}
                {focus() ? 'Показать игроков' : 'Развернуть поле'}
              </button>
            </Show>
            <button
              class="text-btn"
              onClick={() => {
                setSound(!sound());
                chime();
              }}
            >
              {sound() ? <Volume2 /> : <VolumeX />}
              {sound() ? 'Выключить звук' : 'Включить звук'}
            </button>
            <Show when={room().watch}>
              <Share id={room().id} token={room().watch!} watch />
            </Show>
          </div>
        </Modal>
      </Show>
      <div class="scoreboard" aria-label="Поля игроков">
        <For each={room().players}>
          {(pl, i) => (
            <button
              classList={{
                current: !over() && actor() === i(),
                viewed: view() === i() && id() !== 'duel',
              }}
              aria-pressed={view() === i()}
              onClick={() => setSeen(i() === view() ? undefined : i())}
            >
              <Avatar index={i()} level={pl.level} mine={room().seat === i()} />
              <div>
                {pl.name}
                <small>
                  {pl.level === 'human' ? (room().seat === i() ? 'Вы' : 'Игрок') : levels[pl.level]}
                </small>
              </div>
              <Show when={id() === 'duel'}>{i() === 0 ? <Sun /> : <Moon />}</Show>
              <b>{pos().scores[i()]}</b>
            </button>
          )}
        </For>
      </div>
      <Show when={room().undoVote && room().seat >= 0}>
        <div class="vote">
          Отменить последний ход?
          <button
            class="outline"
            disabled={p.busy || room().undoVote!.yes[room().seat]}
            onClick={() => p.send('undo', { accept: true })}
          >
            {room().undoVote!.yes[room().seat] ? 'Ожидаем остальных' : 'Да'}
          </button>
          <button class="outline" disabled={p.busy} onClick={() => p.send('undo', { accept: false })}>
            Нет
          </button>
        </div>
      </Show>
      <Show when={over()}>
        <section class="victory">
          <Trophy />
          <div>
            <small>Партия завершена</small>
            <h2>
              {pos().winners!.length > 1 ? 'Ничья' : 'Победа'} ·{' '}
              {pos()
                .winners!.map((i) => room().players[i].name)
                .join(', ')}
            </h2>
          </div>
          <button class="outline" onClick={() => go('/journal')}>
            Журнал
          </button>
          <Show when={room().seat >= 0}>
            <button
              class="primary"
              disabled={p.busy}
              onClick={() => p.send('rematch', { accept: !room().rematch[room().seat] })}
            >
              <RotateCcw />
              {room().rematch[room().seat] ? 'Отменить запрос' : 'Реванш'}
            </button>
          </Show>
        </section>
      </Show>
      <Turn
        game={g()}
        position={pos()}
        gray={room().settings.rules === 'gray'}
        viewing={view()}
        last={room().last ?? undefined}
        back={view() !== self() && id() !== 'duel' ? () => setSeen() : undefined}
        status={status()}
        player={room().players[actor()].name}
        busy={p.busy}
        vote={!!room().undoVote}
        confirm={(move) => p.send('move', { move })}
      >
        <Show when={over()}>
          <div class="final-art">
            <Art id={id()} />
            <h3>Итоговый счёт</h3>
            <For each={room().players}>
              {(pl, i) => (
                <div class="between">
                  {pl.name}
                  <b>{pos().scores[i()]}</b>
                </div>
              )}
            </For>
          </div>
        </Show>
      </Turn>
    </div>
  );
}
