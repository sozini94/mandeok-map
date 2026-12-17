# 만덕이의 맛집지도

지도에서 가게 위치를 찍고 직접 찍은 사진 1~4장, 방문일과 한줄평을 남기는 개인용 Vite 앱입니다. 분류·가게 이름·동네·한줄평으로 모아 보고, 핀에서 사진과 내용 확인·수정·삭제가 가능합니다. 지도 키나 AI API는 필요 없습니다.

## 1. 기존 Supabase에 붙이기
1. 기존 작업장에 쓰던 Supabase 프로젝트에서 **SQL Editor → New query**를 엽니다.
2. 동봉된 `supabase/food-map.sql`을 처음부터 끝까지 붙여넣고 **Run**을 누릅니다.
3. 맛집지도 전용 테이블 `food_map_places`과 비공개 사진 버킷 `mandeok-food-map`만 새로 만듭니다. 기존 작업장 테이블과 로그인 계정은 그대로예요. 같은 이메일·비밀번호로 로그인하세요. SQL은 같은 프로젝트에서 다시 실행해도 테이블이나 기존 기록을 지우지 않습니다.

## 2. Vercel에 배포
- ZIP을 풀어 **블로그 작업장과 다른 새 저장소**에 올리고 Vercel에서 Import 합니다.
- Framework: **Vite** · Node.js: **24.x** · Build: **npm run build** · Output: **dist**.
- **Settings → Environment Variables**에 아래 두 변수만 추가합니다. 기존 블로그 작업장과 같은 Supabase라면 두 값도 같아요.
  - `VITE_SUPABASE_URL`: `https://프로젝트주소.supabase.co`
  - `VITE_SUPABASE_PUBLISHABLE_KEY`: `sb_publishable_`로 시작하는 공개 키
- 환경 변수를 이미 배포한 뒤 추가했다면 새로 배포하세요. `sb_secret_`, DB 비밀번호, `service_role`은 넣지 마세요.

## 3. 첫 기록
**＋ 맛집 기록** → 이름·방문일·한줄평 → 지도에서 위치 누르기 → 사진 선택 → 저장. 지도에서 빈 곳을 먼저 눌러도 그 위치로 기록을 시작할 수 있습니다. 정확한 위치를 알고 있다면 위도와 경도를 직접 붙여넣을 수 있습니다. 앱 안 검색은 내가 저장한 기록을 찾는 기능이고, 외부 음식점 실시간 검색은 하지 않습니다.

같은 계정으로 PC·모바일에서 확인할 수 있어요. 배포 주소가 있어도 로그인을 하지 않으면 기록을 볼 수 없고, 데이터 변경과 사진 접근은 계정별로 제한됩니다. 사진은 웹에서 열기 편하게 줄여서 저장하고, 비공개 저장소에서 시간 제한 링크로 불러옵니다. 지도 타일은 [OpenStreetMap](https://www.openstreetmap.org/copyright)을 표시합니다.

## 로컬 실행 (선택)
Node 24에서 `.env.example`을 `.env.local`에 복사해 두 값을 입력한 뒤 `npm ci`, `npm run dev`. `npm test`는 저장 어댑터를 모의 연결로 검증합니다.
