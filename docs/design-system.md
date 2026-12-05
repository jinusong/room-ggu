# 룸꾸 디자인 시스템

[실제 컴포넌트를 조작해 보기](https://jinusong.github.io/room-ggu/?view=design-system)

공고를 읽다가 도면으로 이동해도 사용자가 배운 조작법은 이어져야 한다. 파란 버튼은 저장하거나 다음으로 가는 행동에, 노란 줄자는 직접 정한 치수에 쓴다. 공고의 읽기 면은 푸른 회색, 도면 작업대의 바탕은 따뜻한 종이색이다. 두 화면이 같은 글자 위계, 상태 표시, 포커스 규칙을 공유한다.

![가이드의 치수 표시와 실제 과천 S12 16A에서 가로만 입력한 화면](screenshots/design-system.webp)

## 어떤 구조를 택했나

색·글자·부품을 나열한 시안과, 가구를 고른 뒤 치수를 확인하고 저장하는 시안을 실제 크기로 비교했다. 색상을 찾으려는 팀원은 첫 안에서 바로 찾을 수 있었고, 치수를 잘못 입력한 뒤 고치는 과정은 두 번째 안에서만 확인할 수 있었다. 가이드에는 [기본](https://jinusong.github.io/room-ggu/?view=design-system#foundations)과 [구성요소](https://jinusong.github.io/room-ggu/?view=design-system#components)로 바로 가는 목차를 두고, [룸꾸 패턴](https://jinusong.github.io/room-ggu/?view=design-system#patterns)에서 실제 부품을 조합해 쓴다. 예시에서 저장한 가구는 이 브라우저의 가이드에서만 다시 열린다.

## 사용자 행동으로 찾는 패턴

[패턴 목록](https://jinusong.github.io/room-ggu/?view=design-system#patterns)에서 한 가지를 고르면 그 예시만 열린다. 주소를 복사하면 같은 패턴을 다시 열 수 있다. 공고 검색과 답변 수정은 예시 데이터로 연습한다. 주택형 비교의 배치 링크는 실제 도면으로 이동한다.

| 패턴 | 제품에서 쓰는 자리 | 확인할 동작 |
| --- | --- | --- |
| [공고 찾기](https://jinusong.github.io/room-ggu/?view=design-system#pattern-search) | 공고명·지역 검색과 도면 필터 | 결과가 없을 때 검색어와 필터를 각각 풀고 해당 조작으로 초점을 돌린다. |
| [단계 이동](https://jinusong.github.io/room-ggu/?view=design-system#pattern-steps) | 자가진단 단계 표시 | 앞 단계 답변을 보존하고, 아직 가지 않은 단계는 다음 행동을 통해 연다. |
| [결과에서 수정](https://jinusong.github.io/room-ggu/?view=design-system#pattern-review) | 진단 결과의 항목별 확인 | 확인할 항목만 보고 해당 답변으로 돌아간다. |
| [남은 준비 확인](https://jinusong.github.io/room-ggu/?view=design-system#pattern-checklist) | 입주 준비 체크리스트 | 완료 수와 남은 항목을 함께 본다. 키보드로 체크한 뒤 다음 항목을 이어서 고른다. |
| [주택형 비교](https://jinusong.github.io/room-ggu/?view=design-system#pattern-compare) | 공고에 연결된 도면이 둘 이상인 경우 | 같은 축척으로 그리고 공식 전용면적과 추정 배치 구역을 구분한다. |
| [도면 정보 열기](https://jinusong.github.io/room-ggu/?view=design-system#pattern-details) | 도면 정보 창 | 작은 화면에서는 아래에서 열고, 닫으면 열었던 버튼으로 돌아간다. |
| [치수 기록](https://jinusong.github.io/room-ggu/?view=design-system#pattern-measure) | 가구 치수 확인과 저장 | 제안값과 직접 확인한 값의 출처를 표시한다. |

주택형 비교에서 가구 치수를 입력하면 두 도면 모두 같은 축척과 같은 입력을 쓴다. 결과는 먼저 한 줄로 읽고, 도면 위에서 함께 놓인 위치를 확인한다. 두 가구를 각각 놓은 예시만 찾으면 해당 주택형 안에서 침대와 책상을 전환한다. 치수를 바꾸면 이전 그림을 거둔다. [가구 비교 화면](https://jinusong.github.io/room-ggu/?tool=furniture-fit)

![단계 표시와 체크 진행률, 주택형 비교표, 도면 정보 창](screenshots/product-patterns.webp)

## 무엇을 어디에서 바꾸나

| 변경 | 원본 | 화면에서 맡는 일 |
| --- | --- | --- |
| 색·글꼴·간격·반경·조작 높이 | [tokens.css](../src/design/tokens.css) | 구체적인 색 값과 역할 이름, 안내 화면과 작업대의 표면 색을 정의한다. |
| 키보드·레이블·상태와 모양 | [components.jsx](../src/design/components.jsx) · [components.css](../src/design/components.css) | 실제 제품과 예시가 같은 Preact 컴포넌트를 렌더한다. |
| 예시와 사용 맥락 | [SystemPage.jsx](../src/design/SystemPage.jsx) | 선택·오류·저장처럼 사용자가 직접 바꿔 볼 상태를 담는다. |
| 도면의 재질·가구 치수·자격 판정 | [제품 설계 방향](design-direction.md) | UI의 색이나 크기를 고쳐도 실제 방의 크기, 저장한 수치, 판정 기준은 제품 데이터가 결정한다. |

색을 쓸 때는 `--rg-action`, `--rg-surface`, `--rg-text-muted`처럼 용도가 있는 변수를 고른다. 예를 들어 공고의 회색 보조 글자는 작업대에서도 읽을 수 있어야 한다. 바탕을 바꿀 때는 `data-rg-theme="guide"` 또는 `"workshop"`을 영역에 붙인다. 미리보기 때문에 앱 전체의 테마나 사용자의 저장값을 바꾸지 않는다.

## 화면을 조립하는 일곱 가지 기본 부품

| 부품 | 사용하는 때 | 지켜야 할 동작 |
| --- | --- | --- |
| `Action` | 다음 단계, 배치, 저장, 취소, 삭제 | 대표 행동은 `primary`, 같이 놓는 보조 행동은 `secondary`나 `quiet`, 파괴적인 행동은 `danger`를 쓴다. 주소 이동에는 `href`, 폼 제출에는 `type="submit"`을 준다. |
| `FilterButton` | 결과 범위나 현재 보는 목록을 고를 때 | 누른 상태를 `selected`로 전달한다. 서로 관련된 필터를 이름 있는 그룹으로 묶는다. |
| `Field` | 입력·선택과 설명, 입력 오류 | 레이블과 설명을 컨트롤에 연결한다. 검사는 제품에서 수행하고, 오류에는 사용자가 고칠 수 있는 범위와 단위를 적는다. |
| `Choice` | 대학생·청년처럼 하나만 선택할 때 | 같은 `name`과 그룹 이름을 준다. 화살표로 선택하고, 선택 여부는 라디오 표시와 테두리로 읽는다. |
| `StatusTag` | 접수 상태처럼 짧은 상태 표시 | 원래 상태 이름을 표시한다. 색만으로 접수 여부나 자격을 알려 주지 않는다. |
| `Notice` | 불러오는 중, 빈 결과, 실패·복구 안내 | 무엇이 일어났는지를 쓰고, 복구할 수 있으면 실제 행동을 연결한다. 비동기 안내는 상황에 맞춰 `role="status"` 또는 `"alert"`를 지정한다. |
| `Measure` | 입력·저장한 치수 또는 제안된 기본값 | 직접 정한 값은 `recorded`로 노란 실선, 초안은 `draft`로 점선을 쓴다. 숫자 옆에 단위와 출처를 읽을 수 있게 둔다. |

```jsx
<Field label="침대 가로 (cm)" help="직접 잰 길이를 입력하세요." error={widthError}>
  {({ id, describedBy, invalid }) => (
    <input id={id} aria-describedby={describedBy} aria-invalid={invalid}
      inputMode="decimal" value={width} onInput={e => setWidth(e.currentTarget.value)} />
  )}
</Field>
<Action type="submit">치수 저장</Action>
```

## 작업용 부품 열 가지

[컴포넌트 카탈로그](https://jinusong.github.io/room-ggu/?view=design-system#components)에서 부품을 조작하고 연결된 제품 패턴을 열 수 있다. [작업용 부품 원본](../src/design/task-components.jsx)과 [스타일](../src/design/task-components.css)을 함께 관리한다.

| 부품 | 선택 기준 |
| --- | --- |
| `SearchField` · `ScopeBar` | 검색어를 입력할 때와 정해진 범위를 고를 때 쓴다. 결과가 비어도 현재 조건을 화면에 남긴다. |
| `StepNav` | 순서가 있는 작업에서 현재·이전·다음 단계를 구별한다. 선택 단계는 제품이 실제로 사용할 때만 전달한다. |
| `ReviewRow` | 항목명·상태·이유를 한곳에 놓고, 고칠 수 있는 행에 수정 행동을 붙인다. |
| `CheckRow` · `TaskProgress` | 완료 여부는 체크박스로, 완료 수와 전체 수는 같은 원본에서 계산해 글자와 진행 막대로 표시한다. |
| `Disclosure` · `ComparisonTable` | 비교는 필요할 때 펼친다. 표의 각 행에 항목명, 각 열에 주택형처럼 비교할 대상을 적는다. |
| `DialogPanel` · `FactList` | 현재 맥락 위에 상세 정보를 연다. 날짜·면적·출처처럼 짝을 이루는 사실은 항목명과 값으로 표시한다. 포인터로 창을 열 때도 트리거에 먼저 초점을 둔다. |

## 글자와 배치

- 한글 화면은 기기에 설치된 한글 산세리프를 우선한다. 치수는 고정폭 숫자와 단위를 함께 쓴다. 보조 설명·레이블·본문·제목·표제의 다섯 역할을 기준으로 잡고, 입력 글자는 휴대폰에서 16px 이상으로 둔다.
- 간격은 4·8·12·16·24·32·48px를 기준으로 잡는다. 같은 질문의 설명은 가까이, 다음 질문은 더 멀리 둔다. 작은 상태표시는 4px, 입력과 버튼은 8px, 큰 면은 16px 반경을 쓴다.
- 아이콘은 기존 Lucide 집합을 쓴다. 아이콘만 있는 버튼에는 동작 이름을 붙인다. 화면에 함께 있는 장식 아이콘은 스크린 리더가 반복해서 읽지 않게 한다.
- 공용 버튼은 최소 44px 높이다. 밝은 화면에서는 파란 포커스 테두리, 어두운 도면 머리글에서는 흰 테두리를 쓴다. 좁은 화면에서 긴 한글이 두 줄이 되면 높이가 늘어난다. 평면도 안의 가구와 실제 치수는 이 간격 척도로 반올림하지 않는다.

## 실제 화면에서 찾아보기

| 화면 | 공용 부품을 쓰는 자리 |
| --- | --- |
| 공고 목록 | 자가진단 시작, 도면 필터, 검색과 접수 상태, 목록 읽기 실패 후 재시도 |
| 자가진단과 준비 기록 | 신청 유형 선택, 소득·자산 입력 및 오류 복구, 체크리스트, 가구 치수 메모 |
| 행복주택 도면 | 가구 추가·목록 전환, 가로·깊이의 출처, 배치하기, 추정 여유폭 |
| 자유 편집기 | 방 편집의 저장·취소, 상담이나 도면 편집 도구에서 보여 주는 치수 |

도면의 선택 손잡이, 가구 재질과 3D 표현은 작업 공간의 자체 규칙을 따른다. 가구를 고르는 목록과 치수 입력 폼에서는 다른 화면과 같은 행동·치수 토큰을 쓴다.

## 팀에서 변경할 때

새 화면에는 먼저 같은 역할의 부품을 찾아 쓴다. 기본 동작이 달라지면 제품 속 한 자리와 가이드의 예시를 함께 고친다. 컴포넌트 CSS에는 색을 직접 기입하지 않고 역할 토큰을 쓴다. 제품 CSS는 배치와 도면 표현을 소유한다. 기존 파일의 변수 이름은 일부 화면에서 공용 토큰을 가리키는 별칭으로 쓴다.

키보드 포커스, 선택, 입력 오류와 복구를 확인하고 320px 휴대폰에서 긴 문구를 본다. `npm run verify`는 공용 토큰 참조를 검사한다. 빌드한 뒤 `npm run test:e2e -- tests/design-system.spec.js tests/product-patterns.spec.js`로 실제 제품과 가이드의 테마·조작을 비교할 수 있다.
