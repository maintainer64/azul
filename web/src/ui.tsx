import { For, JSX, onCleanup, onMount, Show, createSignal } from 'solid-js';
import { BookOpen, ChevronDown, Link2, X } from 'lucide-solid';
import { Game, GameID, Level, portrait } from './model';
import handbook from '../../docs/rules.md?raw';

// The atlas layout stays fixed even if the catalog is sorted or filtered.
const covers: GameID[] = [
  'azul',
  'duel',
  'garden',
  'china',
  'north',
  'quilt',
  'cats',
  'valley',
  'glass',
  'stones',
  'coral',
  'moon',
  'city',
  'lights',
  'wild',
];
export function Art(props: { id: GameID }) {
  const worlds = () => covers.indexOf(props.id) >= 9;
  const i = () => covers.indexOf(props.id) - (worlds() ? 9 : 0);
  const columns = () => (worlds() ? 2 : 3);
  return (
    <div aria-hidden="true" class="art" classList={{ worlds: worlds() }}>
      <div
        style={{
          transform: `translate(${(-100 * (i() % columns())) / columns()}%,${(-100 * Math.floor(i() / columns())) / 3}%)`,
        }}
      />
    </div>
  );
}
export function Modal(p: {
  title: string;
  children: JSX.Element;
  close: () => void;
  game?: GameID;
  variant?: string;
}) {
  let dialog!: HTMLDialogElement;
  onMount(() => dialog.showModal());
  onCleanup(() => dialog.close());
  return (
    <dialog
      ref={dialog}
      class={p.variant}
      aria-label={p.title}
      onCancel={(e) => {
        e.preventDefault();
        p.close();
      }}
      onClick={(e) => {
        if (e.target === dialog) p.close();
      }}
    >
      <div class="dialog-inner">
        <Show when={p.game}>{(id) => <Art id={id()} />}</Show>
        <div class="dialog-content">
          <div class="dialog-title">
            <button class="icon close" aria-label="Закрыть" onClick={p.close}>
              <X />
            </button>
            <h2>{p.title}</h2>
          </div>
          {p.children}
        </div>
      </div>
    </dialog>
  );
}
export function Rules(p: { game: Game }) {
  const [show, setShow] = createSignal(false);
  const paragraphs = () =>
    handbook
      .split('## ' + p.game.name + '\n')[1]
      .split('## ')[0]
      .trim()
      .split('\n\n');
  return (
    <>
      <button class="text-btn" onClick={() => setShow(true)}>
        <BookOpen />
        Правила
      </button>
      <Show when={show()}>
        <Modal title={p.game.name} game={p.game.id} close={() => setShow(false)}>
          <For each={paragraphs()}>{(text) => <p>{text}</p>}</For>
          <p>
            Нажмите на фишку и на подсвеченное место или перетащите фишку. Проверьте ход и подтвердите
            его. Побеждает тот, кто наберёт больше очков. При полном равенстве побеждают все лидеры.
          </p>
          <button class="primary wide" onClick={() => setShow(false)}>
            Понятно
          </button>
        </Modal>
      </Show>
    </>
  );
}
export function Select(p: {
  value: string;
  label: string;
  options: Record<string, string>;
  onChange: (s: string) => void;
  icon?: JSX.Element;
}) {
  return (
    <label class="select">
      {p.icon}
      <span>{p.options[p.value]}</span>
      <ChevronDown size={16} />
      <select aria-label={p.label} value={p.value} onChange={(e) => p.onChange(e.currentTarget.value)}>
        <For each={Object.entries(p.options)}>
          {([key, value]) => (
            <option value={key} selected={p.value === key}>
              {value}
            </option>
          )}
        </For>
      </select>
    </label>
  );
}
export function Portrait(p: { id: number }) {
  return (
    <span
      class="avatar"
      aria-hidden="true"
      style={{ 'background-position': ((p.id % 4) * 100) / 3 + '% ' + Math.floor(p.id / 4) * 100 + '%' }}
    />
  );
}
export function Avatar(p: { index: number; level: Level; mine?: boolean }) {
  const face = () => {
    if (p.mine) return portrait();
    if (p.level !== 'human') return p.index;
    const other = p.index + 4;
    return other === portrait() ? 0 : other;
  };
  return <Portrait id={face()} />;
}
export function Share(p: { id: string; token: string; watch?: boolean }) {
  const [copied, setCopied] = createSignal(false);
  const [manual, setManual] = createSignal(false);
  const link = () =>
    location.origin + '/room/' + p.id + '?' + (p.watch ? 'watch' : 'invite') + '=' + p.token;
  async function copy() {
    try {
      await navigator.clipboard.writeText(link());
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setManual(true);
    }
  }
  return (
    <>
      <button class="text-btn" onClick={copy}>
        <Link2 />
        {copied() ? 'Скопировано' : p.watch ? 'Ссылка для зрителя' : 'Пригласить'}
      </button>
      <Show when={manual()}>
        <input readOnly aria-label="Ссылка" value={link()} onFocus={(e) => e.target.select()} />
      </Show>
    </>
  );
}
