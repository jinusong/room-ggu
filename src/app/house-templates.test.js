import test from 'node:test';
import assert from 'node:assert/strict';
import { HOUSE_TEMPLATES, TEMPLATE_SOURCE } from './house-templates.js';
import { buildHouseTemplate } from './ops.js';
import { spaces, validateState } from '../data.js';
import { floorplanWarnings, connections } from '../floorplan.js';

for (const t of HOUSE_TEMPLATES) {
  test(`${t.area}㎡급은 면적·연결·저장 출처를 보존하는 독립 편집 상태다`, () => {
    const s = buildHouseTemplate(t.id),
      list = spaces(s);
    assert.ok(Math.abs(list.reduce((n, r) => n + r.room.w * r.room.d, 0) - t.area) < 1e-8);
    assert.equal(floorplanWarnings(list, s.floorplan).size, 0);
    const links = connections(list, s.floorplan).filter((l) => !l.closed);
    const visited = new Set([s.roomId]);
    for (let i = 0; i < list.length; i++)
      for (const link of links)
        if (link.ids.some((id) => visited.has(id))) link.ids.forEach((id) => visited.add(id));
    assert.equal(visited.size, list.length, '모든 방은 문으로 연결된다');
    assert.equal(links.length, t.links.length);
    for (const r of list) {
      assert.equal(r.room.sources.w, TEMPLATE_SOURCE);
      assert.equal(r.items.length, 0);
      assert.equal(r.room.h, 2.4);
    }
    assert.deepEqual(validateState(JSON.parse(JSON.stringify(s))), s);
    const other = buildHouseTemplate(t.id);
    assert.notEqual(other.roomId, s.roomId);
    other.room.w = 10;
    assert.notEqual(buildHouseTemplate(t.id).room.w, 10);
  });
}
test('목록에 없는 템플릿은 적용하지 않는다', () => {
  assert.throws(() => buildHouseTemplate('unknown'), /다시 골라/);
});
