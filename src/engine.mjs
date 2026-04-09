import {
  BOARD_COLS,
  BOARD_ROWS,
  PIECE_TYPES,
  SIDES,
  getOpponentSide,
  getPieceGlyph,
  getPieceName,
  getSideLabel,
  getSideShortLabel,
} from "./game-data.mjs";

const ORTHOGONAL_STEPS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

const HORSE_PATTERNS = [
  { move: [-2, -1], leg: [-1, 0] },
  { move: [-2, 1], leg: [-1, 0] },
  { move: [-1, -2], leg: [0, -1] },
  { move: [1, -2], leg: [0, -1] },
  { move: [-1, 2], leg: [0, 1] },
  { move: [1, 2], leg: [0, 1] },
  { move: [2, -1], leg: [1, 0] },
  { move: [2, 1], leg: [1, 0] },
];

const ELEPHANT_PATTERNS = [
  { move: [-2, -2], eye: [-1, -1] },
  { move: [-2, 2], eye: [-1, 1] },
  { move: [2, -2], eye: [1, -1] },
  { move: [2, 2], eye: [1, 1] },
];

const MAX_COUNTERKILL_DEPTH = 3;
const MAX_FINAL_COUNTERKILL_PROBABILITY = 0.9;

function clonePiece(piece) {
  return {
    ...piece,
    recentOwnTurnMovedFlags: [...piece.recentOwnTurnMovedFlags],
    recentOwnTurnMoveDistances: [...piece.recentOwnTurnMoveDistances],
  };
}

function pushLimited(list, value, limit) {
  const next = [...list, value];

  if (next.length > limit) {
    next.shift();
  }

  return next;
}

function uniqueSortedMoves(moves) {
  const seen = new Set();

  return moves
    .filter((move) => {
      const key = `${move.row},${move.col}`;

      if (seen.has(key)) {
        return false;
      }

      seen.add(key);
      return true;
    })
    .sort((left, right) => left.row - right.row || left.col - right.col);
}

export function cloneState(state) {
  const pieces = {};

  Object.entries(state.pieces).forEach(([id, piece]) => {
    pieces[id] = clonePiece(piece);
  });

  return {
    ...state,
    board: state.board.map((row) => [...row]),
    pieces,
    highlightedMoves: state.highlightedMoves.map((move) => ({ ...move })),
    lastResolvedMove: state.lastResolvedMove ? JSON.parse(JSON.stringify(state.lastResolvedMove)) : null,
  };
}

export function isInsideBoard(row, col) {
  return row >= 0 && row < BOARD_ROWS && col >= 0 && col < BOARD_COLS;
}

function isInsidePalace(side, row, col) {
  const inColumns = col >= 3 && col <= 5;

  if (!inColumns) {
    return false;
  }

  return side === SIDES.RED ? row >= 7 && row <= 9 : row >= 0 && row <= 2;
}

function isAcrossRiver(side, row) {
  return side === SIDES.RED ? row <= 4 : row >= 5;
}

function getPieceAt(state, row, col) {
  if (!isInsideBoard(row, col)) {
    return null;
  }

  const occupantId = state.board[row][col];
  return occupantId ? state.pieces[occupantId] : null;
}

function canLandOn(state, piece, row, col, allowFriendlyCapture) {
  if (!isInsideBoard(row, col)) {
    return false;
  }

  const occupant = getPieceAt(state, row, col);

  if (!occupant) {
    return true;
  }

  return allowFriendlyCapture || occupant.side !== piece.side;
}

function appendSlidingMoves(state, piece, directions, allowFriendlyCapture) {
  const moves = [];

  directions.forEach(([deltaRow, deltaCol]) => {
    let row = piece.row + deltaRow;
    let col = piece.col + deltaCol;

    while (isInsideBoard(row, col)) {
      const occupant = getPieceAt(state, row, col);

      if (!occupant) {
        moves.push({ row, col });
      } else {
        if (allowFriendlyCapture || occupant.side !== piece.side) {
          moves.push({ row, col });
        }

        break;
      }

      row += deltaRow;
      col += deltaCol;
    }
  });

  return moves;
}

