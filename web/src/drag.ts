import { createSignal, onMount, onCleanup } from 'solid-js';

// Pointer capture keeps the gesture on the same source even across disabled
// cells. Only a legal destination can enter the ordinary confirmation flow.
type Gesture = {
  pointer: number;
  x: number;
  y: number;
  source: number;
  color: number;
  restore?: () => void;
};
type Options = {
  supply: () => HTMLElement;
  panel: () => HTMLElement;
  begin: (source: number, color: number) => () => void;
  target: (cell: number) => boolean;
  enabled: () => boolean;
};
export function useDrag(o: Options) {
  const [cursor, setCursor] = createSignal<{ x: number; y: number }>();
  let start: Gesture | undefined;
  let blockClick = false;
  let frame = 0;

  function down(e: PointerEvent) {
    if (!e.isPrimary || e.button !== 0) return;
    blockClick = false;
    const button = (e.target as Element).closest<HTMLButtonElement>('button[data-source]:enabled');
    if (!button || !o.enabled() || start) return;
    start = {
      pointer: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      source: Number(button.dataset.source),
      color: Number(button.dataset.color ?? 0),
    };
    button.setPointerCapture(e.pointerId);
  }
  function hit(x: number, y: number) {
    const button = document
      .elementFromPoint(x, y)
      ?.closest<HTMLButtonElement>('button[data-cell]:enabled');
    return o.target(button && o.panel().contains(button) ? Number(button.dataset.cell) : NaN);
  }
  function scroll() {
    const point = cursor();
    if (!point) return;
    const sheet = o.panel().closest('dialog');
    const top = sheet?.getBoundingClientRect().top ?? 0;
    const bottom = sheet?.getBoundingClientRect().bottom ?? innerHeight;
    if (point.y > bottom - 85 || point.y < top + 45) {
      const root = sheet ?? window;
      const delta = point.y > bottom - 85 ? 8 : -8;
      root.scrollBy({ top: delta });
      hit(point.x, point.y);
    }
    frame = requestAnimationFrame(scroll);
  }
  function move(e: PointerEvent) {
    if (!start || e.pointerId !== start.pointer) return;
    if (!start.restore) {
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < 8) return;
      blockClick = true;
      start.restore = o.begin(start.source, start.color);
      frame = requestAnimationFrame(scroll);
    }
    setCursor({ x: e.clientX, y: e.clientY });
    hit(e.clientX, e.clientY);
  }
  function stop(restore: boolean) {
    const old = start;
    start = undefined;
    cancelAnimationFrame(frame);
    setCursor();
    if (restore) old?.restore?.();
  }
  function up(e: PointerEvent) {
    if (!start || e.pointerId !== start.pointer) return;
    stop(!!start.restore && !hit(e.clientX, e.clientY));
  }
  function lost(e: PointerEvent) {
    if (e.pointerId === start?.pointer) stop(true);
  }
  function click(e: MouseEvent) {
    if (blockClick && e.detail !== 0) {
      e.preventDefault();
      e.stopPropagation();
    }
    blockClick = false;
  }
  onMount(() => {
    const tray = o.supply();
    tray.addEventListener('pointerdown', down);
    tray.addEventListener('pointermove', move);
    tray.addEventListener('pointerup', up);
    tray.addEventListener('lostpointercapture', lost);
    tray.addEventListener('pointercancel', lost);
    tray.addEventListener('click', click, true);
    onCleanup(() => {
      stop(false);
      tray.removeEventListener('pointerdown', down);
      tray.removeEventListener('pointermove', move);
      tray.removeEventListener('pointerup', up);
      tray.removeEventListener('lostpointercapture', lost);
      tray.removeEventListener('pointercancel', lost);
      tray.removeEventListener('click', click, true);
    });
  });
  return { cursor, cancel: () => stop(false) };
}
