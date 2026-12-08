import { useEffect, useState } from 'preact/hooks';

// 가구 미리보기 그림. 처음 열 때 한 번 그려 두고 다음부터는 같은 그림을 쓴다(catalog-renderer.js).
export function useThumbnails(types) {
  const key = types?.join(',') ?? '*';
  const [map, setMap] = useState(null);
  useEffect(() => {
    let live = true;
    const id = setTimeout(() => {
      import('../catalog-renderer.js')
        .then((m) => {
          if (live) setMap(m.furniturePreviews(key === '*' ? undefined : key.split(',')));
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
