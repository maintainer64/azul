import { createSignal, For, Show } from 'solid-js';
import { ChevronDown, Hand, Minus, Plus, UsersRound, ArrowLeft } from 'lucide-solid';
import { Practice } from './preview';
import { hints } from './guide';
import { api, chime, Game, go, Level, levels, Mode, nickname, rename, Room, Settings } from './model';
import { Avatar, Modal, Rules, Select } from './ui';

export function Setup(p: {
  game: Game;
  close: () => void;
  change: (mode: Mode) => void;
  mode: Mode;
  count: number;
}) {
  const [mode, setMode] = createSignal<Mode>(p.mode);
  const [practice, setPractice] = createSignal(false);
  const [name, setName] = createSignal(nickname());
  const [room, setRoom] = createSignal(p.game.name + ' · ' + nickname());
  const [privateRoom, setPrivate] = createSignal(true);
  const [seats, setSeats] = createSignal<Level[]>([
    'human',
    ...Array(Math.max(2, p.count) - 1).fill(p.mode === 'solo' ? 'normal' : 'human'),
  ]);
  const [rules, setRules] = createSignal(p.game.id === 'azul' ? 'classic' : '');
  const [timer, setTimer] = createSignal('off');
  const [seconds, setSeconds] = createSignal('60');
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal('');
  const botLevels = {
    easy: levels.easy,
    normal: levels.normal,
    hard: levels.hard,
    expert: levels.expert,
  };
  function changeMode(next: Mode) {
    if (mode() === next) return;
    setMode(next);
    setSeats(
      seats().map((level, i) =>
        i === 0
          ? 'human'
          : next === 'solo' && level === 'human'
            ? 'normal'
            : next !== 'solo' && i === 1
              ? 'human'
              : level,
      ),
    );
  }
  async function submit() {
    if (busy()) return;
    setBusy(true);
    setError('');
    const settings: Settings = {
      game: p.game.id,
      mode: mode(),
      rules: rules(),
      seats: seats(),
      timer: timer(),
      seconds: Number(seconds()),
    };
    try {
      chime();
      const result = await api<Room>('rooms', {
        name: mode() === 'online' ? room().trim() : p.game.name,
        nickname: name().trim(),
        private: privateRoom(),
        settings,
      });
      rename(name().trim());
      p.close();
      go('/room/' + result.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={p.game.name} game={p.game.id} close={p.close} variant="setup">
      <div class="setup-line">
        <span class="muted">
          <UsersRound />
          {p.game.max === 2 ? '2 игрока' : '2–4 игрока'} · {p.game.minutes} мин
        </span>
        <Rules game={p.game} />
      </div>
      <div class="teaser">
        <p>{hints[p.game.id]}</p>
        <button class="text-btn" onClick={() => setPractice(true)}>
          <Hand />
          Пробный ход
        </button>
      </div>
      <Show when={practice()}>
        <Practice game={p.game} rules={rules()} close={() => setPractice(false)} />
      </Show>
      <div class="segments">
        <For each={['solo', 'online', 'local'] as const}>
          {(key, i) => (
            <button aria-pressed={mode() === key} onClick={() => changeMode(key)}>
              {['С ботами', 'По сети', 'За одним столом'][i()]}
            </button>
          )}
        </For>
      </div>
      <Show when={mode() === 'online'}>
        <label class="field">
          Название комнаты
          <input value={room()} maxlength={60} onInput={(e) => setRoom(e.currentTarget.value)} />
        </label>
        <label class="check">
          <input
            type="checkbox"
            checked={privateRoom()}
            onChange={(e) => setPrivate(e.currentTarget.checked)}
          />
          Вход только по ссылке
        </label>
      </Show>
      <div class="between">
        <h3>Игроки</h3>
        <Show when={p.game.max > 2}>
          <div class="counter">
            <button
              aria-label="Убрать место"
              disabled={seats().length === 2}
              onClick={() => setSeats(seats().slice(0, -1))}
            >
              <Minus />
            </button>
            {seats().length}
            <button
              aria-label="Добавить место"
              disabled={seats().length === p.game.max}
              onClick={() => setSeats([...seats(), mode() === 'solo' ? 'normal' : 'human'])}
            >
              <Plus />
            </button>
          </div>
        </Show>
      </div>
      <div class="seat">
        <Avatar index={0} level="human" mine />
        <input
          value={name()}
          aria-label="Ваше имя"
          placeholder="Ваше имя"
          maxlength={24}
          onInput={(e) => setName(e.currentTarget.value)}
        />
        <span>Вы</span>
      </div>
      <For
        each={seats()
          .slice(1)
          .map((_, i) => i + 1)}
      >
        {(i) => (
          <div class="seat">
            <Avatar index={i} level={seats()[i]} />
            <b>
              {seats()[i] === 'human'
                ? mode() === 'online'
                  ? 'Свободно'
                  : 'Игрок ' + (i + 1)
                : 'Бот ' + ['', 'Лис', 'Сова', 'Ёж'][i]}
            </b>
            <Select
              label={'Место ' + (i + 1)}
              value={seats()[i]}
              options={mode() === 'solo' ? botLevels : levels}
              onChange={(level) => setSeats(seats().map((l, n) => (n === i ? (level as Level) : l)))}
            />
          </div>
        )}
      </For>
      <details>
        <summary>
          Параметры партии
          <ChevronDown size={18} />
        </summary>
        <Show when={p.game.id === 'azul'}>
          <div class="between">
            Стена
            <Select
              label="Стена"
              options={{ classic: 'Классическая', gray: 'Серая' }}
              value={rules()}
              onChange={setRules}
            />
          </div>
        </Show>
        <div class="between">
          Таймер
          <Select
            label="Таймер"
            value={timer()}
            options={{ off: 'Без таймера', soft: 'Напоминание', hard: 'Автоход' }}
            onChange={setTimer}
          />
        </div>
        <Show when={timer() !== 'off'}>
          <div class="between">
            На ход
            <Select
              label="На ход"
              value={seconds()}
              options={{ 30: '30 секунд', 60: '1 минута', 120: '2 минуты', 300: '5 минут' }}
              onChange={setSeconds}
            />
          </div>
        </Show>
      </details>
      <Show when={error()}>
        <p role="alert">{error()}</p>
      </Show>
      <div class="sheet-actions">
        <button class="outline" disabled={busy()} onClick={() => p.change(mode())}>
          <ArrowLeft />К играм
        </button>
        <button
          class="primary wide"
          disabled={busy() || !name().trim() || (mode() === 'online' && !room().trim())}
          onClick={submit}
        >
          {busy() ? 'Готовим стол…' : mode() === 'online' ? 'Создать комнату' : 'Начать игру'}
        </button>
      </div>
    </Modal>
  );
}
