import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { load } from 'cheerio';

// Keep the public edition readable offline, with local-only authoring tools left in the draft.
const root = fileURLToPath(new URL('../', import.meta.url));
const draft = 'docs/patch-notes-2026-12-07.md';
const output = join(root, 'public/patch-notes/2026-12-07');
const temp = mkdtempSync(join(tmpdir(), 'room-ggu-patch-'));
const read = (path) => readFileSync(join(root, path));
const image = (path, type) => `data:image/${type};base64,${read(path).toString('base64')}`;
try {
  const intermediate = join(temp, 'draft.html');
  execFileSync(process.execPath, [
    '.agents/skills/answer-me-with-html/scripts/am.mjs',
    'render', draft, '-o', intermediate, '--no-open',
  ], { cwd: root, stdio: 'inherit' });
  const source = load(readFileSync(intermediate, 'utf8'));
  const page = load(read('scripts/patch-notes-page.html').toString());
  page('style').prepend(read('src/design/tokens.css').toString());
  page('.brand img').attr('src', image('public/room-ggu-icon.png', 'png'));
  page('.cover img').attr('src', image('public/housing-room-model.webp', 'webp'));
  const panels = source('.am-doc-body > section');
  if (!panels.length) throw new Error('패치노트 원고에 날짜별 항목이 없습니다.');
  for (const panel of panels) {
    const title = source('h2', panel).text();
    const parts = /^(\d\d)\.(\d\d) · (.+)$/.exec(title);
    if (!parts) throw new Error(`날짜와 제목을 확인하세요: ${title}`);
    const [, month, day, heading] = parts;
    const id = `update-${month}-${day}`;
    const date = `${month}.${day}`;
    const entry = page('<section class="entry"></section>').attr('id', id);
    entry.append(page('<time></time>').attr('datetime', `2026-${month}-${day}`).text(date));
    entry.append(page('<h2></h2>').text(heading));
    const body = source('.am-panel-body', panel);
    body.find('.am-comment-btn').remove();
    body.find('[data-am-src]').removeAttr('data-am-src');
    entry.append(body.html());
    page('.entries').append(entry);
    const link = page('<a></a>').attr('href', '#' + id);
    link.append(page('<span></span>').text(date), page('<strong></strong>').text(heading));
    page('.contents ol').append(page('<li></li>').append(link));
  }
  mkdirSync(output, { recursive: true });
  writeFileSync(join(output, 'index.html'), page.html().replace(/[\t ]+$/gm, '').trimEnd() + '\n');
} finally {
  rmSync(temp, { recursive: true, force: true });
}
