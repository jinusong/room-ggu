import test from 'node:test';
import assert from 'node:assert/strict';
import { appView } from './navigation.js';
const view = (query, options) => appView(new URLSearchParams(query), options);

test('기본 주소는 입주 준비를 열고 편집기와 모델 링크는 작업실을 연다', () => {
  for (const query of ['', 'utm_source=message', 'unknown=value', 'scope=plans'])
    assert.equal(view(query), 'housing');
  for (const query of ['editor=free', 'model=off', 'editor=free&tool=housing'])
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
