import { For, Show, createEffect, createMemo, createResource, createSignal, onCleanup, onMount } from 'solid-js';
import { language, t } from './i18n';
import { api } from './model';
import type { Level, Listing, Mode, Room, Rules } from './model';
import { navigate } from './navigation';
import { Guide } from './guide';
import { Choice } from './choice';
import { Tile } from './table';

export const l = (ru: string, en: string) => language() === 'ru' ? ru : en;
type Preferences = { theme: 'day' | 'evening'; motion: 'normal' | 'fast' | 'off'; music: number; effects: number; mute: boolean };
const defaults: Preferences = { theme: 'day', motion: 'normal', music: .32, effects: .56, mute: false };
const [prefs, setPrefs] = createSignal(load());
export { prefs };
function load(): Preferences {
  try { return { ...defaults, ...JSON.parse(localStorage.getItem('azul-experience') ?? '{}') }; }
  catch { return defaults; }
}
function update<K extends keyof Preferences>(key: K, value: Preferences[K]) {
  setPrefs(old => {
    const next = { ...old, [key]: value };
    localStorage.setItem('azul-experience', JSON.stringify(next));
    return next;
  });
}

let audio: ReturnType<typeof import('./audio').soundscape> | undefined;
let loading: Promise<void> | undefined;
function syncAudio() {
  audio?.volume(prefs().mute ? 0 : prefs().music, prefs().mute ? 0 : prefs().effects);
}
export function play(kind: string) { audio?.play(kind); }
export function duration(ms: number) {
  return prefs().motion === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : prefs().motion === 'fast' ? ms * .47 : ms;
}
export function useExperience() {
  createEffect(() => {
    document.documentElement.dataset.theme = prefs().theme;
    document.documentElement.dataset.motion = prefs().motion;
    syncAudio();
  });
  onMount(() => {
    const unlock = () => {
      if (audio) return void audio.resume().catch(() => {});
      loading ??= import('./audio').then(({ soundscape }) => {
        audio = soundscape();
        syncAudio();
        return audio.resume();
      }).catch(() => { loading = undefined; });
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    onCleanup(() => { window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); });
  });
}

export function Options() {
  return <div class="experience-options">
    <Choice label={l('Тема','Theme')} value={prefs().theme} onChange={value => update('theme', value)}
      options={[{value:'day',label:l('Светлая','Light')},{value:'evening',label:l('Тёмная','Dark')}]} />
    <Choice label={l('Анимации','Animations')} value={prefs().motion} onChange={value => update('motion', value)}
      options={[{value:'normal',label:l('Обычные','Normal')},{value:'fast',label:l('Быстрые','Fast')},{value:'off',label:t('off')}]} />
    <label class="volume-setting"><span>{l('Музыка','Music')}</span><output>{Math.round(prefs().music * 100)}%</output>
      <input type="range" min="0" max="1" step=".05" value={prefs().music} onInput={e => update('music', +e.currentTarget.value)} />
    </label>
    <label class="volume-setting"><span>{l('Звуки плиток','Tile sounds')}</span><output>{Math.round(prefs().effects * 100)}%</output>
      <input type="range" min="0" max="1" step=".05" value={prefs().effects} onInput={e => update('effects', +e.currentTarget.value)} />
    </label>
    <label class="checkbox"><input type="checkbox" checked={prefs().mute} onChange={e => update('mute', e.currentTarget.checked)} />{l('Без звука','Mute all')}</label>
  </div>;
}

