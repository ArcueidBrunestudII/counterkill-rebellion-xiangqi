import { randomUUID } from "node:crypto";

import { createInitialState, getSideLabel, SIDES } from "./game-data.mjs";
import { resolveMove } from "./engine.mjs";

const TABLE_STATUSES = Object.freeze({
  OPEN: "open",
  PLAYING: "playing",
  FINISHED: "finished",
});

const SEAT_ORDER = Object.freeze(["A", "B"]);

function getSeatLabel(seat) {
  return `${seat} 座`;
}

function normalizeNickname(rawValue, fallback) {
  const value = String(rawValue ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 18);

  return value || fallback;
}

function createDefaultNickname(sessionId) {
  return `游客${sessionId.slice(0, 4)}`;
}

function createTable(id) {
  return {
    id,
    label: `${id + 1} 号桌`,
    status: TABLE_STATUSES.OPEN,
    seats: {
      A: null,
      B: null,
    },
    ready: {
      A: false,
      B: false,
    },
    sideBySessionId: {},
    gameState: null,
    autoReturnAt: null,
    resetTimer: null,
    flashMessage: "",
    flashUntil: 0,
  };
}

function formatCountdown(targetTime, now) {
  if (!targetTime) {
    return "";
  }

  return `${Math.max(1, Math.ceil((targetTime - now) / 1000))} 秒`;
}

function getStatusLabel(status) {
  switch (status) {
    case TABLE_STATUSES.PLAYING:
      return "对局中";
    case TABLE_STATUSES.FINISHED:
      return "已结束";
    default:
      return "待开局";
  }
}

export class LobbyService {
  constructor({
    tableCount = 4,
    autoReturnMs = 8_000,
    staleSessionMs = 90_000,
    now = () => Date.now(),
    randomFn = Math.random,
    schedule = (task, delayMs) => setTimeout(task, delayMs),
    cancelSchedule = (handle) => clearTimeout(handle),
  } = {}) {
    this.tableCount = tableCount;
    this.autoReturnMs = autoReturnMs;
    this.staleSessionMs = staleSessionMs;
    this.now = now;
    this.randomFn = randomFn;
    this.schedule = schedule;
    this.cancelSchedule = cancelSchedule;
    this.tables = Array.from({ length: tableCount }, (_, id) => createTable(id));
    this.sessions = new Map();
    this.listeners = new Map();
  }

  createSessionId(candidate) {
    return typeof candidate === "string" && /^[A-Za-z0-9-]{8,128}$/.test(candidate)
      ? candidate
      : randomUUID();
  }

  ensureSession(sessionId, nickname = "") {
    const safeSessionId = this.createSessionId(sessionId);
    const existing = this.sessions.get(safeSessionId);

    if (existing) {
      existing.lastSeenAt = this.now();

      if (nickname) {
        existing.nickname = normalizeNickname(nickname, existing.nickname);
      }

      return existing;
    }

    const session = {
      id: safeSessionId,
      nickname: normalizeNickname(nickname, createDefaultNickname(safeSessionId)),
      tableId: null,
      seat: null,
      lastSeenAt: this.now(),
    };

    this.sessions.set(safeSessionId, session);
    return session;
  }

  touchSession(sessionId) {
    const session = this.ensureSession(sessionId);
    session.lastSeenAt = this.now();
    return session;
  }

  subscribe(sessionId, listener) {
    this.ensureSession(sessionId);
    this.listeners.set(sessionId, listener);
    listener(this.getSnapshot(sessionId));
  }

  unsubscribe(sessionId, listener) {
    const current = this.listeners.get(sessionId);

    if (current === listener) {
      this.listeners.delete(sessionId);
    }
  }

  broadcast() {
    for (const [sessionId, listener] of this.listeners.entries()) {
      listener(this.getSnapshot(sessionId));
    }
  }

  setNickname(sessionId, nickname) {
    const session = this.ensureSession(sessionId);
    const nextNickname = normalizeNickname(nickname, session.nickname);

    if (nextNickname !== session.nickname) {
      session.nickname = nextNickname;
      this.broadcast();
    }

    return session;
  }

