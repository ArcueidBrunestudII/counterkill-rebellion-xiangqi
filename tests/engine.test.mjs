import test from "node:test";
import assert from "node:assert/strict";

import {
  PIECE_TYPES,
  SIDES,
  createEmptyState,
  placePiece,
} from "../src/game-data.mjs";
import {
  getCounterkillBreakdown,
  getCounterkillResilience,
  getEffectiveCounterkillProbability,
  getProbabilityMoveProfile,
  getRebellionBreakdown,
  getRebellionOptions,
  getStandardLegalMoves,
  resolveMove,
} from "../src/engine.mjs";

function sequenceRandom(values, fallback = 0.99) {
  let index = 0;

  return () => {
    if (index < values.length) {
      const value = values[index];
      index += 1;
      return value;
    }

    return fallback;
  };
}

function createStateWithGenerals(currentSide = SIDES.RED) {
  const state = createEmptyState({ currentSide });
  placePiece(state, { id: "black-general", type: PIECE_TYPES.GENERAL, side: SIDES.BLACK, row: 0, col: 4 });
  placePiece(state, { id: "red-general", type: PIECE_TYPES.GENERAL, side: SIDES.RED, row: 9, col: 4 });
  placePiece(state, { id: "river-blocker", type: PIECE_TYPES.SOLDIER, side: SIDES.RED, row: 5, col: 4 });
  return state;
}

test("probability move profile includes friendly captures and does not depend on whose turn it is", () => {
  const state = createStateWithGenerals(SIDES.BLACK);
  placePiece(state, { id: "red-rook", type: PIECE_TYPES.ROOK, side: SIDES.RED, row: 9, col: 0 });
  placePiece(state, { id: "red-soldier", type: PIECE_TYPES.SOLDIER, side: SIDES.RED, row: 8, col: 0 });

  const moveProfile = getProbabilityMoveProfile(state, "red-rook");
  const legalMoves = getStandardLegalMoves(state, "red-rook");

  assert.equal(moveProfile.moveCount, 5);
  assert.equal(moveProfile.friendlyCaptureMoveCount, 2);
  assert.equal(moveProfile.enemyCaptureMoveCount, 0);
  assert.equal(legalMoves.some((move) => move.row === 8 && move.col === 0), false);
  assert.equal(legalMoves.some((move) => move.row === 9 && move.col === 4), false);
});

test("new counterkill and rebellion formulas stack base value, history bonuses, and uncapped growth", () => {
  const state = createStateWithGenerals(SIDES.RED);
  placePiece(state, {
    id: "red-soldier",
    type: PIECE_TYPES.SOLDIER,
    side: SIDES.RED,
    row: 4,
    col: 2,
    normalCaptureCount: 2,
    counterkillCount: 1,
    recentOwnTurnMovedFlags: [true, false, true, true],
    recentOwnTurnMoveDistances: [1, 2, 0, 3, 1],
  });

  const counterkill = getCounterkillBreakdown(state, "red-soldier");
  const rebellion = getRebellionBreakdown(state, "red-soldier");

  assert.equal(counterkill.moveProfile.moveCount, 3);
  assert.equal(counterkill.recentOwnTurnMoveCount, 3);
  assert.equal(counterkill.recentOwnTurnMovedSquares, 7);
  assert.equal(counterkill.resilience, 0.07);
  assert.ok(Math.abs(counterkill.rawProbability - (0.2 / 3 + 0.06 + 0.4 + 0.2)) < 1e-10);

  assert.equal(rebellion.moveProfile.baseRebellionMoveCount, 3);
  assert.ok(Math.abs(rebellion.rawProbability - (0.1 / 3 + 0.03 + 0.2 + 0.1 + 0.035)) < 1e-10);
});

test("counterkill and rebellion values do not jump when only the turn changes", () => {
  const redTurnState = createStateWithGenerals(SIDES.RED);
  const blackTurnState = createStateWithGenerals(SIDES.BLACK);

  placePiece(redTurnState, { id: "red-rook", type: PIECE_TYPES.ROOK, side: SIDES.RED, row: 4, col: 3 });
  placePiece(blackTurnState, { id: "red-rook", type: PIECE_TYPES.ROOK, side: SIDES.RED, row: 4, col: 3 });

  const redTurnCounterkill = getCounterkillBreakdown(redTurnState, "red-rook");
  const blackTurnCounterkill = getCounterkillBreakdown(blackTurnState, "red-rook");
  const redTurnRebellion = getRebellionBreakdown(redTurnState, "red-rook");
  const blackTurnRebellion = getRebellionBreakdown(blackTurnState, "red-rook");

  assert.equal(redTurnCounterkill.moveProfile.moveCount, 17);
  assert.equal(blackTurnCounterkill.moveProfile.moveCount, 17);
  assert.equal(redTurnCounterkill.baseProbability, 0.2 / 17);
  assert.equal(blackTurnCounterkill.baseProbability, 0.2 / 17);
  assert.equal(redTurnCounterkill.rawProbability, redTurnCounterkill.baseProbability);
  assert.equal(blackTurnCounterkill.rawProbability, blackTurnCounterkill.baseProbability);
  assert.equal(redTurnCounterkill.rawProbability, blackTurnCounterkill.rawProbability);

  assert.equal(redTurnRebellion.moveProfile.baseRebellionMoveCount, 17);
  assert.equal(blackTurnRebellion.moveProfile.baseRebellionMoveCount, 17);
  assert.equal(redTurnRebellion.baseProbability, 0.1 / 17);
  assert.equal(blackTurnRebellion.baseProbability, 0.1 / 17);
  assert.equal(redTurnRebellion.rawProbability, redTurnRebellion.baseProbability);
  assert.equal(blackTurnRebellion.rawProbability, blackTurnRebellion.baseProbability);
  assert.equal(redTurnRebellion.rawProbability, blackTurnRebellion.rawProbability);
});

