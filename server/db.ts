import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { GameMode } from '../shared/protocol.js';

export interface StoredRoom {
  code: string;
  hostPin: string;
  activeGame: GameMode;
  createdAt: string;
}

export interface StoredPlayer {
  id: string;
  token: string;
  roomCode: string;
  name: string;
  squad: string;
  score: number;
  createdAt: string;
}

export interface StoredEntry<T = unknown> {
  playerId: string;
  payload: T;
  createdAt: string;
}

interface RoomRow {
  code: string;
  host_pin: string;
  active_game: GameMode;
  created_at: string;
}

interface PlayerRow {
  id: string;
  token: string;
  room_code: string;
  name: string;
  squad: string;
  score: number;
  created_at: string;
}

interface EntryRow {
  player_id: string;
  payload_json: string;
  created_at: string;
}

export class SqlitePartyStore {
  private readonly db: DatabaseSync;

  constructor(dbPath: string) {
    if (dbPath !== ':memory:') {
      mkdirSync(dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    if (dbPath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;');
    }
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS rooms (
        code TEXT PRIMARY KEY,
        host_pin TEXT NOT NULL,
        active_game TEXT NOT NULL DEFAULT 'hub',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS players (
        id TEXT PRIMARY KEY,
        token TEXT NOT NULL,
        room_code TEXT NOT NULL,
        name TEXT NOT NULL,
        squad TEXT NOT NULL DEFAULT '',
        score INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        UNIQUE(room_code, token),
        FOREIGN KEY (room_code) REFERENCES rooms(code) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS round_entries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        room_code TEXT NOT NULL,
        game TEXT NOT NULL,
        round_key TEXT NOT NULL,
        player_id TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE(room_code, game, round_key, player_id),
        FOREIGN KEY (room_code) REFERENCES rooms(code) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_players_room ON players(room_code);
      CREATE INDEX IF NOT EXISTS idx_entries_lookup ON round_entries(room_code, game, round_key);
    `);
  }

  private mapRoom(row: RoomRow | undefined): StoredRoom | null {
    if (!row) return null;
    return {
      code: row.code,
      hostPin: row.host_pin,
      activeGame: row.active_game,
      createdAt: row.created_at,
    };
  }

  private mapPlayer(row: PlayerRow | undefined): StoredPlayer | null {
    if (!row) return null;
    return {
      id: row.id,
      token: row.token,
      roomCode: row.room_code,
      name: row.name,
      squad: row.squad,
      score: row.score,
      createdAt: row.created_at,
    };
  }

  createRoom(code: string, hostPin: string): StoredRoom {
    const normalized = code.trim().toUpperCase();
    const createdAt = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO rooms (code, host_pin, active_game, created_at)
         VALUES (?, ?, 'hub', ?)`,
      )
      .run(normalized, hostPin, createdAt);
    return {
      code: normalized,
      hostPin,
      activeGame: 'hub',
      createdAt,
    };
  }

  getRoom(code: string): StoredRoom | null {
    const normalized = code.trim().toUpperCase();
    const row = this.db
      .prepare('SELECT * FROM rooms WHERE code = ?')
      .get(normalized) as RoomRow | undefined;
    return this.mapRoom(row);
  }

  setActiveGame(code: string, activeGame: GameMode): StoredRoom | null {
    const normalized = code.trim().toUpperCase();
    this.db
      .prepare('UPDATE rooms SET active_game = ? WHERE code = ?')
      .run(activeGame, normalized);
    return this.getRoom(normalized);
  }

  upsertPlayer(roomCode: string, token: string, name: string, squad = ''): StoredPlayer {
    const normalized = roomCode.trim().toUpperCase();
    const existing = this.getPlayerByToken(normalized, token);
    if (existing) {
      if (existing.name !== name || existing.squad !== squad) {
        this.db
          .prepare('UPDATE players SET name = ?, squad = ? WHERE id = ?')
          .run(name, squad, existing.id);
      }
      return { ...existing, name, squad };
    }

    const id = randomUUID();
    const createdAt = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO players (id, token, room_code, name, squad, score, created_at)
         VALUES (?, ?, ?, ?, ?, 0, ?)`,
      )
      .run(id, token, normalized, name, squad, createdAt);

    return {
      id,
      token,
      roomCode: normalized,
      name,
      squad,
      score: 0,
      createdAt,
    };
  }

  getPlayerByToken(roomCode: string, token: string): StoredPlayer | null {
    const normalized = roomCode.trim().toUpperCase();
    const row = this.db
      .prepare('SELECT * FROM players WHERE room_code = ? AND token = ?')
      .get(normalized, token) as PlayerRow | undefined;
    return this.mapPlayer(row);
  }

  listPlayers(roomCode: string): StoredPlayer[] {
    const normalized = roomCode.trim().toUpperCase();
    const rows = this.db
      .prepare('SELECT * FROM players WHERE room_code = ? ORDER BY score DESC, created_at ASC')
      .all(normalized) as unknown as PlayerRow[];
    return rows.map((r) => this.mapPlayer(r)!);
  }

  addScoreDeltas(roomCode: string, deltas: Record<string, number>): void {
    const normalized = roomCode.trim().toUpperCase();
    const entries = Object.entries(deltas).filter(([, delta]) => delta !== 0);
    if (entries.length === 0) return;

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const stmt = this.db.prepare(
        'UPDATE players SET score = score + ? WHERE room_code = ? AND id = ?',
      );
      for (const [playerId, delta] of entries) {
        stmt.run(delta, normalized, playerId);
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  resetScores(roomCode: string): void {
    const normalized = roomCode.trim().toUpperCase();
    this.db.prepare('UPDATE players SET score = 0 WHERE room_code = ?').run(normalized);
  }

  saveEntry(
    roomCode: string,
    game: GameMode,
    roundKey: string,
    playerId: string,
    payload: unknown,
  ): void {
    const normalized = roomCode.trim().toUpperCase();
    const createdAt = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO round_entries (room_code, game, round_key, player_id, payload_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(room_code, game, round_key, player_id)
         DO UPDATE SET payload_json = excluded.payload_json, created_at = excluded.created_at`,
      )
      .run(normalized, game, roundKey, playerId, JSON.stringify(payload), createdAt);
  }

  listEntries<T = unknown>(roomCode: string, game: GameMode, roundKey: string): StoredEntry<T>[] {
    const normalized = roomCode.trim().toUpperCase();
    const rows = this.db
      .prepare(
        `SELECT player_id, payload_json, created_at
         FROM round_entries
         WHERE room_code = ? AND game = ? AND round_key = ?
         ORDER BY created_at ASC`,
      )
      .all(normalized, game, roundKey) as unknown as EntryRow[];
    return rows.map((row) => ({
      playerId: row.player_id,
      payload: JSON.parse(row.payload_json) as T,
      createdAt: row.created_at,
    }));
  }

  clearGameEntries(roomCode: string, game: GameMode): void {
    const normalized = roomCode.trim().toUpperCase();
    this.db
      .prepare('DELETE FROM round_entries WHERE room_code = ? AND game = ?')
      .run(normalized, game);
  }

  close(): void {
    this.db.close();
  }
}
