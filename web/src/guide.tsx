import { For, Show, createSignal } from 'solid-js';
import { l, play } from './experience';
import { t } from './i18n';
import { colors } from './model';
import { Tile } from './table';

const chapters = [
  ['Ход', 'Turn'],
  ['Куда класть', 'Pattern lines'],
  ['Конец раунда', 'Round end'],
  ['Очки и штрафы', 'Scoring'],
  ['Победа', 'Winning'],
] as const;

function Tiles(props: { values: number[] }) {
  return <div class="guide-tiles"><For each={props.values}>{color => <Tile color={color} />}</For></div>;
}

function DraftExample() {
  const [pick, setPick] = createSignal(0);
  const [placed, setPlaced] = createSignal(false);
  const dish = [1, 1, 2, 3];
  const taken = () => dish.filter(color => color === pick());
  return <section class="guide-demo" aria-label={l('Пример хода','Example turn')}>
    <h4>{l('Попробуйте выбрать цвет на фабрике', 'Try picking a color from the factory')}</h4>
    <div class="guide-demo-flow">
      <div>
        <b>{l('Фабрика','Factory')}</b>
        <div class="guide-tiles"><For each={dish}>{(color, index) =>
          <button type="button" class="guide-draft-tile" aria-label={t(colors[color - 1]) + ' · ' + (index() + 1)}
            aria-pressed={pick() === color && !placed()} disabled={placed()}
            onClick={() => { setPick(color); play('pick'); }}>
            <Tile color={placed() ? 0 : color} />
          </button>}
        </For></div>
      </div>
      <div><b>{l('Общий центр','Center')}</b><Tiles values={placed() ? dish.filter(color => color !== pick()) : []} /></div>
      <div><b>{l('Ряд на 2 места','Two-space line')}</b><Tiles values={placed() ? [...Array<number>(2 - taken().length).fill(0), ...taken()] : [0,0]} /></div>
    </div>
    <p class="form-note" aria-live="polite">
      {placed() ? l(`В ряду — ${taken().length}, в центре — ${dish.length - taken().length}. Ход переходит дальше.`, `${taken().length} in the line, ${dish.length - taken().length} in the center. The next player takes a turn.`)
        : pick() ? l(`Выбрано плиток: ${taken().length}. В центр уйдут остальные: ${dish.length - taken().length}.`, `Selected tiles: ${taken().length}. The other ${dish.length - taken().length} go to the center.`)
        : l('Нажмите на любую плитку. Игра выберет весь её цвет.', 'Click any tile to select every tile of that color.')}
    </p>
    <button class="button" type="button" disabled={!pick()} onClick={() => {
      if (placed()) { setPlaced(false); setPick(0); }
      else { setPlaced(true); play('place'); }
    }}>{placed() ? l('Повторить пример','Reset example') : l('Положить в ряд','Place in the line')}</button>
  </section>;
}

function PatternExample() {
  return <div class="guide-demo guide-pattern">
    <h4>{l('У вас 3 синие плитки. Куда их положить?', 'You have 3 blue tiles. Where can they go?')}</h4>
    <div class="guide-pattern-row"><Tiles values={[1,1]} /><p>{l('В пустой ряд на 2 места войдут две. Третья уйдёт в штрафной ряд.', 'An empty two-space line takes two tiles. The third goes to the floor.')}</p></div>
    <div class="guide-pattern-row"><Tiles values={[0,0,0,1,1]} /><p>{l('В этот ряд на 5 мест войдут все три: две синие здесь уже лежат.', 'All three fit in this five-space line: it already holds two blue tiles.')}</p></div>
    <div class="guide-pattern-row"><Tiles values={[0,0,3]} /><p>{l('В ряд с красной плиткой добавлять синие нельзя.', 'You cannot add blue tiles to a line that already holds red.')}</p></div>
  </div>;
}

function ScoringExample() {
  const cases = [
    { label: () => l('Одна плитка','Single tile'), tiles: [0,0,0,0,1,0,0,0,0], score: () => l('1 очко за плитку без соседей.', '1 point for a tile without neighbors.') },
    { label: () => l('Горизонталь','Horizontal'), tiles: [0,0,0,2,1,3,0,0,0], score: () => l('3 очка за непрерывную цепочку из трёх плиток.', '3 points for one continuous line of three tiles.') },
    { label: () => l('Пересечение','Cross'), tiles: [0,5,0,2,1,3,0,4,0], score: () => l('3 по горизонтали + 3 по вертикали = 6 очков.', '3 horizontal + 3 vertical = 6 points.') },
  ];
  const [current, setCurrent] = createSignal(2);
  return <div class="guide-demo">
    <div class="guide-example-switch"><For each={cases}>{(item, i) =>
      <button type="button" class="button" aria-pressed={current() === i()} onClick={() => setCurrent(i())}>{item.label()}</button>
    }</For></div>
    <div class="guide-score">
      <div class="guide-wall"><For each={cases[current()].tiles}>{(color, i) =>
        <span classList={{ fresh: i() === 4 }}><Tile color={color} /></span>
      }</For></div>
      <p aria-live="polite">{cases[current()].score()}</p>
    </div>
  </div>;
}

