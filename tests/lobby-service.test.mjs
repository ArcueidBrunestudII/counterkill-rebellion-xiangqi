import test from "node:test";
import assert from "node:assert/strict";

import { SIDES } from "../src/game-data.mjs";
import { LobbyService } from "../src/lobby-service.mjs";

function createHarness(randomValues = [0]) {
  let now = 1_000;
  const timers = [];
  let timerId = 0;
  let randomIndex = 0;

  const service = new LobbyService({
    now: () => now,
    randomFn: () => {
      const value = randomValues[Math.min(randomIndex, randomValues.length - 1)];
      randomIndex += 1;
      return value;
    },
    schedule: (task, delay) => {
      const handle = { id: ++timerId, task, dueAt: now + delay, cancelled: false };
      timers.push(handle);
      return handle;
    },
    cancelSchedule: (handle) => {
      handle.cancelled = true;
    },
  });

  return {
    service,
    advance(ms) {
      now += ms;

      timers
        .filter((timer) => !timer.cancelled && timer.dueAt <= now)
        .forEach((timer) => {
          timer.cancelled = true;
          timer.task();
        });
    },
  };
}

test("two ready players start a match and randomize who gets red", () => {
  const { service } = createHarness([0.9]);

  const sessionA = service.ensureSession("player-a-0001", "小红");
  const sessionB = service.ensureSession("player-b-0001", "小黑");

  service.joinTable(sessionA.id, 0, "A");
  service.joinTable(sessionB.id, 0, "B");
  service.toggleReady(sessionA.id);
  service.toggleReady(sessionB.id);

  const snapshotA = service.getSnapshot(sessionA.id);
  const snapshotB = service.getSnapshot(sessionB.id);

  assert.equal(snapshotA.currentTable.status, "playing");
  assert.equal(snapshotA.currentTable.yourSide, SIDES.BLACK);
  assert.equal(snapshotB.currentTable.yourSide, SIDES.RED);
  assert.match(snapshotA.currentTable.gameState.lastActionSummary, /执红先行/);
});

test("player cannot move when it is not their turn", () => {
  const { service } = createHarness([0]);
  const sessionA = service.ensureSession("player-a-0002", "甲");
  const sessionB = service.ensureSession("player-b-0002", "乙");

  service.joinTable(sessionA.id, 0, "A");
  service.joinTable(sessionB.id, 0, "B");
  service.toggleReady(sessionA.id);
  service.toggleReady(sessionB.id);

  assert.throws(
    () => service.move(sessionB.id, { pieceId: "black-rook-1", targetRow: 1, targetCol: 0 }),
    /当前回合不属于这颗棋子/
  );
});

test("leaving during a match resets the table back to lobby", () => {
  const { service } = createHarness([0]);
  const sessionA = service.ensureSession("player-a-0003", "阿甲");
  const sessionB = service.ensureSession("player-b-0003", "阿乙");

  service.joinTable(sessionA.id, 0, "A");
  service.joinTable(sessionB.id, 0, "B");
  service.toggleReady(sessionA.id);
  service.toggleReady(sessionB.id);
  service.leaveTable(sessionA.id);

  const snapshotA = service.getSnapshot(sessionA.id);
  const snapshotB = service.getSnapshot(sessionB.id);

  assert.equal(snapshotA.currentTable, null);
  assert.equal(snapshotB.currentTable, null);
  assert.equal(service.getSnapshot(sessionA.id).tables[0].status, "open");
});
