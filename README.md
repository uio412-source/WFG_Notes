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
| `data/notes.json` | To-Do · 일정 · 직접 등록 경기일정 · 메모 (팀 공유 데이터) |
| `data/schedule.json` `results.json` `news.json` `alerts.json` | 자동 수집 데이터 (Actions가 갱신) |
| `scripts/update.mjs` | 수집 스크립트 (`daily` / `live` / `test YYYYMMDD`) |
| `.github/workflows/update.yml` | 자동 실행 스케줄 |

## 자동 업데이트 스케줄 (KST)

- **매일 07:00** — PGA TOUR · DP World Tour 일정/출전명단, 성적, 관련뉴스
- **일요일 00:00 ~ 월요일 10:00 매시간** — 진행 중 대회 성적 + Top10 알림
  (월요일 오전까지 포함한 이유: 미국 대회 최종라운드가 한국시간 월요일 새벽~오전에 끝남)
- GitHub Actions 예약 실행은 수 분~수십 분 늦어질 수 있음

### 자동 수집 범위

- 자동: **PGA TOUR, DP World Tour** (ESPN 공개 스코어보드)
- 직접 등록: **KPGA, 아시안투어, JGTO, KGA, 근대5종(UIPM)** → 사이트 `후원선수 성적 > + 일정 직접 등록`
  (공식 API가 공개되어 있지 않아 자동 수집 대상에서 제외. 등록한 일정은 캘린더에 자동 표시)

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
node scripts/update.mjs daily   # 데이터 수동 갱신
node scripts/update.mjs test 20260409   # 과거 주간 대회로 매칭/순위 점검(저장 안 함)
```
