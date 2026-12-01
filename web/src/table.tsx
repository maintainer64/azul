import { For, Index, Show, createEffect, createSignal, onCleanup, untrack } from 'solid-js';
import { duration, l, play } from './experience';
import { playerName, t } from './i18n';
import { CENTER, FLOOR, colors, preview } from './model';
import type { Action, Board, Game, Room, Visual } from './model';

const penalties = [1, 1, 2, 2, 2, 3, 3];
const indices = [0, 1, 2, 3, 4];
type TileGroup = { source: number; color: number; quantity: number };
type Pickup = TileGroup | { row: number; color: number; quantity: number };
type Gesture = { id: number; pickup: Pickup; element: HTMLButtonElement; startX: number; startY: number; x: number; y: number; moved: boolean };
const colorName = (value: number) => value === 6 ? t('marker') : value ? t(colors[value - 1]) : '–';

export function Tile(props: { color: number; ghost?: boolean; small?: boolean }) {
  return <span aria-hidden="true" class="tile" classList={{ ghost: props.ghost, small: props.small, empty: props.color === 0 }}
    data-color={props.color}><i>{props.color === 6 ? '1' : ''}</i></span>;
}

type DragEvents = {
  onPointerMove: (event: PointerEvent) => void;
  onPointerUp: (event: PointerEvent) => void;
  onPointerCancel: () => void;
  onLostPointerCapture: () => void;
};

function PlayerBoard(props: {
  board: Board; classic: boolean; compact?: boolean; canRow?: (row: number) => boolean;
  canCell?: (row: number, col: number) => boolean; chooseRow?: (row: number) => void;
  chooseCell?: (row: number, col: number) => void; target?: Action;
  wallSource?: number; grabWall?: (event: PointerEvent & { currentTarget: HTMLButtonElement }, row: number) => void;
  dragEvents?: DragEvents; placement?: { fits: number; overflow: number; marker: boolean };
}) {
  return <div class="player-board" classList={{ compact: props.compact }}>
    <div class="board-names"><span>{t('patterns')}</span><span>{t('rules')}</span></div>
    <div class="board-matrix">
      <For each={indices}>{row => <>
        <Show when={props.canRow?.(row)} fallback={<Show when={props.wallSource === row} fallback={
          <div class="pattern-row" data-visual-row={row} aria-label={patternLabel(props.board, row)}><PatternTiles board={props.board} row={row} /></div>
        }>
          <button type="button" class="pattern-row grab-wall" data-visual-row={row} data-wall-source={row}
            aria-label={patternLabel(props.board, row)} onPointerDown={event => props.grabWall?.(event, row)} {...props.dragEvents}>
            <PatternTiles board={props.board} row={row} />
          </button>
        </Show>}>
          <button type="button" class="pattern-row actionable" classList={{ targeted: props.target?.row === row }}
            data-visual-row={row} data-drop-row={row} aria-label={patternLabel(props.board, row)} onClick={() => props.chooseRow?.(row)}>
            <PatternTiles board={props.board} row={row}
              incoming={props.target?.row === row ? props.target.color : 0}
              fits={props.target?.row === row ? props.placement?.fits : 0} />
          </button>
        </Show>
        <div class="wall-row" data-wall-row={row} aria-label={t('rules') + ' ' + (row + 1) + ' · ' + props.board.wall[row].map(colorName).join(', ')}>
          <For each={indices}>{col => {
            const shade = () => props.board.wall[row][col] || (props.classic ? (col - row + 5) % 5 + 1 : 0);
            return <Show when={props.canCell?.(row, col)} fallback={<Tile color={shade()} ghost={!props.board.wall[row][col]} small={props.compact} />}>
              <button type="button" class="wall-cell actionable" classList={{ targeted: props.target?.row === row && props.target?.col === col }}
                data-drop-row={row} data-drop-col={col} aria-label={t('rules') + ' ' + (row + 1) + ', ' + (col + 1)} onClick={() => props.chooseCell?.(row, col)}>
                <Tile color={props.board.pattern[row]} ghost />
              </button>
            </Show>;
          }}</For>
        </div>
      </>}</For>
    </div>
    <div class="floor-wrap" data-visual-row={FLOOR}>
      <span>{t('floor')}</span>
      <Show when={props.canRow?.(FLOOR)} fallback={<div class="floor-tiles" aria-label={t('floor') + ' · ' + props.board.floor.map(colorName).join(', ')}><FloorTiles board={props.board} /></div>}>
        <button type="button" class="floor-tiles actionable" classList={{ targeted: props.target?.row === FLOOR }}
          data-drop-row={FLOOR} aria-label={t('floor')} onClick={() => props.chooseRow?.(FLOOR)}>
          <FloorTiles board={props.board} incoming={props.target?.color} overflow={props.placement?.overflow} marker={props.placement?.marker} />
        </button>
      </Show>
    </div>
  </div>;
}

