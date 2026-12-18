import { createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { ArrowLeft, Check, WifiOff } from 'lucide-solid';
import { api, chime, go, levels, message, nickname, rename, Room, Send, spec } from './model';
import { Art, Avatar, Rules, Select, Share } from './ui';
import { Table } from './table';

function Waiting(p: { room: Room; send: Send; busy: boolean }) {
  const g = () => spec(p.room.settings.game);
  return (
    <div class="lobby">
      <Art id={g().id} />
      <div class="dialog-content">
        <div class="between">
          <h2>{p.room.name}</h2>
          <Rules game={g()} />
        </div>
        <p>
          {g().name} · {p.room.private ? 'По приглашению' : 'Открытая комната'}
        </p>
        <For each={p.room.players}>
          {(pl, i) => (
            <div class="seat">
              <Avatar index={i()} level={pl.level} mine={p.room.seat === i()} />
              <b>{pl.name || 'Свободное место'}</b>
              <Show
                when={p.room.seat === 0 && (!pl.name || pl.level !== 'human')}
                fallback={<span>{i() === p.room.seat ? 'Вы' : levels[pl.level]}</span>}
              >
                <Select
                  value={pl.level}
                  options={levels}
                  label={'Место ' + (i() + 1)}
                  onChange={(level) => {
                    const settings = p.room.settings;
                    p.send('settings', {
                      settings: {
                        ...settings,
                        seats: settings.seats.map((l, j) => (i() === j ? (level as typeof l) : l)),
                      },
                    });
                  }}
                />
              </Show>
            </div>
          )}
        </For>
        <Show when={p.room.seat >= 0}>
          <div class="between">
            <Share id={p.room.id} token={p.room.invite!} />
            <Share id={p.room.id} token={p.room.watch!} watch />
          </div>
        </Show>
        <Show when={p.room.seat === 0} fallback={<p>Ожидаем начала партии</p>}>
          <button
            class="primary wide"
            disabled={p.busy || p.room.players.some((pl) => !pl.name)}
            onClick={() => p.send('start')}
          >
            Начать игру
          </button>
        </Show>
      </div>
    </div>
  );
}

function Join(p: { id: string; invite: string; ready: (r: Room) => void }) {
  const [name, setName] = createSignal(nickname());
  const [error, setError] = createSignal('');
  const [busy, setBusy] = createSignal(false);
  async function submit(e: Event) {
    e.preventDefault();
    setBusy(true);
    try {
      const room = await api<Room>('rooms/' + p.id + '/join', {
        nickname: name().trim(),
        invite: p.invite,
      });
      rename(name().trim());
      history.replaceState(null, '', '/room/' + p.id);
      p.ready(room);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form class="lobby dialog-content" onSubmit={submit}>
      <h2>Войти в комнату</h2>
      <label class="field">
        Ваше имя
        <input maxlength={24} value={name()} onInput={(e) => setName(e.currentTarget.value)} />
      </label>
      <Show when={error()}>
        <p role="alert">{error()}</p>
      </Show>
      <button class="primary wide" disabled={busy() || !name().trim()}>
        Занять место
      </button>
    </form>
  );
}

export function RoomPage(p: { id: string }) {
  const params = new URLSearchParams(location.search);
  const [joining, setJoining] = createSignal(params.has('invite') || params.has('join'));
  const [room, setRoom] = createSignal<Room>();
  const [connected, setConnected] = createSignal(false);
  const [pending, setPending] = createSignal('');
  const [error, setError] = createSignal('');
  const [fatal, setFatal] = createSignal('');
  let socket: WebSocket | undefined,
    retry: number,
    timeout: number,
    disposed = false;
  const url = 'rooms/' + p.id;
  const query = params.get('watch') ? '?watch=' + encodeURIComponent(params.get('watch')!) : '';
  const busy = () => !connected() || !!pending();
  function connect() {
    if (disposed) return;
    socket = new WebSocket(
      (location.protocol === 'https:' ? 'wss://' : 'ws://') +
        location.host +
        '/api/' +
        url +
        '/ws' +
        query,
    );
    socket.onmessage = (e) => {
      const event = JSON.parse(e.data);
      if (event.type === 'snapshot') {
        const next = event.snapshot as Room;
        if (next.revision !== room()?.revision) {
          if (room() && next.game?.legal?.length) chime();
          setRoom(next);
        }
        setConnected(true);
      }
      if (event.commandId === pending()) {
        setPending('');
        clearTimeout(timeout);
      }
      if (event.type === 'error') setError(message(event.error));
    };
    socket.onclose = () => {
      setPending('');
      setConnected(false);
      clearTimeout(timeout);
      if (!disposed) retry = window.setTimeout(connect, 1500);
    };
  }
  const send: Send = (kind, options = {}) => {
    if (busy() || !room() || socket?.readyState !== WebSocket.OPEN) return;
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (v) =>
      v.toString(16).padStart(2, '0'),
    ).join('');
    setPending(id);
    setError('');
    socket.send(JSON.stringify({ id, revision: room()!.revision, kind, ...options }));
    timeout = window.setTimeout(() => socket?.close(), 10000);
  };
  onMount(async () => {
    if (joining()) return;
    try {
      setRoom(await api<Room>(url + query));
      connect();
    } catch (e) {
      setFatal((e as Error).message);
    }
  });
  onCleanup(() => {
    disposed = true;
    clearTimeout(timeout);
    clearTimeout(retry);
    socket?.close();
  });
  return (
    <main class="wrap room">
      <Show when={!room()?.game}>
        <button class="text-btn" onClick={() => go('/')}>
          <ArrowLeft />
          Комнаты
        </button>
      </Show>
      <Show when={fatal()}>
        <div class="empty">
          <h2>{fatal()}</h2>
          <button class="outline" onClick={() => location.reload()}>
            Обновить
          </button>
        </div>
      </Show>
      <Show when={joining()}>
        <Join
          id={p.id}
          invite={params.get('invite') || ''}
          ready={(r) => {
            setRoom(r);
            setJoining(false);
            connect();
          }}
        />
      </Show>
      <Show when={!fatal() && !joining() && !connected()}>
        <div class="notice">
          <WifiOff /> Подключаемся к комнате…
        </div>
      </Show>
      <Show when={error()}>
        <button role="alert" class="notice" onClick={() => setError('')}>
          {error()}
          <Check />
        </button>
      </Show>
      <Show when={room()}>
        {(r) => (
          <Show when={r().game} fallback={<Waiting room={r()} send={send} busy={busy()} />}>
            <Table room={r()} send={send} busy={busy()} />
          </Show>
        )}
      </Show>
    </main>
  );
}
