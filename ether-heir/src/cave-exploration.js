export function createCaveProgress() {
  return {
    fragments: 0,
    mineCacheClaimed: false,
    springUsed: false,
    gateOpen: false,
    activatedPylons: [],
    vaultOpen: false,
    bossAwakened: false,
    bossDefeated: false,
    rewardClaimed: false
  };
}

export function interactCave(progress, target) {
  const next = { ...progress, activatedPylons: [...(progress.activatedPylons || [])] };
  const type = typeof target === "string" ? target : target?.type;
  const id = typeof target === "object" ? target.id : undefined;

  if (type === "relic") {
    next.fragments += 1;
    return { progress: next, changed: true, hideTarget: true, message: "마력 파편을 획득했습니다." };
  }
  if (type === "mine-cache") {
    if (next.mineCacheClaimed) return { progress: next, changed: false, message: "광석 보관함은 이미 조사했습니다." };
    next.mineCacheClaimed = true;
    next.fragments += 2;
    return { progress: next, changed: true, hideTarget: true, message: "폐광의 광석 보관함에서 마력 파편 2개를 찾았습니다." };
  }
  if (type === "spring") {
    if (next.springUsed) return { progress: next, changed: false, message: "샘의 마력이 아직 회복되지 않았습니다." };
    next.springUsed = true;
    return { progress: next, changed: true, restoreStamina: true, message: "지하 샘의 마력이 스태미나를 회복시켰습니다." };
  }
  if (type === "gate") {
    if (next.gateOpen) return { progress: next, changed: false, message: "고대 봉인문이 이미 열려 있습니다." };
    if (next.fragments < 3) {
      const missing = 3 - next.fragments;
      return { progress: next, changed: false, message: "봉인 해제에 마력 파편이 " + missing + "개 더 필요합니다." };
    }
    next.gateOpen = true;
    return { progress: next, changed: true, openGate: true, message: "세 파편의 빛이 이어지며 고대 봉인문이 열렸습니다." };
  }
  if (type === "pylon") {
    if (!next.gateOpen) return { progress: next, changed: false, message: "봉인문을 먼저 열어야 합니다." };
    if (!id) return { progress: next, changed: false, message: "장치의 각인이 흐릿합니다." };
    if (next.activatedPylons.includes(id)) return { progress: next, changed: false, message: "이미 작동한 고대 장치입니다." };
    next.activatedPylons.push(id);
    if (next.activatedPylons.length >= 3) {
      next.vaultOpen = true;
      return { progress: next, changed: true, activatePylon: true, openVault: true, message: "세 장치가 공명합니다. 중앙 제단의 봉인이 풀렸습니다." };
    }
    return { progress: next, changed: true, activatePylon: true, message: "고대 장치가 작동했습니다. 남은 장치: " + (3 - next.activatedPylons.length) + "개." };
  }
  if (type === "vault") {
    if (!next.vaultOpen) return { progress: next, changed: false, message: "세 고대 장치가 모두 작동해야 합니다." };
    if (next.bossAwakened) return { progress: next, changed: false, message: "고대 수호자가 이미 깨어났습니다." };
    next.bossAwakened = true;
    return { progress: next, changed: true, awakenBoss: true, message: "제단의 핵이 빛나며 고대 수호자가 깨어납니다!" };
  }
  if (type === "boss-defeated") {
    if (!next.bossAwakened) return { progress: next, changed: false, message: "수호자가 아직 깨어나지 않았습니다." };
    if (next.bossDefeated) return { progress: next, changed: false, message: "수호자는 이미 쓰러졌습니다." };
    next.bossDefeated = true;
    return { progress: next, changed: true, message: "고대 수호자가 쓰러졌습니다. 핵을 획득할 수 있습니다." };
  }
  if (type === "boss-reward") {
    if (!next.bossAwakened || !next.bossDefeated) return { progress: next, changed: false, message: "수호자를 먼저 쓰러뜨려야 합니다." };
    if (next.rewardClaimed) return { progress: next, changed: false, message: "제단의 보상을 이미 획득했습니다." };
    next.rewardClaimed = true;
    return { progress: next, changed: true, claimReward: true, message: "고대 수호자의 핵을 획득했습니다." };
  }
  return { progress: next, changed: false, message: "반응이 없습니다." };
}