export function Menu(props: { failed: (err: unknown) => void }) {
  const [launch, setLaunch] = createSignal<'solo' | 'friends' | 'local'>('solo');
  const [level, setLevel] = createSignal<Level>('easy');
  const [seats, setSeats] = createSignal(2);
  const [rules, setRules] = createSignal<Rules>('classic');
  const [busy, setBusy] = createSignal(false);
  const [rooms] = createResource(() => api<Listing[]>('/rooms').catch(() => []));
  const latest = createMemo(() => {
    const owned = rooms()?.filter(room => room.mine && room.status !== 'finished') ?? [];
    return owned.find(room => room.id === localStorage.getItem('azul-last-room')) ?? owned[0];
  });
  let guide: HTMLDialogElement | undefined, options: HTMLDialogElement | undefined;

  async function start(mode: Mode) {
    if (busy()) return;
    setBusy(true);
    try {
      await api('/session', {});
      const room = await api<Room>('/rooms', {
        name: mode === 'solo' ? l('Партия с ботом','Bot match') : mode === 'local' ? l('За одним столом','Pass and play') : l('Учебная партия','Tutorial'),
        nickname: localStorage.getItem('azul-nickname')?.trim() || l('Вы','You'),
        private: true,
        settings: { mode, rules: mode === 'tutorial' ? 'classic' : rules(), timer: 'off', seconds: 60,
          seats: Array.from({ length: mode === 'tutorial' ? 2 : seats() }, (_, i) => !i || mode === 'local' ? 'human' : mode === 'tutorial' ? 'easy' : level()) },
      });
      localStorage.setItem('azul-last-room', room.id);
      navigate('/rooms/' + room.id);
    } catch (err) { props.failed(err); setBusy(false); }
  }

  const levels = () => [
    { value:'easy', label:l('Легко','Easy') }, { value:'normal', label:l('Обычно','Normal') },
    { value:'hard', label:l('Сложно','Hard') }, { value:'expert', label:l('Эксперт','Expert') },
  ] as const;

  function submit(event: SubmitEvent) {
    event.preventDefault();
    const mode = launch();
    if (mode === 'friends') navigate('/lobby');
    else void start(mode);
  }

  return <div class="launch-layout">
    <div class="launch-main">
      <header class="launch-heading">
        <h1>Azul</h1>
        <p>{l('Новая партия','New game')}</p>
      </header>
      <form class="game-form launch-form" onSubmit={submit}>
        <Choice label={l('Режим игры','Game mode')} variant="mode" value={launch()} onChange={setLaunch} options={[
          { value:'solo', label:l('Играть с ботом','Play with a bot') },
          { value:'friends', label:l('Играть с друзьями','Play with friends') },
          { value:'local', label:l('На одном устройстве','On one device') },
        ]} />
        <Show when={launch() === 'solo'}>
          <Choice label={l('Сложность бота','Bot difficulty')} value={level()} onChange={setLevel} options={levels()} />
        </Show>
        <Show when={launch() !== 'friends'} fallback={
          <p class="form-note">{l('Откройте доступную комнату или создайте свою и отправьте друзьям ссылку.', 'Join an open room or create one and send the link to friends.')}</p>
        }>
          <div class="form-columns">
            <Choice label={l('Участники','Players')} value={seats()} onChange={setSeats} options={[2,3,4].map(n => ({ value:n, label:String(n) }))} />
            <Choice label={t('rules')} value={rules()} onChange={setRules} options={[
              { value:'classic', label:l('Цветная','Classic') }, { value:'gray', label:l('Серая','Gray') },
            ]} />
          </div>
        </Show>
        <div class="game-form-actions">
          <button class="button primary" type="submit" disabled={busy()}>
            {launch() === 'friends' ? l('Открыть комнаты','Browse rooms') : l('Начать игру','Start game')}
            <span aria-hidden="true">→</span>
          </button>
        </div>
      </form>
    </div>
    <aside class="launch-aside" aria-label={l('Помощь и сохранённая партия','Help and saved game')}>
      <Show when={latest()}>{room => <section class="resume-game">
        <div><small>{l('Сохранённая партия','Saved game')}</small><h2>{room().name}</h2></div>
        <a class="button" href={'/rooms/' + room().id}>{l('Продолжить партию','Continue your game')} <span aria-hidden="true">→</span></a>
      </section>}</Show>
      <div class="launch-tools">
        <button type="button" onClick={() => guide?.showModal()}><span aria-hidden="true">?</span>{l('Как играть','How to play')}</button>
        <button type="button" onClick={() => options?.showModal()}><span aria-hidden="true">⚙</span>{l('Настройки','Settings')}</button>
      </div>
      <div class="launch-mosaic" aria-hidden="true"><For each={[1,2,1,5,1,4,1,3,1]}>{color => <Tile color={color} />}</For></div>
    </aside>
    <dialog ref={guide!} class="cozy-dialog guide-dialog">
      <div class="dialog-head"><h2>{l('Как играть','How to play')}</h2><Close close={() => guide?.close()} /></div>
      <Guide start={() => start('tutorial')} />
    </dialog>
    <dialog ref={options!} class="cozy-dialog">
      <div class="dialog-head"><h2>{l('Настройки','Settings')}</h2><Close close={() => options?.close()} /></div>
      <Options />
    </dialog>
  </div>;
}

export function Close(props: { close: () => void }) {
  return <button type="button" class="icon-close" aria-label={l('Закрыть','Close')} onClick={props.close}>×</button>;
}
