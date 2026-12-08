import test from 'node:test';
import assert from 'node:assert/strict';
import { appView } from './navigation.js';
const view = (query) => appView(new URLSearchParams(query));

test('기본 주소와 예전 공고·도구 주소는 모두 편집기를 연다', () => {
  for (const query of [
    '',
    'editor=free',
    'model=off',
    'view=housing',
    'view=housing&scope=plans',
    'notice=2015122300020960&type=16A',
    'tool=housing',
    'tool=furniture-fit',
    'utm_source=message',
  ])
    assert.equal(view(query), 'room');
});
test('디자인 가이드는 별도 주소로 열린다', () => {
  assert.equal(view('view=design-system'), 'design-system');
  assert.equal(view('view=design-system&model=off'), 'design-system');
});
