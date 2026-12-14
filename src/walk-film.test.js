import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filmClock, filmSize, filmFormat } from './walk-film.js';

test('걷기 영상은 원본보다 키우지 않고 짝수 픽셀로 제한한다', () => {
  assert.deepEqual(filmSize(1009, 845), { width: 1008, height: 844 });
  assert.deepEqual(filmSize(3200, 1800), { width: 1600, height: 900 });
  assert.deepEqual(filmSize(1200, 2160), { width: 600, height: 1080 });
  assert.equal(filmClock(9), '00:09');
  assert.equal(filmClock(125), '02:05');
});
test('녹화를 지원하는 형식이 없으면 시작하지 않고, WebM 전용 기기도 구분한다', () => {
  assert.equal(filmFormat(null), undefined);
  assert.equal(filmFormat({ isTypeSupported: () => false }), undefined);
  assert.equal(
    filmFormat({ isTypeSupported: (type) => type.startsWith('video/webm') }),
    'video/webm;codecs=vp8',
  );
  assert.match(filmFormat({ isTypeSupported: () => true }), /^video\/mp4/);
});
