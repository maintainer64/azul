import { For, Show, createEffect, createResource, createSignal, onCleanup, onMount } from 'solid-js';
import { render } from 'solid-js/web';
import { language, languages, playerName, setLanguage, t } from './i18n';
import type { Key, Language } from './i18n';
import { api, commandID, defaults } from './model';
import type { Level, Listing, Room, Settings, Visual } from './model';
import { Close, Menu, Options, duration, l, play, useExperience } from './experience';
import { navigate, route, useNavigation } from './navigation';
import { Guide } from './guide';
import { Choice } from './choice';
import { Table, Tile } from './table';
import './style.css';

const [nickname, setNickname] = createSignal(localStorage.getItem('azul-nickname') || localStorage.getItem('mosaic_nickname') || '');
const [notice, setNotice] = createSignal('');
function remember() { localStorage.setItem('azul-nickname', nickname().trim()); }
function failure(err: unknown) { setNotice(err instanceof Error ? err.message : 'invalid_command'); }
function label(code: string) {
  const known = ['invalid_command', 'storage_unavailable', 'stale_revision', 'turn_expired', 'forbidden', 'not_found', 'copied'];
  return t(known.includes(code) ? code as Key : 'invalid_command');
}

function Header() {
  createEffect(() => {
    document.documentElement.lang = language();
    document.title = 'Azul · ' + t('ceramic');
  });
  return <header class="site-head"><div class="navigation">
    <a href="/" class="brand"><Tile color={1} /><span>AZUL</span></a>
    <nav><a href="/" aria-current={route().split('?')[0] === '/' ? 'page' : undefined}>{l('Играть','Play')}</a>
      <a href="/lobby" aria-current={route() === '/lobby' ? 'page' : undefined}>{t('rooms')}</a></nav>
    <LanguageSelect />
  </div></header>;
}

function LanguageSelect() {
  return <select aria-label="Язык / Language" value={language()} onChange={e => setLanguage(e.currentTarget.value as Language)}>
      <For each={languages}>{lang => <option value={lang}>{lang.toUpperCase()}</option>}</For>
    </select>;
}

function SettingsFields(props: { value: Settings; occupied?: boolean[]; update: (settings: Settings) => void }) {
  function resize(size: number) {
    props.update({ ...props.value, seats: Array.from({ length: size }, (_, i) => props.value.seats[i] ?? 'human') });
  }
  const minSeats = () => Math.max(2, (props.occupied?.lastIndexOf(true) ?? 0) + 1);
  return <>
    <div class="match-options">
      <div class="form-columns">
        <Choice label={t('rules')} value={props.value.rules} onChange={rules => props.update({ ...props.value, rules })}
          options={[{value:'classic',label:l('Цветная','Classic')},{value:'gray',label:l('Серая','Gray')}]} />
        <Choice label={l('Участники','Players')} value={props.value.seats.length} onChange={resize}
          options={[2,3,4].map(n => ({value:n,label:String(n),disabled:n < minSeats()}))} />
      </div>
      <Choice label={t('timer')} value={props.value.timer} onChange={timer => props.update({ ...props.value, timer })}
        options={[{value:'off',label:l('Без таймера','No timer')},{value:'soft',label:t('soft')},{value:'hard',label:t('strict')}]} />
      <Show when={props.value.timer !== 'off'}>
        <Choice label={l('Время на ход','Time per turn')} value={props.value.seconds} onChange={seconds => props.update({ ...props.value, seconds })}
          options={[{value:30,label:l('30 сек.','30 sec')},{value:60,label:l('1 мин.','1 min')},{value:120,label:l('2 мин.','2 min')},{value:300,label:l('5 мин.','5 min')}]} />
      </Show>
    </div>
    <fieldset class="seat-settings"><legend>{t('participants')}</legend>
    <For each={Array.from({ length: props.value.seats.length }, (_, i) => i)}>{i =>
      <label><span class="seat-label">{t('seat')} <i>{i + 1}</i></span><select aria-label={t('seat') + ' ' + (i + 1)} value={props.value.seats[i]} disabled={i === 0 || props.occupied?.[i]}
        onChange={e => props.update({ ...props.value, seats: props.value.seats.map((level, seat) => seat === i ? e.currentTarget.value as Level : level) })}>
        <For each={['human', 'easy', 'normal', 'hard', 'expert'] as Level[]}>{level => <option value={level}>{t(level)}</option>}</For>
      </select></label>
    }</For>
    </fieldset>
  </>;
}

