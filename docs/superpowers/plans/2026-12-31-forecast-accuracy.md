# 예측 바로잡기 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 예상 일정이 마감일이 아니라 접수 시작일을 가리키게 하고, 갈라진 대회와 모순된 정보를 없앤다.

**Architecture:** 묶음 이름 규칙(`lib/text.ts`), 저장된 이름 옮기기(`lib/db.ts`), 접수 기간 읽기(`lib/collect.ts`), 예상 계산(`lib/forecast.ts`)만 고친다. 화면과 알림은 같은 자료형을 그대로 받는다.

**Tech Stack:** TypeScript, Node 22+ 내장 테스트, libSQL, cheerio. 새 의존성 없음.

**Spec:** `docs/superpowers/specs/2026-12-31-forecast-accuracy-design.md`

## Global Constraints
- `lib/ics.ts`와 화면은 바꾸지 않는다. 예외는 `app/policy/page.tsx`의 접수 기간 확인 문장 하나다.
- 같은 사이트 요청 간격 1.5초(`REQUEST_GAP_MS`), 한 단계에 공고 12건(`PERIODS_PER_STEP`)을 유지한다.
- 저장된 이름 옮기기는 건별 수정이 아닌 SQL 문장으로 한다.
- 테스트: `node --experimental-strip-types --no-warnings --test test/*.test.ts`, 형식 검사: `tsc --noEmit`.

## Review Focus
1. 띄어쓰기가 다른 두 공고를 모두 저장하고 메모를 적은 사람 → 메모가 사라지지 않는다 (Task 1)
2. 시작일을 채웠더니 해마다 크게 다른 대회 → 마감일 예상으로 돌아간다 (Task 3)
3. 삭제된 공고(위비티는 200 응답에 "이미 삭제된 데이터입니다"만 보여 줌)가 여러 건 → 뒤의 공고를 계속 읽는다 (Task 3)
4. 한 해에 두 기수를 뽑는 모집("7기", "9기") → 다음은 "11기" (Task 2)
5. 기수가 줄거나 그대로인 "1기 추가모집" → 숫자를 지어내지 않는다 (Task 2)

---

### Task 1: 띄어쓰기로 갈라진 대회 합치기
**Files:** `lib/text.ts`, `lib/majors.ts`, `lib/db.ts`, `lib/view.ts` / Test: `test/forecast.test.ts`, `test/institutions.test.ts`

**Interfaces:** `seriesKey(title: string): string`은 공백 없는 문자열을 돌려준다. `MAJORS_VERSION`은 묶음 규칙이 바뀌면 함께 바뀐다. `rekey`는 먼저 모든 표의 묶음 이름에서 공백을 뺀다.

- [x] `seriesKey('2025 COSS 차세대 반도체 MCU 응용 경진대회') === seriesKey('2026 COSS 차세대반도체 MCU 응용경진대회')` 실패 확인 후 구현
- [x] 옮기기 테스트: 학교 공고, 저장, 숨김의 옛 이름이 모두 옮겨지고, 겹칠 때 메모가 있는 저장 항목은 남는다
- [x] `lib/view.ts`의 캐시 이름을 올려 옛 이름이 15분간 남지 않게 한다

### Task 2: 마감일과 기수
**Files:** `lib/forecast.ts` / Test: `test/forecast.test.ts`

**Interfaces:** `nextTitle(title: string, years: number, perYear?: number | null): string`. `perYear`는 한 해에 오르는 회차(기본 1), `null`이면 회차를 뺀다.

- [x] `f.deadline`이 `f.end`보다 늦지 않으면 `null`
- [x] `nextTitle('LH 청년기자단 11기 모집', 1) === 'LH 청년기자단 12기 모집'`, `nextTitle('기자단 1기 추가모집', 1, null) === '기자단 추가모집'`
- [x] 기록이 7기→9기면 다음은 11기

### Task 3: 접수 시작일 채우기
**Files:** `lib/db.ts` (`withoutPeriod`), `lib/parse.ts`, `lib/collect.ts` (`collectPeriods`), `lib/forecast.ts` / Test: `test/institutions.test.ts`, `test/forecast.test.ts`

- [x] `collectPeriods(which: 'open' | 'repeating' | 'others')`: `others`는 해마다 열리는 일반 주최 공고. 지난 목록을 다 읽은 뒤에 열고, 한 번뿐인 일반 공고는 열지 않는다
- [x] 읽을 수 없는 공고만 남으면 멈춘다. 같은 쪽을 되풀이해 요청하지 않는다
- [x] 아직 접수 중인 해마다 여는 공고도 연다
- [x] `lib/parse.ts`의 `wevityRemoved(html: string): boolean`으로 삭제된 공고를 알아보고, 읽은 것으로 적어 다시 묻지 않는다
- [x] 시작일로 예상할 수 없으면 마감일로 예상한다
- [x] `lib/db.ts`의 `REPEATING`: 한 해는 시작일, 다른 해는 마감일만 있어도 해마다 열리는 대회로 남는다

### Task 4: "작년 이맘때" 계산 (재 보고 뺌)
이듬해 다시 열린 것을 찾은 비율이 46%라서 넣지 않는다. 근거는 설계 문서의 "하지 않는 것"에 있다.

### Task 5: 확인
- [x] 전체 테스트, 형식 검사, 제품 빌드
- [x] 같은 자료에 고치기 전후 코드를 돌려 숫자를 비교
- [x] `README.md`의 외부 공고 설명을 실제 동작에 맞춤