  joinTable(sessionId, tableId, preferredSeat = null) {
    const session = this.ensureSession(sessionId);
    const table = this.tables[tableId];

    if (!table) {
      throw new Error("桌号不存在。");
    }

    if (table.status !== TABLE_STATUSES.OPEN) {
      throw new Error("这张桌子正在对局中，暂时不能加入。");
    }

    if (session.tableId !== null && session.tableId !== tableId) {
      this.leaveTable(sessionId, { broadcast: false });
    }

    if (session.tableId === tableId && session.seat) {
      return table;
    }

    const targetSeat = preferredSeat && SEAT_ORDER.includes(preferredSeat)
      ? preferredSeat
      : SEAT_ORDER.find((seat) => !table.seats[seat]);

    if (!targetSeat) {
      throw new Error("这张桌子已经满了。");
    }

    if (table.seats[targetSeat] && table.seats[targetSeat] !== sessionId) {
      throw new Error("这个座位已经被别人占了。");
    }

    table.seats[targetSeat] = sessionId;
    table.ready.A = false;
    table.ready.B = false;
    table.flashMessage = "";
    table.flashUntil = 0;
    session.tableId = tableId;
    session.seat = targetSeat;
    this.broadcast();
    return table;
  }

  leaveTable(sessionId, { broadcast = true, reason = "" } = {}) {
    const session = this.sessions.get(sessionId);

    if (!session || session.tableId == null) {
      return;
    }

    const table = this.tables[session.tableId];

    if (!table) {
      session.tableId = null;
      session.seat = null;
      return;
    }

    if (table.status === TABLE_STATUSES.PLAYING || table.status === TABLE_STATUSES.FINISHED) {
      const message = reason || `${session.nickname} 离开了桌子，本局已重置。`;
      this.resetTable(table.id, message);
      return;
    }

    this.detachSessionFromOpenTable(session, table);

    if (broadcast) {
      this.broadcast();
    }
  }

  detachSessionFromOpenTable(session, table) {
    if (session.seat && table.seats[session.seat] === session.id) {
      table.seats[session.seat] = null;
    }

    table.ready.A = false;
    table.ready.B = false;
    table.sideBySessionId = {};
    session.tableId = null;
    session.seat = null;
  }

  toggleReady(sessionId) {
    const session = this.ensureSession(sessionId);

    if (session.tableId == null || !session.seat) {
      throw new Error("你还没有入座。");
    }

    const table = this.tables[session.tableId];

    if (table.status !== TABLE_STATUSES.OPEN) {
      throw new Error("对局已经开始，不能再切换准备状态。");
    }

    table.ready[session.seat] = !table.ready[session.seat];

    if (this.tableHasBothPlayers(table) && table.ready.A && table.ready.B) {
      this.startMatch(table);
    }

    this.broadcast();
    return table;
  }

  startMatch(table) {
    const sessionA = table.seats.A;
    const sessionB = table.seats.B;

    if (!sessionA || !sessionB) {
      throw new Error("人数不足，无法开局。");
    }

    const redSessionId = this.randomFn() < 0.5 ? sessionA : sessionB;
    const blackSessionId = redSessionId === sessionA ? sessionB : sessionA;
    const redPlayer = this.sessions.get(redSessionId);
    const blackPlayer = this.sessions.get(blackSessionId);
    const gameState = createInitialState();

    gameState.lastActionSummary = `双方准备完成，${redPlayer.nickname} 执红先行，${blackPlayer.nickname} 执黑后手。`;

    table.status = TABLE_STATUSES.PLAYING;
    table.sideBySessionId = {
      [redSessionId]: SIDES.RED,
      [blackSessionId]: SIDES.BLACK,
    };
    table.gameState = gameState;
    table.autoReturnAt = null;
    table.flashMessage = "";
    table.flashUntil = 0;
  }

  move(sessionId, { pieceId, targetRow, targetCol }) {
    const session = this.ensureSession(sessionId);

    if (session.tableId == null) {
      throw new Error("你还没有入座。");
    }

    const table = this.tables[session.tableId];

    if (table.status !== TABLE_STATUSES.PLAYING || !table.gameState) {
      throw new Error("当前桌子不在对局中。");
    }

    const side = table.sideBySessionId[sessionId];

    if (!side) {
      throw new Error("当前玩家没有分配阵营。");
    }

    const { state: nextState } = resolveMove(table.gameState, {
      pieceId,
      targetRow,
      targetCol,
      side,
    });

    table.gameState = nextState;

    if (nextState.gameOver) {
      table.status = TABLE_STATUSES.FINISHED;
      table.autoReturnAt = this.now() + this.autoReturnMs;
      table.resetTimer = this.schedule(() => {
        this.resetTable(table.id, `${this.getWinnerMessage(table)}，已自动回到大厅。`);
      }, this.autoReturnMs);
    }

    this.broadcast();
    return table;
  }

  getWinnerMessage(table) {
    if (!table.gameState?.winner) {
      return "本局结束";
    }

    return `${getSideLabel(table.gameState.winner)}获胜`;
  }

