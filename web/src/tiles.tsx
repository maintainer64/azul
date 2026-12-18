import { createMemo, For, Show } from 'solid-js';
import { Dynamic } from 'solid-js/web';
import {
  Bird,
  Castle,
  Circle,
  Eclipse,
  Fish,
  Flame,
  Gem,
  House,
  Landmark,
  MoonStar,
  PawPrint,
  Rabbit,
  Star,
  Cat,
  Diamond,
  Flower,
  Flower2,
  Leaf,
  Moon,
  MountainSnow,
  Shell,
  Snowflake,
  Sparkle,
  Sprout,
  Sun,
  Trees,
  Waves,
  Wheat,
} from 'lucide-solid';
import { GameID, Move, Piece, Position, Wall } from './model';
import { floorPreview, penalties, shape } from './moves';

const icons = {
  azul: [Diamond, Flower, Sun, Sparkle, Snowflake, Leaf],
  china: [Diamond, Flower2, Leaf, Snowflake, Shell],
  north: [Diamond, Bird, Trees, Wheat, Sun],
  valley: [Diamond, Waves, Sprout, MountainSnow, Trees],
  garden: [Diamond, Flower2, Sun, Flower, Leaf],
  stones: [Diamond, Gem, Sun, Flower, Leaf, Flower2],
  coral: [Diamond, Waves, Shell, Sprout, Fish],
  moon: [Diamond, Eclipse, Moon, Circle, MoonStar],
  city: [Diamond, Castle, Landmark, House, Trees],
  lights: [Diamond, Star, Sun, Flame, Flower],
  wild: [Diamond, Waves, Sprout, MountainSnow, Trees],
};
const animals = [Diamond, Fish, PawPrint, Rabbit, Bird];
const names = ['', 'Лосось', 'Медведь', 'Заяц', 'Орёл'];
const layered = (id: GameID) => id === 'valley' || id === 'coral' || id === 'city';
const colors = ['', 'Синий', 'Жёлтый', 'Красный', 'Зелёный', 'Сиреневый', 'Первый игрок'];
const labels: Partial<Record<GameID, string[]>> = {
  china: ['', 'Цветок', 'Лист', 'Снежинка', 'Ракушка'],
  north: ['', 'Птица', 'Ель', 'Колос', 'Солнце'],
  valley: ['', 'Река', 'Луг', 'Горы', 'Лес'],
  wild: ['', 'Река', 'Луг', 'Горы', 'Лес'],
  stones: ['', 'Сапфир', 'Янтарь', 'Рубин', 'Нефрит', 'Цветок'],
  moon: ['', 'Новолуние', 'Рост', 'Полнолуние', 'Спад'],
  city: ['', 'Крепость', 'Храм', 'Дом', 'Сад'],
};

export function Tile(p: {
  game: GameID;
  color: number;
  value?: number;
  hint?: boolean;
  preview?: boolean;
}) {
  const symbol = () => (icons[p.game as keyof typeof icons] ?? icons.azul)[p.color];
  return (
    <span class={'tile c' + p.color} classList={{ hint: p.hint, ghost: p.preview }}>
      <Show when={p.color}>
        <Show
          when={(p.game === 'azul' && p.color === 6) || (p.game === 'glass' && !p.hint)}
          fallback={
            p.game === 'cats' && p.color === 5 ? (
              <Cat />
            ) : p.game === 'wild' && p.value ? (
              <Dynamic component={animals[p.value]} />
            ) : p.game === 'duel' && p.value ? (
              p.value === 1 ? (
                <Sun />
              ) : (
                <Moon />
              )
            ) : (
              <Dynamic component={symbol()} />
            )
          }
        >
          {p.game === 'glass' ? p.value : '1'}
        </Show>
        <Show when={(p.game === 'duel' || p.game === 'glass' || p.game === 'wild') && !p.hint}>
          <span class="swatch" aria-hidden="true">
            <Dynamic component={symbol()} />
          </span>
        </Show>
        <Show when={(layered(p.game) && (p.value ?? 0) > 1) || p.game === 'moon'}>
          <sup>{p.game === 'moon' ? p.color : p.value}</sup>
        </Show>
      </Show>
    </span>
  );
}
export type Selection = {
  game: GameID;
  position: Position;
  viewing: number;
  source: number;
  color: number;
  rotation: number;
  choose: (source: number, color?: number) => void;
  place: (m: Move) => void;
  choices: Move[];
  pick?: Move;
  last?: { seat: number; move: Move };
};
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