function appendCannonMoves(state, piece, allowFriendlyCapture) {
  const moves = [];

  ORTHOGONAL_STEPS.forEach(([deltaRow, deltaCol]) => {
    let row = piece.row + deltaRow;
    let col = piece.col + deltaCol;
    let screenFound = false;

    while (isInsideBoard(row, col)) {
      const occupant = getPieceAt(state, row, col);

      if (!screenFound) {
        if (!occupant) {
          moves.push({ row, col });
        } else {
          screenFound = true;
        }
      } else if (occupant) {
        if (allowFriendlyCapture || occupant.side !== piece.side) {
          moves.push({ row, col });
        }

        break;
      }

      row += deltaRow;
      col += deltaCol;
    }
  });

  return moves;
}

function findGeneral(state, side) {
  return Object.values(state.pieces).find(
    (piece) => piece.alive && piece.side === side && piece.type === PIECE_TYPES.GENERAL
  ) ?? null;
}

function isFlyingGeneralCaptureAvailable(state, piece) {
  const opposingGeneral = findGeneral(state, getOpponentSide(piece.side));

  if (!opposingGeneral || opposingGeneral.col !== piece.col) {
    return null;
  }

  const start = Math.min(piece.row, opposingGeneral.row) + 1;
  const end = Math.max(piece.row, opposingGeneral.row);

  for (let row = start; row < end; row += 1) {
    if (state.board[row][piece.col]) {
      return null;
    }
  }

  return { row: opposingGeneral.row, col: opposingGeneral.col };
}

function getPseudoMoves(state, piece, { allowFriendlyCapture = false } = {}) {
  if (!piece || !piece.alive) {
    return [];
  }

  switch (piece.type) {
    case PIECE_TYPES.GENERAL: {
      const moves = [];

      ORTHOGONAL_STEPS.forEach(([deltaRow, deltaCol]) => {
        const row = piece.row + deltaRow;
        const col = piece.col + deltaCol;

        if (isInsidePalace(piece.side, row, col) && canLandOn(state, piece, row, col, allowFriendlyCapture)) {
          moves.push({ row, col });
        }
      });

      const flyingMove = isFlyingGeneralCaptureAvailable(state, piece);

      if (flyingMove) {
        moves.push(flyingMove);
      }

      return moves;
    }

    case PIECE_TYPES.ADVISOR: {
      const moves = [];
      const deltas = [
        [-1, -1],
        [-1, 1],
        [1, -1],
        [1, 1],
      ];

      deltas.forEach(([deltaRow, deltaCol]) => {
        const row = piece.row + deltaRow;
        const col = piece.col + deltaCol;

        if (isInsidePalace(piece.side, row, col) && canLandOn(state, piece, row, col, allowFriendlyCapture)) {
          moves.push({ row, col });
        }
      });

      return moves;
    }

    case PIECE_TYPES.ELEPHANT: {
      const moves = [];

      ELEPHANT_PATTERNS.forEach(({ move, eye }) => {
        const row = piece.row + move[0];
        const col = piece.col + move[1];
        const eyeRow = piece.row + eye[0];
        const eyeCol = piece.col + eye[1];

        if (!isInsideBoard(row, col)) {
          return;
        }

        if (piece.side === SIDES.RED && row < 5) {
          return;
        }

        if (piece.side === SIDES.BLACK && row > 4) {
          return;
        }

        if (getPieceAt(state, eyeRow, eyeCol)) {
          return;
        }

        if (canLandOn(state, piece, row, col, allowFriendlyCapture)) {
          moves.push({ row, col });
        }
      });

      return moves;
    }

    case PIECE_TYPES.HORSE: {
      const moves = [];

      HORSE_PATTERNS.forEach(({ move, leg }) => {
        const legRow = piece.row + leg[0];
        const legCol = piece.col + leg[1];
        const row = piece.row + move[0];
        const col = piece.col + move[1];

        if (!isInsideBoard(row, col) || getPieceAt(state, legRow, legCol)) {
          return;
        }

        if (canLandOn(state, piece, row, col, allowFriendlyCapture)) {
          moves.push({ row, col });
        }
      });

      return moves;
    }

    case PIECE_TYPES.ROOK:
      return appendSlidingMoves(state, piece, ORTHOGONAL_STEPS, allowFriendlyCapture);

    case PIECE_TYPES.CANNON:
      return appendCannonMoves(state, piece, allowFriendlyCapture);

    case PIECE_TYPES.SOLDIER: {
      const moves = [];
      const forward = piece.side === SIDES.RED ? -1 : 1;
      const candidates = [{ row: piece.row + forward, col: piece.col }];

      if (isAcrossRiver(piece.side, piece.row)) {
        candidates.push({ row: piece.row, col: piece.col - 1 });
        candidates.push({ row: piece.row, col: piece.col + 1 });
      }

      candidates.forEach(({ row, col }) => {
        if (canLandOn(state, piece, row, col, allowFriendlyCapture)) {
          moves.push({ row, col });
        }
      });

      return moves;
    }

    default:
      return [];
  }
}

