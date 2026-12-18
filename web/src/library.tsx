import { createSignal, createMemo, createResource, For, onCleanup, Show, Switch, Match } from 'solid-js';
import {
  ArrowRight,
  BookOpen,
  ChevronDown,
  Clock3,
  DoorOpen,
  Heart,
  LayoutGrid,
  Search,
  Trophy,
  UsersRound,
  Volume2,
  VolumeX,
} from 'lucide-solid';
import {
  api,
  chime,
  Entry,
  Game,
  GameID,
  games,
  go,
  levels,
  Listing,
  Mode,
  modes,
  nickname,
  favorites,
  setFavorites,
  portrait,
  setPortrait,
  rename,
  route,
  setSound,
  sound,
  spec,
} from './model';
import { Art, Modal, Select, Portrait } from './ui';
import { Setup } from './setup';
import { Rooms } from './rooms';
import { additions, matches } from './guide';

function Header() {
  const [profile, setProfile] = createSignal(false);
  const [value, setValue] = createSignal(nickname());
  const [face, setFace] = createSignal(portrait());
  return (
    <header>
      <div class="wrap topbar">
        <button class="brand" onClick={() => go('/')}>
          <img src="/mark.svg" alt="" />
          Узор
        </button>
        <nav>
          <button
            aria-current={route() === '/' || route() === '/rooms' ? 'page' : undefined}
            onClick={() => go('/')}
          >
            <DoorOpen />
            Комнаты
          </button>
          <button aria-current={route() === '/games' ? 'page' : undefined} onClick={() => go('/games')}>
            <LayoutGrid />
            Игры
          </button>
          <button
            aria-current={route() === '/journal' ? 'page' : undefined}
            onClick={() => go('/journal')}
          >
            <BookOpen />
            Журнал
          </button>
        </nav>
        <div class="account">
          <button
            class="icon"
            title={sound() ? 'Выключить звук' : 'Включить звук'}
            aria-label={sound() ? 'Выключить звук' : 'Включить звук'}
            onClick={() => {
              setSound(!sound());
              chime();
            }}
          >
            {sound() ? <Volume2 /> : <VolumeX />}
          </button>
          <button
            class="profile"
            aria-label="Профиль"
            onClick={() => {
              setValue(nickname());
              setFace(portrait());
              setProfile(true);
            }}
          >
            <Portrait id={portrait()} />
            <span>{nickname()}</span>
            <ChevronDown size={16} />
          </button>
        </div>
      </div>
      <Show when={profile()}>
        <Modal title="Профиль" close={() => setProfile(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (value().trim()) {
                rename(value().trim());
                setPortrait(face());
                setProfile(false);
              }
            }}
          >
            <div class="faces">
              <For each={['Кот', 'Лис', 'Сова', 'Ёж', 'Медведь', 'Заяц', 'Барсук', 'Белка']}>
                {(label, i) => (
                  <button
                    type="button"
                    aria-label={label}
                    aria-pressed={face() === i()}
                    onClick={() => setFace(i())}
                  >
                    <Portrait id={i()} />
                  </button>
                )}
              </For>
            </div>
            <label class="field">
              Имя в новых партиях
              <input
                value={value()}
                onInput={(e) => setValue(e.currentTarget.value)}
                required
                maxlength={24}
              />
            </label>
            <p>Портрет виден на этом устройстве. Ваши комнаты и журнал привязаны к этому браузеру.</p>
            <button class="primary wide" disabled={!value().trim()}>
              Сохранить
            </button>
          </form>
        </Modal>
      </Show>
    </header>
  );
}

