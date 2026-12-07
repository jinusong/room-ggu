import { useState } from 'preact/hooks';
import { studioLink } from '../app/housing-plans.js';
import { ROOM_EDITOR, HOUSING_HOME, PATCH_NOTES } from '../app/navigation.js';
import { HOUSING_FEATURES } from '../app/housing-features.js';
import { Icon } from './icons.js';
import { DialogPanel } from '../design/task-components.jsx';
import './HousingGuide.css';
export function HousingHeader({ type, plan, current }) {
  const [open, setOpen] = useState(false);
  const checkLink = type ? studioLink(plan || type) + '&tool=housing' : '?tool=housing';
  return (
    <>
      <header
        class={current ? 'hg-header' : 'hp-top'}
        id={current ? 'housing-guide-top' : undefined}
      >
        <a
          class={current ? 'hg-brand' : 'hp-brand'}
          href="./"
          aria-label="룸꾸 홈"
          style={{ color: 'inherit', textDecoration: 'none', minHeight: 44 }}
        >
          <img src="./room-ggu-icon.png" alt="" width="35" height="35" />
          <b>룸꾸</b>
          {!current && <span>입주 전 가구 배치</span>}
        </a>
        <nav class={current ? 'hg-nav' : 'hp-top-nav'} aria-label="이동">
          {current && (
            <>
              <a
                href={current === 'notices' ? '#notice-search' : HOUSING_HOME}
                aria-current={current === 'notices' ? 'page' : undefined}
              >
                공고 찾기
              </a>
              <a
                href={current === 'check' ? '#housing-guide-top' : checkLink}
                aria-current={current === 'check' ? 'page' : undefined}
              >
                자가진단
              </a>
            </>
          )}
          {type && (
            <a href={HOUSING_HOME} class="hp-catalog-back">
              공고 목록
            </a>
          )}
          <button
            class={current ? 'hg-tools' : 'hp-more'}
            onClick={(e) => {
              e.currentTarget.focus({ preventScroll: true });
              setOpen(true);
            }}
            aria-haspopup="dialog"
          >
            <Icon name="layout-grid" size={16} /> <span>다른 도구</span>
          </button>
        </nav>
      </header>
      {open && (
        <DialogPanel title="다른 도구" onClose={() => setOpen(false)}>
          <nav class="hp-tools-menu" aria-label="다른 도구">
            {current !== 'check' && (
              <a href={checkLink}>
                <Icon name="house" />
                <span>
                  <b>행복주택 간편 자가진단</b>
                  <small>공고 선택 없이 기본 조건부터 확인하기</small>
                </span>
                <Icon name="arrow-right" size={17} />
              </a>
            )}
            {current !== 'fit' && HOUSING_FEATURES.furnitureBridge && (
              <a href="?tool=furniture-fit">
                <Icon name="ruler" />
                <span>
                  <b>내 가구로 주택형 비교</b>
                  <small>과천 S12 16A·26A에 침대와 책상 놓아 보기</small>
                </span>
                <Icon name="arrow-right" size={17} />
              </a>
            )}
            <a href={ROOM_EDITOR}>
              <Icon name="layout-grid" />
              <span>
                <b>자유 편집기</b>
                <small>내 방을 직접 그리고 3D로 꾸미기</small>
              </span>
              <Icon name="arrow-right" size={17} />
            </a>
            <a href={PATCH_NOTES}>
              <Icon name="library" />
              <b>룸꾸 패치노트</b>
              <Icon name="arrow-right" size={17} />
            </a>
          </nav>
        </DialogPanel>
      )}
    </>
  );
}