function applyRawMove(state, pieceId, targetRow, targetCol) {
  const piece = state.pieces[pieceId];
  const capturedPieceId = state.board[targetRow][targetCol];

  state.board[piece.row][piece.col] = null;

  if (capturedPieceId) {
    const capturedPiece = state.pieces[capturedPieceId];
    capturedPiece.alive = false;
    capturedPiece.row = null;
    capturedPiece.col = null;
  }

  piece.row = targetRow;
  piece.col = targetCol;
  state.board[targetRow][targetCol] = pieceId;

  return capturedPieceId ?? null;
}

function removePiece(state, pieceId) {
  const piece = state.pieces[pieceId];

  if (!piece || !piece.alive) {
    return;
  }

  state.board[piece.row][piece.col] = null;
  piece.alive = false;
  piece.row = null;
  piece.col = null;
}

function simulateMove(state, pieceId, targetRow, targetCol) {
  const nextState = cloneState(state);
  applyRawMove(nextState, pieceId, targetRow, targetCol);
  return nextState;
}

function getMoveDistance(fromRow, fromCol, toRow, toCol) {
  return Math.max(Math.abs(toRow - fromRow), Math.abs(toCol - fromCol));
}

function formatPercent(probability) {
  return `${(probability * 100).toFixed(1)}%`;
}

function formatPoint(row, col) {
  return `第${row + 1}行第${col + 1}列`;
}

function formatPieceForSentence(piece) {
  return `${getSideShortLabel(piece.side)}${getPieceGlyph(piece)}`;
}

function rollProbability(probability, randomFn) {
  return randomFn() < probability;
}

function chooseWeightedRandomMove(options, randomFn) {
  if (options.length === 0) {
    return null;
  }

  if (options.length === 1) {
    return options[0];
  }

  const totalWeight = options.reduce((sum, option) => sum + option.weight, 0);

  if (totalWeight <= 0) {
    const fallbackIndex = Math.min(options.length - 1, Math.floor(randomFn() * options.length));
    return options[fallbackIndex];
  }

  let cursor = randomFn() * totalWeight;

  for (const option of options) {
    cursor -= option.weight;

    if (cursor <= 0) {
      return option;
    }
  }

  return options[options.length - 1];
}

function recordOwnTurnHistory(state, side, movedPieceId, movedDistance) {
  Object.values(state.pieces).forEach((piece) => {
    if (piece.side !== side) {
      return;
    }

    const moved = piece.id === movedPieceId && movedDistance > 0;
    piece.recentOwnTurnMovedFlags = pushLimited(piece.recentOwnTurnMovedFlags, moved, 10);
    piece.recentOwnTurnMoveDistances = pushLimited(piece.recentOwnTurnMoveDistances, moved ? movedDistance : 0, 5);
  });
}

