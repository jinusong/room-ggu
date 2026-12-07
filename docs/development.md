# 개발·모델·배포 참고

[README로 돌아가기](../README.md) · [개발 규칙](../AGENTS.md) · [최신 검증 기록](verification.md)

README에서 분리한 기술 설명입니다. 아래 실행 명령은 저장소 루트에서 실행합니다. 모델 목록·크기는 `src/app/models.js`, 실제 확인한 범위는 검증 기록을 따릅니다.

## 로컬 모델과 개인정보

기본은 모델이 해석하고, 규칙은 모델을 쓸 수 없을 때의 대체 경로입니다.

- **상담 모델(기본):** 컴퓨터에서는 사이트를 열면 WebGPU가 있는 브라우저에서 Gemma 4 E2B(`gemma-4-E2B-it-q4f16_1-MLC`, 약 2.8GB)를 WebLLM으로 자동 준비합니다. f16을 지원하지 않는 GPU에서도 같은 모델의 f32 빌드를 씁니다. 준비되면 모델이 문장마다 의도, 동작, 가구, 공간 유형, 크기 느낌, 색, 다음 도구, 답을 JSON으로 정합니다.
- **모델 고르기:** 대화 머리의 CPU 버튼이나 입력창의 **이 기기의 AI**에서 고릅니다. 첫 다운로드 안내에서도 모델을 바꿀 수 있습니다. 직접 고른 모델과 끄기 설정은 다음 방문에도 유지합니다.

  | 모델               | 다운로드 | GPU 메모리(f16~f32) |
  | ------------------ | -------- | ------------------- |
  | Gemma 4 E2B (기본) | 약 2.8GB | 약 3.4~3.9GB        |
  | Qwen3 0.6B         | 약 350MB | 약 1.4~1.9GB        |
  | Gemma 3 1B         | 약 600MB | 약 0.7GB(f16)       |
  | Qwen3 1.7B         | 약 1.1GB | 약 2.0~2.6GB        |

  Gemma 3 1B는 f16이 없는 기기에서 Qwen3 0.6B로 실행하며 실제 이름과 크기를 받기 전에 알립니다. 모델 크기만으로 상담 품질을 보장하지 않습니다. [실제 모델 QA](verification.md)에서 확인한 범위를 볼 수 있습니다.

