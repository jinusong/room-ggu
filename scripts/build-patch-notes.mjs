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
  let number = 0;
  function photo(src, caption, alt = caption) {
    const id = 'photo-' + ++number;
    const figure = page('<figure></figure>');
    const open = page('<button class="photo" type="button"></button>')
      .attr('popovertarget', id).attr('aria-haspopup', 'dialog').attr('aria-label', caption + ' · 확대');
    const img = page('<img>').attr('src', src).attr('alt', alt);
    open.append(img, page('<span aria-hidden="true" class="enlarge">＋</span>'));
    figure.append(open, page('<figcaption></figcaption>').text(caption));
    const viewer = page('<div class="viewer" popover="auto" role="dialog"></div>')
      .attr('id', id).attr('aria-label', caption);
    const close = page('<button type="button" popovertargetaction="hide">닫기</button>').attr('popovertarget', id);
    viewer.append(page('<header></header>').append(page('<strong></strong>').text(caption), close), img.clone());
    page('body').append(viewer);
    return figure;
  }
  const pictures = 'docs/screenshots/weekly-1207/';
  page('.cover').append(
    photo(image(pictures + 'start-three.webp', 'webp'), '행복주택 26형을 3D로', '시작 창에서 고른 26형 구조와 가구를 집 전체 3D로 본 화면'),
    page('<span class="arrow" aria-hidden="true">→</span>'),
    photo(image(pictures + 'walk-sofa.webp', 'webp'), '소파에 앉은 눈높이로', '같은 집에서 1인칭으로 2인 소파에 앉아 침대와 문 쪽을 본 화면, 눈높이 118cm'),
  );
  const panels = source('.am-doc-body > section');
  if (!panels.length) throw new Error('패치노트 원고에 날짜별 항목이 없습니다.');
  // 같은 날 항목이 여럿이면 가장 오래된 항목이 날짜 주소(#update-12-08)를 그대로 쓰고 새 항목에 -2, -3을 붙인다.
  const dateOf = (panel) => /^(\d\d)\.(\d\d)/.exec(source('h2', panel).text())?.[0];
  const remaining = new Map();
  for (const panel of panels) remaining.set(dateOf(panel), (remaining.get(dateOf(panel)) || 0) + 1);
  for (const panel of panels) {
    const title = source('h2', panel).text();
    const parts = /^(\d\d)\.(\d\d) · (.+)$/.exec(title);
    if (!parts) throw new Error(`날짜와 제목을 확인하세요: ${title}`);
    const [, month, day, heading] = parts;
    const left = remaining.get(`${month}.${day}`);
    remaining.set(`${month}.${day}`, left - 1);
    const id = `update-${month}-${day}` + (left > 1 ? `-${left}` : '');
    const date = `${month}.${day}`;
    const entry = page('<section class="entry"></section>').attr('id', id);
    entry.append(page('<time></time>').attr('datetime', `2026-${month}-${day}`).text(date));
    entry.append(page('<h2></h2>').text(heading));
    const body = source('.am-panel-body', panel);
    const gallery = page('<div class="gallery"></div>');
    const details = page('<details class="notes"><summary>세부 변경 보기</summary></details>');
    const extras = page('<div class="gallery extra"></div>');
    let inDetails = false;
    for (const node of body.find('figure, ul')) {
      if (node.tagName === 'ul') {
        details.append(source.html(node));
        inDetails = true;
      } else {
        const img = source('img', node);
        (inDetails ? extras : gallery).append(photo(img.attr('src'), source('figcaption', node).text(), img.attr('alt')));
      }
    }
    if (extras.children().length) {
      if (id === 'update-12-05') details.find('summary').text('입주 준비·디자인 시스템도 보기');
      if (id === 'update-12-07') details.find('summary').text('현관·가구 배치 세부 변경 보기');
      if (id === 'update-12-08') details.find('summary').text('시작 방법과 지운 화면 보기');
      details.find('summary').after(extras);
    }
    const paragraphs = body.find('.am-md > p');
    if (gallery.children().length === 6) gallery.addClass('templates');
    const actions = page('<nav class="actions"></nav>').attr('aria-label', heading + ' 관련 링크');
    for (const link of paragraphs.last().find('a')) actions.append(source.html(link));
    entry.append(gallery, page('<p class="lead"></p>').html(paragraphs.first().html()), actions, details);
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