export function isSideInCheck(state, side) {
  const general = findGeneral(state, side);

  if (!general) {
    return false;
  }

  const attackerSide = getOpponentSide(side);

  return Object.values(state.pieces).some((piece) => {
    if (!piece.alive || piece.side !== attackerSide) {
      return false;
    }

    return getPseudoMoves(state, piece).some((move) => move.row === general.row && move.col === general.col);
  });
}

export function getLegalMoves(state, pieceId, { allowFriendlyCapture = false } = {}) {
  const piece = state.pieces[pieceId];

  if (!piece || !piece.alive) {
    return [];
  }

  return uniqueSortedMoves(getPseudoMoves(state, piece, { allowFriendlyCapture }));
}

export function getStandardLegalMoves(state, pieceId) {
  return getLegalMoves(state, pieceId, { allowFriendlyCapture: false });
}

export function getRebellionLegalMoves(state, pieceId) {
  return getLegalMoves(state, pieceId, { allowFriendlyCapture: true });
}

export function getProbabilityMoveProfile(state, pieceId) {
  const piece = state.pieces[pieceId];

  if (!piece || !piece.alive) {
    return {
      moveCount: 0,
      friendlyCaptureMoveCount: 0,
      enemyCaptureMoveCount: 0,
      emptyMoveCount: 0,
      baseRebellionMoveCount: 1,
      allMoves: [],
      friendlyCaptureMoves: [],
      enemyCaptureMoves: [],
      emptyMoves: [],
    };
  }

  const allMoves = getRebellionLegalMoves(state, pieceId);
  const friendlyCaptureMoves = [];
  const enemyCaptureMoves = [];
  const emptyMoves = [];

  allMoves.forEach((move) => {
    const occupant = getPieceAt(state, move.row, move.col);

    if (!occupant) {
      emptyMoves.push(move);
    } else if (occupant.side === piece.side) {
      friendlyCaptureMoves.push(move);
    } else {
      enemyCaptureMoves.push(move);
    }
  });

  const nonFriendlyCount = emptyMoves.length + enemyCaptureMoves.length;

  return {
    moveCount: allMoves.length,
    friendlyCaptureMoveCount: friendlyCaptureMoves.length,
    enemyCaptureMoveCount: enemyCaptureMoves.length,
    emptyMoveCount: emptyMoves.length,
    baseRebellionMoveCount: Math.max(1, nonFriendlyCount),
    allMoves,
    friendlyCaptureMoves,
    enemyCaptureMoves,
    emptyMoves,
  };
}

function getRecentOwnTurnMoveCount(piece) {
  return piece.recentOwnTurnMovedFlags.reduce((sum, moved) => sum + (moved ? 1 : 0), 0);
}

function getRecentOwnTurnMovedSquares(piece) {
  return piece.recentOwnTurnMoveDistances.reduce((sum, distance) => sum + distance, 0);
}

export function getCounterkillResilience(piece) {
  if (!piece) {
    return 0;
  }

  return getRecentOwnTurnMovedSquares(piece) * 0.01;
}

