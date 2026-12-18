import type { Game, GameID } from './model';

export const additions: GameID[] = ['stones', 'coral', 'moon', 'city', 'lights', 'wild'];

export const hints: Record<GameID, string> = {
  azul: 'Забирайте плитки одного цвета. Заполните ряд, чтобы перенести плитку на стену.',
  duel: 'Собирайте по три своих знака в линию. Пары одного цвета дают очки обоим владельцам.',
  garden: 'Соберите четыре разных цвета на одной клумбе или подберите цвет по образцу.',
  china: 'Создавайте зеркальные пары. Слева и справа они стоят 5 очков, сверху и снизу 2.',
  north: 'Чередуйте цвета в полосах и повторяйте знаки по вертикали.',
  quilt: 'Зашивайте линии и квадраты. Точка на лоскуте отмечает клетку для размещения.',
  cats: 'Соберите у кота три лоскута одного цвета и получите 8 очков.',
  valley: 'Ставьте второй ярус на такой же ландшафт рядом с разными соседями.',
  glass: 'Разные числа и цвета по сторонам. Пара с суммой 7 даёт 3 очка.',
  stones: 'Растите от центра. Соберите четыре одинаковых камня на поворотах круга.',
  coral: 'Меняйте цвет коралла на каждом ярусе. Для роста нужна опора рядом.',
  moon: 'Продолжайте путь от последней Луны. Фазы 1 → 2 → 3 → 4 → 1 дают ещё 3 очка.',
  city: 'Стройте на одном уровне рядом с разными районами. Высота умножает очки.',
  lights: 'Соедините огни одного цвета по прямой. Перекрёсток даёт ещё 4 очка.',
  wild: 'Собирайте природные зоны. Лосось любит реки, заяц — соседей, медведь — уединение, орёл — разнообразие.',
};

const references: Record<GameID, string> = {
  azul: 'azul',
  duel: 'azul duel азул дуэль',
  garden: 'azul summer pavilion азул летний дворец',
  china: 'гжель',
  north: 'мезень',
  quilt: 'patchwork пэчворк печворк',
  cats: 'calico котики',
  valley: 'harmonies гармония',
  glass: 'sagrada саграда',
  stones: 'mandala stones камни мандалы',
  coral: 'reef риф',
  moon: 'nova luna новолуние',
  city: 'akropolis акрополис',
  lights: 'lanterns фонарики',
  wild: 'cascadia каскадия',
};

const normalize = (text: string) => text.toLocaleLowerCase('ru').replaceAll('ё', 'е').trim();

export function matches(game: Game, query: string, room = '') {
  return normalize([room, game.name, references[game.id]].join(' ')).includes(normalize(query));
}