function GameSearch(p: { query: string; change: (text: string) => void }) {
  return (
    <label class="room-search game-search">
      <Search size={18} />
      <input
        type="search"
        aria-label="Поиск игры"
        placeholder="Найти игру"
        value={p.query}
        onInput={(e) => p.change(e.currentTarget.value)}
      />
    </label>
  );
}
function Catalog(p: { open: (g: Game, mode: Mode, count: number) => void; resume?: Listing }) {
  const [query, setQuery] = createSignal('');
  const [favOnly, setFavOnly] = createSignal(false);
  const [count, setCount] = createSignal('0');
  const visible = createMemo(() =>
    games().filter(
      (g) =>
        Number(count()) <= g.max && (!favOnly() || favorites().includes(g.id)) && matches(g, query()),
    ),
  );
  function star(g: Game) {
    setFavorites(
      favorites().includes(g.id) ? favorites().filter((id) => id !== g.id) : [...favorites(), g.id],
    );
  }
  return (
    <>
      <div class="page-heading">
        <h1>
          Коллекция игр <small>{visible().length}</small>
        </h1>
        <div class="filters">
          <GameSearch query={query()} change={setQuery} />
          <Select
            label="Число игроков"
            icon={<UsersRound />}
            value={count()}
            options={{ 0: 'Все составы', 2: '2 игрока', 3: '3 игрока', 4: '4 игрока' }}
            onChange={setCount}
          />
          <button class="outline" aria-pressed={favOnly()} onClick={() => setFavOnly(!favOnly())}>
            <Heart fill={favOnly() ? 'currentColor' : 'none'} />
            Избранное
          </button>
        </div>
      </div>
      <Show when={p.resume}>
        {(r) => (
          <button class="resume" onClick={() => go('/room/' + r().id)}>
            <Art id={r().game} />
            <b>Продолжить · {spec(r().game).name}</b>
            <ArrowRight />
          </button>
        )}
      </Show>
      <div class="catalog">
        <For each={visible()}>
          {(g) => (
            <article class="card">
              <button
                aria-label={'Играть в «' + g.name + '»'}
                class="cover"
                onClick={() => p.open(g, 'solo', Number(count()))}
              >
                <Art id={g.id} />
                <div class="caption">
                  <div>
                    <h2>{g.name}</h2>
                    <div class="meta">
                      <UsersRound />
                      {g.max === 2 ? '2 игрока' : '2–4 игрока'}
                      <i />
                      <Clock3 />
                      {g.minutes} мин
                    </div>
                  </div>
                </div>
              </button>
              <button
                class="favorite"
                aria-label={'Избранное · ' + g.name}
                aria-pressed={favorites().includes(g.id)}
                onClick={() => star(g)}
              >
                <Heart fill={favorites().includes(g.id) ? 'currentColor' : 'none'} />
              </button>
            </article>
          )}
        </For>
      </div>
      <Show when={!visible().length}>
        <div class="empty">
          <Heart />
          <h2>Нет подходящих игр</h2>
          <p>Измените название или сбросьте фильтры.</p>
          <button
            class="outline"
            onClick={() => {
              setFavOnly(false);
              setCount('0');
              setQuery('');
            }}
          >
            Показать все игры
          </button>
        </div>
      </Show>
    </>
  );
}

