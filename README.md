# 만덕이의 맛집지도

누구나 로그인 없이 지도 핀을 열어 가게 이름·주소·분류·사진·한줄평을 볼 수 있어요. **추가·수정·삭제는 Supabase에서 지정한 기존 계정만** 가능해요. 사이트에는 회원가입 기능이 없어요. 주소를 입력하면 정확한 위치에 핀이 찍히고, 후보가 여러 개면 하나를 고를 수 있어요. 지도 옆 목록에는 분류와 가게 이름만 나옵니다.

## 기존 맛집지도 업데이트
1. ZIP의 `supabase/public-map.sql`을 열어 위쪽 `editor_email` 값을 **Authentication → Users에 등록된 기존 로그인 이메일**로 바꾸세요. 기존 맛집도 공개하려면 그 기록을 저장한 계정을 지정해야 합니다. 다른 앱의 계정 설정이나 비밀번호는 변경하지 않습니다.
2. Supabase **SQL Editor**에서 수정한 SQL 전체를 실행하세요. 관리자 계정으로 이미 저장한 이름·사진·한줄평·주소·위치가 **이 시점부터 공개**됩니다. 공개 전에 얼굴·주소 등 보여주고 싶지 않은 정보가 없는지 확인하세요. 블로그 작업장 데이터나 기록에 붙이지 않은 사진은 공개하지 않습니다. 이 SQL에 방문일 입력을 없애는 변경도 포함돼 별도 업그레이드 SQL은 필요 없어요.
3. 이 ZIP을 기존 맛집지도 저장소에 덮어쓰고 push해 기존 Vercel 프로젝트를 재배포합니다. 배포 후 시크릿 창에서는 등록 버튼 없이 지도와 상세가 보여야 하고, 편집 계정으로 로그인하면 **＋ 맛집 기록**과 상세의 수정·삭제가 보여야 합니다.

## 새로 설치할 때
1. 기존 Supabase 프로젝트에서 `supabase/food-map.sql`을 먼저 실행해 테이블과 저장소를 만들고, 위의 `public-map.sql`을 적용합니다. 새 로그인 계정을 꼭 추가해야 하면 Dashboard의 **Authentication → Users → Add user**로만 만드세요. 지도 사이트에서 가입하지 않습니다.
2. ZIP을 풀어 새 GitHub 저장소에 올리고 Vercel에 Import 합니다. Framework: **Vite** · Node.js: **24.x** · Build: **npm run build** · Output: **dist**.
3. Vercel 환경 변수:
   - `VITE_SUPABASE_URL`: `https://프로젝트주소.supabase.co`.
   - `VITE_SUPABASE_PUBLISHABLE_KEY`: `sb_publishable_` 접두사 키. 이전 서버와 같은 Supabase면 그대로 사용.
   - `GEOAPIFY_API_KEY`: [Geoapify](https://myprojects.geoapify.com/) 주소 검색 키. `VITE_` 접두사를 붙이지 않습니다. 키 없이는 수동 핀만 동작해요.
   - 환경 변수를 추가한 뒤 재배포하세요. DB 비밀번호, `sb_secret_`, `service_role`은 어디에도 넣지 마세요.

## 사용 및 접근
- 검색은 내 지도에 저장된 기록에서 이름·동네·한줄평을 찾는 기능입니다. 주소 검색 지역은 한국·일본·그 외 중 선택할 수 있어요.
- 주소 찾기에는 입력한 주소와 지역만 전송합니다. 지도 [OpenStreetMap](https://www.openstreetmap.org/copyright), 주소 검색 [Geoapify](https://www.geoapify.com/).
- 관리자 사진 버킷은 비공개 설정을 유지합니다. 공개 지도는 등록된 레코드에 연결된 사진만 시간 제한 링크로 봅니다. 공개된 사진은 방문자가 저장할 수 있으며 기록을 삭제해도 이미 저장된 사본은 회수할 수 없습니다.
- 이 앱은 지도 기록과 사진만 공개합니다. 회원 계정 정보·블로그 작업장 내용·연결 안 된 사진은 공개하지 않아요.

## 로컬
Node.js 24에서 `.env.example`을 `.env.local`로 복사해 값을 입력하고 `npm ci`. `npm run dev`는 UI 개발용이고 주소 검색 함수는 `vercel dev`로 실행합니다. `npm test`로 저장 및 주소 검색 흐름을 모의 검증합니다.