export function Factories(p: Selection) {
  const active = (i: number, c: number) => p.source === i && p.color === c;
  const group = (source: number, c: number, n: number) => (
    <button
      classList={{ selected: active(source, c) }}
      data-source={source}
      data-color={c}
      aria-pressed={active(source, c)}
      aria-label={(source === 9 ? 'Центр' : 'Фабрика ' + (source + 1)) + ' · ' + colors[c] + ' × ' + n}
      disabled={!p.position.legal?.length}
      onClick={() => p.choose(source, c)}
    >
      <Tile game="azul" color={c} />
      {source === 9 && n > 1 && <b>×{n}</b>}
    </button>
  );
  return (
    <div class="stock">
      <h3>Фабрики</h3>
      <div class="factories">
        <For each={p.position.azul!.factories}>
          {(supply, index) => (
            <div class="factory">
              <For
                each={supply.flatMap((n, c) => Array(n).fill(c + 1))}
                fallback={<span>{index() + 1}</span>}
              >
                {(c) => group(index(), c, supply[c - 1])}
              </For>
            </div>
          )}
        </For>
      </div>
      <h3>Центр</h3>
      <div class="middle">
        <Show when={p.position.azul!.marker}>
          <Tile game="azul" color={6} />
        </Show>
        <For each={range(5)}>
          {(i) => (
            <Show when={p.position.azul!.middle[i]} keyed>
              {(n) => group(9, i + 1, n)}
            </Show>
          )}
        </For>
        <Show when={!p.position.azul!.marker && !p.position.azul!.middle.some(Boolean)}>Пока пусто</Show>
      </div>
    </div>
  );
}

