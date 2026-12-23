import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';
import type { Role } from '../shared/types';

// Load local env files without overriding already-provided environment variables
const envLocalPath = path.resolve(process.cwd(), '.env.local');
if (fs.existsSync(envLocalPath)) {
  dotenv.config({ path: envLocalPath, override: false });
}
dotenv.config({ override: false });

export interface PersistedUser {
  id: string;
  email: string;
  displayName: string;
  passwordHash: string;
  avatarColor: string;
  verifiedAt: number | null;
  stats: {
    played: number;
    wins: number;
    winsByRole: Record<Role, number>;
  };
  createdAt: number;
}

export interface PersistedMatchParticipant {
  userId: string;
  displayName: string;
  avatarColor: string;
  role: Role;
  won: boolean;
  bonus: number;
}

export interface PersistedMatchRecord {
  id: string;
  roomCode: string;
  scenarioSlug: string;
  round: number;
  winner: 'investigators' | 'corrupted';
  teamScore: number;
  requiredScore: number;
  players: PersistedMatchParticipant[];
  createdAt: number;
}

export interface UserMatchSummary {
  id: string;
  roomCode: string;
  scenarioSlug: string;
  round: number;
  winner: 'investigators' | 'corrupted';
  teamScore: number;
  requiredScore: number;
  role: Role;
  won: boolean;
  bonus: number;
  playerCount: number;
  createdAt: number;
}

let pool: Pool | null = null;
let dbReady = false;

export function isDatabaseEnabled(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

export function isDatabaseReady(): boolean {
  return dbReady;
}

function normalizeNeonUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const mode = parsed.searchParams.get('sslmode');
    if (mode === 'require' || mode === 'prefer' || mode === 'verify-ca') {
      parsed.searchParams.set('sslmode', 'verify-full');
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

function getPool(): Pool {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error('DATABASE_URL is not configured');
    }
    pool = new Pool({
      connectionString: normalizeNeonUrl(connectionString),
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });
    pool.on('error', (err) => {
      console.error('[db] Unexpected pool error:', err.message);
    });
  }
  return pool;
}

function mapUserRow(row: Record<string, unknown>): PersistedUser {
  return {
    id: String(row.id),
    email: String(row.email),
    displayName: String(row.display_name),
    passwordHash: String(row.password_hash),
    avatarColor: String(row.avatar_color),
    verifiedAt: row.verified_at ? new Date(String(row.verified_at)).getTime() : null,
    stats: {
      played: Number(row.played ?? 0),
      wins: Number(row.wins ?? 0),
      winsByRole: {
        investigator: Number(row.wins_investigator ?? 0),
        archivist: Number(row.wins_archivist ?? 0),
        corrupted: Number(row.wins_corrupted ?? 0),
      },
    },
    createdAt: row.created_at ? new Date(String(row.created_at)).getTime() : Date.now(),
  };
}

/**
 * Ensures all required tables and indexes exist in Neon PostgreSQL.
 * Uses idempotent DDL so repeated startups are always safe.
 */
