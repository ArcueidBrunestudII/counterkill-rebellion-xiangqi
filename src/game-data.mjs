export const BOARD_ROWS = 10;
export const BOARD_COLS = 9;

export const SIDES = Object.freeze({
  RED: "red",
  BLACK: "black",
});

export const PIECE_TYPES = Object.freeze({
  GENERAL: "general",
  ADVISOR: "advisor",
  ELEPHANT: "elephant",
  HORSE: "horse",
  ROOK: "rook",
  CANNON: "cannon",
  SOLDIER: "soldier",
});

const PIECE_LABELS = Object.freeze({
  [SIDES.RED]: {
    [PIECE_TYPES.GENERAL]: "帅",
    [PIECE_TYPES.ADVISOR]: "仕",
    [PIECE_TYPES.ELEPHANT]: "相",
    [PIECE_TYPES.HORSE]: "马",
    [PIECE_TYPES.ROOK]: "车",
    [PIECE_TYPES.CANNON]: "炮",
    [PIECE_TYPES.SOLDIER]: "兵",
  },
  [SIDES.BLACK]: {
    [PIECE_TYPES.GENERAL]: "将",
    [PIECE_TYPES.ADVISOR]: "士",
    [PIECE_TYPES.ELEPHANT]: "象",
    [PIECE_TYPES.HORSE]: "马",
    [PIECE_TYPES.ROOK]: "车",
    [PIECE_TYPES.CANNON]: "炮",
    [PIECE_TYPES.SOLDIER]: "卒",
  },
});

const PIECE_ASSET_NAMES = Object.freeze({
  [SIDES.RED]: {
    [PIECE_TYPES.GENERAL]: "red_king.svg",
    [PIECE_TYPES.ADVISOR]: "red_advisor.svg",
    [PIECE_TYPES.ELEPHANT]: "red_bishop.svg",
    [PIECE_TYPES.HORSE]: "red_knight.svg",
    [PIECE_TYPES.ROOK]: "red_rook.svg",
    [PIECE_TYPES.CANNON]: "red_cannon.svg",
    [PIECE_TYPES.SOLDIER]: "red_pawn.svg",
  },
  [SIDES.BLACK]: {
    [PIECE_TYPES.GENERAL]: "black_king.svg",
    [PIECE_TYPES.ADVISOR]: "black_advisor.svg",
    [PIECE_TYPES.ELEPHANT]: "black_bishop.svg",
    [PIECE_TYPES.HORSE]: "black_knight.svg",
    [PIECE_TYPES.ROOK]: "black_rook.svg",
    [PIECE_TYPES.CANNON]: "black_cannon.svg",
    [PIECE_TYPES.SOLDIER]: "black_pawn.svg",
  },
});

export const VISUAL_ATTRIBUTION = Object.freeze({
  projectName: "Kadagaden/chess-pieces",
  setName: "gmchess style wood xiangqi set",
  repositoryUrl: "https://github.com/Kadagaden/chess-pieces",
  licenseName: "CC-BY-4.0",
});

const STARTING_LAYOUT = Object.freeze([
  [PIECE_TYPES.ROOK, SIDES.BLACK, 0, 0, "black-rook-1"],
  [PIECE_TYPES.HORSE, SIDES.BLACK, 0, 1, "black-horse-1"],
  [PIECE_TYPES.ELEPHANT, SIDES.BLACK, 0, 2, "black-elephant-1"],
  [PIECE_TYPES.ADVISOR, SIDES.BLACK, 0, 3, "black-advisor-1"],
  [PIECE_TYPES.GENERAL, SIDES.BLACK, 0, 4, "black-general-1"],
  [PIECE_TYPES.ADVISOR, SIDES.BLACK, 0, 5, "black-advisor-2"],
  [PIECE_TYPES.ELEPHANT, SIDES.BLACK, 0, 6, "black-elephant-2"],
  [PIECE_TYPES.HORSE, SIDES.BLACK, 0, 7, "black-horse-2"],
  [PIECE_TYPES.ROOK, SIDES.BLACK, 0, 8, "black-rook-2"],
  [PIECE_TYPES.CANNON, SIDES.BLACK, 2, 1, "black-cannon-1"],
  [PIECE_TYPES.CANNON, SIDES.BLACK, 2, 7, "black-cannon-2"],
  [PIECE_TYPES.SOLDIER, SIDES.BLACK, 3, 0, "black-soldier-1"],
  [PIECE_TYPES.SOLDIER, SIDES.BLACK, 3, 2, "black-soldier-2"],
  [PIECE_TYPES.SOLDIER, SIDES.BLACK, 3, 4, "black-soldier-3"],
  [PIECE_TYPES.SOLDIER, SIDES.BLACK, 3, 6, "black-soldier-4"],
  [PIECE_TYPES.SOLDIER, SIDES.BLACK, 3, 8, "black-soldier-5"],
  [PIECE_TYPES.ROOK, SIDES.RED, 9, 0, "red-rook-1"],
  [PIECE_TYPES.HORSE, SIDES.RED, 9, 1, "red-horse-1"],
  [PIECE_TYPES.ELEPHANT, SIDES.RED, 9, 2, "red-elephant-1"],
  [PIECE_TYPES.ADVISOR, SIDES.RED, 9, 3, "red-advisor-1"],
  [PIECE_TYPES.GENERAL, SIDES.RED, 9, 4, "red-general-1"],
  [PIECE_TYPES.ADVISOR, SIDES.RED, 9, 5, "red-advisor-2"],
  [PIECE_TYPES.ELEPHANT, SIDES.RED, 9, 6, "red-elephant-2"],
  [PIECE_TYPES.HORSE, SIDES.RED, 9, 7, "red-horse-2"],
  [PIECE_TYPES.ROOK, SIDES.RED, 9, 8, "red-rook-2"],
  [PIECE_TYPES.CANNON, SIDES.RED, 7, 1, "red-cannon-1"],
  [PIECE_TYPES.CANNON, SIDES.RED, 7, 7, "red-cannon-2"],
  [PIECE_TYPES.SOLDIER, SIDES.RED, 6, 0, "red-soldier-1"],
  [PIECE_TYPES.SOLDIER, SIDES.RED, 6, 2, "red-soldier-2"],
  [PIECE_TYPES.SOLDIER, SIDES.RED, 6, 4, "red-soldier-3"],
  [PIECE_TYPES.SOLDIER, SIDES.RED, 6, 6, "red-soldier-4"],
  [PIECE_TYPES.SOLDIER, SIDES.RED, 6, 8, "red-soldier-5"],
]);

