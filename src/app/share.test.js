import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync, gunzipSync } from 'node:zlib';
import { randomBytes } from 'node:crypto';
import { freshState, makeItem, makeRoom, spaces } from '../data.js';
import { buildStartPlan } from './ops.js';
import { LH_PLANS } from './start-plans.js';
import {
  createShareURL,
  decodeShareHash,
  shareBaseURL,
  shareLayout,
  validateShareLayout,
  PUBLIC_SHARE_URL,
  MAX_SHARE_BYTES,
  MAX_SHARE_HASH_LENGTH,
} from './share.js';

const hashOf = (value) => '#layout=v1.' + gzipSync(JSON.stringify(value)).toString('base64url');
const wireOf = (url) =>
  JSON.parse(gunzipSync(Buffer.from(new URL(url).hash.slice(11), 'base64url')));
const envelope = (layout) => ({ shareVersion: 1, layout });

test('공유는 치수·문·창·배치를 보존하고 대화·사진·체형·출처·기존 ID를 내보내지 않는다', async () => {
  const state = freshState();
  const privateId = 'private-person-room';
  state.floorplan.positions = { [privateId]: { x: 1.23456789, z: -2.3456789 } };
  state.roomId = privateId;
  state.roomOrder = [privateId];
  state.name = '공유할 방';
  state.room.w = 5.123456789;
  state.room.windows = [
    { id: 'private-window', wall: 'back', width: 1.2, height: 1.2, offset: 0.5, sill: 0.8 },
  ];
  state.room.sources.w = 'private-source';
  state.items = [
    {
      ...makeItem('desk'),
      id: 'private-item',
      dims: [190, 73, 90],
      x: 0.555555,
      z: -0.2,
      angle: 17.35,
      sources: ['private-source', 'private-source', 'private-source'],
      origin: 'home',
    },
  ];
  state.thread = [{ text: 'private-conversation' }];
  state.photo = 'private-photo';
  state.body = { shoulder: 55, source: 'private-body' };
  state.avatar.height = 181;
  state.avatar.source = 'private-avatar';
  const before = structuredClone(state);
  const url = await createShareURL(state, {
    url: 'http://localhost:5206/?model=off&private=query#private',
  });
  assert.ok(url.startsWith(PUBLIC_SHARE_URL + '#layout=v1.'));
  const wire = wireOf(url);
  assert.doesNotMatch(JSON.stringify(wire), /private|thread|photo|avatar|body|sources/);
  assert.equal(wire.layout.name, state.name);
  const decoded = await decodeShareHash(new URL(url).hash);
  assert.equal(decoded.room.w, state.room.w);
  assert.equal(decoded.items[0].x, state.items[0].x);
  assert.equal(decoded.items[0].angle, 17.35);
  assert.deepEqual(decoded.items[0].dims, [190, 73, 90]);
  assert.equal(decoded.items[0].origin, 'home');
  assert.deepEqual(
    decoded.floorplan.positions[decoded.roomId],
    state.floorplan.positions[privateId],
  );
  assert.deepEqual(decoded.room.windows[0], {
    ...state.room.windows[0],
    id: decoded.room.windows[0].id,
  });
  assert.equal(decoded.avatar.height, 170);
  assert.equal(decoded.room.sources.w, '불러온 치수');
  assert.deepEqual(state, before);
});

test('Pages·로컬·파일 주소 모두 공개 루트의 fragment로만 공유한다', () => {
  for (const url of [
    undefined,
    'file:///Downloads/room-ggu/index.html',
    'http://localhost:5206/dev?token=private',
    'https://evil.example/room-ggu/',
    'https://jinusong.github.io/room-ggu/index.html?model=off#old',
    'https://jinusong.github.io/room-ggu/?private=input',
  ]) {
    assert.equal(shareBaseURL(url), PUBLIC_SHARE_URL);
  }
});

test('12개 공간과 가구 없는 방도 보존하며 방 순서와 선택을 뒤집지 않는다', async () => {
  const s = freshState();
  for (let i = 2; i <= 12; i++) {
    s.otherRooms.push({ roomId: `old-${i}`, name: `방 ${i}`, room: makeRoom(), items: [] });
    s.roomOrder.unshift(`old-${i}`);
    s.floorplan.positions[`old-${i}`] = { x: i * 7, z: 0 };
  }
  const next = await decodeShareHash(new URL(await createShareURL(s)).hash);
  assert.equal(spaces(next).length, 12);
  assert.deepEqual(
    spaces(next).map((r) => r.name),
    spaces(s).map((r) => r.name),
  );
  assert.equal(next.name, s.name);
  assert.equal(next.roomOrder.indexOf(next.roomId), 11);
});

test('행복주택 대표 구조의 연결 문·현관문·집 옵션이 왕복한다', async () => {
  const first = LH_PLANS[1];
  const built = buildStartPlan(first, { source: '테스트' });
  const state = built.state;
  const payload = shareLayout(state);
  const decoded = await decodeShareHash(new URL(await createShareURL(state)).hash);
  assert.deepEqual(shareLayout(decoded).floorplan, payload.floorplan);
  assert.deepEqual(
    spaces(decoded).map((r) => [r.name, r.room.w, r.room.d, r.items.length]),
    spaces(state).map((r) => [r.name, r.room.w, r.room.d, r.items.length]),
  );
});