export function Mosaic(p: Selection & { gray: boolean }) {
  const b = (): Wall => p.position.azul!.boards[p.viewing];
  const isWall = () => p.position.phase === 'wall';
  const rowMove = (r: number) => (!isWall() ? p.choices.find((m) => m.cell === r) : undefined);
  const wallMove = (r: number, c: number) =>
    isWall() ? p.choices.find((m) => m.cell === r * 5 + c) : undefined;
  const preview = (r: number) => p.pick && p.pick === rowMove(r);
  const floor = createMemo(() =>
    p.viewing === p.position.current ? floorPreview(p.position, p.pick).tiles : b().floor,
  );
  const amount = () => {
    const az = p.position.azul!;
    return (p.source === 9 ? az.middle : az.factories[p.source])?.[p.color - 1] ?? 0;
  };
  return (
    <div class="mosaic board-zone">
      <div class="between">
        <h3>Линии узора</h3>
        <h3>{p.gray ? 'Серая стена' : 'Стена'}</h3>
      </div>
      <For each={range(5)}>
        {(r) => (
          <div class="mosaic-row">
            <button
              class="line"
              data-cell={r}
              disabled={!rowMove(r)}
              aria-label={'Ряд ' + (r + 1)}
              aria-pressed={!!preview(r)}
              classList={{ chosen: !!preview(r) }}
              onClick={() => p.place(rowMove(r)!)}
            >
              <For each={range(r + 1)}>
                {(c) => {
                  const filled = () => r - c < b().count[r];
                  const ghost = () => !!preview(r) && !filled() && r - c < b().count[r] + amount();
                  return (
                    <Tile
                      game="azul"
                      color={filled() ? b().pattern[r] : ghost() ? p.color : 0}
                      preview={ghost()}
                    />
                  );
                }}
              </For>
            </button>
            <span class="divider">›</span>
            <div class="wall">
              <For each={range(5)}>
                {(c) => (
                  <button
                    aria-label={`Стена ${r + 1}, ${c + 1}`}
                    data-cell={r * 5 + c}
                    disabled={!wallMove(r, c)}
                    aria-pressed={!!p.pick && p.pick === wallMove(r, c)}
                    onClick={() => p.place(wallMove(r, c)!)}
                  >
                    <Show
                      when={p.pick && p.pick === wallMove(r, c)}
                      fallback={
                        <Tile
                          game="azul"
                          color={b().wall[r][c] || (p.gray ? 0 : ((c - r + 5) % 5) + 1)}
                          hint={!b().wall[r][c]}
                        />
                      }
                    >
                      <Tile game="azul" color={b().pattern[r]} preview />
                    </Show>
                  </button>
                )}
              </For>
            </div>
          </div>
        )}
      </For>
      <div class="penalty">
        <span>Пол</span>
        <button
          classList={{ chosen: !!preview(5) }}
          aria-label="На пол"
          data-cell={5}
          aria-pressed={!!preview(5)}
          disabled={!rowMove(5)}
          onClick={() => p.place(rowMove(5)!)}
        >
          <For each={b().floor}>
            {(tile, i) => (
              <span classList={{ falling: !tile && !!floor()[i()] }}>
                <Tile game="azul" color={floor()[i()]} preview={!tile && !!floor()[i()]} />
                <small>−{penalties[i()]}</small>
              </span>
            )}
          </For>
        </button>
      </div>
    </div>
  );
}

export function PlayingPiece(p: { game: GameID; piece: Piece; current: number; move?: Move }) {
  if (p.game === 'quilt')
    return (
      <div class="shape">
        <For each={p.move ? shape(p.move, 6) : []}>
          {([x, y], index) => (
            <span class={'tile c' + p.piece.color} style={{ 'grid-column': x, 'grid-row': y }}>
              {index() === 0 && '•'}
            </span>
          )}
        </For>
      </div>
    );
  if (p.game === 'city')
    return (
      <div class="district" classList={{ upright: p.move?.rotation === 1 }}>
        <For each={range(p.piece.value)}>{() => <Tile game={p.game} color={p.piece.color} />}</For>
      </div>
    );
  return (
    <Tile
      game={p.game}
      color={p.piece.color}
      value={p.game === 'duel' ? p.current + 1 : p.piece.value}
    />
  );
}

export function Market(p: Selection) {
  const legal = () => p.position.legal ?? [];
  const moves = (s: number) => legal().filter((m) => m.source === s);
  const sample = (s: number) =>
    moves(s).find((m) => (m.rotation ?? 0) === (s === p.source ? p.rotation : 0)) ??
    moves(s)[0] ?? { source: s, cell: 0, cells: p.position.patterns?.[s] };
  const label = (piece: Piece) =>
    p.game === 'wild'
      ? names[piece.value]
      : (labels[p.game] ?? colors)[piece.color] + (p.game === 'glass' ? ' · ' + piece.value : '');
  return (
    <div class="stock">
      <h3>{p.game === 'glass' ? 'Кубики' : p.game === 'quilt' ? 'Лоскуты' : 'Общий запас'}</h3>
      <div class="market">
        <For each={p.position.table!.market}>
          {(piece, i) => (
            <button
              classList={{ selected: p.source === i() }}
              data-source={i()}
              disabled={!moves(i()).length}
              aria-pressed={p.source === i()}
              aria-label={
                'Взять ' +
                (i() + 1) +
                ' · ' +
                label(piece) +
                (p.game === 'wild'
                  ? ' · ' + labels.wild![piece.color]
                  : p.game === 'city'
                    ? ' × ' + piece.value
                    : '')
              }
              onClick={() => p.choose(i())}
            >
              <PlayingPiece
                game={p.game}
                piece={piece}
                current={p.position.current}
                move={sample(i())}
              />
              <Show when={p.game !== 'quilt'}>
                <span>{label(piece)}</span>
                <Show when={p.game === 'wild'}>
                  <small>{labels.wild![piece.color]}</small>
                </Show>
              </Show>
            </button>
          )}
        </For>
      </div>
    </div>
  );
}