  resetTable(tableId, flashMessage = "") {
    const table = this.tables[tableId];

    if (!table) {
      return;
    }

    if (table.resetTimer) {
      this.cancelSchedule(table.resetTimer);
      table.resetTimer = null;
    }

    for (const seat of SEAT_ORDER) {
      const occupantId = table.seats[seat];

      if (!occupantId) {
        continue;
      }

      const occupant = this.sessions.get(occupantId);

      if (occupant) {
        occupant.tableId = null;
        occupant.seat = null;
      }
    }

    table.status = TABLE_STATUSES.OPEN;
    table.seats = { A: null, B: null };
    table.ready = { A: false, B: false };
    table.sideBySessionId = {};
    table.gameState = null;
    table.autoReturnAt = null;
    table.flashMessage = flashMessage;
    table.flashUntil = flashMessage ? this.now() + 7_000 : 0;
    this.broadcast();
  }

  pruneStaleSessions() {
    const now = this.now();

    for (const [sessionId, session] of this.sessions.entries()) {
      if (now - session.lastSeenAt <= this.staleSessionMs) {
        continue;
      }

      if (session.tableId != null) {
        const table = this.tables[session.tableId];

        if (table) {
          if (table.status === TABLE_STATUSES.OPEN) {
            this.detachSessionFromOpenTable(session, table);
          } else {
            this.resetTable(table.id, `${session.nickname} 掉线，桌子已重置。`);
          }
        }
      }

      this.listeners.delete(sessionId);
      this.sessions.delete(sessionId);
    }

    this.broadcast();
  }

  tableHasBothPlayers(table) {
    return Boolean(table.seats.A && table.seats.B);
  }

  buildSeatSnapshot(table, seat, sessionId, { includeSide = false } = {}) {
    const occupantId = table.seats[seat];
    const occupant = occupantId ? this.sessions.get(occupantId) : null;

    return {
      id: seat,
      label: getSeatLabel(seat),
      occupied: Boolean(occupant),
      nickname: occupant?.nickname ?? "",
      ready: occupant ? table.ready[seat] : false,
      isSelf: occupantId === sessionId,
      side: includeSide && occupantId ? table.sideBySessionId[occupantId] ?? null : null,
    };
  }

  getTableMessage(table) {
    const now = this.now();

    if (table.status === TABLE_STATUSES.FINISHED && table.gameState) {
      return `${table.gameState.lastActionSummary} ${formatCountdown(table.autoReturnAt, now)}后返回大厅。`;
    }

    if (table.status === TABLE_STATUSES.PLAYING && table.gameState) {
      return table.gameState.lastActionSummary;
    }

    if (this.tableHasBothPlayers(table)) {
      return "双方都点准备后，将随机决定谁执红先行。";
    }

    if (table.seats.A || table.seats.B) {
      return "已经有人入座，等待另一位玩家。";
    }

    if (table.flashMessage && table.flashUntil > now) {
      return table.flashMessage;
    }

    return "空桌，点击任意空位即可加入。";
  }

  getSnapshot(sessionId) {
    const session = this.ensureSession(sessionId);
    const currentTable = session.tableId != null ? this.tables[session.tableId] : null;

    return {
      session: {
        id: session.id,
        nickname: session.nickname,
        tableId: session.tableId,
        seat: session.seat,
        ready: currentTable && session.seat ? currentTable.ready[session.seat] : false,
      },
      tables: this.tables.map((table) => ({
        id: table.id,
        label: table.label,
        status: table.status,
        statusLabel: getStatusLabel(table.status),
        message: this.getTableMessage(table),
        seats: SEAT_ORDER.map((seat) => this.buildSeatSnapshot(table, seat, sessionId)),
        joinableSeats: table.status === TABLE_STATUSES.OPEN
          ? SEAT_ORDER.filter((seat) => !table.seats[seat])
          : [],
        isSelfHere: session.tableId === table.id,
      })),
      currentTable: currentTable
        ? {
            id: currentTable.id,
            label: currentTable.label,
            status: currentTable.status,
            statusLabel: getStatusLabel(currentTable.status),
            message: this.getTableMessage(currentTable),
            yourSeat: session.seat,
            yourSide: currentTable.sideBySessionId[sessionId] ?? null,
            allSeatsOccupied: this.tableHasBothPlayers(currentTable),
            seats: SEAT_ORDER.map((seat) => this.buildSeatSnapshot(currentTable, seat, sessionId, { includeSide: true })),
            gameState: currentTable.gameState,
            countdownMs: currentTable.autoReturnAt ? Math.max(0, currentTable.autoReturnAt - this.now()) : null,
          }
        : null,
    };
  }
}
