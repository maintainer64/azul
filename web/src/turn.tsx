import { createEffect, createMemo, createSignal, JSX, on, onCleanup, Show } from 'solid-js';
import { Check, Eye, Lightbulb, RotateCw, X } from 'lucide-solid';
import { Game, Move, Position, Room } from './model';
import { available, floorPreview, groupSize, overflow, suggest } from './moves';
import { Factories, Grid, Market, Mosaic, PlayingPiece, Selection, Tile } from './tiles';
import { hints } from './guide';
import { useDrag } from './drag';

export function Board(p: { game: Game; gray: boolean; selection: Selection }) {
  return (
    <Show when={p.game.id === 'azul'} fallback={<Grid {...p.selection} size={p.game.size} />}>
      <Mosaic {...p.selection} gray={p.gray} />
    </Show>
  );
}

type TurnProps = {
  game: Game;
  position: Position;
  gray: boolean;
  viewing: number;
  last?: Room['last'];
  status: string;
  busy?: boolean;
  vote?: boolean;
  back?: () => void;
  player?: string;
  confirm?: (move: number) => void;
  done?: () => void;
  children?: JSX.Element;
};

// Practice and live games share the same selection and preview. Only a live
// table supplies a confirmation callback that can send a command.
export function Turn(p: TurnProps) {
  let panel!: HTMLDivElement;
  let bar: HTMLDivElement | undefined;
  let supply!: HTMLDivElement;
  const pos = () => p.position;
  const id = () => p.game.id;
  const azul = () => id() === 'azul';
  const wall = () => pos().phase === 'wall';
  const over = () => pos().phase === 'finished';
  const legal = () => pos().legal ?? [];
  const mine = () => !!legal().length;
  const exchange = () => legal()[0]?.cell === -1;
  const [source, setSource] = createSignal(-1);
  const [color, setColor] = createSignal(0);
  const [rotation, setRotation] = createSignal(0);
  const [pick, setPick] = createSignal<Move>();
  const choices = createMemo(() => {
    if (p.back) return [];
    if (wall()) return legal();
    return available(legal(), source(), color(), rotation());
  });
  const turns = createMemo(() => [
    ...new Set(
      legal()
        .filter((m) => m.source === source())
        .map((m) => m.rotation ?? 0),
    ),
  ]);
  const selected = () => source() !== -1 || !!pick();
  const drag = useDrag({
    supply: () => supply,
    panel: () => panel,
    enabled: () => mine() && !exchange() && !wall() && !p.back && !p.busy,
    begin(index, c) {
      const old = { index: source(), c: color(), turn: rotation(), pick: pick() };
      if (index !== old.index || c !== old.c) selectSource(index, c);
      setPick();
      return () => {
        setSource(old.index);
        setColor(old.c);
        setRotation(old.turn);
        setPick(old.pick);
      };
    },
    target(cell) {
      const move = choices().find((m) => m.cell === cell);
      setPick(move);
      return !!move;
    },
  });
  function reset() {
    drag.cancel();
    setSource(-1);
    setColor(0);
    setRotation(0);
    setPick();
  }
  function showSupply() {
    if (!supply || wall()) return;
    const sheet = supply.closest('dialog');
    if (sheet) {
      sheet.scrollTo({ top: 0 });
      return;
    }
    if (supply.getBoundingClientRect().top < 0) supply.scrollIntoView({ block: 'start' });
  }
  function clear() {
    reset();
    showSupply();
  }
  createEffect(
    on(pos, () => {
      reset();
      if (mine() && !p.done) showSupply();
    }),
  );
  function escape(e: KeyboardEvent) {
    if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return;
    if (p.back) p.back();
    else if (selected()) clear();
  }
  window.addEventListener('keydown', escape);
  onCleanup(() => window.removeEventListener('keydown', escape));

  // Scroll only enough to uncover the last target, including inside a practice sheet.
  function reveal() {
    if (!bar || exchange()) return;
    const rect = panel.getBoundingClientRect();
    const limit = Math.min(window.innerHeight, bar.getBoundingClientRect().top);
    const delta = Math.min(rect.bottom - limit + 6, rect.top - 4);
    if (delta > 0) (panel.closest('dialog') ?? window).scrollBy({ top: delta });
  }
  function choose(index: number, c = 0) {
    p.back?.();
    if (source() === index && color() === c) {
      clear();
      return;
    }
    selectSource(index, c);
    reveal();
  }
  function selectSource(index: number, c: number) {
    const first = legal().find((m) => m.source === index && (!c || c === m.color));
    if (!first) return;
    setSource(index);
    setColor(c);
    setRotation(first.rotation ?? 0);
    setPick(exchange() ? first : undefined);
  }
  function rotate() {
    const options = turns();
    if (options.length < 2) return;
    const next = options[(options.indexOf(rotation()) + 1) % options.length];
    const cell = pick()?.cell;
    setRotation(next);
    setPick(choices().find((m) => m.cell === cell));
  }
  function hint() {
    const m = suggest(pos(), source() === -1 ? legal() : choices());
    if (!m) return;
    if (!wall()) {
      setSource(m.source);
      setColor(azul() ? m.color! : 0);
      setRotation(m.rotation ?? 0);
    }
    setPick(m);
    reveal();
  }
  const selection: Selection = {
    get game() {
      return id();
    },
    get position() {
      return pos();
    },
    get viewing() {
      return p.viewing;
    },
    get source() {
      return source();
    },
    get color() {
      return color();
    },
    get rotation() {
      return rotation();
    },
    choose,
    place: (m) => setPick(pick() === m ? undefined : m),
    get choices() {
      return choices();
    },
    get pick() {
      return p.back ? undefined : pick();
    },
    get last() {
      return p.last ?? undefined;
    },
  };
  const piece = () => pos().table?.market[source()];
  const amount = () => (azul() ? groupSize(pos(), source(), color()) : 1);
  const step = () => (pick() ? 3 : source() >= 0 || wall() ? 2 : 1);
  const heldTile = () => (
    <Show when={piece()} fallback={<Tile game={id()} color={color()} />}>
      {(item) => <PlayingPiece game={id()} piece={item()} current={pos().current} move={choices()[0]} />}
    </Show>
  );
  function instruction() {
    if (p.vote) return 'Ждём решения об отмене';
    if (p.back) return 'Поле соперника';
    if (!mine()) return (p.player ?? 'Соперник') + ' делает ход';
    const m = pick();
    if (m) {
      if (m.cell === -1) return 'Заменить кубик';
      if (!azul()) return '+' + (m.points ?? 0) + ' за ход';
      if (wall()) return 'На стену';
      const drop = overflow(pos(), m);
      const cost = floorPreview(pos(), m).cost;
      const where = m.cell === 5 ? 'На пол' : 'Ряд ' + (m.cell + 1);
      return where + (drop && m.cell !== 5 ? ' · на пол ' + drop : '') + (cost ? ' · −' + cost : '');
    }
    if (wall()) return 'Куда на стене?';
    if (exchange()) return 'Выберите кубик на замену';
    if (source() >= 0) return azul() ? 'Выберите ряд или пол' : 'Куда поставить?';
    if (azul()) return 'Выберите цвет';
    if (id() === 'glass') return 'Выберите кубик';
    if (id() === 'quilt') return 'Возьмите лоскут';
    if (id() === 'city') return 'Выберите квартал';
    return 'Возьмите фишку';
  }
  function confirm() {
    const move = legal().indexOf(pick()!);
    if (!p.busy && !p.vote && move >= 0 && !p.back) p.confirm?.(move);
  }
  return (
    <>
      <section
        class="workspace"
        classList={{
          dragging: !!drag.cursor(),
          picking: mine() && !p.back && step() === 1,
          placing: mine() && !p.back && step() === 2,
          complete: over(),
        }}
      >
        <div class="supply" ref={supply}>
          <Show when={!over()} fallback={p.children}>
            <Show when={azul()} fallback={<Market {...selection} />}>
              <Factories {...selection} />
            </Show>
            <p class="hint-text">{hints[id()]}</p>
          </Show>
        </div>
        <div class="panel" ref={panel}>
          <Show when={p.back && (over() || !mine())}>
            <button class="text-btn back" onClick={() => p.back?.()}>
              <Eye />
              Вернуться к своему полю
            </button>
          </Show>
          <Board game={p.game} gray={p.gray} selection={selection} />
        </div>
      </section>
      <Show when={drag.cursor()}>
        {(point) => (
          <div
            aria-hidden="true"
            class="drag-tile"
            style={{ left: point().x + 'px', top: point().y + 'px' }}
          >
            {heldTile()}
          </div>
        )}
      </Show>
      <Show when={!over()}>
        <div class="action-bar" ref={bar} classList={{ ready: !!pick() && !p.back }}>
          <Show when={source() >= 0 && !p.back}>
            <span class="held" aria-hidden="true">
              {heldTile()}
              <Show when={amount() > 1}>
                <span>×{amount()}</span>
              </Show>
            </span>
          </Show>
          <div class="instruction" aria-live="polite">
            <small>
              {p.status}
              <Show when={mine() && !p.back && !wall() && !exchange()}>
                <span class="step"> · {step()} из 3</span>
              </Show>
            </small>
            <b>{instruction()}</b>
          </div>
          <Show when={mine()}>
            <Show
              when={!p.back}
              fallback={
                <button class="primary" onClick={() => p.back?.()}>
                  Моё поле
                </button>
              }
            >
              <Show when={selected()}>
                <button class="icon" title="Сбросить выбор" aria-label="Сбросить выбор" onClick={clear}>
                  <X />
                </button>
              </Show>
              <Show when={turns().length > 1}>
                <button class="rotate icon" title="Повернуть" aria-label="Повернуть" onClick={rotate}>
                  <RotateCw />
                </button>
              </Show>
              <Show
                when={pick()}
                fallback={
                  <button
                    class="tip outline"
                    onClick={hint}
                    aria-label="Подсказка"
                    title="Показать возможный ход"
                  >
                    <Lightbulb />
                    <span>Подсказка</span>
                  </button>
                }
              >
                <Show
                  when={!p.done}
                  fallback={
                    <button class="primary" onClick={() => p.done?.()}>
                      <Check />
                      Готово
                    </button>
                  }
                >
                  <button class="primary" disabled={p.busy || !!p.vote} onClick={confirm}>
                    <Check />
                    Подтвердить
                  </button>
                </Show>
              </Show>
            </Show>
          </Show>
        </div>
      </Show>
    </>
  );
}
