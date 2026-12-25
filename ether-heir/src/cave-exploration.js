export function createCaveProgress() {
  return { fragments: 0, mineCacheClaimed: false, springUsed: false, gateOpen: false };
}

export function interactCave(progress, target) {
  const next = { ...progress };
  if (target === "relic") {
    next.fragments += 1;
    return { progress: next, changed: true, hideTarget: true, message: "마력 파편을 획득했습니다." };
  }
  if (target === "mine-cache") {
    if (next.mineCacheClaimed) return { progress: next, changed: false, message: "광석 보관함은 이미 조사했습니다." };
    next.mineCacheClaimed = true;
    next.fragments += 2;
    return { progress: next, changed: true, hideTarget: true, message: "폐광의 광석 보관함에서 마력 파편 2개를 찾았습니다." };
  }
  if (target === "spring") {
    if (next.springUsed) return { progress: next, changed: false, message: "샘의 마력이 아직 회복되지 않았습니다." };
    next.springUsed = true;
    return { progress: next, changed: true, restoreStamina: true, message: "지하 샘의 마력이 스태미나를 회복시켰습니다." };
  }
  if (target === "gate") {
    if (next.gateOpen) return { progress: next, changed: false, message: "고대 봉인문이 이미 열려 있습니다." };
    if (next.fragments < 3) {
      const missing = 3 - next.fragments;
      return { progress: next, changed: false, message: "봉인 해제에 마력 파편이 " + missing + "개 더 필요합니다." };
    }
    next.gateOpen = true;
    return { progress: next, changed: true, openGate: true, message: "세 파편의 빛이 이어지며 고대 봉인문이 열렸습니다." };
  }
  return { progress: next, changed: false, message: "반응이 없습니다." };
}
