import test from "node:test";
import assert from "node:assert/strict";
import {
  CAVE_ROUTES,
  caveCarveInfluence,
  caveFloorAt,
  caveProgressAt,
  blendCaveFloor
} from "../src/cave-geometry.js";

test("the three cave routes share a continuous underground floor level",()=>{
  assert.equal(CAVE_ROUTES.length,3);
  const samples=[[-455,-520],[-480,-500],[-445,-530],[-465,-545],[-390,-535]];
  const heights=samples.map(([x,z])=>caveFloorAt(x,z));
  for(const h of heights) assert.ok(Number.isFinite(h));
  assert.ok(Math.max(...heights)-Math.min(...heights)<2.5,
    "junction and branch entrances should not contain a sudden floor step");
});

test("the entrance descent is gradual and reaches the deep floor before branches",()=>{
  const entrance=caveFloorAt(-550,-400);
  const middle=caveFloorAt(-510,-465);
  const deep=caveFloorAt(-405,-560);
  assert.ok(entrance>middle && middle>deep);
  assert.ok(deep>=37.5 && deep<=40.5);
});

test("cave carving fades outside the tunnel and remains bounded",()=>{
  for(const [x,z] of [[-550,-400],[-455,-520],[-300,-665],[-1000,-1000]]){
    const influence=caveCarveInfluence(x,z);
    assert.ok(influence>=0 && influence<=1);
  }
  assert.equal(caveCarveInfluence(-1000,-1000),0);
});

test("terrain blending stays between the original terrain and cave floor",()=>{
  const base=92,x=-500,z=-485;
  const result=blendCaveFloor(base,x,z);
  const floor=caveFloorAt(x,z);
  assert.ok(result<=base && result>=floor);
});

test("cave progress and floor values remain finite along every route",()=>{
  for(const route of CAVE_ROUTES){
    for(const [x,z] of route.points){
      assert.ok(Number.isFinite(caveProgressAt(x,z)));
      assert.ok(Number.isFinite(caveFloorAt(x,z)));
    }
  }
});

test("deep chamber and abandoned mine endpoints are carved into the underground floor",()=>{
  const deepInfluence=caveCarveInfluence(-405,-560);
  const mineInfluence=caveCarveInfluence(-515,-635);
  assert.ok(deepInfluence>=0.94);
  assert.ok(mineInfluence>0.9);
  assert.ok(caveFloorAt(-405,-560)<40.5);
  assert.ok(caveFloorAt(-515,-635)<40.5);
  assert.ok(caveCarveInfluence(-475,-675)>0.9);
  assert.ok(caveFloorAt(-475,-675)<40.5);
});

import { createCaveProgress, interactCave } from "../src/cave-exploration.js";

test("mine cache grants two fragments only once", () => {
  const state = createCaveProgress();
  const first = interactCave(state, "mine-cache");
  assert.equal(first.progress.fragments, 2);
  assert.equal(first.hideTarget, true);
  const second = interactCave(first.progress, "mine-cache");
  assert.equal(second.progress.fragments, 2);
  assert.equal(second.changed, false);
});

test("three fragments unlock the ancient gate", () => {
  let state = createCaveProgress();
  state = interactCave(state, "mine-cache").progress;
  state = interactCave(state, "relic").progress;
  const opened = interactCave(state, "gate");
  assert.equal(opened.progress.gateOpen, true);
  assert.equal(opened.openGate, true);
});

test("gate remains closed when fragments are insufficient", () => {
  const result = interactCave(createCaveProgress(), "gate");
  assert.equal(result.progress.gateOpen, false);
  assert.equal(result.changed, false);
});

test("underground spring restores stamina only once", () => {
  const first = interactCave(createCaveProgress(), "spring");
  assert.equal(first.restoreStamina, true);
  const second = interactCave(first.progress, "spring");
  assert.equal(second.restoreStamina, undefined);
  assert.equal(second.changed, false);
});

test("ancient pylons cannot be activated before the gate opens", () => {
  const result = interactCave(createCaveProgress(), { type: "pylon", id: "north" });
  assert.equal(result.changed, false);
  assert.equal(result.progress.activatedPylons.length, 0);
});

test("three distinct pylons open the inner vault", () => {
  let state = createCaveProgress();
  state = interactCave(state, "mine-cache").progress;
  state = interactCave(state, "relic").progress;
  state = interactCave(state, "gate").progress;
  state = interactCave(state, { type: "pylon", id: "north" }).progress;
  state = interactCave(state, { type: "pylon", id: "southwest" }).progress;
  const third = interactCave(state, { type: "pylon", id: "southeast" });
  assert.equal(third.progress.vaultOpen, true);
  assert.equal(third.openVault, true);
  assert.equal(third.progress.activatedPylons.length, 3);
});

test("the same pylon cannot be counted twice", () => {
  let state = createCaveProgress();
  state.gateOpen = true;
  state = interactCave(state, { type: "pylon", id: "north" }).progress;
  const duplicate = interactCave(state, { type: "pylon", id: "north" });
  assert.equal(duplicate.changed, false);
  assert.equal(duplicate.progress.activatedPylons.length, 1);
});

test("vault awakens the guardian and reward is claimed only after the boss is defeated", () => {
  let state = createCaveProgress();
  state.gateOpen = true;
  for (const id of ["north", "southwest", "southeast"]) {
    state = interactCave(state, { type: "pylon", id }).progress;
  }
  const awakened = interactCave(state, "vault");
  assert.equal(awakened.awakenBoss, true);
  assert.equal(awakened.progress.bossAwakened, true);
  const earlyReward = interactCave(awakened.progress, "boss-reward");
  assert.equal(earlyReward.changed, false);
  const defeatedProgress = { ...awakened.progress, bossDefeated: true };
  const first = interactCave(defeatedProgress, "boss-reward");
  assert.equal(first.changed, true);
  assert.equal(first.claimReward, true);
  const second = interactCave(first.progress, "boss-reward");
  assert.equal(second.changed, false);
});
