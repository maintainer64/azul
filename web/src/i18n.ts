import { createSignal } from 'solid-js';
import type { Room } from './model';

const messages = {
  lobby: ['Лобби', 'Lobby'],
  ceramic: ['Керамический стол', 'The ceramic table'],
  create: ['Создать комнату', 'Create room'],
  rooms: ['Комнаты', 'Rooms'],
  noRooms: ['Открытых комнат пока нет.', 'No visible rooms yet.'],
  refresh: ['Обновить', 'Refresh'],
  roomName: ['Название комнаты', 'Room name'],
  nickname: ['Ник', 'Nickname'],
  private: ['По приглашению', 'Invite only'],
  rules: ['Стена', 'Wall'],
  classic: ['Классическая', 'Classic'],
  gray: ['Серая стена', 'Gray wall'],
  seats: ['Места', 'Seats'],
  participants: ['Игроки и боты', 'Players and bots'],
  seat: ['Место', 'Seat'],
  bot: ['Бот', 'Bot'],
  human: ['Игрок', 'Human'],
  easy: ['Лёгкий бот', 'Easy bot'],
  normal: ['Средний бот', 'Normal bot'],
  expert: ['Эксперт', 'Expert'],
  hard: ['Сильный бот', 'Hard bot'],
  timer: ['Таймер хода', 'Turn timer'],
  off: ['Выключен', 'Off'],
  soft: ['Мягкий', 'Soft'],
  strict: ['Жёсткий', 'Hard'],
  seconds: ['Секунды', 'Seconds'],
  save: ['Сохранить настройки', 'Save settings'],
  join: ['Войти в комнату', 'Join room'],
  open: ['Открыть комнату', 'Open room'],
  watch: ['Смотреть', 'Spectate'],
  invite: ['Ссылка для входа', 'Invite link'],
  watchLink: ['Ссылка для зрителей', 'Spectator link'],
  copied: ['Ссылка скопирована', 'Link copied'],
  waiting: ['Ожидание', 'Waiting'],
  playing: ['Идёт партия', 'In play'],
  finished: ['Завершена', 'Finished'],
  start: ['Начать партию', 'Start match'],
  empty: ['Свободное место', 'Free seat'],
  table: ['Стол с фабриками', 'Factory table'],
  center: ['Центр', 'Center'],
  factory: ['Фабрика', 'Factory'],
  round: ['Раунд', 'Round'],
  boards: ['Планшеты соперников', 'Other boards'],
  yourBoard: ['Ваш планшет', 'Your board'],
  patterns: ['Ряды подготовки', 'Pattern lines'],
  floor: ['Штрафной ряд', 'Floor line'],
  points: ['оч.', 'pts'],
  turn: ['Ваш ход', 'Your turn'],
  onTurn: ['Ходит', 'On turn'],
  pick: ['Перетащите плитки на свой планшет или выберите группу.', 'Drag tiles to your board or select a group.'],
  destination: ['Выберите подсвеченный ряд или пол.', 'Choose a highlighted row or the floor.'],
  wallPick: ['Выберите подсвеченную клетку на стене.', 'Choose a highlighted cell on your wall.'],
  place: ['Плиток в ряд', 'Tiles placed'],
  penalty: ['Плиток на пол', 'Tiles to floor'],
  marker: ['Жетон первого игрока', 'First-player marker'],
  confirm: ['Подтвердить ход', 'Confirm move'],
  clear: ['Сбросить выбор', 'Clear selection'],
  close: ['Вернуться к столу', 'Back to table'],
  over: ['Просрочка', 'Overtime'],
  undo: ['Предложить откат', 'Request undo'],
  undoVote: ['Голосование за откат', 'Undo vote'],
  accept: ['Принять', 'Accept'],
  decline: ['Отклонить', 'Decline'],
  rematch: ['Реванш', 'Rematch'],
  withdraw: ['Отозвать голос', 'Withdraw vote'],
  winner: ['Победитель', 'Winner'],
  history: ['Результаты партий', 'Match results'],
  connect: ['Подключение…', 'Connecting…'],
  reconnect: ['Переподключение…', 'Reconnecting…'],
  invalid_command: ['Это действие сейчас недоступно.', 'This action is unavailable.'],
  storage_unavailable: ['Сохранение не удалось. Повторите попытку.', 'Could not save. Try again.'],
  stale_revision: ['Комната обновилась. Повторите действие.', 'The room changed. Please try again.'],
  turn_expired: ['Время хода истекло.', 'The turn timer expired.'],
  forbidden: ['Для входа нужна ссылка-приглашение.', 'An invitation is required.'],
  not_found: ['Комната недоступна.', 'Room unavailable.'],
  lapis: ['Лазурь', 'Lapis'],
  marigold: ['Охра', 'Marigold'],
  terracotta: ['Терракота', 'Terracotta'],
  obsidian: ['Обсидиан', 'Obsidian'],
  jade: ['Нефрит', 'Jade'],
} as const;

export type Key = keyof typeof messages;
export const languages = ['ru', 'en'] as const;
export type Language = typeof languages[number];

// The old key was written even when the user never picked a language.
const preferenceKey = 'azul-language-preference';
const [language, updateLanguage] = createSignal<Language>(localStorage.getItem(preferenceKey) === 'en' ? 'en' : 'ru');
export { language };

export function setLanguage(value: Language) {
  localStorage.setItem(preferenceKey, value);
  updateLanguage(value);
}

export function t(key: Key) {
  const [russian, english] = messages[key];
  return (language() === 'ru' ? russian : english) || english;
}

export function playerName(player: Room['players'][number] | undefined, seat: number, local = false) {
  if (!player) return '';
  if (local && seat > 0) return t('human') + ' ' + (seat + 1);
  return player.level === 'human' ? player.name : t('bot') + ' ' + (seat + 1);
}
