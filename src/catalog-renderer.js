import * as T from 'three';
import { TYPES, makeItem } from './data.js';
import { furniture, disposeGroup } from './furniture.js';
const previews = new Map();
const COLORS = {
  living: '#a5af8e',
  bedroom: '#b8a48b',
  work: '#a6ac95',
  dining: '#b5a084',
  storage: '#aaa184',
  decor: '#a3b084',
  appliance: '#bbc2bd',
  bath: '#efede7',
  kitchen: '#e5ddcc',
  plant: '#bc8065',
  pet: '#b8a48b',
  kids: '#c3b48f',
  fitness: '#8495a5',
};
let kit = null;
function makeKit() {
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setSize(280, 210);
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  const scene = new T.Scene();
  scene.background = new T.Color('#f0f2ea');
  scene.add(new T.HemisphereLight('#ffffff', '#acb49a', 2));
  const light = new T.DirectionalLight('#fff4de', 3);
  light.position.set(3, 5, 4);
  scene.add(light);
  return { renderer, scene, camera: new T.PerspectiveCamera(34, 4 / 3, 0.01, 50) };
}
function renderOne({ renderer, scene, camera }, type) {
  const item = makeItem(type);
  item.color = COLORS[TYPES[type].category] ?? item.color;
  const mesh = furniture(item);
  scene.add(mesh);
  const size = new T.Vector3(),
    center = new T.Vector3();
  new T.Box3().setFromObject(mesh).getSize(size);
  new T.Box3().setFromObject(mesh).getCenter(center);
  const distance = Math.max(size.x, size.y, size.z) * 2.5;
  camera.position
    .copy(center)
    .add(new T.Vector3(1, 0.75, 1.15).normalize().multiplyScalar(distance));
  camera.lookAt(center);
  renderer.render(scene, camera);
  previews.set(type, renderer.domElement.toDataURL('image/webp', 0.85));
  scene.remove(mesh);
  disposeGroup(mesh);
}
// 그리던 도구를 버린다. 다 그렸거나 목록을 닫았을 때 부른다.
export function releasePreviews() {
  if (!kit) return;
  kit.renderer.dispose();
  kit.renderer.forceContextLoss();
  kit = null;
}
// 아직 없는 그림을 count개까지 그리고 남은 개수를 돌려준다.
// 93종을 한 번에 그리면 처음 열 때 화면이 1초 가까이 멈춰서 몇 개씩 나눠 그린다.
export function previewStep(types = Object.keys(TYPES), count = Infinity) {
  const missing = types.filter((k) => Object.hasOwn(TYPES, k) && !previews.has(k));
  const now = missing.slice(0, count);
  if (now.length) {
    kit ??= makeKit();
    try {
      for (const type of now) renderOne(kit, type);
    } catch (error) {
      releasePreviews();
      throw error;
    }
  }
  const left = missing.length - now.length;
  if (!left) releasePreviews();
  return left;
}
export const previewMap = () => previews;