export function getCounterkillBreakdown(state, pieceId) {
  const piece = state.pieces[pieceId];

  if (!piece || !piece.alive) {
    return {
      moveProfile: getProbabilityMoveProfile(state, pieceId),
      recentOwnTurnMoveCount: 0,
      recentOwnTurnMovedSquares: 0,
      resilience: 0,
      baseProbability: 0,
      recentTurnBonus: 0,
      normalCaptureBonus: 0,
      counterkillBonus: 0,
      rawProbability: 0,
    };
  }

  const moveProfile = getProbabilityMoveProfile(state, pieceId);
  const recentOwnTurnMoveCount = getRecentOwnTurnMoveCount(piece);
  const recentOwnTurnMovedSquares = getRecentOwnTurnMovedSquares(piece);
  const resilience = getCounterkillResilience(piece);
  const baseProbability = 0.2 / Math.max(1, moveProfile.moveCount);
  const recentTurnBonus = recentOwnTurnMoveCount * 0.02;
  const normalCaptureBonus = piece.normalCaptureCount * 0.2;
  const counterkillBonus = piece.counterkillCount * 0.2;

  return {
    moveProfile,
    recentOwnTurnMoveCount,
    recentOwnTurnMovedSquares,
    resilience,
    baseProbability,
    recentTurnBonus,
    normalCaptureBonus,
    counterkillBonus,
    rawProbability: baseProbability + recentTurnBonus + normalCaptureBonus + counterkillBonus,
  };
}

export function getCounterkillProbability(state, pieceId) {
  return getCounterkillBreakdown(state, pieceId).rawProbability;
}

export function getEffectiveCounterkillProbability(state, responderId, attackerId) {
  const responder = state.pieces[responderId];
  const attacker = state.pieces[attackerId];

  if (!responder || !responder.alive || !attacker || !attacker.alive) {
    return 0;
  }

  const responderRawProbability = getCounterkillProbability(state, responderId);
  const attackerResilience = getCounterkillResilience(attacker);
  const reducedProbability = responderRawProbability * Math.max(0, 1 - attackerResilience);

  return Math.min(MAX_FINAL_COUNTERKILL_PROBABILITY, Math.max(0, reducedProbability));
}

function destinationEnablesEnemyCapture(state, pieceId, row, col) {
  const simulatedState = simulateMove(state, pieceId, row, col);
  const piece = simulatedState.pieces[pieceId];

  if (!piece || !piece.alive) {
    return false;
  }

  return getStandardLegalMoves(simulatedState, pieceId).some((move) => {
    const occupant = getPieceAt(simulatedState, move.row, move.col);
    return occupant && occupant.side !== piece.side;
  });
}

export function getRebellionBreakdown(state, pieceId, { declaredTarget = null } = {}) {
  const piece = state.pieces[pieceId];

  if (!piece || !piece.alive) {
    return {
      moveProfile: getProbabilityMoveProfile(state, pieceId),
      recentOwnTurnMoveCount: 0,
      recentOwnTurnMovedSquares: 0,
      resilience: 0,
      resilienceHalfBonus: 0,
      baseProbability: 0,
      recentTurnBonus: 0,
      normalCaptureBonus: 0,
      counterkillBonus: 0,
      declaredThreatMultiplier: 1,
      declaredTargetCreatesThreat: false,
      rawProbability: 0,
      effectiveTriggerProbability: 0,
    };
  }

  const moveProfile = getProbabilityMoveProfile(state, pieceId);
  const recentOwnTurnMoveCount = getRecentOwnTurnMoveCount(piece);
  const recentOwnTurnMovedSquares = getRecentOwnTurnMovedSquares(piece);
  const resilience = getCounterkillResilience(piece);
  const resilienceHalfBonus = resilience / 2;
  const baseProbability = 0.1 / moveProfile.baseRebellionMoveCount;
  const recentTurnBonus = recentOwnTurnMoveCount * 0.01;
  const normalCaptureBonus = piece.normalCaptureCount * 0.1;
  const counterkillBonus = piece.counterkillCount * 0.1;
  const rawProbability = baseProbability + recentTurnBonus + normalCaptureBonus + counterkillBonus + resilienceHalfBonus;
  const declaredTargetCreatesThreat = Boolean(
    declaredTarget && destinationEnablesEnemyCapture(state, pieceId, declaredTarget.row, declaredTarget.col)
  );
  const declaredThreatMultiplier = declaredTargetCreatesThreat ? 2 : 1;

  return {
    moveProfile,
    recentOwnTurnMoveCount,
    recentOwnTurnMovedSquares,
    resilience,
    resilienceHalfBonus,
    baseProbability,
    recentTurnBonus,
    normalCaptureBonus,
    counterkillBonus,
    declaredThreatMultiplier,
    declaredTargetCreatesThreat,
    rawProbability,
    effectiveTriggerProbability: Math.min(1, rawProbability * declaredThreatMultiplier),
  };
}

