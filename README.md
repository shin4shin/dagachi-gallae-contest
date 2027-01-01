# 다같이갈래

서로 다른 공항에서 출발하는 친구들이 일본 여행 날짜와 장소를 모으고 항공편과 숙소를 비교하는 웹 앱입니다. 마지막 화면은 선택한 내용과 비용을 요약합니다.

## 실행

Windows에서 Node.js 24.9.0과 Chrome으로 확인했습니다. 프로젝트 폴더에서 다음 명령을 실행합니다.

```sh
npm ci
node server.mjs
```

브라우저에서 [첫 화면](http://127.0.0.1:3581/)을 엽니다. 테스트는 `node --test`로 실행합니다. 별도 빌드가 필요 없습니다.

키가 없으면 저장한 일본 순위와 지역 캐시만 이용할 수 있습니다. 실시간 조회를 사용하려면 프로젝트 폴더에 `.env`를 만들고 필요한 값만 넣으세요. 키를 브라우저나 Git에 넣지 마세요.

| 설정 | 용도 |
|---|---|
| GENRANK_API_KEY | 서버에서 GenRank API 호출 |
| REFRESH_NATIONAL | 1이면 서버 시작 시와 이후 24시간마다 도시와 연결된 전국 순위를 다시 확인. 기본은 저장본 |
| PUBLIC_ORIGIN | 공개 사이트의 https 주소. 경로 없이 설정하면 공유 이미지의 절대 주소와 /sitemap.xml, robots.txt의 사이트맵 안내에 적용 |
| HOST, PORT | 기본 127.0.0.1, 3581 |
| DB_PATH | 여행방 SQLite 경로. 기본 rooms.sqlite. :memory:는 서버 종료 시 여행방 삭제 |
| GOOGLE_MAPS_API_KEY | 선택 사항. 장소 및 영업시간 조회 |
| SERPAPI_KEY | 선택 사항. 기존 이동 경로 조회 모듈 |

## 체험 순서

1. 먼저 체험하기로 간사이 방을 만듭니다. 서울 두 명, 제주 한 명의 가능한 날짜와 출발지가 채워집니다.
2. 장소 선택에서 오사카 쇼핑을 열고 GenRank 추천순으로 전환합니다. 한국어 또는 일본어로 검색해 장소를 담거나 뺄 수 있습니다.
3. 항공편과 숙소 단계에서 조건에 맞는 결과를 비교합니다. 조회 실패 시 건너뛰거나 이미 저장한 선택을 확인할 수 있습니다.
4. 여행 요약에서 장소별로 누가 담았는지, 출발지별 항공편과 숙박비를 확인합니다.

## GenRank 데이터

기본 주소는 https://www.genrank.com/api/v2/ 입니다. 서버가 Authorization 헤더에 Bearer 키를 넣습니다.

| GET 경로 | 사용처 |
|---|---|
| regions?language=ja | 일본 도시와 하위 지역 |
| categories/{key}/rankings?language=ja&limit=100&offset={offset} | 전국 장소·숙소 순위. 예를 들어 places-shopping, places-travel-attractions, places-accommodations |
| questions/results?language=ja&region_id={region}&slugs={slugs} | 동네별 장소와 추천 빈도, 평균 추천 위치 |
| categories/{key}/questions?language=ja&region_id={region}&limit=100 | 분류별 지역 질문 확인 |
| questions/{slug}/results?language=ja&region_id={region} | 개별 질문 결과 및 숙소 후보 |
| categories/services-travel-airlines/rankings?language=ko&limit=100&offset=0 | 한국어 지수 항공사 순위 |

- snapshot.json, national-jp.json, attractions.json에는 지수 응답을 바탕으로 연결한 장소와 일부 별도 공식 매장이 있습니다. 도시와 한국어 이름은 별도 매핑입니다. 새 장소 ID는 자동으로 도시에 배정되지 않습니다.
- 전국 순위는 도시로 걸러도 원래 순위를 유지합니다. 지역 추천은 같은 이름의 추천 횟수를 응답 시도 수로 나눈 값이 높은 순서입니다. 동률이면 추천 횟수로 가중한 평균 위치가 앞선 곳을 우선합니다. 이 순서는 앱이 계산하며 전국 순위와 다릅니다.
- regions.sqlite에서 지역 응답과 전국 순위 페이지를 24시간 재사용하며 실패 시 기존 자료를 사용합니다. 실제 측정일은 화면의 기준일로 확인합니다. 기관의 공식 인증이나 영업 여부를 의미하지 않습니다.
- 공개 안내는 /japan 에서 시작합니다. 개별 도시, 분류, 장소는 서버가 HTML로 렌더링합니다. 공개 안내 페이지에는 도시가 연결된 전국 순위만 사용합니다. 비공개 여행방과 지역별 임시 결과는 사이트맵에서 제외합니다.

## 외부 공개 전 점검

현재 버전은 로컬 개발용입니다. Chrome이 설치된 PC의 Playwright로 일부 항공권과 Booking.com 객실을 조회합니다. 예약을 실행하지 않습니다. 항공권 브라우저 조회 경로는 로컬 요청만 허용합니다. 공용 서버에서 동일하게 동작하지 않습니다. 숙소 조회는 화면이 있는 Chrome을 요구합니다.

Booking.com 자동 접근은 사전 서면 허가가 요구됩니다. 허가가 확인되기 전에는 해당 수집 기능을 공개 실행하지 마세요. 다른 외부 서비스도 약관과 robots.txt를 확인하고 허용된 API나 검색 링크로 전환한 후 수집 방법을 제출물에 적어야 합니다.

여행방은 링크를 아는 사람이 편집할 수 있습니다. 색인 제외는 접근 제어가 아닙니다. 실제 개인정보를 체험 자료나 공개 저장소에 넣지 마세요. DB, 환경 파일, 캐시, 개인 문서 및 화면 캡처를 커밋 대상에서 확인하세요.
