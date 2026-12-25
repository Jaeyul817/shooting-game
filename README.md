# Ether Heir — 시작의 숲 프로토타입

Three.js 기반 3D 판타지 오픈월드 액션 RPG 프로토타입입니다.

## 실행
프로젝트 폴더 `ether-heir/`에서 정적 웹 서버로 `index.html`을 실행합니다. 브라우저에서 WebGL을 지원해야 합니다.

## 현재 구현 범위
- 2km × 2km 시작의 숲 지형과 모험가 마을
- 정령 호수, 폭포, 고대 유적, 거대 협곡
- 길드에서 습득하는 벽타기와 인장 기반 숙련도 강화
- 지형에 연결된 세 갈래 동굴
- 동굴 마력 파편, 폐광 보관함, 1회 회복 지하 샘, 파편 조건형 봉인문

## 문서
- [시작의 숲 설계 및 구현 기록](ether-heir/design/starting-forest.md)
- [동굴 탐험 상호작용](ether-heir/design/cave-exploration.md)
- [플레이어 스킬과 전투](ether-heir/design/player-skills-and-combat.md)
- [직업 시스템](ether-heir/design/class-system.md)
- [엘프 대삼림](ether-heir/design/elven-great-forest.md)

## 검증
GitHub Actions에서 JavaScript 모듈 문법 검사와 Node.js 자동 테스트를 실행합니다. 자동 테스트는 수치·상태 로직을 확인하며, 브라우저에서의 실제 이동과 카메라 조작 검증을 대신하지 않습니다.