export function createBoard() {
  return Array.from({ length: BOARD_ROWS }, () => Array(BOARD_COLS).fill(null));
}

export function getSideLabel(side) {
  return side === SIDES.RED ? "红方" : "黑方";
}

export function getSideShortLabel(side) {
  return side === SIDES.RED ? "红" : "黑";
}

export function getOpponentSide(side) {
  return side === SIDES.RED ? SIDES.BLACK : SIDES.RED;
}

export function getPieceGlyph(pieceOrType, side) {
  if (typeof pieceOrType === "object") {
    return PIECE_LABELS[pieceOrType.side][pieceOrType.type];
  }

  return PIECE_LABELS[side][pieceOrType];
}

export function getPieceName(piece) {
  return `${getSideShortLabel(piece.side)}${getPieceGlyph(piece)}`;
}

export function getPieceAssetPath(pieceOrType, side) {
  const resolvedSide = typeof pieceOrType === "object" ? pieceOrType.side : side;
  const resolvedType = typeof pieceOrType === "object" ? pieceOrType.type : pieceOrType;
  const assetName = PIECE_ASSET_NAMES[resolvedSide][resolvedType];

  return new URL(`../assets/xiangqi-gmchess/pieces/${assetName}`, import.meta.url).href;
}

export function getBoardAssetPath() {
  return new URL("../assets/xiangqi-gmchess/board.svg", import.meta.url).href;
}

export function getLicenseAssetPath() {
  return new URL("../assets/xiangqi-gmchess/LICENSE-CC-BY-4.0.txt", import.meta.url).href;
}

function createPiece(id, type, side, row, col, {
  normalCaptureCount = 0,
  counterkillCount = 0,
  recentOwnTurnMovedFlags = [],
  recentOwnTurnMoveDistances = [],
} = {}) {
  return {
    id,
    type,
    side,
    row,
    col,
    alive: true,
    normalCaptureCount,
    counterkillCount,
    recentOwnTurnMovedFlags: [...recentOwnTurnMovedFlags],
    recentOwnTurnMoveDistances: [...recentOwnTurnMoveDistances],
  };
}

export function rebuildBoard(pieces) {
  const board = createBoard();

  Object.values(pieces).forEach((piece) => {
    if (piece.alive && piece.row !== null && piece.col !== null) {
      board[piece.row][piece.col] = piece.id;
    }
  });

  return board;
}

export function createInitialState() {
  const pieces = {};

  STARTING_LAYOUT.forEach(([type, side, row, col, id]) => {
    pieces[id] = createPiece(id, type, side, row, col);
  });

  return {
    board: rebuildBoard(pieces),
    pieces,
    currentSide: SIDES.RED,
    selectedPieceId: null,
    highlightedMoves: [],
    gameOver: false,
    winner: null,
    lastActionSummary: "红方先行。",
    lastResolvedMove: null,
  };
}

export function createEmptyState({ currentSide = SIDES.RED, lastActionSummary = "" } = {}) {
  return {
    board: createBoard(),
    pieces: {},
    currentSide,
    selectedPieceId: null,
    highlightedMoves: [],
    gameOver: false,
    winner: null,
    lastActionSummary,
    lastResolvedMove: null,
  };
}

export function placePiece(state, {
  id,
  type,
  side,
  row,
  col,
  normalCaptureCount = 0,
  counterkillCount = 0,
  recentOwnTurnMovedFlags = [],
  recentOwnTurnMoveDistances = [],
  alive = true,
} = {}) {
  const pieceId = id ?? `${side}-${type}-${Object.keys(state.pieces).length + 1}`;
  const piece = createPiece(pieceId, type, side, row, col, {
    normalCaptureCount,
    counterkillCount,
    recentOwnTurnMovedFlags,
    recentOwnTurnMoveDistances,
  });

  piece.alive = alive;
  piece.row = alive ? row : null;
  piece.col = alive ? col : null;

  state.pieces[pieceId] = piece;

  if (alive && row !== null && col !== null) {
    state.board[row][col] = pieceId;
  }

  return pieceId;
}