export function Grid(p: Selection & { size: number }) {
  const board = () => p.position.table!.boards[p.game === 'duel' ? 0 : p.viewing];
  const option = (cell: number) => p.choices.find((m) => m.cell === cell);
  const preview = (cell: number) => p.pick?.cells?.includes(cell);
  const best = createMemo(() => Math.max(0, ...p.choices.map((m) => m.points ?? 0)));
  const moonEnd = createMemo(() =>
    p.game === 'moon' ? Math.max(...board().map((item) => item.value)) : 0,
  );
  function hint(c: number) {
    const x = c % p.size,
      y = Math.floor(c / p.size);
    if (p.game === 'garden') return Math.floor(y / 2) * 2 + Math.floor(x / 2) + 1;
    if (p.game === 'glass') return ((x + y) % 4) + 1;
    return 0;
  }
  return (
    <div class="board-zone">
      <div class="play-grid" style={{ '--n': p.size }}>
        <For each={range(p.size * p.size)}>
          {(c) => {
            const piece = () => board()[c];
            const value = () =>
              preview(c)
                ? p.game === 'duel'
                  ? p.position.current + 1
                  : layered(p.game)
                    ? piece().value + 1
                    : p.position.table!.market[p.source]?.value
                : piece().value;
            const description = () => {
              const color = piece().color || hint(c);
              if (!color) return 'пусто';
              const what = p.game === 'cats' && color === 5 ? 'Кот' : (labels[p.game] ?? colors)[color];
              if (!piece().color) return 'образец ' + what;
              if (p.game === 'glass') return what + ' ' + piece().value;
              if (p.game === 'duel') return what + ' · ' + (piece().value === 1 ? 'Солнце' : 'Луна');
              if (layered(p.game)) return what + ' · ярус ' + piece().value;
              if (p.game === 'wild') return names[piece().value] + ' · ' + what;
              return what;
            };
            const last = () =>
              (moonEnd() > 0 && piece().value === moonEnd()) ||
              (p.last &&
                (p.game === 'duel' || p.last.seat === p.viewing) &&
                p.last.move.cells?.includes(c));
            return (
              <button
                data-cell={c}
                classList={{
                  chosen: !!preview(c),
                  recent: !!last(),
                  axis: p.game === 'china' && (c % 5 === 2 || Math.floor(c / 5) === 2),
                }}
                disabled={!option(c)}
                aria-pressed={!!preview(c)}
                onClick={() => p.place(option(c)!)}
                aria-label={`Клетка ${Math.floor(c / p.size) + 1}, ${(c % p.size) + 1} · ${description()}${option(c) ? ' · +' + (option(c)?.points ?? 0) : ''}`}
              >
                <Tile
                  game={p.game}
                  color={preview(c) ? p.pick!.color! : piece().color || hint(c)}
                  value={value()}
                  hint={!piece().color && !preview(c)}
                  preview={preview(c)}
                />
                <Show
                  when={
                    !p.pick &&
                    option(c) &&
                    best() > 1 &&
                    option(c)?.points === best() &&
                    p.choices.some((m) => (m.points ?? 0) < best())
                  }
                >
                  <span class="bonus" aria-hidden="true">
                    +{best()}
                  </span>
                </Show>
              </button>
            );
          }}
        </For>
      </div>
    </div>
  );
}
