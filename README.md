# WFG_Notes

우리금융그룹 스포츠마케팅 업무용 노트 사이트 (GitHub Pages + GitHub Actions)

- 접속 비밀번호: `1234` (`assets/config.js` 에서 변경)
- 메뉴: 캘린더 | To-Do-List | 후원선수 성적 | 관련뉴스 | 기타정보

## 구성

| 경로 | 역할 |
|---|---|
| `index.html`, `assets/` | 사이트 (서버 없이 동작하는 정적 페이지) |
| `assets/config.js` | 저장소 이름, 비밀번호, 담당자 목록 |
| `data/players.json` | 후원선수 명단 + 영문 이름(리더보드 매칭용) |
| `data/notes.json` | To-Do · 일정 · 게시판(기타정보) (팀 공유 데이터) |
| `data/season.json` | 2026 전 투어 일정 + 대회별 후원선수 순위·타수·상금 (매일 07:00) |
| `data/season_scraped.json` `live_extra.json` | KPGA·아시안투어·JGTO·근대5종 수집 원본 / KPGA·JGTO 실시간 |
| `data/schedule.json` `results.json` `news.json` `alerts.json` | 출전명단·실시간 성적·뉴스·알림 (Actions가 갱신) |
| `scripts/scrape.mjs` | KPGA·아시안투어·JGTO·UIPM 공식 사이트 수집 (헤드리스 브라우저) |
| `scripts/season.mjs` | PGA·LIV·DP월드(ESPN) 수집 + 전체 병합 |
| `scripts/live.mjs` | KPGA·JGTO 진행 중 대회 리더보드 |
| `scripts/update.mjs` | 실시간 성적·Top10 알림·뉴스 (`daily` / `live` / `test YYYYMMDD`) |
| `.github/workflows/update.yml` | 자동 실행 스케줄 |

## 자동 업데이트 스케줄 (KST)

- **매일 07:00** — KPGA · PGA TOUR · LIV · DP World Tour · 아시안투어 · JGTO · 근대5종(UIPM) 일정/성적/상금, 출전명단, 관련뉴스
- **일요일 00:00 ~ 월요일 10:00 매시간** — 진행 중 대회 성적(PGA·DP월드·LIV·KPGA·JGTO) + Top10 알림
  (월요일 오전까지 포함한 이유: 미국 대회 최종라운드가 한국시간 월요일 새벽~오전에 끝남)
- GitHub Actions 예약 실행은 수 분~수십 분 늦어질 수 있음

### 자동 수집 범위 · 한계

- 모든 투어 자동 수집 (직접 등록 불필요)
- **LIV · DP World Tour 개인 상금**: 공개 데이터에 없어 `미제공` 표시
- **JGTO**: 공식 리더보드는 상금 대신 포인트만 제공 → KPGA 공동주관 대회는 KPGA 상금으로 표시
- **KGA(손제이, 아마추어)**: KPGA 대회 출전분만 자동 반영 (KGA 아마추어 대회는 공개 결과 페이지 형식이 일정치 않음)
- **아시안투어**: 시즌 일정·최종 성적은 매일 반영, 진행 중 실시간 성적은 미지원
- 사이트 구조가 바뀌면 해당 투어만 이전 데이터를 유지하고 나머지는 정상 갱신

## Top10 알림 채널

1. **GitHub 알림 (기본)** — Top10 발생 시 Issue 생성 → 저장소 Watch 중인 계정에 메일/모바일 앱 알림
2. **ntfy (권장, 휴대폰 푸시)** — 휴대폰에 ntfy 앱 설치 → 임의의 토픽(예: `wfg-notes-8f3k2`) 구독 →
   저장소 Settings > Secrets > Actions 에 `NTFY_TOPIC` 등록
3. **텔레그램** — `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` 시크릿 등록
4. **브라우저 알림** — 사이트를 열어둔 상태에서 `🔔 브라우저 알림 켜기`

알림 조건: 10위 이내 진입 시 / 새 라운드에서 10위 이내 유지 시 / 최종 10위 이내 마무리 시 (같은 상태는 중복 알림 없음)

## 팀 공유 (To-Do · 일정 · 메모)

각자 브라우저에서 `기타정보 > 공유 설정` 에 GitHub 토큰을 한 번 등록하면 저장 내용이 `data/notes.json` 에 커밋되어 팀 전원에게 공유됩니다.

- 토큰 발급: GitHub > Settings > Developer settings > Fine-grained tokens
  - Repository access: 이 저장소만 / Permissions: **Contents → Read and write**
- 토큰이 없으면 해당 브라우저(localStorage)에만 저장됩니다.

## 주의

- 비밀번호 `1234` 는 화면 진입만 막는 간단한 잠금입니다. **공개(Public) 저장소이면 `data/notes.json` 내용은 누구나 볼 수 있습니다.**
  업무 내용이 민감하면 Private 저장소 + GitHub Pro/Team(Private Pages) 사용을 권장합니다.
- 선수 영문 이름이 리더보드 표기와 다르면 `data/players.json` 의 `aliases` 에 추가하세요.

## 로컬 실행

```
node scripts/serve.mjs          # http://localhost:8080
npm install; npx playwright install chromium   # 최초 1회
node scripts/scrape.mjs; node scripts/season.mjs   # 시즌 전체 재수집
node scripts/update.mjs daily   # 출전명단·실시간·뉴스 갱신
node scripts/update.mjs test 20260409   # 과거 주간 대회로 매칭/순위 점검(저장 안 함)
```


### 후원선수 상금 원화 환산

- 시즌 요약의 총 상금액은 확인된 정규 개인 대회 상금, TOP 10 상금은 그중 공동 10위까지의 상금입니다. 별도 보너스와 예선 상금은 원통화 그대로 대회 상세에 남깁니다.
- 외화 지급액은 대회 공식 종료일이 속한 월의 마지막 영업일, 우리은행 일별환율조회에서 **최초고시(NTC_DIS=B) 매매기준율**을 사용합니다. 원화는 그대로 두고, 100단위 고시 통화는 100으로 나눕니다. 지급 건별로 적용한 값을 합산한 뒤 원 단위로 표시합니다.
- 월말이 지나기 전에는 당월 환율을 대신 쓰지 않습니다. 일별환율조회에서 날짜별 미고시 응답을 확인하며 월말부터 역순으로 찾습니다. 네트워크 오류나 예상 밖의 응답을 휴일로 간주하지 않습니다. 검증된 값과 고시일시·출처는 `data/woori-fx.json`에 저장되며 정기 데이터 갱신에서 같은 규칙으로 보강합니다.

- 후원선수 성적 탭의 **엑셀** 버튼은 시즌 요약과 대회별 성적을 별도 시트에 저장합니다. 대회별 시트는 화면의 투어 필터를 따르며 확인된 외화 상금의 원화 환산액·고시환율·통화 단위·고시일을 담습니다. 실시간과 다가오는 일정 탭은 각각 보이는 목록을 저장합니다.

- **대회별 성적** 표의 엑셀 버튼은 선택한 투어·종목의 대회 기록만 한 시트로 내려받습니다. 원화 환산액과 매매기준율은 표와 파일 모두 별도 칼럼입니다.
