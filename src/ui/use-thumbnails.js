import { useEffect, useState } from 'preact/hooks';

// 가구 미리보기 그림. 몇 개씩 나눠 그려 처음 여는 동안에도 검색·선택이 멈추지 않게 하고,
// 그린 그림은 이번 방문 동안 다시 쓴다(catalog-renderer.js).
const BATCH = 6;
export function useThumbnails(types) {
  const key = types?.join(',') ?? '*';
  const [map, setMap] = useState(null);
  useEffect(() => {
    let live = true,
      id = 0,
      mod = null;
    const list = key === '*' ? undefined : key.split(',').filter(Boolean);
    // 그릴 것이 없으면 3D 모듈을 불러오지 않는다.
    if (list && !list.length) return;
    const step = () => {
      if (!live) return;
      let left = 0;
      try {
        left = mod.previewStep(list, BATCH);
      } catch {
        return; // 그림을 못 그리는 환경이면 아이콘을 그대로 둔다.
      }
      setMap(new Map(mod.previewMap()));
      if (left) id = setTimeout(step, 0);
    };
    id = setTimeout(() => {
      import('../catalog-renderer.js')
        .then((m) => {
          mod = m;
          step();
        })
        .catch(() => {});
    }, 60);
    return () => {
      live = false;
      clearTimeout(id);
      mod?.releasePreviews();
    };
  }, [key]);
  return map;
}