function Journal(p: { rooms: Listing[] }) {
  const [entries, { refetch }] = createResource(() => api<Entry[]>('journal'));
  const [game, setGame] = createSignal('all');
  const options = () => Object.fromEntries([['all', 'Все игры'], ...games().map((g) => [g.id, g.name])]);
  const date = new Intl.DateTimeFormat('ru', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const active = () =>
    p.rooms.filter((r) => r.mine && r.status !== 'finished' && (game() === 'all' || game() === r.game));
  const history = createMemo(() =>
    entries.error ? [] : (entries()?.filter((e) => game() === 'all' || game() === e.game) ?? []),
  );
  const wins = () => history().filter((e) => e.winners.length === 1 && e.winners[0] === e.seat).length;
  const draws = () => history().filter((e) => e.winners.length > 1 && e.winners.includes(e.seat)).length;
  return (
    <>
      <div class="page-heading">
        <h1>Игровой журнал</h1>
        <Select label="Выбор игры" options={options()} value={game()} onChange={setGame} />
      </div>
      <Show when={history().length}>
        <div class="stats">
          <div>
            <b>{history().length}</b>Сыграно
          </div>
          <div>
            <b>{wins()}</b>Победы
          </div>
          <div>
            <b>{draws()}</b>Ничьи
          </div>
        </div>
      </Show>
      <Show when={active().length}>
        <h3>За столом</h3>
        <div class="rows">
          <For each={active()}>
            {(r) => (
              <button class="room-row" onClick={() => go('/room/' + r.id)}>
                <Art id={r.game} />
                <div class="row-title">
                  <h3>{spec(r.game).name}</h3>
                  <span>
                    {modes[r.mode]} · {date.format(new Date(r.updated))}
                  </span>
                </div>
                <b>
                  {r.status === 'waiting' ? 'В комнату' : 'Продолжить'}
                  <ArrowRight />
                </b>
              </button>
            )}
          </For>
        </div>
      </Show>
      <h3>Завершённые партии</h3>
      <Show when={entries.error}>
        <button class="outline" onClick={() => refetch()}>
          Загрузить повторно
        </button>
      </Show>
      <Show when={!entries.error && !entries.loading}>
        <div class="rows">
          <For
            each={history()}
            fallback={
              <div class="empty">
                <BookOpen />
                <h2>Пока нет результатов</h2>
                <p>Здесь появятся даты, участники и счёт ваших партий.</p>
                <button class="primary" onClick={() => go('/games')}>
                  Выбрать игру
                </button>
              </div>
            }
          >
            {(e) => (
              <article class="room-row entry">
                <Art id={e.game} />
                <div class="row-title">
                  <h3>{spec(e.game).name}</h3>
                  <span>
                    {date.format(new Date(e.at))} · <span class="entry-mode">{modes[e.mode]}</span>
                  </span>
                  <div class="results">
                    <For each={e.players}>
                      {(pl, i) => (
                        <span classList={{ winner: e.winners.includes(i()) }}>
                          {e.winners.includes(i()) && <Trophy size={15} />}
                          {pl.name}
                          {pl.level !== 'human' ? ' (' + levels[pl.level] + ')' : ''} · {e.scores[i()]}
                        </span>
                      )}
                    </For>
                  </div>
                </div>
                <span class="outcome" classList={{ won: e.winners.includes(e.seat) }}>
                  {e.winners.length > 1 && e.winners.includes(e.seat)
                    ? 'Ничья'
                    : e.winners.includes(e.seat)
                      ? 'Победа'
                      : 'Поражение'}
                </span>
                <button class="outline" onClick={() => go('/room/' + e.room)}>
                  К столу
                  <ArrowRight />
                </button>
              </article>
            )}
          </For>
        </div>
      </Show>
    </>
  );
}

export function Library() {
  const [setup, setSetup] = createSignal<{ game: Game; mode: Mode; count: number }>();
  const [choose, setChoose] = createSignal<Mode>();
  const [search, setSearch] = createSignal('');
  const [group, setGroup] = createSignal<'all' | 'new' | 'favorites'>('all');
  const pickerGames = createMemo(() =>
    games().filter(
      (g) =>
        matches(g, search()) &&
        (group() === 'all' || (group() === 'new' ? additions : favorites()).includes(g.id)),
    ),
  );
  let lastPick: Game | undefined;
  function returnToPicker(mode: Mode) {
    setSetup();
    setChoose(mode);
  }
  function showPicker(mode: Mode) {
    lastPick = undefined;
    setSearch('');
    setGroup('all');
    returnToPicker(mode);
  }
  const [loaded, setLoaded] = createSignal(false);
  const [rooms, setRooms] = createSignal<Listing[]>([]);
  const [error, setError] = createSignal(false);
  let request = 0;
  async function refresh() {
    const current = ++request;
    try {
      const list = await api<Listing[]>('rooms');
      if (current === request) {
        setRooms(list);
        setLoaded(true);
        setError(false);
      }
    } catch {
      if (current === request) setError(true);
    }
  }
  refresh();
  const timer = setInterval(refresh, 5000);
  onCleanup(() => clearInterval(timer));
  function open(game: Game, mode: Mode, count: number) {
    if (choose()) {
      lastPick = game;
      setChoose();
    } else {
      lastPick = undefined;
      setGroup('all');
      setSearch('');
    }
    setSetup({ game, mode, count });
  }
  return (
    <>
      <Header />
      <main class="wrap">
        <Show when={error()}>
          <p role="alert">Обновление комнат приостановлено. Проверяем соединение…</p>
        </Show>
        <Switch
          fallback={
            <Rooms
              rooms={rooms()}
              loaded={loaded()}
              choose={showPicker}
              setup={(g) => open(g, 'solo', 2)}
            />
          }
        >
          <Match when={route() === '/games'}>
            <Catalog open={open} resume={rooms().find((r) => r.mine && r.status === 'playing')} />
          </Match>
          <Match when={route() === '/journal'}>
            <Journal rooms={rooms()} />
          </Match>
        </Switch>
      </main>
      <Show when={choose()} keyed>
        {(mode) => (
          <Modal title="Выберите игру" close={() => setChoose()} variant="game-picker">
            <div class="picker-mode">{modes[mode]}</div>
            <div class="picker-tools">
              <GameSearch query={search()} change={setSearch} />
              <div class="segments">
                <For each={['all', 'new', 'favorites'] as const}>
                  {(key, i) => (
                    <button
                      aria-pressed={group() === key}
                      onClick={() => {
                        setSearch('');
                        setGroup(key);
                      }}
                    >
                      {['Все', 'Новинки', 'Избранное'][i()]}
                    </button>
                  )}
                </For>
              </div>
            </div>
            <div class="picker-grid">
              <For
                each={pickerGames()}
                fallback={
                  <p role="status">
                    {group() === 'favorites' && !favorites().length
                      ? 'Отметьте игры сердцем в коллекции.'
                      : 'Игра не найдена. Попробуйте другое название.'}
                  </p>
                }
              >
                {(g) => (
                  <button class="picker" autofocus={lastPick === g} onClick={() => open(g, mode, 2)}>
                    <Art id={g.id} />
                    <span class="picker-title">
                      {g.name}
                      <small>{g.minutes} мин</small>
                    </span>
                    <span class="picker-count">
                      <UsersRound />
                      {g.max === 2 ? '2' : '2–4'}
                    </span>
                  </button>
                )}
              </For>
            </div>
          </Modal>
        )}
      </Show>
      <Show when={setup()} keyed>
        {(data) => <Setup {...data} close={() => setSetup()} change={returnToPicker} />}
      </Show>
    </>
  );
}
