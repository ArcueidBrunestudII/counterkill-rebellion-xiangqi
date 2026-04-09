import {
  getPieceAssetPath,
  getPieceName,
  getSideLabel,
} from "./game-data.mjs";
import {
  formatDisplayPosition,
  getBoardOrientationSide,
  toBoardCoordinates,
} from "./board-orientation.mjs";
import {
  getCounterkillBreakdown,
  getCounterkillResilience,
  getProbabilityMoveProfile,
  getRebellionBreakdown,
  getStandardLegalMoves,
} from "./engine.mjs";

const STORAGE_KEYS = Object.freeze({
  sessionId: "xiangqi-online-session-id",
  nickname: "xiangqi-online-nickname",
});

const HEARTBEAT_INTERVAL_MS = 20_000;

const lobbyViewElement = document.querySelector("#lobby-view");
const roomViewElement = document.querySelector("#room-view");
const gameViewElement = document.querySelector("#game-view");
const tablesGridElement = document.querySelector("#tables-grid");
const lobbyHintElement = document.querySelector("#lobby-hint");
const nicknameInputElement = document.querySelector("#nickname-input");
const saveNicknameButtonElement = document.querySelector("#save-nickname");
const roomTitleElement = document.querySelector("#room-title");
const roomStatusElement = document.querySelector("#room-status");
const roomSeatsElement = document.querySelector("#room-seats");
const readyButtonElement = document.querySelector("#ready-button");
const leaveButtonElement = document.querySelector("#leave-button");
const boardElement = document.querySelector("#board");
const turnIndicatorElement = document.querySelector("#turn-indicator");
const statusMessageElement = document.querySelector("#status-message");
const gameTitleElement = document.querySelector("#game-title");
const boardNoteElement = document.querySelector("#board-note");
const returnBannerElement = document.querySelector("#return-banner");
const selectionContentElement = document.querySelector("#selection-content");
const sessionContentElement = document.querySelector("#session-content");
const eventLogElement = document.querySelector("#event-log");
const clearSelectionButtonElement = document.querySelector("#clear-selection");
const leaveMatchButtonElement = document.querySelector("#leave-match-button");

const clientState = {
  sessionId: readStorage(STORAGE_KEYS.sessionId),
  nickname: readStorage(STORAGE_KEYS.nickname) ?? "",
  snapshot: null,
  selectedPieceId: null,
  inspectedPieceId: null,
  pendingMove: false,
  connectionState: "connecting",
  lastError: "",
  eventSource: null,
  heartbeatTimerId: null,
};

const cellMap = new Map();