function patternLabel(board: Board, row: number) {
  return t('patterns') + ' ' + (row + 1) + ' · ' + board.count[row] + '/' + (row + 1)
    + (board.pattern[row] ? ' ' + colorName(board.pattern[row]) : '');
}

function PatternTiles(props: { board: Board; row: number; incoming?: number; fits?: number }) {
  const edge = () => props.row + 1 - props.board.count[props.row];
  return <For each={indices.slice(0, props.row + 1)}>{col => {
    const preview = () => col < edge() && col >= edge() - (props.fits ?? 0);
    return <Tile color={col >= edge() ? props.board.pattern[props.row] : preview() ? props.incoming ?? 0 : 0} ghost={preview()} />;
  }}</For>;
}

function FloorTiles(props: { board: Board; incoming?: number; overflow?: number; marker?: boolean }) {
  const placed = () => props.board.floor.filter(Boolean).length;
  const color = (slot: number) => {
    const next = slot - placed();
    if (next < 0) return props.board.floor[slot];
    if (props.marker && next === 0) return 6;
    return next < (props.overflow ?? 0) + Number(!!props.marker) ? props.incoming ?? 0 : 0;
  };
  return <For each={penalties}>{(penalty, i) =>
    <span><small>−{penalty}</small><Tile color={color(i())} ghost={i() >= placed() && color(i()) > 0} /></span>
  }</For>;
}

