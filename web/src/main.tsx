import { Match, Switch, onMount, createSignal, Show } from 'solid-js';
import { render } from 'solid-js/web';
import { Library } from './library';
import { RoomPage } from './room';
import { api, games, Game, route, setGames } from './model';
import '@fontsource-variable/lora';
import '@fontsource-variable/manrope';
import './style.css';
import './table.css';
import './pieces.css';
import './rooms.css';
import './dialogs.css';

function App() {
  const [failure, setFailure] = createSignal(false);
  async function boot() {
    setFailure(false);
    try {
      await api('session', {});
      setGames(await api<Game[]>('games'));
    } catch {
      setFailure(true);
    }
  }
  onMount(boot);
  return (
    <Show
      when={games().length}
      fallback={
        <div class="empty">
          <img src="/mark.svg" width="52" alt="Узор" />
          <Show when={failure()} fallback={<p>Открываем журнал…</p>}>
            <p>Не удалось подключиться к серверу.</p>
            <button class="primary" onClick={boot}>
              Повторить
            </button>
          </Show>
        </div>
      }
    >
      <Switch fallback={<Library />}>
        <Match when={route().match(/^\/room\/([a-f0-9]{32})(?:\?|$)/)?.[1]} keyed>
          {(id) => <RoomPage id={id} />}
        </Match>
      </Switch>
    </Show>
  );
}
render(() => <App />, document.getElementById('app')!);