function readStorage(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key, value) {
  try {
    if (!value) {
      window.localStorage.removeItem(key);
      return;
    }

    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage failures.
  }
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatPercent(probability) {
  return `${(probability * 100).toFixed(1)}%`;
}

function getBoardOrientation() {
  return getBoardOrientationSide(getMySide());
}

function formatPosition(piece) {
  return piece.alive ? formatDisplayPosition(piece.row, piece.col, getBoardOrientation()) : "已离场";
}

function formatCountdown(countdownMs) {
  if (countdownMs == null) {
    return "";
  }

  return `${Math.max(1, Math.ceil(countdownMs / 1000))} 秒`;
}

function buildList(items) {
  return `<ul class="stack-list">${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`;
}

function getSnapshot() {
  return clientState.snapshot;
}

function getCurrentTable() {
  return getSnapshot()?.currentTable ?? null;
}

function getGameState() {
  return getCurrentTable()?.gameState ?? null;
}

function getMySide() {
  return getCurrentTable()?.yourSide ?? null;
}

function isGameViewVisible() {
  const table = getCurrentTable();
  return Boolean(table && (table.status === "playing" || table.status === "finished"));
}

function isMyTurn() {
  const table = getCurrentTable();
  return Boolean(table && table.status === "playing" && table.yourSide === table.gameState.currentSide);
}

function getHighlightedMoves() {
  const gameState = getGameState();

  if (!gameState || !clientState.selectedPieceId || !isMyTurn()) {
    return [];
  }

  return getStandardLegalMoves(gameState, clientState.selectedPieceId);
}

function getDisplayedPiece() {
  const gameState = getGameState();

  if (!gameState) {
    return null;
  }

  if (clientState.inspectedPieceId && gameState.pieces[clientState.inspectedPieceId]) {
    return gameState.pieces[clientState.inspectedPieceId];
  }

  if (clientState.selectedPieceId && gameState.pieces[clientState.selectedPieceId]) {
    return gameState.pieces[clientState.selectedPieceId];
  }

  return null;
}

function buildSelectionMarkup(piece, gameState) {
  const moveProfile = getProbabilityMoveProfile(gameState, piece.id);
  const counterkill = getCounterkillBreakdown(gameState, piece.id);
  const rebellion = getRebellionBreakdown(gameState, piece.id);
  const resilience = getCounterkillResilience(piece);
  const ownerText = piece.side === getMySide() ? "你的棋子" : "对手的棋子";
  const turnText = piece.side === gameState.currentSide ? "当前轮到它这一方行动" : "当前轮到对手行动";
  const counterkillLines = [
    `基础反杀值：20% / ${Math.max(1, moveProfile.moveCount)} = ${formatPercent(counterkill.baseProbability)}`,
    `最近 10 个己方回合移动 ${counterkill.recentOwnTurnMoveCount} 次：+${formatPercent(counterkill.recentTurnBonus)}`,
    `普通吃子 ${piece.normalCaptureCount} 次：+${formatPercent(counterkill.normalCaptureBonus)}`,
    `成功反杀 ${piece.counterkillCount} 次：+${formatPercent(counterkill.counterkillBonus)}`,
    "实战时还会乘上吃子方的 (1 - 反杀韧性)，最终概率封顶 90%",
  ];
  const rebellionLines = [
    `基础反叛值：10% / ${rebellion.moveProfile.baseRebellionMoveCount} = ${formatPercent(rebellion.baseProbability)}`,
    `最近 10 个己方回合移动 ${rebellion.recentOwnTurnMoveCount} 次：+${formatPercent(rebellion.recentTurnBonus)}`,
    `普通吃子 ${piece.normalCaptureCount} 次：+${formatPercent(rebellion.normalCaptureBonus)}`,
    `成功反杀 ${piece.counterkillCount} 次：+${formatPercent(rebellion.counterkillBonus)}`,
    `反杀韧性的一半：+${formatPercent(rebellion.resilienceHalfBonus)}`,
    "如果申报落点走完后还能继续吃子，本次反叛触发率再乘 2",
    "误吃己方的落点在随机时会按反叛值加权，但不计入基础分母",
  ];
  const resilienceLines = [
    `最近 5 个己方回合累计走了 ${counterkill.recentOwnTurnMovedSquares} 格`,
    `当前反杀韧性：${formatPercent(resilience)}`,
    `同时给反叛值追加：${formatPercent(rebellion.resilienceHalfBonus)}`,
    "这版允许先不应将，所以统计不会因为被将而被过滤掉",
  ];

  return `
    <div class="piece-identity">
      <div class="piece-avatar">
        <img src="${escapeHtml(getPieceAssetPath(piece))}" alt="${escapeHtml(getPieceName(piece))}">
      </div>
      <div>
        <h3>${escapeHtml(getPieceName(piece))}</h3>
        <p class="piece-meta">${escapeHtml(formatPosition(piece))} · ${escapeHtml(ownerText)} · ${escapeHtml(turnText)}</p>
      </div>
    </div>

    <div class="metric-strip">
      <div class="metric-pill">
        <span>可走格</span>
        <strong>${moveProfile.moveCount}</strong>
      </div>
      <div class="metric-pill">
        <span>可误吃己子</span>
        <strong>${moveProfile.friendlyCaptureMoveCount}</strong>
      </div>
      <div class="metric-pill">
        <span>可吃敌子</span>
        <strong>${moveProfile.enemyCaptureMoveCount}</strong>
      </div>
      <div class="metric-pill">
        <span>近 10 回合移动</span>
        <strong>${counterkill.recentOwnTurnMoveCount}</strong>
      </div>
    </div>

    <section class="stack-card">
      <div class="stack-head">
        <div>
          <h4>反杀值</h4>
          <p>原始反杀触发率</p>
        </div>
        <strong class="stack-total">${formatPercent(counterkill.rawProbability)}</strong>
      </div>
      ${buildList(counterkillLines)}
    </section>

    <section class="stack-card">
      <div class="stack-head">
        <div>
          <h4>反叛值</h4>
          <p>未乘战术加速前的基础触发率</p>
        </div>
        <strong class="stack-total">${formatPercent(rebellion.rawProbability)}</strong>
      </div>
      ${buildList(rebellionLines)}
    </section>

    <section class="stack-card">
      <div class="stack-head">
        <div>
          <h4>反杀韧性</h4>
          <p>会压低对手对它发动的最终反杀率</p>
        </div>
        <strong class="stack-total">${formatPercent(resilience)}</strong>
      </div>
      ${buildList(resilienceLines)}
    </section>
  `;
}

function setConnectionState(nextState, errorMessage = "") {
  clientState.connectionState = nextState;
  clientState.lastError = errorMessage;
  renderTopbar();
  renderSessionPanel();
}

function setSectionVisibility(element, visible) {
  element.classList.toggle("is-hidden", !visible);
}

function persistSession(sessionId, nickname) {
  clientState.sessionId = sessionId;
  clientState.nickname = nickname;
  writeStorage(STORAGE_KEYS.sessionId, sessionId);
  writeStorage(STORAGE_KEYS.nickname, nickname);
}

async function bootstrap() {
  const params = new URLSearchParams();

  if (clientState.sessionId) {
    params.set("sessionId", clientState.sessionId);
  }

  if (clientState.nickname) {
    params.set("nickname", clientState.nickname);
  }

  const response = await fetch(`/api/bootstrap?${params.toString()}`);

  if (!response.ok) {
    throw new Error("初始化失败，无法连接大厅。");
  }

  const payload = await response.json();
  persistSession(payload.sessionId, payload.snapshot.session.nickname);
  nicknameInputElement.value = clientState.nickname;
  applySnapshot(payload.snapshot);
}

function connectEventStream() {
  if (!clientState.sessionId) {
    return;
  }

  clientState.eventSource?.close();
  const eventSource = new EventSource(`/api/events?sessionId=${encodeURIComponent(clientState.sessionId)}`);
  clientState.eventSource = eventSource;

  eventSource.addEventListener("snapshot", (event) => {
    const nextSnapshot = JSON.parse(event.data);
    applySnapshot(nextSnapshot);
    setConnectionState("online");
  });

  eventSource.onopen = () => {
    setConnectionState("online");
  };

  eventSource.onerror = () => {
    setConnectionState("reconnecting", "实时连接断开，正在自动重连。");
  };
}

function ensureHeartbeat() {
  if (clientState.heartbeatTimerId) {
    window.clearInterval(clientState.heartbeatTimerId);
  }

  clientState.heartbeatTimerId = window.setInterval(() => {
    void sendAction("heartbeat", {}, { quiet: true });
  }, HEARTBEAT_INTERVAL_MS);
}

async function sendAction(action, payload = {}, { quiet = false } = {}) {
  if (!clientState.sessionId) {
    if (!quiet) {
      throw new Error("会话尚未初始化。");
    }

    return null;
  }

  const response = await fetch("/api/action", {
    method: "POST",
    headers: {
      "Content-Type": "application/json; charset=utf-8",
    },
    body: JSON.stringify({
      sessionId: clientState.sessionId,
      action,
      ...payload,
    }),
  });

  const result = await response.json().catch(() => ({ ok: false, error: "服务器返回了无效响应。" }));

  if (!response.ok || !result.ok) {
    const message = result.error ?? "操作失败。";

    if (!quiet) {
      setConnectionState(clientState.connectionState, message);
      throw new Error(message);
    }

    return null;
  }

  if (result.snapshot) {
    applySnapshot(result.snapshot);
  }

  if (!quiet) {
    clientState.lastError = "";
  }

  return result;
}

function applySnapshot(nextSnapshot) {
  const previousTableId = getCurrentTable()?.id ?? null;
  const previousTurn = getGameState()?.currentSide ?? null;

  clientState.snapshot = nextSnapshot;
  persistSession(nextSnapshot.session.id, nextSnapshot.session.nickname);
  nicknameInputElement.value = clientState.nickname;

  const currentTable = getCurrentTable();
  const gameState = getGameState();

  if (!gameState || !gameState.pieces[clientState.selectedPieceId]?.alive) {
    clientState.selectedPieceId = null;
  }

  if (!gameState || !gameState.pieces[clientState.inspectedPieceId]?.alive) {
    clientState.inspectedPieceId = null;
  }

  if (!currentTable || previousTableId !== currentTable.id || previousTurn !== gameState?.currentSide) {
    clientState.selectedPieceId = null;
  }

  render();
}

function renderTopbar() {
  const currentTable = getCurrentTable();
  const gameState = getGameState();
  const prefix = clientState.connectionState === "online"
    ? ""
    : clientState.connectionState === "reconnecting"
      ? "重连中 · "
      : "连接中 · ";

  if (!getSnapshot()) {
    turnIndicatorElement.textContent = `${prefix}大厅初始化中`;
    return;
  }

  if (!currentTable) {
    turnIndicatorElement.textContent = `${prefix}在线大厅`;
    return;
  }

  if (currentTable.status === "open") {
    const readyLabel = getSnapshot().session.ready ? "已准备" : "未准备";
    turnIndicatorElement.textContent = `${prefix}${currentTable.label} · ${readyLabel}`;
    return;
  }

  if (currentTable.status === "finished") {
    turnIndicatorElement.textContent = `${prefix}对局结束 · ${formatCountdown(currentTable.countdownMs)}后回大厅`;
    return;
  }

  const yourSide = currentTable.yourSide ? getSideLabel(currentTable.yourSide) : "未分配";
  const turnLabel = isMyTurn() ? "轮到你走子" : `轮到${getSideLabel(gameState.currentSide)}`;
  turnIndicatorElement.textContent = `${prefix}${yourSide} · ${turnLabel}`;
}

function renderLobby() {
  const snapshot = getSnapshot();
  const currentTable = getCurrentTable();
  const showLobby = !currentTable;

  setSectionVisibility(lobbyViewElement, showLobby);

  if (!snapshot || !showLobby) {
    return;
  }

  lobbyHintElement.textContent = clientState.lastError || "大厅会实时刷新，空位可直接加入。";
  tablesGridElement.innerHTML = snapshot.tables.map((table) => {
    const joinButtons = table.joinableSeats.length > 0
      ? table.joinableSeats.map(
        (seat) => `<button type="button" class="action-button action-button--ghost join-seat-button" data-table-id="${table.id}" data-seat="${seat}">加入 ${seat} 座</button>`
      ).join("")
      : '<span class="table-note">当前不可加入</span>';

    return `
      <article class="table-card ${table.isSelfHere ? "table-card--self" : ""}">
        <div class="table-card-head">
          <div>
            <p class="panel-kicker">Table</p>
            <h3>${escapeHtml(table.label)}</h3>
          </div>
          <span class="status-tag status-tag--${escapeHtml(table.status)}">${escapeHtml(table.statusLabel)}</span>
        </div>
        <p class="table-copy">${escapeHtml(table.message)}</p>
        <div class="seat-list">
          ${table.seats.map((seat) => `
            <div class="seat-pill ${seat.occupied ? "seat-pill--occupied" : ""} ${seat.isSelf ? "seat-pill--self" : ""}">
              <strong>${escapeHtml(seat.label)}</strong>
              <span>${seat.occupied ? escapeHtml(seat.nickname) : "空位"}</span>
              <em>${seat.occupied ? (seat.ready ? "已准备" : "未准备") : "可加入"}</em>
            </div>
          `).join("")}
        </div>
        <div class="seat-actions">${joinButtons}</div>
      </article>
    `;
  }).join("");
}

function renderRoom() {
  const currentTable = getCurrentTable();
  const showRoom = Boolean(currentTable && currentTable.status === "open");

  setSectionVisibility(roomViewElement, showRoom);

  if (!showRoom) {
    return;
  }

  const snapshot = getSnapshot();
  roomTitleElement.textContent = `${currentTable.label} · 开局准备`;
  roomStatusElement.textContent = currentTable.message;
  roomSeatsElement.innerHTML = currentTable.seats.map((seat) => `
    <article class="seat-card ${seat.isSelf ? "seat-card--self" : ""} ${seat.ready ? "seat-card--ready" : ""}">
      <p class="panel-kicker">${escapeHtml(seat.label)}</p>
      <h3>${seat.occupied ? escapeHtml(seat.nickname) : "等待加入"}</h3>
      <p class="seat-copy">${seat.occupied ? (seat.ready ? "状态：已准备" : "状态：未准备") : "空位"}</p>
      <p class="seat-copy">${seat.isSelf ? "这是你的座位" : "双方准备后随机决定谁执红先行"}</p>
    </article>
  `).join("");

  readyButtonElement.textContent = snapshot.session.ready ? "取消准备" : "准备开局";
  readyButtonElement.disabled = !currentTable.allSeatsOccupied;
  leaveButtonElement.disabled = false;
}

function renderGame() {
  const currentTable = getCurrentTable();
  const gameState = getGameState();
  const visible = isGameViewVisible();

  setSectionVisibility(gameViewElement, visible);

  if (!visible || !currentTable || !gameState) {
    return;
  }

  const yourSide = currentTable.yourSide ? getSideLabel(currentTable.yourSide) : "未分配阵营";
  const opponentSeat = currentTable.seats.find((seat) => !seat.isSelf && seat.occupied);
  const opponentLabel = opponentSeat ? opponentSeat.nickname : "对手";

  gameTitleElement.textContent = `${currentTable.label} · ${yourSide}`;
  statusMessageElement.textContent = gameState.lastActionSummary;
  boardNoteElement.textContent = currentTable.status === "finished"
    ? `对局已结束，${formatCountdown(currentTable.countdownMs)}后自动回到大厅。`
    : `你执${yourSide}，对手是 ${opponentLabel}。双方都通过服务端同步状态，不会出现各看各的。`;

  const showReturnBanner = currentTable.status === "finished";
  setSectionVisibility(returnBannerElement, showReturnBanner);
  returnBannerElement.textContent = showReturnBanner
    ? `胜负已定，${formatCountdown(currentTable.countdownMs)}后自动返回大厅。`
    : "";

  renderBoard();
}

function renderSessionPanel() {
  const snapshot = getSnapshot();

  if (!snapshot) {
    sessionContentElement.textContent = "正在初始化会话…";
    sessionContentElement.className = "selection-empty";
    return;
  }

  const currentTable = getCurrentTable();
  const connectionText = clientState.connectionState === "online"
    ? "已连接"
    : clientState.connectionState === "reconnecting"
      ? "重连中"
      : "连接中";

  sessionContentElement.className = "";
  sessionContentElement.innerHTML = `
    <div class="session-grid">
      <div class="session-item">
        <span>昵称</span>
        <strong>${escapeHtml(snapshot.session.nickname)}</strong>
      </div>
      <div class="session-item">
        <span>连接</span>
        <strong>${escapeHtml(connectionText)}</strong>
      </div>
      <div class="session-item">
        <span>当前位置</span>
        <strong>${currentTable ? escapeHtml(currentTable.label) : "大厅"}</strong>
      </div>
      <div class="session-item">
        <span>你的座位</span>
        <strong>${snapshot.session.seat ? escapeHtml(snapshot.session.seat) : "未入座"}</strong>
      </div>
      <div class="session-item">
        <span>准备状态</span>
        <strong>${snapshot.session.ready ? "已准备" : "未准备"}</strong>
      </div>
      <div class="session-item">
        <span>你的阵营</span>
        <strong>${currentTable?.yourSide ? escapeHtml(getSideLabel(currentTable.yourSide)) : "待分配"}</strong>
      </div>
    </div>
    ${clientState.lastError ? `<p class="session-error">${escapeHtml(clientState.lastError)}</p>` : ""}
  `;
}

function renderSelectionPanel() {
  const gameState = getGameState();
  const displayedPiece = getDisplayedPiece();

  if (!gameState || !displayedPiece) {
    selectionContentElement.textContent = gameState
      ? "点击棋子即可查看它的动态属性和概率构成。"
      : "进入对局后点击任意棋子即可查看属性。";
    selectionContentElement.className = "selection-empty";
    return;
  }

  selectionContentElement.className = "";
  selectionContentElement.innerHTML = buildSelectionMarkup(displayedPiece, gameState);
}

function renderEventLog() {
  const currentTable = getCurrentTable();
  const gameState = getGameState();

  if (gameState) {
    eventLogElement.textContent = gameState.lastActionSummary;
    return;
  }

  if (currentTable) {
    eventLogElement.textContent = currentTable.message;
    return;
  }

  eventLogElement.textContent = "等待玩家入座。";
}

function renderBoard() {
  const gameState = getGameState();

  if (!gameState) {
    return;
  }

  const orientation = getBoardOrientation();
  const highlightedMoves = getHighlightedMoves();

  for (let displayRow = 0; displayRow < 10; displayRow += 1) {
    for (let displayCol = 0; displayCol < 9; displayCol += 1) {
      const entry = cellMap.get(`${displayRow},${displayCol}`);
      const { row, col } = toBoardCoordinates(displayRow, displayCol, orientation);
      const pieceId = gameState.board[row][col];
      const isSelected = Boolean(pieceId && pieceId === clientState.selectedPieceId);
      const isInspected = Boolean(pieceId && pieceId === clientState.inspectedPieceId);
      const isLegalTarget = highlightedMoves.some((move) => move.row === row && move.col === col);

      entry.cell.classList.toggle("has-piece", Boolean(pieceId));
      entry.cell.classList.toggle("is-selected", isSelected);
      entry.cell.classList.toggle("is-inspected", isInspected);
      entry.cell.classList.toggle("is-legal-target", isLegalTarget);

      if (pieceId) {
        const piece = gameState.pieces[pieceId];
        entry.token.hidden = false;
        entry.token.className = `piece piece--${piece.side}`;

        if (entry.image.dataset.pieceId !== pieceId) {
          entry.image.src = getPieceAssetPath(piece);
          entry.image.alt = getPieceName(piece);
          entry.image.dataset.pieceId = pieceId;
        }

        entry.cell.setAttribute("aria-label", `${getPieceName(piece)}，位于${formatDisplayPosition(row, col, orientation)}`);
      } else {
        entry.token.hidden = true;
        entry.image.dataset.pieceId = "";
        entry.cell.setAttribute("aria-label", `空位，${formatDisplayPosition(row, col, orientation)}`);
      }
    }
  }
}

function render() {
  renderTopbar();
  renderLobby();
  renderRoom();
  renderGame();
  renderSessionPanel();
  renderSelectionPanel();
  renderEventLog();
}

function clearSelection({ clearInspection = false } = {}) {
  clientState.selectedPieceId = null;

  if (clearInspection) {
    clientState.inspectedPieceId = null;
  }

  render();
}

function showPieceInfo(pieceId) {
  const gameState = getGameState();

  if (!gameState?.pieces[pieceId]?.alive) {
    return;
  }

  clientState.inspectedPieceId = pieceId;
  render();
}

function selectPiece(pieceId) {
  const gameState = getGameState();
  const piece = gameState?.pieces[pieceId];

  if (!piece || !piece.alive || piece.side !== getMySide() || !isMyTurn() || clientState.pendingMove) {
    return;
  }

  clientState.selectedPieceId = pieceId;
  clientState.inspectedPieceId = pieceId;
  render();
}

async function handleCellInteraction(row, col) {
  const currentTable = getCurrentTable();
  const gameState = getGameState();

  if (!currentTable || !gameState || currentTable.status !== "playing" || clientState.pendingMove) {
    return;
  }

  const occupantId = gameState.board[row][col];
  const occupant = occupantId ? gameState.pieces[occupantId] : null;

  if (!clientState.selectedPieceId) {
    if (!occupantId) {
      clearSelection({ clearInspection: true });
      return;
    }

    if (occupant.side === getMySide() && isMyTurn()) {
      selectPiece(occupantId);
    } else {
      showPieceInfo(occupantId);
    }

    return;
  }

  if (occupantId && occupant.side === getMySide()) {
    if (occupantId === clientState.selectedPieceId) {
      clientState.selectedPieceId = null;
      clientState.inspectedPieceId = occupantId;
      render();
      return;
    }

    selectPiece(occupantId);
    return;
  }

  const isLegalTarget = getHighlightedMoves().some((move) => move.row === row && move.col === col);

  if (occupantId && !isLegalTarget) {
    showPieceInfo(occupantId);
    return;
  }

  if (!isLegalTarget || !isMyTurn()) {
    return;
  }

  clientState.pendingMove = true;

  try {
    await sendAction("move", {
      pieceId: clientState.selectedPieceId,
      targetRow: row,
      targetCol: col,
    });
    clientState.selectedPieceId = null;
    clientState.inspectedPieceId = null;
  } catch (error) {
    clientState.lastError = error.message;
  } finally {
    clientState.pendingMove = false;
    render();
  }
}

function createBoardCells() {
  for (let displayRow = 0; displayRow < 10; displayRow += 1) {
    for (let displayCol = 0; displayCol < 9; displayCol += 1) {
      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = "cell";
      cell.dataset.row = String(displayRow);
      cell.dataset.col = String(displayCol);
      cell.style.setProperty("--row", String(displayRow));
      cell.style.setProperty("--col", String(displayCol));
      cell.setAttribute("role", "gridcell");

      const token = document.createElement("span");
      token.className = "piece";
      token.hidden = true;

      const image = document.createElement("img");
      image.className = "piece-image";
      image.alt = "";
      image.dataset.pieceId = "";
      image.draggable = false;
      image.decoding = "async";

      token.appendChild(image);
      cell.appendChild(token);
      cell.addEventListener("click", () => {
        const next = toBoardCoordinates(displayRow, displayCol, getBoardOrientation());
        void handleCellInteraction(next.row, next.col);
      });

      boardElement.appendChild(cell);
      cellMap.set(`${displayRow},${displayCol}`, { cell, token, image });
    }
  }
}

async function updateNickname() {
  const nickname = nicknameInputElement.value.trim();

  if (!nickname) {
    clientState.lastError = "先给自己起个昵称吧。";
    render();
    return;
  }

  await sendAction("set-nickname", { nickname });
  clientState.lastError = "";
  render();
}

async function joinSeat(tableId, seat) {
  await sendAction("join-table", { tableId, seat });
  clientState.lastError = "";
}

async function leaveCurrentTable() {
  await sendAction("leave-table");
  clientState.selectedPieceId = null;
  clientState.inspectedPieceId = null;
  clientState.lastError = "";
  render();
}

function registerEventListeners() {
  saveNicknameButtonElement.addEventListener("click", () => {
    void updateNickname();
  });

  nicknameInputElement.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      void updateNickname();
    }
  });

  tablesGridElement.addEventListener("click", (event) => {
    const button = event.target.closest(".join-seat-button");

    if (!button) {
      return;
    }

    void joinSeat(Number(button.dataset.tableId), button.dataset.seat);
  });

  readyButtonElement.addEventListener("click", () => {
    void sendAction("toggle-ready");
  });

  leaveButtonElement.addEventListener("click", () => {
    void leaveCurrentTable();
  });

  leaveMatchButtonElement.addEventListener("click", () => {
    void leaveCurrentTable();
  });

  clearSelectionButtonElement.addEventListener("click", () => {
    clearSelection({ clearInspection: true });
  });
}

async function start() {
  createBoardCells();
  registerEventListeners();
  render();
  setConnectionState("connecting");

  try {
    await bootstrap();
    connectEventStream();
    ensureHeartbeat();
    setConnectionState("online");
  } catch (error) {
    setConnectionState("reconnecting", error.message);
    lobbyHintElement.textContent = error.message;
  }
}

void start();
