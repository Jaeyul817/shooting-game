export const GUARDIAN_MAX_HP = 600;
export const PLAYER_MAX_HP = 100;

export function createCombatState() {
  return { hp: PLAYER_MAX_HP, maxHp: PLAYER_MAX_HP, invulnerability: 0, attackCooldown: 0, defeated: false };
}

export function createGuardianState() {
  return {
    phase: "dormant",
    hp: GUARDIAN_MAX_HP,
    maxHp: GUARDIAN_MAX_HP,
    patternIndex: 0,
    patternPhase: "idle",
    timer: 1.4,
    pattern: null,
    target: null,
    zone: null,
    defeated: false
  };
}

export function awakenGuardian(state) {
  if (state.phase !== "dormant") return { state, changed: false };
  return { state: { ...state, phase: "active", patternPhase: "idle", timer: 1.2 }, changed: true };
}

export function attackGuardian(state, combat, { damage = 45, distance, facingDot }) {
  if (state.phase !== "active" || state.defeated) return { state, combat, hit: false, reason: "inactive" };
  if (combat.attackCooldown > 0) return { state, combat, hit: false, reason: "cooldown" };
  const nextCombat = { ...combat, attackCooldown: 0.48 };
  if (distance > 20) return { state, combat: nextCombat, hit: false, reason: "range" };
  if (facingDot < 0.35) return { state, combat: nextCombat, hit: false, reason: "facing" };
  const hp = Math.max(0, state.hp - damage);
  const nextState = { ...state, hp, defeated: hp === 0, phase: hp === 0 ? "defeated" : state.phase };
  return { state: nextState, combat: nextCombat, hit: true, defeated: hp === 0, damage: state.hp - hp };
}

export function damagePlayer(combat, damage) {
  if (combat.hp <= 0 || combat.invulnerability > 0) return { combat, hit: false };
  const hp = Math.max(0, combat.hp - damage);
  return {
    combat: { ...combat, hp, invulnerability: 1.0, defeated: hp === 0 },
    hit: true,
    defeated: hp === 0,
    damage: combat.hp - hp
  };
}

export function updateCombatTimers(combat, dt) {
  return {
    ...combat,
    invulnerability: Math.max(0, combat.invulnerability - dt),
    attackCooldown: Math.max(0, combat.attackCooldown - dt)
  };
}

export function updateGuardian(state, dt, playerPosition, bossPosition) {
  if (state.phase !== "active" || state.defeated) return { state, event: null };
  let next = { ...state, timer: state.timer - dt };
  if (next.timer > 0) return { state: next, event: null };

  if (next.patternPhase === "idle") {
    const patterns = [
      { id: "shockwave", name: "대지 충격파", radius: 19, damage: 22, duration: 1.15 },
      { id: "crystal", name: "추적 낙하", radius: 9, damage: 28, duration: 1.35 },
      { id: "sweep", name: "봉인석 휩쓸기", radius: 25, damage: 18, duration: 1.0 }
    ];
    const pattern = patterns[next.patternIndex % patterns.length];
    const target = pattern.id === "crystal"
      ? { x: playerPosition.x, z: playerPosition.z }
      : { x: bossPosition.x, z: bossPosition.z };
    next = {
      ...next,
      pattern: pattern.id,
      target,
      zone: { x: target.x, z: target.z, radius: pattern.radius, damage: pattern.damage },
      patternPhase: "telegraph",
      timer: pattern.duration,
      patternIndex: next.patternIndex + 1
    };
    return { state: next, event: { type: "telegraph", pattern: pattern.id, name: pattern.name, zone: next.zone } };
  }

  if (next.patternPhase === "telegraph") {
    next = { ...next, patternPhase: "strike", timer: 0.28 };
    const dx = playerPosition.x - next.zone.x;
    const dz = playerPosition.z - next.zone.z;
    const hit = Math.hypot(dx, dz) <= next.zone.radius;
    return {
      state: next,
      event: { type: "strike", pattern: next.pattern, hit, damage: next.zone.damage, zone: next.zone }
    };
  }

  if (next.patternPhase === "strike") {
    next = { ...next, patternPhase: "recover", timer: 1.25, zone: null, target: null, pattern: null };
    return { state: next, event: { type: "recover" } };
  }

  next = { ...next, patternPhase: "idle", timer: 0.35 };
  return { state: next, event: { type: "ready" } };
}

export function claimGuardianReward(state, claimed = false) {
  if (state.phase !== "defeated" || claimed) return { claimed, changed: false };
  return { claimed: true, changed: true, reward: "고대 수호자의 핵" };
}