export function getRebellionProbability(state, pieceId, options) {
  return getRebellionBreakdown(state, pieceId, options).effectiveTriggerProbability;
}

export function getRebellionOptions(state, pieceId) {
  const piece = state.pieces[pieceId];

  if (!piece || !piece.alive) {
    return [];
  }

  const breakdown = getRebellionBreakdown(state, pieceId);

  return getRebellionLegalMoves(state, pieceId).map((move) => {
    const occupant = getPieceAt(state, move.row, move.col);
    const isFriendlyCapture = Boolean(occupant && occupant.side === piece.side);
    const createsEnemyThreat = destinationEnablesEnemyCapture(state, pieceId, move.row, move.col);
    let weight = 1;

    if (isFriendlyCapture) {
      weight *= breakdown.rawProbability;
    }

    if (createsEnemyThreat) {
      weight *= 2;
    }

    return {
      ...move,
      isFriendlyCapture,
      createsEnemyThreat,
      weight,
    };
  });
}

function sideHasAnyLegalMove(state, side) {
  return Object.values(state.pieces).some(
    (piece) => piece.alive && piece.side === side && getStandardLegalMoves(state, piece.id).length > 0
  );
}

function getWinnerFromGenerals(state) {
  const redGeneralAlive = Boolean(findGeneral(state, SIDES.RED));
  const blackGeneralAlive = Boolean(findGeneral(state, SIDES.BLACK));

  if (redGeneralAlive && blackGeneralAlive) {
    return null;
  }

  if (!redGeneralAlive && !blackGeneralAlive) {
    return null;
  }

  return redGeneralAlive ? SIDES.RED : SIDES.BLACK;
}

function evaluateBoardState(state, nextSide) {
  const winnerByGeneral = getWinnerFromGenerals(state);

  if (winnerByGeneral) {
    return {
      gameOver: true,
      winner: winnerByGeneral,
      nextSide,
      inCheck: false,
      reason: "general-captured",
    };
  }

  const inCheck = isSideInCheck(state, nextSide);
  const hasLegalMove = sideHasAnyLegalMove(state, nextSide);

  if (!hasLegalMove) {
    return {
      gameOver: true,
      winner: getOpponentSide(nextSide),
      nextSide,
      inCheck,
      reason: "no-legal-move",
    };
  }

  return {
    gameOver: false,
    winner: null,
    nextSide,
    inCheck,
    reason: null,
  };
}

function buildCounterkillChain(state, attackerId, defenderId, randomFn) {
  let killerId = attackerId;
  let targetId = defenderId;
  const chain = [];
  const successCounts = new Map();

  for (let depth = 1; depth <= MAX_COUNTERKILL_DEPTH; depth += 1) {
    const responderId = targetId;
    const targetPieceId = killerId;
    const effectiveProbability = getEffectiveCounterkillProbability(state, responderId, targetPieceId);
    const success = rollProbability(effectiveProbability, randomFn);

    chain.push({
      depth,
      responderId,
      targetId: targetPieceId,
      responderRawProbability: getCounterkillProbability(state, responderId),
      attackerResilience: getCounterkillResilience(state.pieces[targetPieceId]),
      effectiveProbability,
      success,
    });

    if (!success) {
      return {
        chain,
        successCounts,
        finalKillerId: killerId,
        finalVictimId: targetId,
      };
    }

    successCounts.set(responderId, (successCounts.get(responderId) ?? 0) + 1);
    [killerId, targetId] = [targetId, killerId];
  }

  return {
    chain,
    successCounts,
    finalKillerId: killerId,
    finalVictimId: targetId,
  };
}

