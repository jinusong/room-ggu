import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Icon } from '../ui/icons.js';
import { Action, Choice } from './components.jsx';
import { StepNav } from './task-components.jsx';
import './pattern-library.css';

const PATTERNS = [
  { id: 'measure', name: '치수 기록', icon: 'ruler', parts: 'Measure · Choice' },
  {
    id: 'steps',
    name: '단계 이동',
    icon: 'rows-3',
    parts: 'StepNav',
    note: '다음 단계로 이동한 뒤 이전 질문으로 돌아가 선택한 답을 확인하세요.',
  },
];
export function isPatternHash(hash) {
  return PATTERNS.some((p) => 'pattern-' + p.id === hash);
}
const byHash = () => PATTERNS.find((p) => location.hash === '#pattern-' + p.id)?.id || 'measure';

const steps = [
  { id: 0, title: '가구 선택' },
  { id: 1, title: '확인' },
  { id: 2, title: '완료' },
];
function StepExample() {
  const [step, setStep] = useState(0),
    [kind, setKind] = useState('침대');
  const heading = useRef(null),
    entered = useRef(false);
  useLayoutEffect(() => {
    if (entered.current) heading.current?.focus();
  }, [step]);
  function move(next) {
    entered.current = true;
    setStep(next);
  }
  return (
    <>
      <StepNav label="가구 준비 단계 예시" steps={steps} current={step} onSelect={move} />
      <h4 tabIndex={-1} ref={heading}>
        {['어떤 가구를 준비하나요?', kind + ' 선택을 확인하세요', kind + ' 선택을 마쳤어요'][step]}
      </h4>
      {step === 0 && (
        <fieldset class="rg-inline-choices" aria-label="예시 가구">
          {['침대', '책상'].map((name) => (
            <Choice
              key={name}
              name="rg-pattern-step"
              checked={kind === name}
              label={name}
              onChange={() => setKind(name)}
            />
          ))}
        </fieldset>
      )}
      <Action onClick={() => move(step === 2 ? 0 : step + 1)}>
        {['다음', '선택 완료', '다시 고르기'][step]}
      </Action>
    </>
  );
}
export function PatternLibrary({ children }) {
  const [selected, setSelected] = useState(byHash);
  useEffect(() => {
    const update = () => {
      if (isPatternHash(location.hash.slice(1)) || location.hash === '#patterns')
        setSelected(byHash());
    };
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  const demos = {
    steps: <StepExample />,
  };
  return (
    <section id="patterns" class="sg-main-section">
      <div class="sg-section-heading">
        <div>
          <h2>룸꾸 패턴</h2>
          <p>실제 화면에서 쓰는 조작을 골라 보세요.</p>
        </div>
      </div>
      <nav class="rg-pattern-picker" aria-label="사용 패턴">
        {PATTERNS.map((p) => (
          <a
            key={p.id}
            id={'pattern-' + p.id}
            aria-controls={'demo-' + p.id}
            href={'#pattern-' + p.id}
            aria-current={selected === p.id ? 'true' : undefined}
            onClick={(e) => {
              if (e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
                e.preventDefault();
                if (location.hash !== '#pattern-' + p.id)
                  history.pushState(null, '', '#pattern-' + p.id);
                setSelected(p.id);
              }
            }}
          >
            <Icon name={p.icon} size={18} />
            <span>{p.name}</span>
          </a>
        ))}
      </nav>
      {PATTERNS.map((p) => (
        <div
          key={p.id}
          id={'demo-' + p.id}
          hidden={selected !== p.id}
          class="rg-pattern-pane"
          role="region"
          aria-label={p.name}
        >
          {p.id === 'measure' ? (
            children
          ) : (
            <>
              <header>
                <h3>{p.id === 'compare' ? '과천 S12의 두 주택형' : p.name}</h3>
                <p>{p.note}</p>
                <code class="rg-part-names">{p.parts}</code>
              </header>
              <div class="rg-demo">{demos[p.id]}</div>
            </>
          )}
        </div>
      ))}
    </section>
  );
}
