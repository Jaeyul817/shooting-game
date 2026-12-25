# 에테르의 계승자

한국 판타지 웹툰풍의 3D 오픈월드 액션 RPG 프로젝트입니다.

## 프로젝트 방향

- **장르:** 3D 오픈월드 판타지 액션 RPG
- **그래픽 방향:** 현실적인 그래픽보다 선명한 명암과 화려한 마법 연출을 강조한 한국 판타지 웹툰풍
- **시점:** 3인칭 기본, 설정 가능한 키로 1인칭 전환
- **기술 방향:** Three.js + JavaScript + WebGL 기반 브라우저 게임
- **개발 순서:** 시작의 숲을 먼저 구현하고 이동·전투·몬스터·보상 시스템을 검증한 뒤 지역을 확장

## 핵심 시스템

- 검사, 마법사, 궁수, 암살자, 기사, 소환술사 등 6개 시작 직업
- 근접 무기, 원거리 공격, 마법을 조합하는 액션 전투
- 몬스터 처치 후 전리품 획득, 스킬 강탈 도전, 영혼 계약 시도
- 장비와 유물에 따른 능력치 및 캐릭터 외형 변화
- 여러 개의 넓은 지역을 탐험하고 지상 탈것으로 장거리 이동
- 전용 벽타기 스킬과 아이템 기반 숙련도 성장으로 절벽·협곡 등 수직 지형 탐험

## 설계 문서

- [시작의 숲 맵 설계](design/starting-forest.md)
- [엘프의 대삼림 설계](design/elven-great-forest.md)

## 설계 원칙

1. 아직 결정하지 않은 수치와 규칙은 확정된 설정처럼 취급하지 않습니다.
2. 먼저 작동하는 작은 범위를 완성하고 테스트한 다음 확장합니다.
3. 기존 2D 프로토타입과 3D 프로젝트 파일을 분리합니다.
4. 모든 지역과 캐릭터는 하나의 공통 한국 판타지 웹툰풍 아트 스타일을 유지합니다.


## 3D 프로토타입 실행

현재 시작의 숲의 첫 번째 브라우저 3D 블록아웃이 추가되어 있습니다.

- 실행 페이지: [index.html](./index.html)
- 월드 생성 및 플레이어 제어: [src/main.js](./src/main.js)
- 화면 UI와 스타일: [src/style.css](./src/style.css)

### 실행 방법

ES 모듈과 Three.js를 사용하므로 로컬 웹 서버로 실행합니다. 프로젝트 폴더에서 다음 명령을 실행한 뒤 브라우저로 표시된 로컬 주소에 접속합니다.

```bash
python3 -m http.server 8000
```

이후 `http://localhost:8000`을 엽니다. Three.js는 CDN에서 불러오므로 실행 시 인터넷 연결이 필요합니다.

### 현재 프로토타입 범위

- 2km × 2km 절차적 지형과 고저 차이
- 중앙 초원, 서부 숲, 북부 유적, 동부 호수, 남동부 협곡, 남서부 동굴 입구, 남부 마을의 위치 블록아웃
- 대표 경로와 일부 자연 오브젝트
- 3인칭 카메라, WASD 이동, 점프, 달리기, 급경사 상향 이동 제한
- 숲 나무의 InstancedMesh 렌더링으로 드로우콜 절감

현재는 지형과 이동 감각을 확인하는 초기 블록아웃입니다. 벽타기는 초기 프로토타입이며, 다갈래 동굴은 입구·지하 통로·중앙 분기점의 1차 블록아웃까지 구현했습니다. 몬스터, 보스, 퀘스트, 정식 건축물, 브라우저 플레이 검증과 성능 검증은 아직 남아 있습니다.


## Climbing prototype controls

- Walk to the guild instructor outside the Adventurer Guild and press `G` to learn the climbing skill. Later, return to the instructor with a collected climbing sigil and press `G` again to upgrade mastery.
- Face the layered canyon cliff and press `E` to attach to a climbable surface.
- While climbing, use `W/S` to move vertically and `A/D` to traverse sideways.
- Press `Space` to jump away from the wall.
- Stamina is consumed while climbing and regenerates while standing on the ground. Nine glowing climbing sigils are placed along the canyon routes; each one grants one guaranteed mastery upgrade at the guild instructor.

This is an early traversal prototype. Edge transitions, corner traversal, climbing animations, and browser testing still remain. The cave entrance now descends into a first-pass underground layout with a central junction and three connected branches; its geometry and traversal still need browser testing.


## Cave blockout

- The cave entrance is connected to the terrain height function, creating a gradual descent rather than a decorative doorway.
- A central crystal junction connects the main passage with west and east branches.
- The west branch now has an abandoned mine rail track and ore cart; the main passage ends at a deep cavern with an ancient sealed gate; the east branch retains its underground spring.
- Arched tunnel ceilings, sparse timber braces, glowing crystals, and a small underground spring mark the first underground layout.
- Cave geometry calculations are extracted into `src/cave-geometry.js` and covered by six Node.js regression tests.
- The follow camera now ray-checks terrain and cave ceilings; player head height is limited by an upward ceiling ray while jumping.
- These checks are source-level and numerical only. Actual browser traversal, visual clearance, and camera feel still need hands-on validation.


## Ancient guardian combat prototype

The inner sanctum now connects to a first combat loop: press `F` at the unlocked altar to awaken the guardian, use `J` for a forward basic attack, and move out of the red telegraph zones. The guardian has 600 HP and three telegraphed area patterns. Defeating it records a one-time Ancient Guardian Core reward in cave progression. The current reward is progression-only; inventory and equipment stat integration are not implemented yet. Automated combat rules are tested, while browser feel and visual timing still require hands-on verification.