function buildCounterkillNarration({
  piecesById,
  movingPiece,
  targetPiece,
  counterkillChain,
  finalCounterkillWinnerId,
  finalCounterkillVictimId,
}) {
  const successfulLayers = counterkillChain.filter((entry) => entry.success).length;

  if (successfulLayers === 0) {
    if (targetPiece.side === movingPiece.side) {
      return `${getPieceName(targetPiece)}想自保但没翻出来，最后还是被${getPieceName(movingPiece)}误伤了。`;
    }

    return `${getPieceName(targetPiece)}想反杀，结果没翻成功，还是被${getPieceName(movingPiece)}吃掉了。`;
  }

  const finalWinner = piecesById[finalCounterkillWinnerId];
  const finalVictim = piecesById[finalCounterkillVictimId];

  if (finalWinner.id === targetPiece.id) {
    if (successfulLayers === 1) {
      return `${getPieceName(targetPiece)}一口反杀，直接带走了${getPieceName(movingPiece)}。`;
    }

    return `${getPieceName(targetPiece)}连着反杀了反杀它的${getPieceName(movingPiece)}，最后站住的还是它。`;
  }

  if (finalWinner.id === movingPiece.id) {
    return `${getPieceName(movingPiece)}反杀了反杀它的${getPieceName(targetPiece)}，最后倒下的是${getPieceName(finalVictim)}。`;
  }

  return `${getPieceName(finalWinner)}在这轮连环反杀里笑到了最后。`;
}

function buildSummary({
  piecesById,
  movingPiece,
  declaredTarget,
  finalTarget,
  targetPiece,
  triggeredRebellion,
  rebellionChoice,
  counterkillChain,
  finalCounterkillWinnerId,
  finalCounterkillVictimId,
  evaluation,
}) {
  const messages = [];

  if (triggeredRebellion) {
    if (declaredTarget.row === finalTarget.row && declaredTarget.col === finalTarget.col) {
      messages.push(`${formatPieceForSentence(movingPiece)}突然闹了一下，但兜一圈还是冲向了原目标。`);
    } else if (rebellionChoice?.createsEnemyThreat) {
      messages.push(`${formatPieceForSentence(movingPiece)}突然反叛，猛地拐到${formatPoint(finalTarget.row, finalTarget.col)}，还顺手摆出了继续吃子的架势。`);
    } else {
      messages.push(`${formatPieceForSentence(movingPiece)}突然反叛，改走到了${formatPoint(finalTarget.row, finalTarget.col)}。`);
    }
  }

  if (targetPiece) {
    messages.push(
      buildCounterkillNarration({
        piecesById,
        movingPiece,
        targetPiece,
        counterkillChain,
        finalCounterkillWinnerId,
        finalCounterkillVictimId,
      })
    );
  } else {
    messages.push(`${getPieceName(movingPiece)}稳稳落在了${formatPoint(finalTarget.row, finalTarget.col)}。`);
  }

  if (evaluation.gameOver) {
    if (evaluation.reason === "general-captured") {
      messages.push(`${getSideLabel(evaluation.winner)}拿下了将帅，这盘赢了。`);
    } else {
      messages.push(`${getSideLabel(evaluation.nextSide)}已经没子可走，${getSideLabel(evaluation.winner)}赢了。`);
    }
  } else if (evaluation.inCheck) {
    messages.push(`轮到${getSideLabel(evaluation.nextSide)}，而且现在还在被将，不过这版可以先不应将。`);
  } else {
    messages.push(`轮到${getSideLabel(evaluation.nextSide)}。`);
  }

  return messages.join("");
}