export function Guide(props: { start?: () => void }) {
  const [step, setStep] = createSignal(0);
  return <div class="guide">
    <div class="guide-chapters" role="group" aria-label={l('Темы правил','Rule topics')}>
      <For each={chapters}>{(chapter, i) =>
        <button type="button" class="button" aria-pressed={step() === i()} onClick={() => setStep(i())}>{l(chapter[0], chapter[1])}</button>
      }</For>
    </div>
    <Show when={step() === 0}>
      <h3>{l('Как сделать ход','How to take a turn')}</h3>
      <p>{l('В начале раунда на каждой фабрике обычно лежат 4 плитки. На двоих фабрик 5, на троих 7, на четверых 9. Игроки ходят по очереди.', 'At the start of a round a factory usually has 4 tiles. There are 5 factories for two players, 7 for three, and 9 for four. Players take turns.')}</p>
      <ol class="guide-steps">
        <li>{l('Выберите одну фабрику или общий центр и возьмите оттуда все плитки одного цвета. С фабрики остальные плитки уходят в центр. При выборе из центра другие цвета остаются на месте.', 'Choose one factory or the center and take every tile of one color. Leftovers from a factory move to the center. If you pick from the center, other colors stay there.')}</li>
        <li>{l('Перетащите плитки в один подсвеченный ряд или на пол. Можно также нажать на плитку и ряд, затем выбрать «Подтвердить ход».', 'Drag tiles to one highlighted line or to the floor. You can also click a tile, choose a line, then select Confirm move.')}</li>
        <li>{l('Кто первым берёт плитки из центра, кладёт жетон «1» на пол и начинает следующий раунд. Жетон занимает место и даёт штраф.', 'The first player to take from the center puts the “1” marker on their floor and starts the next round. It occupies a floor space and incurs a penalty.')}</li>
      </ol>
      <DraftExample />
    </Show>
    <Show when={step() === 1}>
      <h3>{l('Как заполнить ряды','Filling pattern lines')}</h3>
      <p>{l('На планшете пять рядов подготовки вместимостью от 1 до 5 плиток. В каждом ряду может лежать только один цвет. Весь выбор за ход идёт в один ряд, а лишние плитки — на пол.', 'Your board has five pattern lines holding one to five tiles. A line holds only one color. Send the entire pick to one line, with any overflow going to the floor.')}</p>
      <p>{l('Посмотрите на строку стены напротив: если там уже есть плитка выбранного цвета, этот ряд подготовки для неё закрыт. При желании можно отправить весь выбор на пол.', 'Check the matching wall row: if it already contains the chosen color, that pattern line is unavailable. You may send the whole pick to the floor instead.')}</p>
      <PatternExample />
    </Show>
    <Show when={step() === 2}>
      <h3>{l('Что происходит в конце раунда','What happens at round end')}</h3>
      <p>{l('Раунд заканчивается, когда плиток нет ни на фабриках, ни в центре. Полные ряды обрабатываются сверху вниз: одна плитка из каждого переходит на стену, остальные уходят в сброс. Неполные ряды остаются до следующего раунда.', 'The round ends when the factories and center are empty. Resolve full lines from top to bottom: one tile from each moves to the wall, and the rest are discarded. Unfinished lines carry over to the next round.')}</p>
      <div class="guide-demo guide-demo-flow">
        <div><b>{l('Полный ряд','Full line')}</b><Tiles values={[2,2,2]} /></div>
        <div><b>{l('На стену','To the wall')}</b><Tiles values={[2]} /></div>
        <div><b>{l('В сброс','Discarded')}</b><Tiles values={[2,2]} /></div>
      </div>
      <p>{l('На цветной стене плитка занимает клетку своего цвета автоматически. На серой выберите свободную клетку в той же строке. Цвет не может повторяться в строке или столбце. Если подходящей клетки нет, весь ряд отправляется на пол.', 'On a colored wall, the tile goes to the matching cell automatically. On a gray wall, pick an empty cell in the same row. A color cannot repeat in a row or column. If there is no legal cell, the whole line goes to the floor.')}</p>
    </Show>
    <Show when={step() === 3}>
      <h3>{l('За что дают очки','How points are scored')}</h3>
      <p>{l('Считаются только непрерывные цепочки через новую плитку. Диагонали и плитки за пустой клеткой не учитываются. При пересечении новая плитка входит в обе цепочки.', 'Count only continuous lines through the newly placed tile. Diagonals and tiles beyond a gap do not count. A tile at a cross counts in both lines.')}</p>
      <ScoringExample />
      <p>{l('Пол заполняется слева направо. Штрафы в конце раунда:', 'Fill the floor from left to right. The end-of-round penalties are:')}</p>
      <div class="guide-floor"><For each={[-1,-1,-2,-2,-2,-3,-3]}>{point => <b>{point}</b>}</For></div>
      <p>{l('Первые три занятые клетки стоят 4 очка. Счёт не опускается ниже нуля.', 'The first three occupied spaces cost 4 points. Your score cannot go below zero.')}</p>
    </Show>
    <Show when={step() === 4}>
      <h3>{l('Как заканчивается партия','How the game ends')}</h3>
      <p>{l('Если кто-то заполнил горизонтальный ряд из пяти плиток на стене, сначала закончите текущий раунд, затем начислите бонусы всем игрокам.', 'If anyone fills a horizontal row of five tiles on their wall, finish that round and award final bonuses to everyone.')}</p>
      <dl class="guide-bonuses">
        <div><dt>+2</dt><dd>{l('За каждый полный ряд','Per complete row')}</dd></div>
        <div><dt>+7</dt><dd>{l('За каждый полный столбец','Per complete column')}</dd></div>
        <div><dt>+10</dt><dd>{l('За все пять плиток одного цвета на стене','For all five wall tiles of one color')}</dd></div>
      </dl>
      <p>{l('Побеждает игрок с наибольшим счётом. При равенстве выигрывает тот, у кого больше полных горизонтальных рядов. Если и их поровну, победа общая.', 'The highest score wins. A tie goes to whoever has more complete horizontal rows. If that is still equal, the tied players share the win.')}</p>
    </Show>
    <Show when={props.start}><button type="button" class="button primary" onClick={props.start}>{l('Начать обучение','Start tutorial')}</button></Show>
  </div>;
}
