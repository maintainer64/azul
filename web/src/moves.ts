import type { Move, Position } from './model';

export function available(legal: Move[], source: number, color: number, rotation: number) {
  return legal.filter(
    (m) => m.source === source && (!color || m.color === color) && (m.rotation ?? 0) === rotation,
  );
}

export function groupSize(game: Position, source: number, color: number) {
  const supply = source === 9 ? game.azul?.middle : game.azul?.factories[source];
  return supply?.[color - 1] ?? 0;
}
export function overflow(game: Position, m: Move) {
  const row = m.cell;
  const free = row === 5 ? 0 : row + 1 - game.azul!.boards[game.current].count[row];
  return Math.max(0, groupSize(game, m.source, m.color!) - free);
}

export function shape(m: Move, size: number) {
  const cells = m.cells ?? [];
  const left = Math.min(...cells.map((c) => c % size));
  const top = Math.min(...cells.map((c) => Math.floor(c / size)));
  return cells.map((c) => [(c % size) - left + 1, Math.floor(c / size) - top + 1]);
}

export const penalties = [1, 1, 2, 2, 2, 3, 3];

// The first-player marker occupies the next free slot before the surplus tiles.
export function floorPreview(game: Position, move?: Move) {
  const floor = game.azul!.boards[game.current].floor;
  const tiles = [...floor];
  let cost = 0;
  if (game.phase === 'draft' && move) {
    const drop = (color: number) => {
      const i = tiles.indexOf(0);
      if (i >= 0) {
        tiles[i] = color;
        cost += penalties[i];
      }
    };
    if (move.source === 9 && game.azul!.marker) drop(6);
    const amount = overflow(game, move);
    for (let i = 0; i < amount; i++) drop(move.color!);
  }
  return { tiles, cost };
}

// Rank only moves supplied by the server. A suggestion never sends a command.
export function suggest(game: Position, moves: Move[]) {
  function rank(m: Move) {
    if (game.phase !== 'draft') return m.points ?? 0;
    const amount = groupSize(game, m.source, m.color!);
    const placed = amount - overflow(game, m);
    const fills = m.cell < 5 && placed + game.azul!.boards[game.current].count[m.cell] === m.cell + 1;
    return placed * 2 + (fills ? 1 : 0) - floorPreview(game, m).cost * 2;
  }
  let best: Move | undefined;
  let score = -Infinity;
  for (const m of moves) {
    const points = rank(m);
    if (points > score) {
      best = m;
      score = points;
    }
  }
  return best;
}
