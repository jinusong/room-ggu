import { useEffect, useRef, useState } from 'preact/hooks';

// 가구 미리보기 그림. 몇 개씩 나눠 그려 그리는 동안에도 검색·선택이 멈추지 않게 하고,
// 그린 그림은 이번 방문 동안 다시 쓴다(catalog-renderer.js).
const BATCH = 6;
export function useThumbnails(types) {
  const key = types?.join(',') ?? '*';
  const [map, setMap] = useState(null);
  const mod = useRef(null);
  // 그리는 도구는 목록을 닫을 때 버린다. 보이는 가구가 늘 때마다 새로 만들지 않는다.
  useEffect(() => () => mod.current?.releasePreviews(), []);
  useEffect(() => {
    let live = true,
      id = 0;
    const list = key === '*' ? undefined : key.split(',').filter(Boolean);
    // 그릴 것이 없으면 3D 모듈을 불러오지 않는다.
    if (list && !list.length) return;
    const step = () => {
      if (!live) return;
      let left = 0;
      try {
        left = mod.current.previewStep(list, BATCH);
      } catch {
        return; // 그림을 못 그리는 환경이면 아이콘을 그대로 둔다.
      }
      setMap(new Map(mod.current.previewMap()));
      if (left) id = setTimeout(step, 0);
    };
    id = setTimeout(() => {
      import('../catalog-renderer.js')
        .then((m) => {
          mod.current = m;
          step();
        })
        .catch(() => {});
    }, 60);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [key]);
  return map;
}

// 목록에서 화면에 들어온(또는 곧 들어올) data-type만 모은다. 93종 그림을 한 번에 그리지 않고
// 보이는 줄부터 그린다. deps가 바뀌면(검색·분류) 새로 보이는 줄을 다시 살핀다.
export function useSeenTypes(rootRef, deps) {
  const [seen, setSeen] = useState([]);
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const els = [...root.querySelectorAll('[data-type]')];
    if (typeof IntersectionObserver !== 'function') {
      setSeen(els.map((el) => el.dataset.type));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        const add = entries.filter((e) => e.isIntersecting).map((e) => e.target.dataset.type);
        if (!add.length) return;
        setSeen((s) => {
          const fresh = add.filter((t) => !s.includes(t));
          return fresh.length ? [...s, ...fresh] : s;
        });
      },
      { rootMargin: '240px 0px' },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, deps);
  return seen;
}