test("effective counterkill probability uses the eater's resilience and is capped at ninety percent", () => {
  const state = createStateWithGenerals(SIDES.RED);
  placePiece(state, {
    id: "red-attacker",
    type: PIECE_TYPES.ROOK,
    side: SIDES.RED,
    row: 9,
    col: 0,
    recentOwnTurnMoveDistances: [9, 9, 9, 9, 9],
  });
  placePiece(state, {
    id: "black-defender",
    type: PIECE_TYPES.SOLDIER,
    side: SIDES.BLACK,
    row: 7,
    col: 0,
    normalCaptureCount: 5,
    counterkillCount: 5,
    recentOwnTurnMovedFlags: [true, true, true, true, true, true, true, true, true, true],
  });

  assert.equal(getCounterkillResilience(state.pieces["red-attacker"]), 0.45);
  assert.equal(getEffectiveCounterkillProbability(state, "black-defender", "red-attacker"), 0.9);
});

test("counterkill can nest three layers and records every successful responder", () => {
  const state = createStateWithGenerals(SIDES.RED);
  placePiece(state, {
    id: "red-rook",
    type: PIECE_TYPES.ROOK,
    side: SIDES.RED,
    row: 9,
    col: 0,
    normalCaptureCount: 1,
    counterkillCount: 2,
    recentOwnTurnMovedFlags: [true, true, true, true, true, true, true, true, true, true],
    recentOwnTurnMoveDistances: [1, 1, 1, 1, 1],
  });
  placePiece(state, {
    id: "black-soldier",
    type: PIECE_TYPES.SOLDIER,
    side: SIDES.BLACK,
    row: 7,
    col: 0,
    normalCaptureCount: 1,
    counterkillCount: 2,
    recentOwnTurnMovedFlags: [true, true, true, true, true, true, true, true, true, true],
    recentOwnTurnMoveDistances: [1, 1, 1, 1, 1],
  });

  const { state: nextState, result } = resolveMove(
    state,
    {
      side: SIDES.RED,
      pieceId: "red-rook",
      targetRow: 7,
      targetCol: 0,
    },
    { randomFn: sequenceRandom([0.99, 0.0, 0.0, 0.0]) }
  );

  assert.equal(result.triggeredRebellion, false);
  assert.equal(result.counterkillChain.length, 3);
  assert.equal(nextState.pieces["red-rook"].alive, false);
  assert.equal(nextState.pieces["black-soldier"].alive, true);
  assert.equal(nextState.pieces["black-soldier"].counterkillCount, 4);
  assert.equal(nextState.pieces["red-rook"].counterkillCount, 3);
  assert.equal(nextState.currentSide, SIDES.BLACK);
});

test("rebellion rate doubles when the declared target would leave an immediate enemy capture", () => {
  const state = createStateWithGenerals(SIDES.RED);
  placePiece(state, {
    id: "red-rook",
    type: PIECE_TYPES.ROOK,
    side: SIDES.RED,
    row: 9,
    col: 0,
    recentOwnTurnMovedFlags: [true, false, true],
  });
  placePiece(state, { id: "black-soldier", type: PIECE_TYPES.SOLDIER, side: SIDES.BLACK, row: 8, col: 4 });

  const rawBreakdown = getRebellionBreakdown(state, "red-rook");
  const aggressiveBreakdown = getRebellionBreakdown(state, "red-rook", {
    declaredTarget: { row: 8, col: 0 },
  });

  assert.equal(aggressiveBreakdown.declaredTargetCreatesThreat, true);
  assert.equal(aggressiveBreakdown.declaredThreatMultiplier, 2);
  assert.equal(aggressiveBreakdown.effectiveTriggerProbability, Math.min(1, rawBreakdown.rawProbability * 2));
});

test("rebellion options weight friendly captures by raw rebellion value and aggressive squares by two", () => {
  const state = createStateWithGenerals(SIDES.RED);
  placePiece(state, {
    id: "red-soldier",
    type: PIECE_TYPES.SOLDIER,
    side: SIDES.RED,
    row: 4,
    col: 2,
  });
  placePiece(state, { id: "red-horse", type: PIECE_TYPES.HORSE, side: SIDES.RED, row: 4, col: 3 });
  placePiece(state, { id: "black-soldier", type: PIECE_TYPES.SOLDIER, side: SIDES.BLACK, row: 4, col: 0 });

  const breakdown = getRebellionBreakdown(state, "red-soldier");
  const options = getRebellionOptions(state, "red-soldier");
  const friendlyOption = options.find((option) => option.row === 4 && option.col === 3);
  const aggressiveOption = options.find((option) => option.row === 4 && option.col === 1);
  const forwardOption = options.find((option) => option.row === 3 && option.col === 2);

  assert.equal(friendlyOption.weight, breakdown.rawProbability);
  assert.equal(aggressiveOption.weight, 2);
  assert.equal(forwardOption.weight, 1);
});

test("not answering check is now legal so the screen piece may walk away and leave the generals facing", () => {
  const state = createEmptyState({ currentSide: SIDES.RED });
  placePiece(state, { id: "black-general", type: PIECE_TYPES.GENERAL, side: SIDES.BLACK, row: 0, col: 4 });
  placePiece(state, { id: "red-general", type: PIECE_TYPES.GENERAL, side: SIDES.RED, row: 9, col: 4 });
  placePiece(state, { id: "screen-rook", type: PIECE_TYPES.ROOK, side: SIDES.RED, row: 5, col: 4 });

  const legalMoves = getStandardLegalMoves(state, "screen-rook");

  assert.equal(legalMoves.some((move) => move.row === 5 && move.col === 3), true);
});
