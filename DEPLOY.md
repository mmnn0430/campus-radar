# 배포 안내 (Vercel + Turso, 무료)

캠퍼스레이더를 인터넷에 올리는 순서예요. 회원가입과 버튼 누르기만 하면 되고, 코드는 고칠 필요가 없어요. 30분 정도 걸려요.

## 1. 저장소 준비

GitHub에서 PR #2를 `main`에 병합하세요. Vercel은 `main`이 바뀔 때마다 자동으로 다시 배포해요.

## 2. Turso 데이터베이스 만들기

공고 기록을 보관할 곳이에요. Vercel 서버는 재시작할 때 파일이 지워져서 따로 필요해요.

1. https://turso.tech 에서 GitHub 계정으로 가입하세요. 카드 등록은 필요 없어요.
2. 대시보드에서 **Create Database**를 누르고 이름을 `campus-radar`로, 지역은 한국과 가까운 **Tokyo**(AWS ap-northeast-1)로 고르세요.
3. 만든 데이터베이스 화면에서 두 값을 복사해 두세요.
   - **URL**: `libsql://campus-radar-아이디.turso.io` 형태
   - **Token**: *Create Token*(또는 Generate Token)을 눌러 만든 긴 문자열. 다시 볼 수 없으니 바로 복사하세요.

## 3. Vercel에 올리기

1. https://vercel.com 에서 GitHub 계정으로 가입하세요. 요금제는 **Hobby**(무료)를 고르세요.
2. **Add New → Project**에서 `mmnn0430/campus-radar`를 고르고 **Import**를 누르세요. 저장소가 안 보이면 GitHub 권한 설정에서 이 저장소를 허용해 주세요.
3. 배포 전에 **Environment Variables**에 아래 네 개를 넣으세요.

| 이름 | 값 |
|---|---|
| `TURSO_DATABASE_URL` | 2단계의 URL |
| `TURSO_AUTH_TOKEN` | 2단계의 Token |
| `ADMIN_PASSWORD` | 관리자 화면에서 쓸 비밀번호 (12자 이상 권장) |
| `CRON_SECRET` | 아무 긴 문자열 (예: 비밀번호 생성기로 만든 32자) |

4. **Deploy**를 누르면 1~2분 뒤 `https://campus-radar-xxxx.vercel.app` 주소가 생겨요.

## 4. 첫 설정

1. `주소/admin`에서 `ADMIN_PASSWORD`로 로그인하세요.
2. **우리 학교**에서 학교를 고르고 진로취업·장학·국제처 게시판을 연결하세요. 지난 공고를 많이 모으려면 "지난 공고를 더 많이 가져오려면"을 열어 쪽 수를 늘리세요.
3. **외부 공고**에서 **전부 지금 가져오기**를 눌러 위비티 공고를 처음으로 모으세요.
4. **알림 받기**의 구독 주소를 휴대폰 캘린더에 추가하세요.

## 자동 수집

`vercel.json`에 따라 매일 새벽 3시(한국 시간, 앞뒤 1시간 오차)에 Vercel이 `/api/collect`를 호출해요. 한 번에 50초까지만 수집하고, 남은 출처는 다음 날 이어서 해요. 무료 요금제는 하루 한 번까지만 자동 실행할 수 있어요.

처음에는 위비티 마감 목록을 사이트에 남아 있는 데까지 거슬러 읽어야 예상 일정이 늘어나요(정부·공공기관, 공기업, 협회·재단 목록을 먼저 읽어요). 하루 한 번이면 한 달 넘게 걸려서, GitHub Actions가 한 시간마다 수집을 한 번 더 불러요(`.github/workflows/collect.yml`). GitHub은 바쁠 때 예약 실행을 늦추거나 건너뛰기도 해요.

따로 넣을 비밀값은 없어요. 작업이 GitHub에서 "이 저장소의 main 브랜치에서 돌고 있다"는 서명된 토큰을 받아 보내고, 사이트는 GitHub 공개 키로 서명을 확인한 뒤 Vercel이 배포한 저장소와 브랜치가 맞을 때만 수집해요. 사이트 주소가 `https://campus-radar-topaz.vercel.app`이 아니면 저장소 Secrets에 `SITE_URL`을 넣으세요.

## 문제가 생기면

- 화면에 오류가 나면 Vercel 프로젝트의 **Logs**를 확인하세요. `TURSO_` 값이 틀리면 데이터베이스 연결 오류가 보여요.
- 관리자 로그인이 안 되면 `ADMIN_PASSWORD`를 바꾼 뒤 **Redeploy**를 눌러야 적용돼요.
