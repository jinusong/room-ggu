import test from 'node:test';
import assert from 'node:assert/strict';
import { appView } from './navigation.js';
const view = (query, options) => appView(new URLSearchParams(query), options);

test('첫 방문과 기존 편집기 링크는 방 꾸미기를 연다', () => {
  for (const query of ['', 'editor=free', 'model=off', 'editor=free&tool=housing', 'unknown=value'])
    assert.equal(view(query), 'room');
});
test('주거 도구·도면·디자인 가이드는 기존 링크와 별도 주소로 열린다', () => {
  assert.equal(view('view=housing'), 'housing');
  assert.equal(view('tool=housing'), 'housing-check');
  assert.equal(view('notice=unknown&type=16A'), 'housing');
  assert.equal(view('type=26A'), 'housing');
  assert.equal(view('tool=furniture-fit'), 'furniture-fit');
  assert.equal(view('tool=furniture-fit', { furnitureBridge: false }), 'housing');
  assert.equal(view('view=design-system&model=off'), 'design-system');
});
