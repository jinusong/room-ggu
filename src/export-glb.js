import { Group } from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { spaces } from './data.js';
import { disposeGroup } from './furniture.js';
import { houseFurniture, houseStructure } from './house-three.js';
import { plankTexture } from './plank-texture.js';

// 편집 중인 장면을 건드리지 않는다. 집 전체를 미터 단위로 다시 만들고, 방과 가구 이름을 남긴다.
export async function houseGLB(state) {
  const house = new Group();
  house.name = '룸꾸';
  const rooms = new Map(spaces(state).map((r) => [r.roomId, r]));
  try {
    const structure = houseStructure({ ...state, grid: false }, { full: true, plankTexture });
    house.add(structure);
    structure.name = '집 구조';
    for (const node of structure.children) {
      const { roomId, wall, opening, window } = node.userData;
      const part = wall ? '벽' : opening ? '문' : window ? '창문' : '바닥';
      node.name = [rooms.get(roomId)?.name, part].filter(Boolean).join(' ');
    }
    const furniture = houseFurniture(state);
    house.add(furniture);
    furniture.name = '가구';
    for (const group of furniture.children) {
      const room = rooms.get(group.userData.roomId);
      group.name = room.name + ' 가구';
      for (const node of group.children) {
        node.name = room.items.find((item) => item.id === node.userData.id)?.name || '가구';
      }
    }
    house.traverse((node) => {
      if (node.isLine || node.userData.ceiling) node.visible = false;
      node.userData = {};
    });
    const bytes = await new GLTFExporter().parseAsync(house, { binary: true, trs: true });
    return new Blob([bytes], { type: 'model/gltf-binary' });
  } finally {
    disposeGroup(house);
  }
}