- **다운로드 시작:** 설정, 실행 파일, 토크나이저, 가중치를 병렬로 받습니다. 가중치를 받기 위해 GPU 초기화나 토크나이저 처리가 끝나길 기다리지 않습니다. 최대 네 조각을 동시에 받고, 조각을 다 받기 전에도 실제 전송량을 표시합니다. 완료한 조각은 WebLLM 캐시에 보관해 다음 방문이나 재시도에 재사용합니다. 연결 중에는 0% 대신 연결 상태를 알립니다.
- **받기 전에 묻기(휴대 기기):** 휴대폰이나 태블릿에서 처음 열면 “상담 모델을 먼저 받아야 해요”라는 팝업이 모델 이름과 크기(기본 약 2.8GB), 보관 위치를 알려 줍니다. **모델 받기**를 눌러야 받기 시작하고, 누르기 전에는 모델 파일을 요청하지 않습니다. **나중에**를 고르면 규칙으로 상담하며, 대화 위쪽의 **모델 받기**로 언제든 다시 받을 수 있습니다. 받다 만 모델이 있으면 남은 양만 알려 주고 이어서 받습니다. 사진 판별 모델도 휴대 기기에서는 저절로 받지 않고 크기를 적어 둔 단추를 눌러야 받습니다.
- **준비 알림:** 모델을 받거나 준비하는 동안 화면 위 가운데에 먹색 캡슐이 떠서 “상담 모델 받는 중 43%”처럼 한 줄로 알립니다. 누르면 아래로 펼쳐져 모델 이름, 크기, 받은 양과 **취소하고 모델 끄기**를 보여 줍니다. 처음 받을 때는 펼쳐진 채 나타났다가 잠시 뒤 접힙니다. 화면을 막지 않으므로 그동안에도 규칙으로 상담을 이어 갑니다. 준비가 끝나면 완료를 알리고 사라지며, 실패하면 이유와 **다시 시도**를 보여 줍니다. 사진 판별 모델도 같은 캡슐로 알립니다.
- **앱의 검증:** 숫자 치수는 모델이 아니라 문장에서 직접 읽어 그대로 둡니다. 문장에 적힌 가구나 공간 이름과 모델 선택이 어긋나면 문장을 따르고, 말하지 않은 속성(벽, 바닥, 가구 색, 공간 유형)과 문장에 없는 동작(삭제, 비우기 등)은 실행하지 않습니다. 바로잡은 내용은 답 아래에 “Gemma가 해석, 앱이 1곳 바로잡음”으로 펼쳐 볼 수 있습니다(`src/app/interpret.js`).
- **규칙(대체):** 모델이 준비 중이거나, 꺼 뒀거나, WebGPU가 없거나, 답이 25초 넘게 늦거나 형식이 틀리면 규칙 계획기(`src/app/planner.js`)가 처리합니다. 답 아래에 “상담 모델 준비 중이라 규칙으로 처리”처럼 이유를 적습니다. 데이터 절약 모드나 메모리 4GB 미만 기기에서는 자동으로 켜지 않고, 대화 머리의 이름 아래에서 켜거나 끌 수 있습니다.
- **사진과 설명 함께 보내기:** 사진을 붙이고 “이거 가로 140cm 깊이 210cm 높이 80cm로”처럼 설명을 보냅니다. SigLIP이 종류를 고른 뒤 같은 초안에 설명을 반영합니다. 확신이 낮으면 설명을 보관하고 후보를 고른 뒤 반영합니다. Gemma가 준비됐으면 상담 모델이 설명을 해석하고, 아직 받는 중이면 규칙이 처리합니다. Gemma와 SigLIP은 별도 Worker라 다운로드, 취소, 오류가 서로를 멈추지 않습니다. 휴대 기기는 사진 판별 버튼을 눌러야 처음 모델을 받습니다.
- **사진 판별:** SigLIP base(Transformers.js)가 사진과 20가지 가구 이름을 비교합니다. f16 GPU에서는 4비트 가중치(약 150MB), 아니면 CPU용 8비트(약 210MB)를 씁니다. 후보 점수가 70% 이상이면 1순위로 초안을 만들고, 아니면 후보 3개를 버튼으로 보여줍니다. 이 점수는 정답 확률이 아닙니다. 사진으로 cm를 재지는 않습니다.
- 처음 한 번 공개 저장소에서 모델을 내려받고 브라우저 캐시에 보관될 수 있습니다. 추론은 Web Worker에서 하며 사진과 대화는 추론 서버로 보내지 않습니다.

## 생성형 UI

앱은 미리 만든 구성요소 가운데서 도구를 고릅니다. 앱이 렌더링하는 컴포넌트는 `src/ui-schema.js`의 `SURFACE_KINDS` 21가지입니다. 모델은 다음에 보여줄 도구(방 3가지, 가구 3가지)와 동작(가구 고르기, 공간 목록, 저장 등 열기)을 허용 목록의 문자열로 고르고, 앱이 검증해 `src/ui/surfaces.jsx`의 자체 컴포넌트에 실제 상태를 연결합니다. 키 비교와 집 전체 도면은 직접 여는 앱 도구입니다. 모델이 만든 HTML, CSS, JavaScript는 실행하지 않습니다.

문장에 “벽”, “색”, “가로 120cm”처럼 도구를 정하는 단어가 분명한데 모델이 다른 도구를 고르면 앱이 그 단어에 맞는 도구로 바꾸고 바로잡은 내용에 남깁니다.

