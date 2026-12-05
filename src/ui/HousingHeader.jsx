import { useState } from 'preact/hooks';
import { studioLink } from '../app/housing-plans.js';
import { Icon } from './icons.js';
import { StudioDialog } from './HousingLibrary.jsx';
export function HousingHeader({ type, plan }) {
  const [open, setOpen] = useState(false);
  const checkLink = type ? studioLink(plan || type) + '&tool=housing' : '?tool=housing';
  return (
    <>
      <header class="hp-top">
        <div class="hp-brand">
          <img src="./room-ggu-icon.png" alt="" width="35" height="35" />
          <b>룸꾸</b>
          <span>입주 전 가구 배치</span>
        </div>
        <nav class="hp-top-nav" aria-label="이동">
          {type && (
            <a href={location.pathname} class="hp-catalog-back">
              공고 목록
            </a>
          )}
          <button
            class="hp-more"
            onClick={(e) => {
              e.currentTarget.focus({ preventScroll: true });
              setOpen(true);
            }}
            aria-haspopup="dialog"
          >
            <Icon name="layout-grid" size={16} /> 다른 도구
          </button>
        </nav>
      </header>
      {open && (
        <StudioDialog title="다른 도구" onClose={() => setOpen(false)}>
          <nav class="hp-tools-menu" aria-label="다른 도구">
            <a href={checkLink}>
              <Icon name="house" />
              <span>
                <b>행복주택 간편 자가진단</b>
                <small>공고 선택 없이 기본 조건부터 확인하기</small>
              </span>
              <Icon name="arrow-right" size={17} />
            </a>
            <a href="?editor=free">
              <Icon name="layout-grid" />
              <span>
                <b>자유 편집기</b>
                <small>내 방을 직접 그리고 3D로 꾸미기</small>
              </span>
              <Icon name="arrow-right" size={17} />
            </a>
          </nav>
        </StudioDialog>
      )}
    </>
  );
}