export function Table(props: {
  game: Game; players: Room['players']; seat: number; busy?: boolean; deadline?: string;
  now?: number; identity: string; visuals?: Visual[]; hotseat?: boolean; roundNote?: boolean; onMove: (action: Action) => void;
}) {
  const [source, setSource] = createSignal<TileGroup>();
  const [drag, setDrag] = createSignal<Pickup & { x: number; y: number }>();
  let gesture: Gesture | undefined;
  let scrollFrame = 0;
  let suppressClick = false;
  const [target, setTarget] = createSignal<Action>();
  let table: HTMLDivElement | undefined;
  let own: HTMLElement | undefined;
  const [remainingPoints, setRemainingPoints] = createSignal<Record<number,number>>({});
  const activeAnimations = new Set<Animation>();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  function cancelVisuals() {
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
    for (const animation of activeAnimations) animation.cancel();
    setRemainingPoints({});
  }
  onCleanup(cancelVisuals);
  let lastIdentity: string | undefined;
  let detail: HTMLDialogElement | undefined;
  const [inspected, setInspected] = createSignal(0);
  const mainSeat = () => props.seat >= 0 ? props.seat : props.game.current;
  const active = () => props.game.phase !== 'finished' && props.seat === props.game.current;
  const moves = () => active() ? props.game.legal ?? [] : [];
  const clear = () => {
    stopDragging();
    setSource(undefined);
    setTarget(undefined);
  };
  onCleanup(() => cancelAnimationFrame(scrollFrame));
  createEffect(() => {
    if (lastIdentity === props.identity) return;
    lastIdentity = props.identity;
    clear();
  });
  function submit(action: Action) {
    if (props.busy || !moves().some(move => move.kind === action.kind && move.source === action.source &&
      move.color === action.color && move.row === action.row && move.col === action.col)) return;
    props.onMove(action);
  }

  function schedule(delay: number, callback: () => void) {
    const timer = setTimeout(() => { timers.delete(timer); callback(); }, delay);
    timers.add(timer);
  }

  function animate(element: HTMLElement, frames: Keyframe[], time: number, discard = false) {
    if (!time) { if (discard) element.remove(); return; }
    const animation = element.animate(frames, { duration: time, easing: 'ease-in-out' });
    activeAnimations.add(animation);
    const done = () => { activeAnimations.delete(animation); if (discard) element.remove(); };
    animation.finished.then(done, done);
  }

  function flight(color: number, from: Element | null | undefined, to: Element | null | undefined, time: number, spread = 0) {
    if (!from || !to || !time) return;
    const start = from.getBoundingClientRect(), end = to.getBoundingClientRect();
    const tile = document.createElement('span');
    tile.className = 'tile flight';
    tile.dataset.color = String(color);
    tile.innerHTML = '<i></i>';
    tile.style.left = (start.x + start.width / 2 - 13 + spread) + 'px';
    tile.style.top = (start.y + start.height / 2 - 13) + 'px';
    tile.setAttribute('aria-hidden','true');
    document.body.append(tile);
    const dx = (end.x + end.width / 2) - (start.x + start.width / 2) - spread / 2;
    const dy = (end.y + end.height / 2) - (start.y + start.height / 2);
    animate(tile, [{ transform: 'translate(0,0) rotate(-8deg)' },
      { transform: 'translate(' + dx * .54 + 'px,' + (dy * .54 - 18) + 'px) rotate(4deg)' },
      { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(.9)', opacity: .12 }], time, true);
  }

  function seatElement(seat: number) { return table?.querySelector<HTMLElement>('[data-visual-seat="' + seat + '"]'); }
  function scoreLabel(points: number, destination: HTMLElement | null | undefined, time: number) {
    if (!destination || !time) return;
    const rect = destination.getBoundingClientRect();
    const tag = document.createElement('span');
    tag.className = 'floating-points';
    tag.textContent = points > 0 ? '+' + points : String(points);
    tag.style.left = (rect.x + rect.width / 2) + 'px';
    tag.style.top = (rect.y + rect.height / 2) + 'px';
    document.body.append(tag);
    animate(tag, [{ transform: 'translate(-50%,0)', opacity: .8 },
      { transform: 'translate(-50%,-25px)', opacity: 1, offset: .4 },
      { transform: 'translate(-50%,-41px)', opacity: 0 }], time, true);
  }

  createEffect(() => {
    const events = props.visuals ?? [];
    untrack(() => {
      if (!events.length) { cancelVisuals(); return; }
      const time = duration(300);
      let delay = 0;
      const staged = events.flatMap(event => event.effects ?? []).filter(effect => effect.points !== 0);
      if (time && staged.length) setRemainingPoints(old => {
        const next = { ...old };
        for (const effect of staged) next[effect.seat] = (next[effect.seat] ?? 0) + effect.points;
        return next;
      });
      for (const event of events) {
        const a = event.action;
        if (a.kind === 'draft') {
          schedule(delay, () => {
            play('slide');
            const source = table?.querySelector<HTMLElement>('[data-tray="' + a.source + '"]');
            const seat = seatElement(event.seat);
            const destination = seat?.querySelector<HTMLElement>('[data-visual-row="' + a.row + '"]') ?? seat;
            if (source) animate(source,[{filter:'brightness(1.35)'},{filter:'brightness(1)'}],time);
            schedule(time*.2, () => {
              for (let i=0;i<Math.min(event.taken,5);i++) flight(a.color,source,destination,time,i*8 - 8);
            });
            schedule(time*.42, () => {
              const center = table?.querySelector('[data-tray="' + CENTER + '"]');
              event.leftovers.forEach((count, color) => {
                for(let i=0;i<count;i++) flight(color+1,source,center,time,i*7 + color*4);
              });
            });
            schedule(time*.95,() => {
              if (destination) animate(destination,[{filter:'brightness(1.22)'},{filter:'brightness(1)'}],time);
              play('place');
            });
          });
        }
        let step = 0;
        for (const effect of event.effects ?? []) {
          schedule(delay+time*.75 + step, () => {
            if (effect.kind === 'round') { play('round'); return; }
            const seat = seatElement(effect.seat);
            const to = seat?.querySelector<HTMLElement>(effect.kind === 'wall' ? '[data-wall-row="' + effect.row + '"] > :nth-child(' + (effect.col + 1) + ')' : effect.kind === 'penalty' ? '[data-visual-row="5"]' : '.score') ?? seat;
            if (effect.kind === 'wall') {
              flight(effect.tile,seat?.querySelector('[data-visual-row="' + effect.row + '"]'),to,time*.75);
              play('score');
            }
            scoreLabel(effect.points,to,time*1.9);
            if (time) setRemainingPoints(old => ({...old,[effect.seat]:(old[effect.seat] ?? 0)-effect.points}));
          });
          step += time*.28;
        }
        delay += time*.58;
      }
    });
  });
  const shownScore = (seat: number) => props.game.boards[seat].score - (remainingPoints()[seat] ?? 0);

  const draft = (row: number) => moves().find(a => a.kind === 'draft' && a.source === source()?.source && a.color === source()?.color && a.row === row);
  const wall = (row: number, col: number) => moves().find(a => a.kind === 'wall' && a.row === row && a.col === col);
  const wallRow = () => moves().find(a => a.kind === 'wall')?.row;

  function begin(event: PointerEvent & { currentTarget: HTMLButtonElement }, pickup: Pickup) {
    if (!event.isPrimary || event.button !== 0 || props.busy) return;
    suppressClick = false;
    const { pointerId, clientX, clientY, currentTarget } = event;
    currentTarget.setPointerCapture(pointerId);
    gesture = { id: pointerId, pickup, element: currentTarget, startX: clientX, startY: clientY, x: clientX, y: clientY, moved: false };
  }

  function dropZone() {
    if (!gesture) return;
    const zone = document.elementFromPoint(gesture.x, gesture.y)?.closest<HTMLElement>('[data-drop-row]');
    if (!zone || !own?.contains(zone)) return;
    const row = Number(zone.dataset.dropRow);
    const col = zone.dataset.dropCol;
    const action = col === undefined ? draft(row) : wall(row, Number(col));
    if (action) return { action, zone };
  }

  function scrollDuringDrag() {
    if (!gesture?.moved) return;
    const edge = 65;
    const delta = gesture.y < edge ? -Math.min(13, (edge - gesture.y) / 3)
      : gesture.y > window.innerHeight - edge ? Math.min(13, (gesture.y - window.innerHeight + edge) / 3) : 0;
    if (delta) {
      window.scrollBy(0, delta);
      setTarget(dropZone()?.action);
    }
    scrollFrame = requestAnimationFrame(scrollDuringDrag);
  }

  function stopDragging() {
    const previous = gesture;
    gesture = undefined;
    cancelAnimationFrame(scrollFrame);
    setDrag(undefined);
    if (previous?.element.hasPointerCapture(previous.id)) previous.element.releasePointerCapture(previous.id);
  }

  const dragEvents: DragEvents = {
    onPointerMove(event) {
      if (gesture?.id !== event.pointerId) return;
      gesture.x = event.clientX;
      gesture.y = event.clientY;
      if (!gesture.moved) {
        if (Math.hypot(gesture.x - gesture.startX, gesture.y - gesture.startY) < 7) return;
        gesture.moved = true;
        play('pick');
        setSource('source' in gesture.pickup ? gesture.pickup : undefined);
        scrollFrame = requestAnimationFrame(scrollDuringDrag);
      }
      setDrag({ ...gesture.pickup, x: gesture.x, y: gesture.y });
      setTarget(dropZone()?.action);
    },
    onPointerUp(event) {
      if (gesture?.id !== event.pointerId) return;
      if (!gesture.moved) { stopDragging(); return; }
      gesture.x = event.clientX;
      gesture.y = event.clientY;
      const drop = dropZone();
      suppressClick = true;
      stopDragging();
      if (drop) {
        setTarget(drop.action);
        submit(drop.action);
      } else {
        play('mistake');
        if (own) animate(own,[{transform:'translateX(0)'},{transform:'translateX(-3px)'},{transform:'translateX(3px)'},{transform:'translateX(0)'}],duration(180));
        setTarget(undefined);
      }
    },
    onPointerCancel() {
      if (gesture?.moved) {
        suppressClick = true;
        setTarget(undefined);
      }
      stopDragging();
    },
    onLostPointerCapture() {
      if (gesture) dragEvents.onPointerCancel();
    },
  };

  const projection = () => { const action = target(); return action ? preview(props.game, action) : undefined; };
  const seconds = () => props.deadline && !props.deadline.startsWith('0001') && props.now !== undefined
    ? Math.ceil((Date.parse(props.deadline) - props.now) / 1000) : undefined;
  const clockText = () => {
    const value = seconds() ?? 0;
    const n = Math.abs(value);
    return (value < 0 ? '+' : '') + Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
  };
  function factoryPlace(index: number) {
    const columns = props.game.factories.length === 5 ? [2,6,3,4,5]
      : props.game.factories.length === 7 ? [1,2,6,7,3,4,5] : [1,2,6,7,2,3,4,5,6];
    return { '--factory-column': columns[index], '--factory-row': index < (columns.length === 5 ? 2 : 4) ? 1 : 2 };
  }

  function tray(index: number, amounts: () => number[]) {
    const title = () => index === CENTER ? l('Центр стола','Center of the table') : t('factory') + ' ' + (index + 1);
    const entries = () => amounts().flatMap((amount, i) => Array.from({ length: index === CENTER ? Number(amount > 0) : amount },(_, slot) => ({color:i+1, first:slot===0})));
    return <div class="tray" data-tray={index} style={index === CENTER ? undefined : factoryPlace(index)} classList={{ center: index === CENTER, 'tray-empty': index !== CENTER && !entries().length }}>
      <span class="tray-name" title={title()}>{index === CENTER ? title() : index + 1}</span>
      <div class="tray-tiles">
        <Index each={entries()}>
          {entry => <button type="button" class="tile-group"
            aria-pressed={source()?.source === index && source()?.color === entry().color}
            aria-label={title() + ' · ' + t(colors[entry().color - 1]) + ' ×' + amounts()[entry().color - 1]}
            tabIndex={entry().first ? 0 : -1}
            disabled={!moves().some(a => a.source === index && a.color === entry().color && a.kind === 'draft')}
            onPointerDown={event => begin(event, { source:index, color:entry().color, quantity:amounts()[entry().color - 1] })}
            {...dragEvents}
            onClick={event => {
              if (suppressClick && event.detail > 0) { suppressClick = false; return; }
              play('pick');
              setSource({ source:index, color:entry().color, quantity:amounts()[entry().color - 1] });
              setTarget(undefined);
            }}><Tile color={entry().color} />
              <Show when={index === CENTER}><span class="center-quantity" aria-hidden="true">×{amounts()[entry().color - 1]}</span></Show>
            </button>}
        </Index>
        <Show when={index !== CENTER}>
          <For each={Array.from({ length: Math.max(0, 4 - entries().length) }, (_, i) => i)}>{() =>
            <span class="factory-recess" aria-hidden="true" />
          }</For>
        </Show>
        <Show when={index === CENTER && props.game.marker}><span class="marker" aria-label={t('marker')} title={t('marker')}><Tile color={6} /></span></Show>
      </div>
    </div>;
  }

  return <div class="table-layout" ref={table!} classList={{ dragging: !!drag() }}
    onKeyDown={event => { if (event.key === 'Escape' && !detail?.open) clear(); }}>
    <Show when={drag()}>{pickup => <div class="drag-preview" aria-hidden="true"
      style={{ left: pickup().x + 'px', top: pickup().y + 'px' }}>
      <For each={Array.from({ length: Math.min(pickup().quantity, 4) }, (_, i) => i)}>{depth =>
        <span class="drag-tile" style={{ '--depth': depth }}><Tile color={pickup().color} /></span>
      }</For><b>×{pickup().quantity}</b>
    </div>}</Show>
    <section class="market">
      <header class="section-heading">
        <div><span class="eyebrow">{t('round')} {props.game.round}</span><h2>{t('table')}</h2></div>
        <div class="turn-info"><b>{props.roundNote ? l('Раунд завершён','Round complete') : active() ? props.hotseat ? playerName(props.players[mainSeat()], mainSeat(), props.hotseat) + ' · ' + t('turn') : t('turn') : props.game.phase === 'finished' ? t('finished') : props.players[props.game.current]?.level !== 'human' ? l('Бот обдумывает ход','The bot is thinking') : playerName(props.players[props.game.current], props.game.current, props.hotseat) + ' · ' + l('выбирает плитки','choosing tiles')}</b>
          <Show when={seconds() !== undefined}><span class="clock" classList={{ over: (seconds() ?? 1) <= 0 }}>{(seconds() ?? 1) <= 0 ? t('over') + ' ' : ''}{clockText()}</span></Show>
        </div>
      </header>
      <div class="factory-table" data-factories={props.game.factories.length}>
        <div class="factory-grid"><Index each={props.game.factories}>{(amounts, index) => tray(index, amounts)}</Index></div>
        {tray(CENTER, () => props.game.middle)}
      </div>
    </section>
    <section class="own" classList={{ 'own-turn': active() }} ref={own!} data-visual-seat={mainSeat()}>
      <header class="section-heading">
        <div><span class="eyebrow">{props.seat >= 0 ? t('yourBoard') : t('boards')}</span><h2>{playerName(props.players[mainSeat()], mainSeat(), props.hotseat)}</h2></div>
        <Show when={String(shownScore(mainSeat()))} keyed>{score =>
          <b class="score">{score} <small>{t('points')}</small></b>
        }</Show>
      </header>
      <PlayerBoard board={props.game.boards[mainSeat()]} classic={props.game.rules === 'classic'}
        canRow={row => !!draft(row)} canCell={(row, col) => !!wall(row, col)}
        chooseRow={row => setTarget(draft(row))} chooseCell={(row, col) => setTarget(wall(row, col))} target={target()}
        wallSource={wallRow()} grabWall={(event, row) => begin(event, { row, color: props.game.boards[mainSeat()].pattern[row], quantity: 1 })}
        dragEvents={dragEvents} placement={projection()} />
      <Show when={active()}>
        <div class="move-panel" classList={{ 'has-destination': !!target() }}>
          <span aria-live="polite">
            <Show when={projection()} fallback={props.game.phase === 'wall' ? t('wallPick') : source() ? t('destination') : t('pick')}>
              {p => <>{t('place')} {p().fits} · {t('penalty')} {p().overflow}{p().marker ? ' + 1' : ''}</>}
            </Show>
          </span>
          <div class="actions">
            <Show when={source() || target()}><button class="quiet" onClick={clear}>{t('clear')}</button></Show>
            <button class="button primary confirm-move" disabled={!target() || props.busy} onClick={() => { const action = target(); if (action) submit(action); }}>{t('confirm')}</button>
          </div>
        </div>
      </Show>
    </section>
    <section class="rivals">
      <h2>{t('boards')}</h2>
      <div class="rival-grid">
        <For each={props.game.boards.map((_, i) => i).filter(i => i !== mainSeat())}>{seat =>
          <button type="button" class="rival" data-visual-seat={seat} classList={{ 'rival-turn': props.game.phase !== 'finished' && props.game.current === seat }} aria-label={t('boards') + ' · ' + playerName(props.players[seat], seat, props.hotseat)}
            onClick={() => { setInspected(seat); detail?.showModal(); }}>
            <span class="rival-title"><b>{playerName(props.players[seat], seat, props.hotseat)}</b><span>{shownScore(seat)} {t('points')}</span></span>
            <PlayerBoard board={props.game.boards[seat]} classic={props.game.rules === 'classic'} compact />
          </button>
        }</For>
      </div>
      <dialog ref={detail}>
        <div class="dialog-head"><h2>{playerName(props.players[inspected()], inspected(), props.hotseat)}</h2><button class="button" onClick={() => detail?.close()}>{t('close')}</button></div>
        <Show when={props.game.boards[inspected()]}>{b => <PlayerBoard board={b()} classic={props.game.rules === 'classic'} />}</Show>
      </dialog>
    </section>
  </div>;
}