v5.9부터 **A2UI 1.0 공식 코어**와 룸꾸 전용 카탈로그로 도구를 연결합니다. 모델의 간결한 명령은 유지하고, 검증한 도구 명세를 앱이 A2UI 메시지로 바꿉니다. 공식 MessageProcessor와 NodeResolver가 도구와 바인딩을 해석하고 기존 Preact 카드가 렌더링합니다. 접힌 카드 다시 열기는 A2UI 이벤트로 전달합니다. 치수 입력, 드래그, 배치 검증은 기존 앱 연산이 맡습니다. [공개 카탈로그](https://jinusong.github.io/room-ggu/a2ui/catalog.json), [연결 구조와 범위](a2ui.md).

## 구조

| 경로                                                                       | 역할                                                                                                                |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `src/catalog.js`, `src/data.js`                                            | 가구와 공간 카탈로그(욕실, 주방, 반려동물, 식물, 아이, 운동 포함 93종), 저장 형식 v5 검증과 v1~v4 이전, 경계와 충돌 |
| `src/avatar.js`, `src/seating.js`, `src/avatar-three.js`                   | 키, 자세, 가구 참조, 앉는 면과 눕는 면, 같은 축척의 아바타 모형                                                     |
| `src/app/design.js`                                                        | 집 전체 상담 계약, 공간 구성, 가구 구성, 테마 검증                                                                  |
| `src/app/house-layout.js`                                                  | 집 전체 초안의 방 나누기와 문 규칙(침실끼리나 침실과 주방은 잇지 않고, 공용 욕실은 공용 공간에 붙임)                |
| `src/app/models.js`, `src/ui/ModelIsland.jsx`                              | 상담 모델 후보와 크기, 받는 중과 준비 중을 알리는 방 위 캡슐                                                        |
| `src/floorplan.js`, `src/house.js`                                         | 집 전체 2D 도면, 공간 위치, 공유 벽, 중첩, 문 설정(위치, 폭, 방향, 막기), 벽의 `+` 자리와 미리 보기                 |
| `src/house-geometry.js`, `src/house-three.js`                              | 전체 3D의 공유 벽, 문 개구부, 가구 좌표, 화장실 설비의 배치 초안 자리                                               |
| `src/estimator.js`, `src/room-consult.js`                                  | 문장에서 가구와 방 치수, 단서 읽기, 모델 크기 단서 적용                                                             |
| `src/app/interpret.js`                                                     | 기본 경로: 모델 JSON → 계획. 숫자, 이름, 말하지 않은 속성 검증                                                      |
| `src/app/planner.js`                                                       | 대체 경로: 규칙으로 문장 하나 → 바꿀 내용, 도구, 다음 칩                                                            |
| `src/app/ops.js`                                                           | 검증된 상태 연산, 빈자리 찾기, 변경 내역                                                                            |
| `src/app/model-turn.js`, `src/app/photo.js`                                | 모델 답 문장 거르기, 사진 점수 → 후보                                                                               |
| `src/app/store.js`                                                         | 대화, 초안, 선택, 실행 취소, 저장, 모델 상태                                                                        |
| `src/a2ui-catalog.js`, `src/a2ui.js`, `src/ui/A2uiSurface.jsx`             | A2UI 1.0 카탈로그, 공식 코어의 메시지, 바인딩, 이벤트, Preact 렌더러 연결                                           |
| `src/ui/`                                                                  | Preact 화면: 상담 대화 열(`Sheet`, `Thread`, `Composer`), 방 위 도구(`Stage`), 생성형 컴포넌트                      |
| `src/scene.js`, `src/plan.js`, `src/furniture.js`, `src/furniture-more.js` | 3D 모형, 2D 평면도, 파라메트릭 가구(주방, 반려동물, 식물, 아이, 운동 가구는 `furniture-more.js`)                    |
| `src/ai.js`, `src/ai-worker.js`                                            | 브라우저 Worker의 WebLLM(상담)과 Transformers.js(사진)                                                              |
| `eval/photo/`                                                              | 실제 사진 118장 판별 평가(사진 목록, 실행, 채점, 결과)                                                              |

## 실행

Node.js 22 이상에서:

```sh
npm ci
npm run dev
npm run verify      # 스킬 연결, 문법, 단위 테스트, 정적 빌드
npm run test:e2e    # Chrome 브라우저 회귀 테스트
BROWSER=firefox npm run test:e2e   # Firefox (webkit도 같은 방식)
npm run format:check
npm run preview
```

실제 모델 평가(WebGPU가 있는 Chrome, `npm run dev`를 띄운 뒤):

```sh
node eval/photo/fetch-images.mjs                  # 평가 사진 118장 내려받기
node eval/photo/run.mjs --device webgpu           # SigLIP 판별 → results/siglip-gpu.json
node eval/photo/score.mjs results/siglip-gpu.json --split test
node eval/chat/run.mjs                            # Gemma 4 E2B에 문장 18개 → results/gemma.json
MODEL=large HEADLESS=1 node eval/chat/run.mjs http://127.0.0.1:5173/ results/gemma4-e2b.json   # Gemma 4 E2B
MODEL=light F16=off HEADLESS=1 node eval/chat/run.mjs http://127.0.0.1:5173/ results/qwen3-f32.json # 가벼운 모델의 f32 후보
```

로컬 브라우저 테스트는 설치된 Chrome을, CI는 Playwright Chromium을 씁니다. Firefox와 WebKit은 `npx playwright install firefox webkit`으로 받은 뒤 돌립니다. `dist/`는 서버 없이 배포되는 정적 결과물이며 모델 가중치는 저장소에 넣지 않습니다.

실제 모델의 집 전체와 가구 40종 상담은 다음으로 반복합니다. 모델 파일을 처음 받는 시간과 저장 공간이 필요합니다. 결과 JSON에는 실제 모델 이름, 원시 응답, 규칙 대체 여부, 시간, 성공 조건을 남깁니다.

```bash
npm run build
npm run preview -- --port 4180
# 다른 터미널. MODEL은 large / light / qwen / balanced
MODEL=large CATALOG=1 npm run test:models -- http://127.0.0.1:4180/ eval/chat/results/full-qa-large.json
```

## Codex와 Claude Code 공용 파이프라인

이 저장소를 두 도구의 작업 폴더로 열면 `AGENTS.md`와 `CLAUDE.md`가 같은 제품 규칙을 연결합니다.

| 스킬                  | 역할                                                                             |
| --------------------- | -------------------------------------------------------------------------------- |
| `room-ggu-pipeline`   | 기획 → 구현 → 설계 규칙 → 디자인 → 문구 → 검증 → 배포                            |
| `answer-me-with-html` | 기능 흐름, 구조, 기획을 한 페이지로 설명                                         |
| `open-design`         | 상태 다섯 가지, 접근성, 모션, 타이포그래피 규칙 대조 (OpenDesign의 craft 규칙집) |
| `unslop`              | 간격, 아이콘, 레이아웃, 색, 타이포그래피, 렌더링 검토                            |
| `humanize-korean`     | 한글 UI, 오류, 문서 문구의 번역투와 AI 티 점검 (im-not-ai)                       |
| `humanizer`           | 영문 문구를 자연스럽고 구체적으로 수정                                           |

Codex: `$room-ggu-pipeline`, Claude Code: `/room-ggu-pipeline`. 원본은 `.agents/skills/`, Claude 경로는 `.claude/skills/`의 상대 심볼릭 링크입니다. 정확한 버전은 `skills-lock.json`에 고정했습니다.

기획 페이지 다시 만들기:

```sh
node .agents/skills/answer-me-with-html/scripts/am.mjs render docs/product-plan.md -o docs/product-plan.html --no-open
```

디자인 점검에 쓴 **unslop by Damir Sokolovsky (@heydamir), CC BY 4.0**를 비롯한 출처는 [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md)에 있습니다. 글꼴은 Pretendard(OFL, jsDelivr)와 JetBrains Mono(OFL, @fontsource)입니다.

## 배포

`main`에 푸시하면 GitHub Actions가 단위 테스트와 빌드를 통과한 뒤 바로 GitHub Pages에 배포합니다. 브라우저 테스트는 같은 실행에서 따로 돌고, 실패하면 Actions에 실패로 표시되지만 이미 배포한 사이트는 되돌리지 않습니다. 제출이나 시연 전에는 Actions의 e2e 작업이 통과했는지 확인하세요. `base: './'`로 `/room-ggu/` 하위 경로를 지원하고, 배포 버전은 `version.json`의 커밋으로 확인합니다. 비밀키, 백엔드, 회원가입은 필요하지 않습니다.
