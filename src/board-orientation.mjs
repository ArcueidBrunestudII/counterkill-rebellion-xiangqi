import { BOARD_COLS, BOARD_ROWS, SIDES } from "./game-data.mjs";

export function getBoardOrientationSide(playerSide) {
  return playerSide === SIDES.BLACK ? SIDES.BLACK : SIDES.RED;
}

export function toDisplayCoordinates(row, col, playerSide) {
  const orientation = getBoardOrientationSide(playerSide);

  if (orientation === SIDES.BLACK) {
    return {
      row: BOARD_ROWS - 1 - row,
      col: BOARD_COLS - 1 - col,
    };
  }

  return { row, col };
}

export function toBoardCoordinates(row, col, playerSide) {
  return toDisplayCoordinates(row, col, playerSide);
}

export function formatDisplayPosition(row, col, playerSide) {
  const display = toDisplayCoordinates(row, col, playerSide);
  return `第 ${display.row + 1} 行第 ${display.col + 1} 列`;
}
