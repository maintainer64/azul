import { createMemo, createSignal, For, Index, Show } from 'solid-js';
import {
  ArrowRight,
  ChevronRight,
  Dice5,
  Eye,
  Link2,
  LockKeyhole,
  Search,
  UsersRound,
  Play,
  Zap,
  Clock3,
  Bot,
  Gamepad2,
} from 'lucide-solid';
import { RoomPreview } from './preview';
import { additions, matches } from './guide';
import {
  api,
  chime,
  favorites,
  Game,
  games,
  go,
  levels,
  Listing,
  Mode,
  modes,
  nickname,
  Room,
  spec,
} from './model';
import { Art, Modal } from './ui';

const starts = [
  { mode: 'online', title: 'Создать комнату', detail: 'Пригласить друзей' },
  { mode: 'solo', title: 'Играть с ботами', detail: '4 уровня сложности' },
  { mode: 'local', title: 'За одним столом', detail: 'На одном устройстве' },
] as const;

const filters = [
  ['all', 'Все'],
  ['mine', 'Мои комнаты'],
  ['open', 'Есть места'],
] as const;
const formatTime = new Intl.DateTimeFormat('ru', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

function Invitation(p: { close: () => void }) {
  const [link, setLink] = createSignal('');
  const [error, setError] = createSignal(false);
  function open(e: Event) {
    e.preventDefault();
    // Only route to this server. Guests may have received a different hostname on the LAN.
    try {
      const url = new URL(link().trim(), location.origin);
      const kind = url.searchParams.has('watch') ? 'watch' : 'invite';
      const token = url.searchParams.get(kind);
      if (
        /^https?:$/.test(url.protocol) &&
        /^\/room\/[0-9a-f]{32}$/.test(url.pathname) &&
        token &&
        /^[0-9a-f]{32}$/.test(token)
      ) {
        p.close();
        go(url.pathname + '?' + kind + '=' + token);
        return;
      }
    } catch {}
    setError(true);
  }
  return (
    <Modal title="Войти по ссылке" close={p.close}>
      <form onSubmit={open}>
        <label class="field">
          Ссылка игрока или зрителя
          <input
            type="text"
            inputmode="url"
            autocomplete="off"
            autocapitalize="off"
            spellcheck={false}
            value={link()}
            placeholder="Вставьте ссылку на комнату"
            onInput={(e) => {
              setLink(e.currentTarget.value);
              setError(false);
            }}
          />
        </label>
        <Show when={error()}>
          <p role="alert">Проверьте ссылку. Скопируйте её целиком из приглашения.</p>
        </Show>
        <button class="primary wide" disabled={!link().trim()}>
          Открыть комнату
          <ArrowRight />
        </button>
      </form>
    </Modal>
  );
}

function RoomRow(p: { room: Listing; preview: (listing: Listing) => void }) {
  const r = () => p.room;
  const action = () =>
    r().mine ? (r().status === 'playing' ? 'Продолжить' : 'Открыть') : r().free ? 'Войти' : 'Смотреть';
  const status = () =>
    r().yourTurn
      ? 'Ваш ход'
      : r().status === 'playing'
        ? 'Раунд ' + r().round
        : r().free
          ? 'Ждём игроков'
          : 'Все в сборе';
  const description = () => {
    const entry = r();
    const bots = entry.seats.filter((l) => l !== 'human');
    const gameName = spec(entry.game).name;
    const details =
      entry.mode === 'solo'
        ? []
        : [entry.mode === 'online' && entry.name !== gameName ? gameName : modes[entry.mode]];
    if (bots.length) {
      const label = bots.length === 1 ? 'Бот' : bots.length + ' бота';
      details.push(label + ' · ' + bots.map((l) => levels[l].toLowerCase()).join(', '));
    }
    return details.join(' · ');
  };
  return (
    <div class="room-item">
      <button
        class="directory-row"
        onClick={() => go('/room/' + r().id + (r().free && !r().mine ? '?join' : ''))}
      >
        <Art id={r().game} />
        <div class="room-name">
          <h3>
            {r().name}
            <Show when={r().mode === 'online' && r().private}>
              <LockKeyhole aria-label="По приглашению" />
            </Show>
          </h3>
          <span>{description()}</span>
        </div>
        <div class="room-seats">
          <UsersRound />
          {r().players - r().free} из {r().players}
        </div>
        <div class="room-progress">
          <span classList={{ turn: r().yourTurn, open: !!r().free }}>{status()}</span>
          <small>
            <Show when={r().yourTurn}>
              <span>Раунд {r().round} · </span>
            </Show>
            {formatTime.format(new Date(r().updated))}
          </small>
        </div>
        <b>
          {action()}
          <ArrowRight />
        </b>
      </button>
      <button
        class="peek"
        title="Посмотреть комнату"
        aria-label={'Превью · ' + r().name}
        onClick={() => p.preview({ ...r() })}
      >
        <Eye />
      </button>
    </div>
  );
}

function Spotlight(p: { resume?: Listing; loaded: boolean; preview: (room: Listing) => void }) {
  const [index, setIndex] = createSignal(0);
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal('');
  const current = () => p.resume;
  const game = () => (current() ? spec(current()!.game) : games()[index()]);
  function shuffle() {
    setIndex((index() + 1 + Math.floor(Math.random() * (games().length - 1))) % games().length);
    setError('');
  }
  async function play() {
    if (busy() || !p.loaded) return;
    if (current()) {
      go('/room/' + current()!.id);
      return;
    }
    const { id, name } = game();
    setBusy(true);
    setError('');
    try {
      chime();
      const room = await api<Room>('rooms', {
        name,
        nickname: nickname(),
        private: true,
        settings: {
          game: id,
          mode: 'solo',
          seats: ['human', 'normal'],
          rules: id === 'azul' ? 'classic' : '',
          timer: 'off',
          seconds: 60,
        },
      });
      go('/room/' + room.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section class="spotlight" aria-label="Быстрая игра">
      <div class="spot-copy">
        <div class="kicker">
          <Show
            when={current()}
            fallback={
              <>
                <Zap />
                Быстрый старт
              </>
            }
          >
            {(r) => (
              <>
                <Gamepad2 />
                {r().yourTurn ? 'Ваш ход' : 'Ваша партия'}
              </>
            )}
          </Show>
        </div>
        <h1 classList={{ long: game().name.length > 9 }}>{game().name}</h1>
        <div class="spot-meta">
          <Show
            when={current()}
            fallback={
              <>
                <Bot /> Средний <i />
                <Clock3 />
                {game().minutes} мин
              </>
            }
          >
            {(r) => (
              <>
                <UsersRound />
                {r().players} игрока <i />
                Раунд {r().round}
              </>
            )}
          </Show>
        </div>
        <div class="spot-actions">
          <button class="primary" disabled={busy() || !p.loaded} onClick={play}>
            <Play fill="currentColor" />
            {busy() ? 'Готовим…' : current() ? 'Продолжить' : 'Играть сейчас'}
          </button>
          <Show
            when={current()}
            fallback={
              <button
                class="icon"
                disabled={busy()}
                onClick={shuffle}
                title="Другая игра"
                aria-label="Другая игра"
              >
                <Dice5 />
              </button>
            }
          >
            {(r) => (
              <button
                class="icon"
                title="Посмотреть поле"
                aria-label="Посмотреть поле"
                onClick={() => p.preview({ ...r() })}
              >
                <Eye />
              </button>
            )}
          </Show>
        </div>
        <Show when={error()}>
          <p role="alert">{error()}</p>
        </Show>
      </div>
    </section>
  );
}

function Shelf(p: { setup: (g: Game) => void }) {
  const picks = createMemo(() => {
    const order = new Set([...favorites(), ...additions, ...games().map((g) => g.id)]);
    return Array.from(order).map(spec).filter(Boolean).slice(0, 6);
  });
  return (
    <section class="shelf">
      <div class="between">
        <h2>{favorites().length ? 'Для вас' : 'Новинки клуба'}</h2>
        <button class="text-btn" onClick={() => go('/games')}>
          Все игры <ArrowRight />
        </button>
      </div>
      <div class="shelf-games">
        <For each={picks()}>
          {(g) => (
            <button class="shelf-game" onClick={() => p.setup(g)}>
              <Art id={g.id} />
              <b>{g.name}</b>
              <small>
                <Clock3 />
                {g.minutes} мин
              </small>
            </button>
          )}
        </For>
      </div>
    </section>
  );
}

export function Rooms(p: {
  rooms: Listing[];
  loaded: boolean;
  choose: (mode: Mode) => void;
  setup: (g: Game) => void;
}) {
  const [invitation, setInvitation] = createSignal(false);
  const [preview, setPreview] = createSignal<Listing>();
  const [query, setQuery] = createSignal('');
  const [filter, setFilter] = createSignal<'all' | 'mine' | 'open'>('all');
  const active = createMemo(() => p.rooms.filter((r) => r.status !== 'finished'));
  const list = createMemo(() => {
    const text = query().trim().toLocaleLowerCase('ru');
    return active().filter((r) => {
      if (filter() === 'mine' && !r.mine) return false;
      if (filter() === 'open' && (r.mine || !r.free)) return false;
      return matches(spec(r.game), text, r.name);
    });
  });
  return (
    <div class="rooms-page">
      <div class="club">
        <Spotlight
          loaded={p.loaded}
          resume={active().find((r) => r.mine && r.status === 'playing')}
          preview={setPreview}
        />
        <section class="launch">
          <div class="between">
            <h2>Новая партия</h2>
            <button class="text-btn invite" onClick={() => setInvitation(true)}>
              <Link2 />
              Войти по ссылке
            </button>
          </div>
          <div class="room-starts">
            <For each={starts}>
              {(item, i) => (
                <button class="start" aria-label={item.title} onClick={() => p.choose(item.mode)}>
                  <div class="start-art" aria-hidden="true" style={{ '--index': i() }} />
                  <div>
                    <b>{item.title}</b>
                    <small>{item.detail}</small>
                  </div>
                  <ChevronRight />
                </button>
              )}
            </For>
          </div>
        </section>
      </div>
      <Show when={!p.loaded || active().length}>
        <section class="directory" aria-labelledby="directory-title">
          <div class="directory-tools">
            <h2 id="directory-title">
              Активные комнаты <small>{active().length}</small>
            </h2>
            <Show when={active().length}>
              <div class="segments">
                <For each={filters}>
                  {([key, label]) => (
                    <button aria-pressed={filter() === key} onClick={() => setFilter(key)}>
                      {label}
                    </button>
                  )}
                </For>
              </div>
              <label class="room-search">
                <Search size={18} />
                <input
                  type="search"
                  aria-label="Поиск комнаты или игры"
                  placeholder="Комната или игра"
                  value={query()}
                  onInput={(e) => setQuery(e.currentTarget.value)}
                />
              </label>
            </Show>
          </div>
          <Show when={p.loaded} fallback={<p role="status">Загружаем комнаты…</p>}>
            <div class="directory-list">
              <Index
                each={list()}
                fallback={
                  <div class="directory-empty">
                    <Search />
                    <h3>
                      {query().trim()
                        ? 'Ничего не найдено'
                        : filter() === 'open'
                          ? 'Пока нет свободных мест'
                          : 'У вас пока нет активных комнат'}
                    </h3>
                    <button
                      class="text-btn"
                      onClick={() => {
                        setQuery('');
                        setFilter('all');
                      }}
                    >
                      Показать все комнаты
                    </button>
                  </div>
                }
              >
                {(room) => <RoomRow room={room()} preview={setPreview} />}
              </Index>
            </div>
          </Show>
        </section>
      </Show>
      <Shelf setup={p.setup} />
      <Show when={invitation()}>
        <Invitation close={() => setInvitation(false)} />
      </Show>
      <Show when={preview()} keyed>
        {(listing) => <RoomPreview listing={listing} close={() => setPreview()} />}
      </Show>
    </div>
  );
}
