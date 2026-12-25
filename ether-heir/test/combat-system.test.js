import test from "node:test";
import assert from "node:assert/strict";
import {
  GUARDIAN_MAX_HP, createCombatState, createGuardianState, awakenGuardian,
  attackGuardian, damagePlayer, updateCombatTimers, updateGuardian, claimGuardianReward
} from "../src/combat-system.js";

test("guardian starts dormant with a stable health pool", () => {
  const boss = createGuardianState();
  assert.equal(boss.phase, "dormant");
  assert.equal(boss.hp, GUARDIAN_MAX_HP);
  assert.equal(awakenGuardian(boss).state.phase, "active");
});

test("basic attack requires range and facing and respects cooldown", () => {
  const boss = awakenGuardian(createGuardianState()).state;
  const combat = createCombatState();
  assert.equal(attackGuardian(boss, combat, { distance: 24, facingDot: 1 }).reason, "range");
  const miss = attackGuardian(boss, combat, { distance: 12, facingDot: 0 });
  assert.equal(miss.hit, false);
  const hit = attackGuardian(boss, combat, { distance: 12, facingDot: 1 });
  assert.equal(hit.hit, true);
  assert.equal(hit.state.hp, 555);
  assert.equal(attackGuardian(hit.state, hit.combat, { distance: 12, facingDot: 1 }).reason, "cooldown");
});

test("guardian enters defeated phase and cannot take more damage", () => {
  let boss = awakenGuardian(createGuardianState()).state;
  let combat = createCombatState();
  for (let i = 0; i < 14; i++) {
    const hit = attackGuardian(boss, combat, { damage: 50, distance: 5, facingDot: 1 });
    boss = hit.state;
    combat = updateCombatTimers(hit.combat, 1);
  }
  assert.equal(boss.phase, "defeated");
  assert.equal(boss.hp, 0);
  assert.equal(attackGuardian(boss, combat, { distance: 5, facingDot: 1 }).hit, false);
});

test("player receives damage once during the invulnerability window", () => {
  const first = damagePlayer(createCombatState(), 22);
  assert.equal(first.combat.hp, 78);
  assert.equal(damagePlayer(first.combat, 22).hit, false);
  assert.equal(updateCombatTimers(first.combat, 1.1).invulnerability, 0);
});

test("guardian telegraphs before resolving an area attack", () => {
  let boss = awakenGuardian(createGuardianState()).state;
  const player = { x: 0, z: 0 };
  const origin = { x: 0, z: 0 };
  let result = updateGuardian(boss, 1.3, player, origin);
  boss = result.state;
  assert.equal(result.event.type, "telegraph");
  result = updateGuardian(boss, 1.2, player, origin);
  assert.equal(result.event.type, "strike");
  assert.equal(result.event.hit, true);
  assert.ok(result.event.damage > 0);
});

test("targeted crystal attack uses the player's telegraph position", () => {
  let boss = awakenGuardian(createGuardianState()).state;
  const bossPosition = { x: 0, z: 0 };
  let result = updateGuardian(boss, 1.3, { x: 0, z: 0 }, bossPosition);
  boss = result.state;
  result = updateGuardian(boss, 1.2, { x: 0, z: 0 }, bossPosition);
  boss = result.state;
  result = updateGuardian(boss, 0.3, { x: 0, z: 0 }, bossPosition);
  boss = result.state;
  result = updateGuardian(boss, 1.3, { x: 0, z: 0 }, bossPosition);
  boss = result.state;
  result = updateGuardian(boss, 0.4, { x: 10, z: 0 }, bossPosition);
  boss = result.state;
  assert.equal(result.event.pattern, "crystal");
  result = updateGuardian(boss, 1.4, { x: 25, z: 0 }, bossPosition);
  assert.equal(result.event.hit, false);
});

test("guardian reward is available once and only after defeat", () => {
  const active = awakenGuardian(createGuardianState()).state;
  assert.equal(claimGuardianReward(active).changed, false);
  const defeated = { ...active, phase: "defeated", defeated: true, hp: 0 };
  const first = claimGuardianReward(defeated);
  assert.equal(first.changed, true);
  assert.equal(first.reward, "고대 수호자의 핵");
  assert.equal(claimGuardianReward(defeated, true).changed, false);
});
