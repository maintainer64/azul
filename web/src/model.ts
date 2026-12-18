import { createSignal } from 'solid-js';

export const levels = {
  human: 'Человек',
  easy: 'Лёгкий',
  normal: 'Средний',
  hard: 'Сложный',
  expert: 'Эксперт',
};
export const modes = { solo: 'С ботами', online: 'По сети', local: 'На одном экране' };
export type Mode = keyof typeof modes;
export type Level = keyof typeof levels;
export type GameID =
  | 'azul'
  | 'duel'
  | 'garden'
  | 'china'
  | 'north'
  | 'quilt'
  | 'cats'
  | 'valley'
  | 'glass'
  | 'stones'
  | 'coral'
  | 'moon'
  | 'city'
  | 'lights'
  | 'wild';
export type Game = {
  id: GameID;
  name: string;
  max: number;
  minutes: number;
  size: number;
  rounds: number;
};
export type Settings = {
  game: GameID;
  mode: Mode;
  seats: Level[];
  rules: string;
  timer: string;
  seconds: number;
};
export type Player = { name: string; level: Level };
export type Move = {
  source: number;
  color?: number;
  cell: number;
  rotation?: number;
  cells?: number[];
  points?: number;
};
export type Piece = { color: number; value: number };
export type Wall = { wall: number[][]; pattern: number[]; count: number[]; floor: number[] };
export type Position = {
  current: number;
  phase: 'draft' | 'wall' | 'place' | 'finished';
  round: number;
  winners: number[] | null;
  scores: number[];
  legal: Move[] | null;
  azul?: { boards: Wall[]; factories: number[][]; middle: number[]; marker: boolean };
  patterns?: number[][];
  table?: { market: Piece[]; boards: Piece[][] };
};
export type Room = {
  id: string;
  name: string;
  private: boolean;
  settings: Settings;
  players: Player[];
  seat: number;
  revision: number;
  invite?: string;
  watch?: string;
  game: Position | null;
  deadline: string;
  serverTime: string;
  gameId: string;
  undoAvailable: boolean;
  undoVote: { yes: boolean[] } | null;
  rematch: boolean[];
  last: { seat: number; move: Move } | null;
};
export type Listing = {
  id: string;
  name: string;
  game: GameID;
  status: 'waiting' | 'playing' | 'finished';
  mine: boolean;
  private: boolean;
  seats: Level[];
  round?: number;
  yourTurn: boolean;
  players: number;
  free: number;
  mode: Mode;
  updated: string;
};
export type Entry = {
  id: string;
  at: string;
  name: string;
  game: GameID;
  mode: Mode;
  players: Player[];
  scores: number[];
  winners: number[];
  seat: number;
  room: string;
};
export type Send = (
  kind: string,
  options?: { move?: number; accept?: boolean; settings?: Settings },
) => void;

export const [games, setGames] = createSignal<Game[]>([]);
export function spec(id: GameID) {
  return games().find((g) => g.id === id)!;
}

const errors: Record<string, string> = {
  forbidden: 'Комната закрыта или ссылка устарела.',
  invalid_command: 'Проверьте настройки и доступные места.',
  stale_revision: 'Позиция уже изменилась. Выберите ход заново.',
  storage_unavailable: 'Не удалось сохранить ход.',
  turn_expired: 'Время хода истекло.',
  not_found: 'Комната не найдена.',
};
export function message(code: string) {
  return errors[code] ?? 'Нет связи с сервером. Попробуйте ещё раз.';
}
export async function api<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(
    '/api/' + url,
    body === undefined
      ? {}
      : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
  );
  const data = await res.json();
  if (!res.ok) throw new Error(message(data.error));
  return data;
}
export function preference<T>(key: string, fallback: T) {
  let initial = fallback;
  try {
    const value = localStorage.getItem('uzor.' + key);
    if (value !== null) initial = JSON.parse(value);
  } catch {}
  const [get, set] = createSignal<T>(initial);
  return [
    get,
    (value: T) => {
      set(() => value);
      try {
        localStorage.setItem('uzor.' + key, JSON.stringify(value));
      } catch {}
    },
  ] as const;
}
export const [nickname, rename] = preference('name', 'Игрок');
export const [portrait, setPortrait] = preference('portrait', 0);
export const [favorites, setFavorites] = preference<GameID[]>('favorites', []);
export const [sound, setSound] = preference('sound', false);
let audio: AudioContext | undefined;
export function chime() {
  if (!sound() || !window.AudioContext) return;
  audio ??= new AudioContext();
  const tone = audio.createOscillator(),
    gain = audio.createGain();
  tone.type = 'sine';
  tone.frequency.value = 520;
  gain.gain.value = 0.07;
  gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.24);
  tone.connect(gain).connect(audio.destination);
  tone.start();
  tone.stop(audio.currentTime + 0.25);
}
export const [route, setRoute] = createSignal(location.pathname + location.search);
export function go(to: string) {
  history.pushState(null, '', to);
  setRoute(to);
  window.scrollTo(0, 0);
}
window.addEventListener('popstate', () => setRoute(location.pathname + location.search));