export function resolveMove(state, moveIntent, { randomFn = Math.random } = {}) {
  const { pieceId, targetRow, targetCol, side } = moveIntent;

  if (state.gameOver) {
    throw new Error("对局已经结束，不能继续走子。");
  }

  const piece = state.pieces[pieceId];

  if (!piece || !piece.alive) {
    throw new Error("所选棋子不存在。");
  }

  if (piece.side !== state.currentSide || side !== state.currentSide) {
    throw new Error("当前回合不属于这颗棋子。");
  }

  const standardMoves = getStandardLegalMoves(state, pieceId);

  if (!standardMoves.some((move) => move.row === targetRow && move.col === targetCol)) {
    throw new Error("目标落点不合法。");
  }

  const declaredTarget = { row: targetRow, col: targetCol };
  const rebellionBreakdown = getRebellionBreakdown(state, pieceId, { declaredTarget });
  const rebellionOptions = getRebellionOptions(state, pieceId);
  let finalTarget = declaredTarget;
  let triggeredRebellion = false;
  let rebellionChoice = null;

  if (rebellionOptions.length > 0 && rollProbability(rebellionBreakdown.effectiveTriggerProbability, randomFn)) {
    rebellionChoice = chooseWeightedRandomMove(rebellionOptions, randomFn);

    if (rebellionChoice) {
      finalTarget = { row: rebellionChoice.row, col: rebellionChoice.col };
      triggeredRebellion = true;
    }
  }

  const nextState = cloneState(state);
  const targetPieceId = nextState.board[finalTarget.row][finalTarget.col];
  const targetPieceBeforeResolution = targetPieceId ? { ...nextState.pieces[targetPieceId] } : null;
  const counterkillChainResult = targetPieceId ? buildCounterkillChain(state, pieceId, targetPieceId, randomFn) : null;
  const counterkillChain = counterkillChainResult?.chain ?? [];

  counterkillChainResult?.successCounts.forEach((count, id) => {
    nextState.pieces[id].counterkillCount += count;
  });

  let movedDistance = 0;
  let capturedPieceIds = [];
  let nextSide = getOpponentSide(piece.side);
  let finalRow = finalTarget.row;
  let finalCol = finalTarget.col;

  if (!targetPieceId) {
    applyRawMove(nextState, pieceId, finalTarget.row, finalTarget.col);
    movedDistance = getMoveDistance(piece.row, piece.col, finalTarget.row, finalTarget.col);
  } else if (counterkillChainResult.finalKillerId === pieceId) {
    const capturedPieceId = applyRawMove(nextState, pieceId, finalTarget.row, finalTarget.col);
    nextState.pieces[pieceId].normalCaptureCount += 1;
    movedDistance = getMoveDistance(piece.row, piece.col, finalTarget.row, finalTarget.col);
    capturedPieceIds = capturedPieceId ? [capturedPieceId] : [];
  } else {
    removePiece(nextState, pieceId);
    finalRow = null;
    finalCol = null;
    capturedPieceIds = [pieceId];
    nextSide = targetPieceBeforeResolution.side;
  }

  recordOwnTurnHistory(nextState, piece.side, pieceId, movedDistance);
  nextState.currentSide = nextSide;

  const evaluation = evaluateBoardState(nextState, nextSide);
  const summary = buildSummary({
    piecesById: state.pieces,
    movingPiece: { ...piece },
    declaredTarget,
    finalTarget,
    targetPiece: targetPieceBeforeResolution,
    triggeredRebellion,
    rebellionChoice,
    counterkillChain,
    finalCounterkillWinnerId: counterkillChainResult?.finalKillerId ?? null,
    finalCounterkillVictimId: counterkillChainResult?.finalVictimId ?? null,
    evaluation,
  });

  const result = {
    finalRow,
    finalCol,
    triggeredRebellion,
    counterkillChain,
    capturedPieceIds,
    nextSide,
    gameOver: evaluation.gameOver,
    winner: evaluation.winner,
    summary,
  };

  nextState.gameOver = evaluation.gameOver;
  nextState.winner = evaluation.winner;
  nextState.lastActionSummary = summary;
  nextState.lastResolvedMove = result;
  nextState.selectedPieceId = null;
  nextState.highlightedMoves = [];

  return { state: nextState, result };
}
