import { createResource, createSignal, For, Show, JSX } from 'solid-js';
import { ArrowRight, UsersRound } from 'lucide-solid';
import { api, Game, go, levels, Listing, modes, Position, Room, spec } from './model';
import { Board, Turn } from './turn';
import { Modal, Avatar } from './ui';
import { hints } from './guide';

function Snapshot<T extends object>(p: { url: string; children: (value: T) => JSX.Element }) {
  const [state, { refetch }] = createResource(
    () => p.url,
    (url) => api<T>(url),
  );
  return (
    <Show
      when={!state.error}
      fallback={
        <button class="outline" onClick={() => refetch()}>
          Загрузить повторно
        </button>
      }
    >
      <Show when={state()} keyed fallback={<p role="status">Открываем стол…</p>}>
        {p.children}
      </Show>
    </Show>
  );
}

export function Practice(p: { game: Game; rules: string; close: () => void }) {
  return (
    <Modal title={'Пробный ход · ' + p.game.name} close={p.close} variant="practice">
      <p>{hints[p.game.id]}</p>
      <Snapshot<Position> url={'games/' + p.game.id + '/preview?rules=' + p.rules}>
        {(position) => (
          <div class={'table ' + p.game.id}>
            <Turn
              position={position}
              game={p.game}
              gray={p.rules === 'gray'}
              viewing={position.current}
              status="Пробный ход"
              done={p.close}
            />
          </div>
        )}
      </Snapshot>
    </Modal>
  );
}

export function RoomPreview(p: { listing: Listing; close: () => void }) {
  const g = () => spec(p.listing.game);
  const [selected, setSelected] = createSignal<number>();
  return (
    <Modal title={p.listing.name} close={p.close} variant="room-preview" game={g().id}>
      <Snapshot<Room> url={'rooms/' + p.listing.id}>
        {(room) => {
          const pos = room.game;
          const canJoin = room.seat < 0 && !pos && room.players.some((pl) => !pl.name);
          const seat = () => selected() ?? (room.seat >= 0 ? room.seat : (pos?.current ?? 0));
          const separate = !!pos && g().id !== 'duel';
          const label = canJoin
            ? 'Войти'
            : room.seat < 0
              ? 'Смотреть'
              : pos && pos.phase !== 'finished'
                ? 'Продолжить'
                : 'Открыть';
          return (
            <>
              <p class="muted">
                <UsersRound size={17} />
                {p.listing.name === g().name ? modes[p.listing.mode] : g().name} ·{' '}
                {pos ? 'Раунд ' + pos.round : 'Ждём начала'}
              </p>
              <div class="participants">
                <For each={room.players}>
                  {(pl, i) => (
                    <button
                      aria-pressed={separate && seat() === i()}
                      disabled={!separate}
                      onClick={() => setSelected(i())}
                    >
                      <Avatar index={i()} level={pl.level} mine={room.seat === i()} />
                      <span>
                        {pl.name || 'Свободно'}
                        <small>
                          {pl.level !== 'human'
                            ? levels[pl.level]
                            : room.seat === i()
                              ? 'Вы'
                              : i() === 0
                                ? 'Ведущий'
                                : 'Игрок'}
                        </small>
                      </span>
                      <Show when={pos}>
                        <b>{pos!.scores[i()]}</b>
                      </Show>
                    </button>
                  )}
                </For>
              </div>
              <Show when={pos} fallback={<p>{hints[g().id]}</p>}>
                {(position) => (
                  <div class={'table ' + g().id}>
                    <Board
                      game={g()}
                      gray={room.settings.rules === 'gray'}
                      selection={{
                        game: g().id,
                        position: position(),
                        get viewing() {
                          return seat();
                        },
                        source: -1,
                        color: 0,
                        rotation: 0,
                        choices: [],
                        choose: () => {},
                        place: () => {},
                        last: room.last ?? undefined,
                      }}
                    />
                  </div>
                )}
              </Show>
              <div class="sheet-actions">
                <button
                  class="primary wide"
                  onClick={() => go('/room/' + room.id + (canJoin ? '?join' : ''))}
                >
                  {label}
                  <ArrowRight />
                </button>
              </div>
            </>
          );
        }}
      </Snapshot>
    </Modal>
  );
}