function Nickname() {
  return <label class="text-field">{t('nickname')}<input value={nickname()} required maxlength={24} autocomplete="nickname"
    onInput={e => setNickname(e.currentTarget.value)} /></label>;
}

function Lobby() {
  const [rooms, { refetch }] = createResource(async () => {
    try { return await api<Listing[]>('/rooms'); } catch (err) { failure(err); return []; }
  });
  onMount(() => {
    const interval = setInterval(refetch, 8000);
    onCleanup(() => clearInterval(interval));
  });
  return <section class="room-directory">
    <header class="directory-heading">
      <h1>{t('lobby')}</h1>
      <a href="/create" class="button primary">{t('create')}</a>
    </header>
    <div class="directory-list">
      <header class="section-heading"><h2>{t('rooms')}</h2><button class="button" onClick={() => refetch()}>{t('refresh')}</button></header>
      <Show when={!rooms.loading || rooms()} fallback={<p>{t('connect')}</p>}>
        <For each={rooms()} fallback={<p class="muted">{t('noRooms')}</p>}>{room =>
          <article class="room-row"><div><h3>{room.name}</h3><span>{t(room.rules)} · {room.players} {t('seats').toLowerCase()} · {t(room.status)}</span></div>
            <a class="button" href={'/rooms/' + room.id}>{room.mine ? t('open') : room.free > 0 ? t('join') : t('watch')}</a>
          </article>
        }</For>
      </Show>
    </div>
  </section>;
}

function CreateRoom() {
  const [settings, setSettings] = createSignal<Settings>({ ...defaults, seats: ['human', 'human'] });
  const [name, setName] = createSignal('');
  const [closed, setClosed] = createSignal(false);
  const [busy, setBusy] = createSignal(false);
  async function create(event: SubmitEvent) {
    event.preventDefault();
    setBusy(true);
    setNotice('');
    try {
      await api('/session', {});
      remember();
      const room = await api<Room>('/rooms', { name: name().trim(), nickname: nickname().trim(), private: closed(), settings: settings() });
      navigate('/rooms/' + room.id);
    } catch (err) { failure(err); setBusy(false); }
  }
  return <section class="room-editor">
    <a class="back-link" href="/lobby">← {t('rooms')}</a>
    <h1>{t('create')}</h1>
    <form class="game-form" onSubmit={create}>
      <div class="form-columns">
        <label class="text-field">{t('roomName')}<input required maxlength={60} value={name()} onInput={e => setName(e.currentTarget.value)} /></label>
        <Nickname />
      </div>
      <SettingsFields value={settings()} update={setSettings} />
      <Choice label={l('Доступ','Access')} value={closed() ? 'private' : 'public'} onChange={value => setClosed(value === 'private')}
        options={[{value:'public',label:l('Открытая','Public')},{value:'private',label:t('private')}]} />
      <div class="game-form-actions"><button class="button primary" disabled={busy()}>{t('create')} <span aria-hidden="true">→</span></button></div>
    </form>
  </section>;
}

function ShareLink(props: { label: string; value: string }) {
  const [copied, setCopied] = createSignal(false);
  let field: HTMLInputElement | undefined;
  async function copy() {
    try {
      await navigator.clipboard.writeText(props.value);
      setCopied(true);
    } catch {
      field?.focus();
      field?.select();
    }
  }
  return <div class="share-link">
    <label class="text-field">{props.label}<input ref={field!} readonly value={props.value} onFocus={e => e.currentTarget.select()} /></label>
    <button type="button" class="button" onClick={copy}>{copied() ? t('copied') : l('Копировать','Copy')}</button>
  </div>;
}

