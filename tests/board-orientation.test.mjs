import test from "node:test";
import assert from "node:assert/strict";

import { SIDES } from "../src/game-data.mjs";
import {
  formatDisplayPosition,
  getBoardOrientationSide,
  toBoardCoordinates,
  toDisplayCoordinates,
} from "../src/board-orientation.mjs";

test("red side keeps the default board orientation", () => {
  assert.equal(getBoardOrientationSide(SIDES.RED), SIDES.RED);
  assert.deepEqual(toDisplayCoordinates(0, 0, SIDES.RED), { row: 0, col: 0 });
  assert.deepEqual(toBoardCoordinates(9, 8, SIDES.RED), { row: 9, col: 8 });
  assert.equal(formatDisplayPosition(4, 3, SIDES.RED), "第 5 行第 4 列");
});

test("black side flips the board so its own camp stays at the bottom", () => {
  assert.equal(getBoardOrientationSide(SIDES.BLACK), SIDES.BLACK);
  assert.deepEqual(toDisplayCoordinates(0, 0, SIDES.BLACK), { row: 9, col: 8 });
  assert.deepEqual(toDisplayCoordinates(9, 8, SIDES.BLACK), { row: 0, col: 0 });
  assert.deepEqual(toBoardCoordinates(9, 8, SIDES.BLACK), { row: 0, col: 0 });
  assert.deepEqual(toBoardCoordinates(0, 0, SIDES.BLACK), { row: 9, col: 8 });
  assert.equal(formatDisplayPosition(4, 3, SIDES.BLACK), "第 6 行第 6 列");
});