test('같은 링크를 여러 번 열어도 모든 방·가구·창 ID가 전역으로 고유하다', async () => {
  const s = freshState();
  s.items = [makeItem('desk')];
  s.room.windows = [
    { id: 'old-window', wall: 'back', width: 0.8, height: 0.8, offset: 0.5, sill: 0.8 },
  ];
  s.otherRooms = [
    { roomId: 'old-room', name: '옆방', room: structuredClone(s.room), items: [makeItem('desk')] },
  ];
  s.roomOrder.push('old-room');
  s.floorplan.positions['old-room'] = { x: 8, z: 0 };
  const hash = new URL(await createShareURL(s)).hash;
  const first = await decodeShareHash(hash);
  const second = await decodeShareHash(hash);
  const ids = [first, second].flatMap((state) =>
    spaces(state).flatMap((r) => [
      r.roomId,
      ...r.items.map((a) => a.id),
      ...r.room.windows.map((w) => w.id),
    ]),
  );
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(shareLayout(first), shareLayout(second));
});

test('링크의 새 필드·prototype 키·알 수 없는 유형·잘못된 숫자·참조·개수를 거절한다', async () => {
  const base = shareLayout(freshState());
  const variants = [
    (v) => {
      v.photo = 'secret';
    },
    (v) => {
      v.room.sources = { w: 'secret' };
    },
    (v) => {
      v.avatar = { height: 190 };
    },
    (v) => {
      v.room.type = 'constructor';
    },
    (v) => {
      v.room.type = ['studio'];
    },
    (v) => {
      v.room.w = '5';
    },
    (v) => {
      v.room.h = 100000;
    },
    (v) => {
      v.roomId = '__proto__';
    },
    (v) => {
      v.roomOrder = ['r2'];
    },
    (v) => {
      v.floorplan.positions.r1.x = 201;
    },
    (v) => {
      v.floorplan.positions.r2 = { x: 0, z: 0 };
    },
    (v) => {
      v.floorplan.doors = [{ rooms: ['r1', 'r2'] }];
    },
    (v) => {
      v.floorplan.entrances = [{ roomId: 'r2', wall: 'back', width: 0.8, offset: 0 }];
    },
    (v) => {
      v.name = 'x'.repeat(101);
    },
    (v) => {
      v.name = '방\u202e';
    },
    (v) => {
      v.otherRooms = Array(12).fill({});
    },
    (v) => {
      v.items = Array(101).fill({});
    },
    (v) => {
      v.items = [
        { ...shareLayout({ ...freshState(), items: [makeItem('desk')] }).items[0], type: ['desk'] },
      ];
    },
  ];
  for (const mutate of variants) {
    const value = structuredClone(base);
    mutate(value);
    assert.throws(() => validateShareLayout(value));
    await assert.rejects(decodeShareHash(hashOf(envelope(value))));
  }
  const poison = JSON.parse(
    JSON.stringify(envelope(base)).replace(
      '"version":5',
      '"__proto__":{"polluted":true},"version":5',
    ),
  );
  await assert.rejects(decodeShareHash(hashOf(poison)));
  assert.equal({}.polluted, undefined);
});

test('손상·버전·잘못된 base64·초대형 해제 데이터는 적용 전에 거절한다', async () => {
  for (const hash of [
    null,
    '',
    '#layout=',
    '#layout=v2.AA',
    '#layout=v1.A',
    '#layout=v1.A===',
    '#layout=v1.%41',
    '#layout=v1.YWJj',
    '#layout=v1.' + 'A'.repeat(MAX_SHARE_HASH_LENGTH),
    hashOf({ shareVersion: 2, layout: shareLayout(freshState()) }),
    hashOf({ shareVersion: 1, layout: shareLayout(freshState()), text: 'extra' }),
  ]) {
    await assert.rejects(decodeShareHash(hash));
  }
  // A tiny compressed input must not permit unbounded decompression allocation.
  const bomb = '#layout=v1.' + gzipSync('a'.repeat(MAX_SHARE_BYTES * 20)).toString('base64url');
  assert.ok(bomb.length < MAX_SHARE_HASH_LENGTH);
  await assert.rejects(decodeShareHash(bomb), /배치가 커서/);
});

test('보내는 배치도 원본 크기와 압축된 링크 길이 한도를 넘으면 조용히 자르지 않고 거절한다', async () => {
  const large = freshState();
  large.items = Array.from({ length: 100 }, () => ({
    ...makeItem('desk'),
    name: '가'.repeat(100),
  }));
  for (let i = 1; i < 12; i++) {
    const r = {
      roomId: `large-${i}`,
      name: '옆방',
      room: makeRoom(),
      items: structuredClone(large.items),
    };
    large.otherRooms.push(r);
    large.roomOrder.push(r.roomId);
    large.floorplan.positions[r.roomId] = { x: i * 8, z: 0 };
  }
  await assert.rejects(createShareURL(large), /배치가 커서/);
  const entropy = freshState();
  for (let i = 0; i < 4; i++) {
    const r = i ? { roomId: `large-${i}`, name: '옆방', room: makeRoom(), items: [] } : entropy;
    r.items = Array.from({ length: 100 }, () => ({
      ...makeItem('desk'),
      name: randomBytes(72).toString('base64'),
    }));
    if (i) {
      entropy.otherRooms.push(r);
      entropy.roomOrder.push(r.roomId);
      entropy.floorplan.positions[r.roomId] = { x: i * 8, z: 0 };
    }
  }
  await assert.rejects(createShareURL(entropy), /배치가 커서/);
});

test('HTML처럼 생긴 이름은 실행할 마크업 대신 제한된 이름 문자열로 보존한다', async () => {
  const state = freshState();
  state.name = '<img src=x onerror=alert(1)>';
  const decoded = await decodeShareHash(new URL(await createShareURL(state)).hash);
  assert.equal(decoded.name, state.name);
});
