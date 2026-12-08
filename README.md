# 연세스튜디오

아이패드·휴대폰용 성탄감사팝업 포토부스입니다. 행사 주소는 https://askive.pages.dev/ 입니다.

## 성탄 행사 흐름

첫 화면 터치 → 버터·블루·레드 중 하나 선택 → 촬영 시작 → 5초 간격으로 6장 촬영 → 원하는 4장과 필터 선택 → QR 사진함 저장 → 인쇄로 이어집니다. 카메라 권한은 촬영 시작 뒤에 요청합니다. 카메라 설정은 `/?setup=1`에서 열 수 있습니다.

- 선택 화면은 각 프레임을 600 × 1776 비율의 세로 스트립 하나로 보여줍니다.
- 사진함에는 원본 6장과 완성 스트립 한 장을 24시간 보관합니다. 인쇄 파일은 같은 스트립과 실제 앨범 QR을 두 번 배치한 1200 × 1776 JPEG입니다.
- 세 가지 화면용 샘플과 투명 원본, 프레임 정의는 `dist/christmas/`에 있습니다. 샘플 속 인물과 QR은 촬영 결과에 합성되지 않습니다.
- 성탄 행사판의 변경은 한 커밋으로 분리합니다. 타임캡슐판은 `event/time-capsule-1122`, 행사 적용 전 기본/스페셜판은 `archive/studio-before-1122`에 남아 있습니다.
- 기존 갤러리 API, 인쇄 큐, 삭제와 만료 동작은 유지합니다. 로컬 가상 카메라로 성탄 흐름을 재현하려면 의존성 설치 후 `node tests/christmas-flow.mjs`를 실행하세요(Chrome 사용).

### 촬영 배경음

기본 반주는 달빛마을의 **Good News (Instrumental)** 입니다. 기존 행사 주소에서 별도 등록 없이 첫 화면을 터치해 프레임 선택 화면을 열면 재생됩니다. 프레임을 바꾸거나 촬영을 시작해도 같은 곡이 끊김 없이 이어지고, 사진 선택과 QR 저장을 거쳐 완성 화면에서도 계속 재생됩니다. 첫 화면으로 돌아가면 반주가 멈춥니다. **사진 인쇄**를 누르면 약 1초에 걸쳐 멈춥니다. 인쇄 없이 이용을 종료하면 즉시 멈춥니다. 브라우저가 재생을 차단했을 때만 반주를 다시 켜는 버튼이 표시됩니다.

`/?setup=1`에서는 이 기기에서만 쓸 다른 반주 파일을 선택할 수 있습니다. 이 파일은 브라우저의 IndexedDB에만 저장됩니다. 등록을 해제하면 기본 곡이 돌아옵니다.

첫 터치의 썰매 소리와 촬영 시작, 카운트다운, 사진 완성의 방울음은 The Midnite Wolf가 녹음한 [Sleigh bells.wav](https://commons.wikimedia.org/wiki/File:Sleigh_bells.wav) ([CC0](https://creativecommons.org/publicdomain/zero/1.0/))에서 여러 번의 흔들림을 골라 편집했습니다. 짧은 음정과 잔향은 별도로 합성했습니다. `scripts/build-sleigh-sounds.py`로 원 녹음에서 재생 파일을 다시 만들 수 있습니다.

## 실행

Node 24.21.0 이상 24.x:

```sh
npm start
```

http://localhost:4173 을 여세요. 클라우드 인쇄와 QR은 저장소 연결이 필요합니다. 촬영용 저장 세션은 자동 연결됩니다.
로컬 QR 시험은 `.env.example`을 `.env`로 복사한 뒤, `KIOSK_SECRET`을 32자 이상의 무작위 값으로, `GALLERY_DIR`을 웹 공개 폴더 밖의 `.local-albums`로 설정하세요. 운영 코드를 촬영 화면에 입력할 필요는 없습니다. KIOSK_SECRET은 서버의 세션 서명에 계속 사용합니다. localhost QR은 다른 휴대폰에서 열 수 없으므로 실제 행사는 HTTPS 배포가 필요합니다.

## Cloudflare 배포

**QR은 정적 파일 업로드만으로 동작하지 않습니다.** Pages Functions, 비공개 R2, 정기 삭제 Worker와 secret 설정이 필요합니다. [설정 가이드](docs/YONSEI-DEPLOYMENT.md)를 먼저 완료하세요. `wrangler.toml`의 버킷을 만들지 않고 배포하면 바인딩 오류가 날 수 있습니다.

## 검사

```sh
npm ci
npm run check
npm test
npx playwright install chromium
npm run test:browser
# 설치된 Chrome으로 검사할 때: PLAYWRIGHT_CHANNEL=chrome npm run test:browser
```

API 테스트: 운영 인증, Origin, 업로드 크기·형식, 만료·삭제.
브라우저 테스트: 베이직/특별 5가지 컷 조합, 8×5 카운트다운, 흑백, QR 9장 앨범, 인쇄 PDF, 권한 재사용, 모바일 가로 스크롤. 테스트는 가짜 카메라를 사용합니다. 실제 Safari·CP1500의 출력 검증을 대신하지 않습니다.

## 파일 구조

| 파일 | 역할 |
|---|---|
| dist/app.js | 단계 전환, 자동 촬영, 사진 선택·필터, 프레임 합성, QR, 인쇄 |
| dist/frames.json | 에디션·컷 수·프레임 파일·사진 슬롯 좌표 |
| dist/gallery.* | QR 사진 열람·다운로드 화면 |
| dist/vendor/qrcode.mjs | 외부 API 없이 QR 생성 (qrcode-generator 2.0.4, MIT) |
| lib/gallery.mjs | 인증, 앨범 API, 24시간 만료 검사, 삭제 |
| functions/api/[[path]].js | Cloudflare Pages Functions 진입점 |
| cleanup/worker.mjs | 10분 주기의 만료 사진 삭제 |
| server.mjs / lib/local-photos.mjs | 로컬 개발 서버와 파일 저장소 어댑터 |

QR 주소는 비밀번호와 같은 열람 권한입니다. 사진이 없어져도 수신자가 이미 저장한 사본은 회수할 수 없습니다. 기존 보안 보고서는 이전 커밋 기준이므로 새 QR 백엔드에 대한 완전한 보안 인증으로 해석하지 마세요.

## 2026-09-26 화면 및 QR 동의 개선

- 베이직/특별에디션 프레임 예시과 연세스튜디오 SVG 로고를 반영했습니다.
- 종류 선택 화면의 연결 점검 버튼, 촬영 중 일시정지 버튼을 제거했습니다.
- 촬영시작 버튼은 간단한 문구만 표시합니다. 실제 촬영은 기존처럼 5초 × 6장입니다.
- QR로 사진 받기는 기본 해제이며, 선택하지 않으면 앨범 생성이나 사진 업로드가 일어나지 않습니다. 서버도 동의 정보 없이 생성하는 요청을 거부합니다.
- 브라우저가 백그라운드로 가거나 카메라가 끊긴 경우에는 안전하게 촬영을 중단하고, 복귀 후 남은 사진을 이어 찍을 수 있습니다.
- 운영 설정 재연결은 `/?setup=1` 주소를 사용합니다.
- 로고 원본과 재생성 방법: `branding/README-YONSEI.md`, `scripts/refresh-yonsei-logo.py`.