export async function initDatabase(): Promise<boolean> {
  if (!isDatabaseEnabled()) {
    dbReady = false;
    return false;
  }

  const p = getPool();
  await p.query(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      avatar_color TEXT NOT NULL,
      verified_at TIMESTAMPTZ,
      played INTEGER NOT NULL DEFAULT 0,
      wins INTEGER NOT NULL DEFAULT 0,
      wins_investigator INTEGER NOT NULL DEFAULT 0,
      wins_archivist INTEGER NOT NULL DEFAULT 0,
      wins_corrupted INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

    CREATE TABLE IF NOT EXISTS email_tokens (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      purpose TEXT NOT NULL CHECK (purpose IN ('verify', 'reset')),
      expires_at TIMESTAMPTZ NOT NULL,
      used_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS match_history (
      id TEXT PRIMARY KEY,
      room_code TEXT NOT NULL,
      scenario_slug TEXT NOT NULL,
      round INTEGER NOT NULL,
      winner TEXT NOT NULL CHECK (winner IN ('investigators', 'corrupted')),
      team_score INTEGER NOT NULL DEFAULT 0,
      required_score INTEGER NOT NULL DEFAULT 0,
      player_count INTEGER NOT NULL,
      players_json JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS match_participants (
      match_id TEXT NOT NULL REFERENCES match_history(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      won BOOLEAN NOT NULL,
      bonus INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (match_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_match_participants_user_id ON match_participants(user_id);
  `);

  // Prune expired sessions opportunistically
  await p.query(`DELETE FROM sessions WHERE expires_at < NOW()`);

  dbReady = true;
  return true;
}

export async function dbCountUsers(): Promise<number> {
  const { rows } = await getPool().query(`SELECT COUNT(*)::int AS count FROM users`);
  return Number(rows[0]?.count ?? 0);
}

export async function dbFindUserById(id: string): Promise<PersistedUser | null> {
  const { rows } = await getPool().query(`SELECT * FROM users WHERE id = $1 LIMIT 1`, [id]);
  return rows[0] ? mapUserRow(rows[0]) : null;
}

export async function dbFindUserByEmail(email: string): Promise<PersistedUser | null> {
  const { rows } = await getPool().query(`SELECT * FROM users WHERE email = $1 LIMIT 1`, [email.toLowerCase()]);
  return rows[0] ? mapUserRow(rows[0]) : null;
}

export async function dbInsertUser(user: PersistedUser): Promise<PersistedUser> {
  const { rows } = await getPool().query(
    `INSERT INTO users (id, email, display_name, password_hash, avatar_color, verified_at, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, to_timestamp($7 / 1000.0))
     RETURNING *`,
    [
      user.id,
      user.email.toLowerCase(),
      user.displayName,
      user.passwordHash,
      user.avatarColor,
      user.verifiedAt ? new Date(user.verifiedAt) : null,
      user.createdAt,
    ]
  );
  return mapUserRow(rows[0]);
}

export async function dbUpdateUserProfile(
  id: string,
  updates: { displayName?: string; avatarColor?: string }
): Promise<PersistedUser | null> {
  const { rows } = await getPool().query(
    `UPDATE users
     SET display_name = COALESCE($2, display_name),
         avatar_color = COALESCE($3, avatar_color)
     WHERE id = $1
     RETURNING *`,
    [id, updates.displayName ?? null, updates.avatarColor ?? null]
  );
  return rows[0] ? mapUserRow(rows[0]) : null;
}

export async function dbMarkUserVerified(id: string, verifiedAt: number): Promise<void> {
  await getPool().query(`UPDATE users SET verified_at = to_timestamp($2 / 1000.0) WHERE id = $1`, [id, verifiedAt]);
}

export async function dbUpdateUserPassword(id: string, passwordHash: string): Promise<void> {
  await getPool().query(`UPDATE users SET password_hash = $2 WHERE id = $1`, [id, passwordHash]);
}

export async function dbInsertSession(tokenHash: string, userId: string, expiresAt: number): Promise<void> {
  await getPool().query(
    `INSERT INTO sessions (token_hash, user_id, expires_at)
     VALUES ($1, $2, to_timestamp($3 / 1000.0))`,
    [tokenHash, userId, expiresAt]
  );
}

export async function dbFindUserBySessionHash(tokenHash: string): Promise<PersistedUser | null> {
  const { rows } = await getPool().query(
    `SELECT u.*, s.expires_at AS session_expires_at
     FROM sessions s
     INNER JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1
     LIMIT 1`,
    [tokenHash]
  );
  const row = rows[0];
  if (!row) return null;
  if (new Date(String(row.session_expires_at)).getTime() < Date.now()) {
    await getPool().query(`DELETE FROM sessions WHERE token_hash = $1`, [tokenHash]);
    return null;
  }
  return mapUserRow(row);
}

export async function dbDeleteSession(tokenHash: string): Promise<void> {
  await getPool().query(`DELETE FROM sessions WHERE token_hash = $1`, [tokenHash]);
}

export async function dbDeleteSessionsForUser(userId: string): Promise<void> {
  await getPool().query(`DELETE FROM sessions WHERE user_id = $1`, [userId]);
}

export async function dbInsertEmailToken(
  tokenHash: string,
  userId: string,
  purpose: 'verify' | 'reset',
  expiresAt: number
): Promise<void> {
  await getPool().query(
    `INSERT INTO email_tokens (token_hash, user_id, purpose, expires_at)
     VALUES ($1, $2, $3, to_timestamp($4 / 1000.0))`,
    [tokenHash, userId, purpose, expiresAt]
  );
}

export async function dbConsumeEmailToken(tokenHash: string, purpose: 'verify' | 'reset'): Promise<string | null> {
  const { rows } = await getPool().query(
    `UPDATE email_tokens
     SET used_at = NOW()
     WHERE token_hash = $1 AND purpose = $2 AND used_at IS NULL AND expires_at > NOW()
     RETURNING user_id`,
    [tokenHash, purpose]
  );
  return rows[0]?.user_id ? String(rows[0].user_id) : null;
}

/**
 * Atomically records a finished match and updates player lifetime statistics.
 * Idempotent by match id (`roomCode:round:distortionTriggeredAt`).
 */
export async function dbRecordMatchResult(record: PersistedMatchRecord): Promise<boolean> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const inserted = await client.query(
      `INSERT INTO match_history (id, room_code, scenario_slug, round, winner, team_score, required_score, player_count, players_json, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, to_timestamp($10 / 1000.0))
       ON CONFLICT (id) DO NOTHING
       RETURNING id`,
      [
        record.id,
        record.roomCode,
        record.scenarioSlug,
        record.round,
        record.winner,
        record.teamScore,
        record.requiredScore,
        record.players.length,
        JSON.stringify(record.players),
        record.createdAt,
      ]
    );
    if (inserted.rowCount === 0) {
      await client.query('COMMIT');
      return false;
    }

    for (const p of record.players) {
      await client.query(
        `INSERT INTO match_participants (match_id, user_id, role, won, bonus)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (match_id, user_id) DO NOTHING`,
        [record.id, p.userId, p.role, p.won, p.bonus]
      );

      await client.query(
        `UPDATE users
         SET played = played + 1,
             wins = wins + $2,
             wins_investigator = wins_investigator + $3,
             wins_archivist = wins_archivist + $4,
             wins_corrupted = wins_corrupted + $5
         WHERE id = $1`,
        [
          p.userId,
          p.won ? 1 : 0,
          p.won && p.role === 'investigator' ? 1 : 0,
          p.won && p.role === 'archivist' ? 1 : 0,
          p.won && p.role === 'corrupted' ? 1 : 0,
        ]
      );
    }

    await client.query('COMMIT');
    return true;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function dbGetMatchesForUser(userId: string, limit = 20): Promise<UserMatchSummary[]> {
  const safeLimit = Math.max(1, Math.min(50, Math.floor(limit)));
  const { rows } = await getPool().query(
    `SELECT mh.id, mh.room_code, mh.scenario_slug, mh.round, mh.winner, mh.team_score, mh.required_score,
            mh.player_count, mh.created_at, mp.role, mp.won, mp.bonus
     FROM match_participants mp
     INNER JOIN match_history mh ON mh.id = mp.match_id
     WHERE mp.user_id = $1
     ORDER BY mh.created_at DESC
     LIMIT $2`,
    [userId, safeLimit]
  );

  return rows.map((r) => ({
    id: String(r.id),
    roomCode: String(r.room_code),
    scenarioSlug: String(r.scenario_slug),
    round: Number(r.round),
    winner: r.winner === 'corrupted' ? 'corrupted' : 'investigators',
    teamScore: Number(r.team_score ?? 0),
    requiredScore: Number(r.required_score ?? 0),
    role: r.role as Role,
    won: Boolean(r.won),
    bonus: Number(r.bonus ?? 0),
    playerCount: Number(r.player_count ?? 0),
    createdAt: new Date(String(r.created_at)).getTime(),
  }));
}

export async function closeDatabase(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
    dbReady = false;
  }
}
