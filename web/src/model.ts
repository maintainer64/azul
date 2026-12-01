export type Level = 'human' | 'easy' | 'normal' | 'hard' | 'expert';
export type Rules = 'classic' | 'gray';
export type Mode = "solo" | "local" | "tutorial";
export type Settings = { mode?: Mode; rules: Rules; timer: 'off' | 'soft' | 'hard'; seconds: number; seats: Level[] };
export type Action = { kind: 'draft' | 'wall'; source: number; color: number; row: number; col: number };
export type Board = { wall: number[][]; pattern: number[]; count: number[]; floor: number[]; score: number };
export type Game = {
  rules: Rules; phase: 'draft' | 'wall' | 'finished'; boards: Board[]; factories: number[][];
  middle: number[]; current: number; round: number; marker: boolean; winners: number[] | null; legal: Action[] | null;
};
export type Effect = { kind: 'wall' | 'penalty' | 'round' | 'bonus'; seat: number; row: number; col: number; tile: number; points: number };
export type Visual = { revision: number; seat: number; action: Action; taken: number; leftovers: number[]; effects: Effect[] | null };
export type Breakdown = { rows: number; columns: number; colors: number; penalties: number };
export type Room = {
  id: string; name: string; private: boolean; invite?: string; watch?: string; revision: number; settings: Settings;
  players: { name: string; level: Level }[]; seat: number; game: Game | null; gameId: string; undoAvailable: boolean;
  undoVote: { until: string; yes: boolean[] } | null; rematch: boolean[]; deadline: string; serverTime: string;
  history: { id: string; winners: number[]; scores: number[]; breakdown?: Breakdown[] }[] | null;
  visuals?: Visual[];
};
export type Listing = {
  id: string; name: string; rules: Rules; players: number; free: number; status: 'waiting' | 'playing' | 'finished'; mine: boolean;
};
export const CENTER = 9;
export const FLOOR = 5;
export const colors = ['lapis', 'marigold', 'terracotta', 'obsidian', 'jade'] as const;
export const defaults: Settings = { rules: 'classic', timer: 'soft', seconds: 60, seats: ['human', 'normal'] };

export async function api<T>(path: string, payload?: object): Promise<T> {
  const response = await fetch('/api' + path, payload === undefined ? undefined : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? 'invalid_command');
  return data;
}

export function commandID(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
}

export function preview(game: Game, action: Action) {
  if (action.kind === 'wall') return { fits: 1, overflow: 0, marker: false };
  const board = game.boards[game.current];
  const tiles = action.source === CENTER ? game.middle : game.factories[action.source];
  const taken = tiles[action.color - 1];
  const fits = action.row === FLOOR ? 0 : Math.min(taken, action.row + 1 - board.count[action.row]);
  return { fits, overflow: taken - fits, marker: action.source === CENTER && game.marker };
}
