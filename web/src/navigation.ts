import { createSignal, onCleanup, onMount } from 'solid-js';

const locationKey = () => location.pathname + location.search;
const [route, setRoute] = createSignal(locationKey());
export { route };

export function navigate(path: string) {
  if (path === locationKey()) return;
  history.pushState(null, '', path);
  setRoute(locationKey());
  window.scrollTo(0, 0);
}

export function useNavigation() {
  onMount(() => {
    const back = () => setRoute(locationKey());
    const follow = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
          event.shiftKey || event.altKey || !(event.target instanceof Element)) return;
      const link = event.target.closest<HTMLAnchorElement>('a[href]');
      if (!link || link.target || link.download || link.origin !== location.origin || link.hash ||
          link.pathname.startsWith('/api/')) return;
      event.preventDefault();
      navigate(link.pathname + link.search);
    };
    window.addEventListener('popstate', back);
    document.addEventListener('click', follow);
    onCleanup(() => {
      window.removeEventListener('popstate', back);
      document.removeEventListener('click', follow);
    });
  });
}