function RoomPage(props: { id: string; watch?: string }) {
  const [room, setRoom] = createSignal<Room>();
  const [draftSettings, setDraftSettings] = createSignal<Settings>();
  const [online, setOnline] = createSignal(false);
  const [busy, setBusy] = createSignal(false);
  const [joining, setJoining] = createSignal(false);
  const [clock, setClock] = createSignal(Date.now());
  const [visuals, setVisuals] = createSignal<Visual[]>([]);
  const [roundNote, setRoundNote] = createSignal(false);
  let noteTimer: ReturnType<typeof setTimeout> | undefined;
  let settingsDialog: HTMLDialogElement | undefined;
  let mobileGameDialog: HTMLDialogElement | undefined;
  let matchDetails: HTMLDetailsElement | undefined;
  let guideDialog: HTMLDialogElement | undefined;
  let resultDialog: HTMLDialogElement | undefined;
  const invite = new URLSearchParams(location.search).get('invite') ?? '';
  const endpoint = '/rooms/' + encodeURIComponent(props.id);
  const watchQuery = props.watch ? '?watch=' + encodeURIComponent(props.watch) : '';
  let socket: WebSocket | undefined;
  let reconnect: ReturnType<typeof setTimeout> | undefined;
  let generation = 0;
  let skew = 0;
  let pending: string | undefined;

  function receive(view: Room) {
    const last = room();
    if (last && last.revision > view.revision) return;
    if (!last || JSON.stringify(view.settings) !== JSON.stringify(last.settings)) setDraftSettings(view.settings);
    skew = Date.parse(view.serverTime) - Date.now();
    setClock(Date.now() + skew);
    const currentEvents = last && online() && view.gameId === last.gameId && view.revision > last.revision
      ? (view.visuals ?? []).filter(event => event.revision > last.revision) : [];
    if (currentEvents.length) setVisuals(currentEvents);
    else if (!online() || view.gameId !== last?.gameId || (last?.visuals?.length ?? 0) > (view.visuals?.length ?? 0)) setVisuals([]);
    if (last && view.gameId !== last.gameId) resultDialog?.close();
    if (view.seat >= 0 && view.game) localStorage.setItem('azul-last-room', view.id);
    if (currentEvents.some(event => event.effects?.some(effect => effect.kind === 'round'))) {
      setRoundNote(true);
      clearTimeout(noteTimer);
      noteTimer = setTimeout(() => setRoundNote(false), 1050);
    }
    if (view.game?.phase === 'finished' && last?.game?.phase !== 'finished') {
      if (currentEvents.length) play('finish');
      setTimeout(() => { if (room()?.gameId === view.gameId) resultDialog?.showModal(); }, currentEvents.length ? duration(750) : 0);
    }
    if (view.game && view.game.phase !== 'finished' && last?.game?.current !== view.game.current &&
        (view.game.current === view.seat || view.settings.mode === 'local') && online()) play('turn');
    setRoom(view);
  }
  function connect() {
    const current = ++generation;
    clearTimeout(reconnect);
    socket?.close();
    setOnline(false);
    const url = new URL('/api' + endpoint + '/ws' + watchQuery, location.origin);
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const connection = new WebSocket(url);
    socket = connection;
    connection.onmessage = event => {
      if (current !== generation) return;
      const data = JSON.parse(event.data) as { type: string; snapshot?: Room; error?: string; commandId?: string };
      if (data.snapshot) {
        receive(data.snapshot);
        setOnline(true);
      }
      if (pending && data.commandId === pending) {
        pending = undefined;
        setBusy(false);
      }
      if (data.error) { play('mistake'); setNotice(data.error); }
    };
    connection.onclose = () => {
      if (current !== generation) return;
      setOnline(false);
      setVisuals([]);
      pending = undefined;
      setBusy(false);
      reconnect = setTimeout(connect, 1200);
    };
  }
  onMount(() => {
    let disposed = false;
    api<Room>(endpoint + watchQuery).then(view => {
      if (!disposed) { receive(view); connect(); }
    }, err => { if (!disposed && !invite) failure(err); });
    const interval = setInterval(() => setClock(Date.now() + skew), 250);
    onCleanup(() => {
      disposed = true;
      generation++;
      clearTimeout(reconnect);
      clearInterval(interval);
      clearTimeout(noteTimer);
      socket?.close();
    });
  });

  function send(kind: string, body: object = {}) {
    const view = room();
    if (!view || socket?.readyState !== WebSocket.OPEN || !online() || busy()) return;
    const id = commandID();
    pending = id;
    setNotice('');
    setBusy(true);
    socket.send(JSON.stringify({ id, revision: view.revision, kind, ...body }));
  }

  async function join(event: SubmitEvent) {
    event.preventDefault();
    setJoining(true);
    setNotice('');
    try {
      await api('/session', {});
      const view = await api<Room>(endpoint + '/join', { nickname: nickname().trim(), invite });
      remember();
      receive(view);
      if (invite) history.replaceState(null, '', endpoint);
      connect();
    } catch (err) { failure(err); } finally { setJoining(false); }
  }

  const canJoin = () => !props.watch && (room() ? room()!.seat < 0 && !room()!.game && room()!.players.some(p => !p.name) : !!invite);
  const ready = () => room()?.players.every(p => !!p.name);
  const canSend = () => online() && !busy();
  const gameIdentity = () => {
    const view = room();
    return view?.gameId + JSON.stringify(view?.game);
  };
  const inviteURL = () => location.origin + endpoint + '?invite=' + room()?.invite;
  const watchURL = () => location.origin + endpoint + '/watch/' + room()?.watch;
  function selectLink(event: FocusEvent & { currentTarget: HTMLInputElement }) { event.currentTarget.select(); }

  return <>
    <Show when={canJoin()}>
      <section class="join-game"><h1>{room()?.name ?? t('join')}</h1>
        <form class="game-form" onSubmit={join}><Nickname /><div class="game-form-actions">
          <button class="button primary" disabled={joining()}>{t('join')}</button>
        </div></form>
      </section>
    </Show>
    <Show when={room()}>{view => <>
      <header class="room-heading" classList={{ 'joining-heading': canJoin(), 'room-in-play': !!view().game }}><div><span class="eyebrow">{t(view().settings.rules)} · {view().players.length} {t('seats').toLowerCase()}</span><h1>{view().name}</h1></div>
        <div class="room-actions">
          <Show when={!online()}><span class="connection" role="status">{t('reconnect')}</span></Show>
          <Show when={view().game}>
            <button class="button mobile-game-toggle" aria-label={l('Меню партии','Game menu')} onClick={() => mobileGameDialog?.showModal()}>•••</button>
          </Show>
        </div>
      </header>
      <Show when={view().game} fallback={
        <section class="waiting-room">
          <div class="waiting-main game-form">
            <h2>{t('participants')}</h2>
            <ol class="seats"><For each={view().players}>{(player, seat) =>
              <li classList={{ vacant: !player.name }}><span class="seat-id">{seat() + 1}</span><div><b>{playerName(player, seat()) || t('empty')}</b><span>{t(player.level)}</span></div></li>
            }</For></ol>
            <Show when={view().seat === 0 && draftSettings()}>
              <div class="game-form-actions">
                <Show when={!ready()}><p class="form-note">{l('Когда все места будут заняты, можно начать игру.', 'The game can start when all seats are filled.')}</p></Show>
                <button class="button primary" disabled={!canSend() || !ready() || JSON.stringify(draftSettings()) !== JSON.stringify(view().settings)}
                  onClick={() => send('start')}>{t('start')}</button>
              </div>
              <details class="waiting-options">
                <summary>{l('Настройки партии','Match settings')}</summary>
                <SettingsFields value={draftSettings()!} occupied={view().players.map(p => p.level === 'human' && !!p.name)} update={setDraftSettings} />
                <button class="button" disabled={!canSend() || JSON.stringify(draftSettings()) === JSON.stringify(view().settings)}
                  onClick={() => send('settings', { settings: draftSettings() })}>{t('save')}</button>
              </details>
            </Show>
          </div>
          <Show when={view().seat >= 0}>
            <section class="game-form room-sharing">
              <h2>{l('Пригласить','Invite')}</h2>
              <ShareLink label={t('invite')} value={inviteURL()} />
              <ShareLink label={t('watchLink')} value={watchURL()} />
            </section>
          </Show>
        </section>
      }>{game => <>
        <Show when={view().settings.mode === 'tutorial' && game().phase !== 'finished'}>
          <aside class="tutorial-ribbon" aria-live="polite"><b>{l('Учебная партия','Tutorial')}</b> · {roundNote() ? l('Раунд завершён. Посмотрите, как плитки переходят на стену.', 'Round complete. Watch the tiles move to the wall.') : game().current !== view().seat
            ? l('Посмотрите, какие плитки возьмёт бот.', 'Watch which tiles the bot takes.') : !view().undoAvailable
            ? l('Возьмите плитки одного цвета с блюдца и положите их в подсвеченный ряд.', 'Take tiles of one color from a saucer and place them in a highlighted line.')
            : game().round === 1 ? l('Старайтесь заполнить ряд целиком. Лишние плитки попадут в штрафной ряд.', 'Try to complete a line. Extra tiles fall to the floor.')
            : l('Используйте общий центр и следите за соседними плитками на стене.', 'Use the center and look for neighbors on your wall.')}</aside>
        </Show>
        <Table game={game()} players={view().players} seat={view().settings.mode === 'local' && view().seat >= 0 ? game().current : view().seat} hotseat={view().settings.mode === 'local'}
          busy={!canSend()} deadline={view().deadline} visuals={visuals()} roundNote={roundNote()}
          now={clock()} identity={gameIdentity()} onMove={action => send('move', { action })} />
        <div class="table-utilities">
          <button class="quiet" onClick={() => guideDialog?.showModal()}>{l('Как играть','How to play')}</button>
          <button class="quiet" onClick={() => settingsDialog?.showModal()}>{l('Настройки','Settings')}</button>
          <Show when={game().phase === 'finished'}><button class="button" onClick={() => resultDialog?.showModal()}>{t('history')}</button></Show>
        </div>
        <dialog ref={mobileGameDialog!} class="cozy-dialog mobile-game-menu">
          <div class="dialog-head"><h2>{l('Меню партии','Game menu')}</h2><Close close={() => mobileGameDialog?.close()} /></div>
          <div class="mobile-menu-items">
            <button class="button" onClick={() => { mobileGameDialog?.close(); guideDialog?.showModal(); }}>{l('Как играть','How to play')}</button>
            <button class="button" onClick={() => { mobileGameDialog?.close(); settingsDialog?.showModal(); }}>{l('Настройки','Settings')}</button>
            <button class="button" onClick={() => {
              mobileGameDialog?.close();
              if (matchDetails) {
                matchDetails.open = true;
                matchDetails.scrollIntoView({ block:'nearest' });
                matchDetails.querySelector('summary')?.focus({ preventScroll:true });
              }
            }}>{l('Партия и ссылки','Match and links')}</button>
            <label>{l('Язык','Language')}<LanguageSelect /></label>
            <a class="button" href="/">{l('В меню','Main menu')}</a>
          </div>
        </dialog>
        <dialog ref={guideDialog!} class="cozy-dialog guide-dialog">
          <div class="dialog-head"><h2>{l('Как играть','How to play')}</h2><Close close={() => guideDialog?.close()} /></div><Guide />
        </dialog>
        <dialog ref={settingsDialog!} class="cozy-dialog">
          <div class="dialog-head"><h2>{l('Настройки','Settings')}</h2><Close close={() => settingsDialog?.close()} /></div><Options />
        </dialog>
        <dialog ref={resultDialog!} class="cozy-dialog result-dialog">
          <div class="dialog-head"><h2>{l('Последняя плитка','The last tile')}</h2><Close close={() => resultDialog?.close()} /></div>
          <h3>{t('winner')} · {(game().winners ?? []).map(seat => playerName(view().players[seat], seat, view().settings.mode === 'local')).join(', ')}</h3>
          <div class="result-mosaics"><For each={game().boards}>{(board, seat) => <section>
            <b>{playerName(view().players[seat()], seat(), view().settings.mode === 'local')} · {board.score} {t('points')}</b>
            <div class="result-wall"><For each={board.wall.flat()}>{tile => <Tile color={tile} />}</For></div>
            <Show when={view().history?.find(result => result.id === view().gameId)?.breakdown?.[seat()]}>{item => <small>
              {l('Ряды','Rows')} +{item().rows} · {l('Столбцы','Columns')} +{item().columns} · {l('Цвета','Colors')} +{item().colors} · {l('Штрафы','Penalties')} −{item().penalties}
            </small>}</Show>
          </section>}</For></div>
          <div class="actions">
            <Show when={view().seat >= 0}><button class="button primary" disabled={!canSend()}
              onClick={() => { send('rematch', { accept: !view().rematch[view().seat] }); if (view().settings.mode) resultDialog?.close(); }}>
              {view().rematch[view().seat] ? t('withdraw') : t('rematch')}</button></Show>
            <a class="button" href="/">{l('В меню','Main menu')}</a>
          </div>
        </dialog>
        <details class="match-services" ref={matchDetails!}><summary>{l('Партия и ссылки','Match and links')}</summary>
          <Show when={view().undoAvailable}>
            <Show when={view().undoVote} fallback={<button class="button" disabled={!canSend()} onClick={() => send('undo', { accept: true })}>{t('undo')}</button>}>{vote =>
              <div class="actions"><b>{t('undoVote')} · {Math.max(0, Math.ceil((Date.parse(vote().until) - clock()) / 1000))}s</b>
                <button class="button" disabled={!canSend() || vote().yes[view().seat]} onClick={() => send('undo', { accept: true })}>{t('accept')}</button>
                <button class="button" disabled={!canSend()} onClick={() => send('undo', { accept: false })}>{t('decline')}</button>
              </div>
            }</Show>
          </Show>
          <Show when={view().seat >= 0}><label>{t('watchLink')}<input readonly value={watchURL()} onFocus={selectLink} /></label></Show>
          <Show when={view().history?.length}><details><summary>{t('history')}</summary><ol>
            <For each={view().history}>{result => <li>{result.scores.map((score, i) => playerName(view().players[i], i, view().settings.mode === 'local') + ' ' + score).join(' · ')}</li>}</For>
          </ol></details></Show>
          <Show when={view().visuals?.length}><details><summary>{l('Последние ходы','Recent moves')}</summary><ol>
            <For each={[...(view().visuals ?? [])].reverse()}>{event => <li>{playerName(view().players[event.seat], event.seat, view().settings.mode === 'local')} · {event.action.kind === 'wall' ? t('rules') : event.action.source === 9 ? t('center') : t('factory') + ' ' + (event.action.source + 1)} <Show when={event.taken}>×{event.taken}</Show></li>}</For>
          </ol></details></Show>
        </details>
      </>}</Show>
    </>}</Show>
    <Show when={!room() && !invite && !notice()}><p role="status">{t('connect')}</p></Show>
  </>;
}

function App() {
  useExperience();
  useNavigation();
  createEffect(() => { route(); setNotice(''); });
  return <><Header /><main class="container" classList={{ 'home-shell': route().split('?')[0] === '/' }}>
    <Show when={notice()}><div class="notice" role="status">{label(notice())}</div></Show>
    <Show when={route()} keyed>{path => {
      const [, first, id, watch, key] = path.split('?')[0].split('/');
      return first === 'rooms' && id ? <RoomPage id={id} watch={watch === 'watch' ? key : undefined} />
        : first === 'create' ? <CreateRoom /> : first === 'lobby' ? <Lobby /> : <Menu failed={failure} />;
    }}</Show>
  </main></>;
}

render(() => <App />, document.getElementById('app')!);
