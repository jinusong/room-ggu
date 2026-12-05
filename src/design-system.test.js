import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const source = new URL('./', import.meta.url);
const pages = readdirSync(source, { recursive: true }).filter((path) => path.endsWith('.css'));
const styles = pages.map((path) => [path, readFileSync(new URL(path, source), 'utf8')]);

test('제품 CSS에서 사용하는 룸꾸 디자인 토큰에 정의가 있다', () => {
  const declarations = new Set(
    styles.flatMap(([, css]) => [...css.matchAll(/(--rg-[\w-]+)\s*:/g)].map(([_, name]) => name)),
  );
  for (const [path, css] of styles) {
    for (const [, name] of css.matchAll(/var\(\s*(--rg-[\w-]+)/g)) {
      assert.ok(declarations.has(name), `${path}: ${name} 정의를 확인하세요.`);
    }
  }
});

test('공용 부품의 색은 테마와 대비 규칙이 적용되는 토큰에서 가져온다', () => {
  for (const path of ['design/components.css', 'design/task-components.css']) {
    const css = readFileSync(new URL(path, source), 'utf8');
    assert.doesNotMatch(css, /#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|oklch)\(/i);
  }
});
