import express from 'express';
import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import cookieParser from 'cookie-parser';
import bcrypt from 'bcryptjs';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import { z } from 'zod';
import {
  AVATAR_COLORS,
  applyAction,
  createRoomState,
  viewFor,
  type MatchState,
} from './src/shared/engine';
import { AccessToken, RoomServiceClient } from 'livekit-server-sdk';
import {
  closeDatabase,
  dbConsumeEmailToken,
  dbCountUsers,
  dbDeleteSession,
  dbDeleteSessionsForUser,
  dbFindUserByEmail,
  dbFindUserById,
  dbFindUserBySessionHash,
  dbGetMatchesForUser,
  dbInsertEmailToken,
  dbInsertSession,
  dbInsertUser,
  dbMarkUserVerified,
  dbRecordMatchResult,
  dbUpdateUserPassword,
  dbUpdateUserProfile,
  initDatabase,
  isDatabaseEnabled,
  isDatabaseReady,
  type PersistedUser,
} from './src/db/neon';
import { SCENARIOS, getScenarioBySlug } from './src/shared/scenarios';
import {
  ArchiveVerifyPayload,
  ChatPrivatePayload,
  ChatSendPayload,
  MemorySharePayload,
  ReconstructionAccusePayload,
  ReconstructionConfirmPayload,
  ReconstructionProposePayload,
  ReconstructionVotePayload,
  RoomCreatePayload,
  RoomJoinPayload,
  RoomKickPayload,
  RoomReadyPayload,
  RoomSettingsPayload,
  RoomSettingsSchema,
  SocketAckBase,
  TradeOfferPayload,
  TradeReplyPayload,
  type AckResponse,
  type PublicRoomListing,
  type Role,
  type UserProfile,
} from './src/shared/types';

const PORT = Number(process.env.PORT ?? 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const SESSION_COOKIE = 'ml_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7;

interface UserRecord {
  id: string;
  email: string;
  displayName: string;
  passwordHash: string;
  avatarColor: string;
  verifiedAt: number | null;
  isGuest?: boolean;
  stats: {
    played: number;
    wins: number;
    winsByRole: Record<Role, number>;
  };
  createdAt: number;
}

interface SessionRecord {
  tokenHash: string;
  userId: string;
  expiresAt: number;
}

interface EmailTokenRecord {
  tokenHash: string;
  userId: string;
  purpose: 'verify' | 'reset';
  expiresAt: number;
  usedAt: number | null;
}

// In-memory fallback stores (used only when DATABASE_URL is not configured)
const usersById = new Map<string, UserRecord>();
const usersByEmail = new Map<string, string>();
const sessionsByHash = new Map<string, SessionRecord>();
const emailTokensByHash = new Map<string, EmailTokenRecord>();
const matchHistoryMemory: Array<{ userId: string; id: string; roomCode: string; scenarioSlug: string; round: number; winner: 'investigators' | 'corrupted'; teamScore: number; requiredScore: number; role: Role; won: boolean; bonus: number; playerCount: number; createdAt: number }> = [];
const rooms = new Map<string, MatchState>();
const userRoomMap = new Map<string, string>();
const statsRecordedForRound = new Set<string>();
const rateLimits = new Map<string, number[]>();

function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function makeRoomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += alphabet[crypto.randomInt(0, alphabet.length)];
  }
  return rooms.has(code) ? makeRoomCode() : code;
}

function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const prev = rateLimits.get(key) ?? [];
  const kept = prev.filter((t) => now - t < windowMs);
  if (kept.length >= maxRequests) {
    rateLimits.set(key, kept);
    return false;
  }
  kept.push(now);
  rateLimits.set(key, kept);
  return true;
}

function isGuestId(userId: string): boolean {
  return userId.startsWith('gst-');
}

function toPublicUser(user: UserRecord | PersistedUser): UserProfile {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    avatarColor: user.avatarColor,
    verifiedAt: user.verifiedAt,
    ...(('isGuest' in user && user.isGuest) || isGuestId(user.id) ? { isGuest: true } : {}),
    stats: {
      played: user.stats.played,
      wins: user.stats.wins,
      winsByRole: { ...user.stats.winsByRole },
    },
  };
}

async function getUserById(id: string): Promise<UserRecord | null> {
  if (isGuestId(id)) return usersById.get(id) ?? null;
  if (isDatabaseReady()) return dbFindUserById(id);
  return usersById.get(id) ?? null;
}

async function getUserByEmail(email: string): Promise<UserRecord | null> {
  const norm = email.toLowerCase();
  if (isDatabaseReady()) return dbFindUserByEmail(norm);
  const id = usersByEmail.get(norm);
  return id ? (usersById.get(id) ?? null) : null;
}

async function createSession(userId: string): Promise<{ rawToken: string; expiresAt: number }> {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(rawToken);
  const expiresAt = Date.now() + SESSION_TTL_MS;
  if (isDatabaseReady() && !isGuestId(userId)) {
    await dbInsertSession(tokenHash, userId, expiresAt);
  } else {
    sessionsByHash.set(tokenHash, { tokenHash, userId, expiresAt });
  }
  return { rawToken, expiresAt };
}

async function getUserFromToken(rawToken: string | undefined | null): Promise<UserRecord | null> {
  if (!rawToken) return null;
  const tokenHash = hashToken(rawToken);
  // Check ephemeral guest/in-memory sessions first
  const memSess = sessionsByHash.get(tokenHash);
  if (memSess) {
    if (memSess.expiresAt < Date.now()) {
      sessionsByHash.delete(memSess.tokenHash);
      if (isGuestId(memSess.userId)) usersById.delete(memSess.userId);
      return null;
    }
    return usersById.get(memSess.userId) ?? null;
  }
  if (isDatabaseReady()) {
    return dbFindUserBySessionHash(tokenHash);
  }
  return null;
}

function extractRequestToken(req: express.Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookieToken = req.cookies?.[SESSION_COOKIE];
  if (typeof cookieToken === 'string' && cookieToken.length > 0) {
    return cookieToken;
  }
  return null;
}

async function createEmailToken(userId: string, purpose: 'verify' | 'reset'): Promise<string> {
  const raw = crypto.randomBytes(24).toString('base64url');
  const tokenHash = hashToken(raw);
  const expiresAt = Date.now() + 1000 * 60 * 30;
  if (isDatabaseReady()) {
    await dbInsertEmailToken(tokenHash, userId, purpose, expiresAt);
  } else {
    emailTokensByHash.set(tokenHash, {
      tokenHash,
      userId,
      purpose,
      expiresAt,
      usedAt: null,
    });
  }
  return raw;
}

function listPublicRooms(): PublicRoomListing[] {
  const list: PublicRoomListing[] = [];
  for (const room of rooms.values()) {
    if (room.settings.visibility !== 'public') continue;
    const host = room.players.find((p) => p.userId === room.hostId);
    const scen = getScenarioBySlug(room.scenarioSlug ?? room.settings.scenarioSlug);
    list.push({
      code: room.roomCode,
      hostName: host?.displayName ?? 'Host',
      playerCount: room.players.length,
      maxPlayers: room.settings.maxPlayers,
      scenarioTitle: scen.title,
      phase: room.phase,
    });
  }
  return list;
}

function sanitizeText(raw: string): string {
  return raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
}

function isLiveKitConfigured(): boolean {
  return Boolean(
    process.env.LIVEKIT_URL?.trim() &&
      process.env.LIVEKIT_API_KEY?.trim() &&
      process.env.LIVEKIT_API_SECRET?.trim()
  );
}

function toLiveKitHttpUrl(rawUrl: string): string {
  if (rawUrl.startsWith('wss://')) return `https://${rawUrl.slice(6)}`;
  if (rawUrl.startsWith('ws://')) return `http://${rawUrl.slice(5)}`;
  return rawUrl;
}

function getLiveKitRoomService(): RoomServiceClient | null {
  if (!isLiveKitConfigured()) return null;
  const host = toLiveKitHttpUrl(process.env.LIVEKIT_URL!.trim());
  return new RoomServiceClient(
    host,
    process.env.LIVEKIT_API_KEY!.trim(),
    process.env.LIVEKIT_API_SECRET!.trim()
  );
}

function removeParticipantFromLiveKit(roomCode: string, identity: string): void {
  const client = getLiveKitRoomService();
  if (!client) return;
  const roomName = `ml-room-${roomCode}`;
  void client.removeParticipant(roomName, identity).catch(() => {
    // Ignore when participant/room does not currently exist in LiveKit
  });
}

async function issueLiveKitToken(user: UserRecord, roomCode: string): Promise<{
  url: string;
  token: string;
  roomName: string;
  roomCode: string;
  identity: string;
}> {
  const url = process.env.LIVEKIT_URL!.trim();
  const apiKey = process.env.LIVEKIT_API_KEY!.trim();
  const apiSecret = process.env.LIVEKIT_API_SECRET!.trim();
  const roomName = `ml-room-${roomCode}`;
  const at = new AccessToken(apiKey, apiSecret, {
    identity: user.id,
    name: user.displayName,
    ttl: '1h',
  });
  at.addGrant({
    roomJoin: true,
    room: roomName,
    canPublish: true,
    canSubscribe: true,
    canPublishData: false,
  });
  const token = await at.toJwt();
  return { url, token, roomName, roomCode, identity: user.id };
}

const app = express();
app.set('trust proxy', 1);

const ALLOWED_CORS_ORIGINS = new Set(
  [
    process.env.APP_ORIGIN?.trim(),
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://localhost:5173',
    'http://127.0.0.1:5173',
  ].filter(Boolean) as string[]
);

function isAllowedOrigin(origin: string): boolean {
  if (ALLOWED_CORS_ORIGINS.has(origin)) return true;
  try {
    const parsed = new URL(origin);
    if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') return true;
    if (parsed.hostname.endsWith('.run.app')) return true;
  } catch {
    return false;
  }
  return false;
}

function getSessionCookieOptions(req: express.Request, expiresAt?: number) {
  const forwardedProto = req.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
  const isSecure = IS_PROD || req.secure || forwardedProto === 'https';
  return {
    httpOnly: true,
    sameSite: (isSecure ? 'none' : 'lax') as 'none' | 'lax',
    secure: isSecure,
    partitioned: isSecure,
    ...(expiresAt ? { expires: new Date(expiresAt) } : {}),
  };
}

app.use((req, res, next) => {
  const origin = req.get('origin');
  if (origin && isAllowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());

const FAVICON_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="#06090f"/><polygon points="16,4 27,16 16,28 5,16" fill="none" stroke="#22d3ee" stroke-width="2.2"/><circle cx="16" cy="16" r="3.5" fill="#22d3ee"/></svg>';

app.get('/favicon.ico', (_req, res) => {
  res.setHeader('Content-Type', 'image/svg+xml');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.status(200).send(FAVICON_SVG);
});

const RegisterSchema = z.object({
  email: z.string().trim().email().max(120),
  displayName: z.string().trim().min(2).max(28),
  password: z.string().min(6).max(128),
  avatarColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});

const LoginSchema = z.object({
  email: z.string().trim().email().max(120),
  password: z.string().min(1).max(128),
});

const GuestSchema = z.object({
  displayName: z.string().trim().min(2).max(28).optional(),
  avatarColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});

const ProfilePatchSchema = z.object({
  displayName: z.string().trim().min(2).max(28).optional(),
  avatarColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});

const ForgotSchema = z.object({
  email: z.string().trim().email(),
});

const ResetSchema = z.object({
  token: z.string().min(10),
  newPassword: z.string().min(6).max(128),
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    persistence: isDatabaseReady() ? 'neon_postgres' : isDatabaseEnabled() ? 'postgres_unavailable' : 'in_memory',
    voiceConfigured: isLiveKitConfigured(),
    emailConfigured: Boolean(process.env.RESEND_API_KEY),
  });
});

app.get('/api/scenarios', (_req, res) => {
  res.json(
    SCENARIOS.map((s) => ({
      slug: s.slug,
      title: s.title,
      subtitle: s.subtitle,
      difficulty: s.difficulty,
      briefing: s.briefing,
      fragmentCount: s.fragments.length,
    }))
  );
});

app.get('/api/rooms', (_req, res) => {
  res.json(listPublicRooms());
});

app.post('/api/auth/register', async (req, res) => {
  const ip = req.ip ?? 'local';
  if (!checkRateLimit(`reg:${ip}`, 20, 60_000)) {
    return res.status(429).json({ error: 'Too many registration attempts. Please wait.' });
  }
  const parsed = RegisterSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid registration details.' });
  }
  try {
    const email = parsed.data.email.toLowerCase();
    const existing = await getUserByEmail(email);
    if (existing) {
      return res.status(409).json({ error: 'An account with that email already exists.' });
    }
    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    const id = `usr-${crypto.randomUUID()}`;
    const userCount = isDatabaseReady() ? await dbCountUsers() : usersById.size;
    const color = parsed.data.avatarColor ?? AVATAR_COLORS[userCount % AVATAR_COLORS.length];
    const emailConfigured = Boolean(process.env.RESEND_API_KEY);
    const newUser: UserRecord = {
      id,
      email,
      displayName: sanitizeText(parsed.data.displayName),
      passwordHash,
      avatarColor: color,
      verifiedAt: emailConfigured ? null : Date.now(),
      stats: {
        played: 0,
        wins: 0,
        winsByRole: { investigator: 0, archivist: 0, corrupted: 0 },
      },
      createdAt: Date.now(),
    };
    const user = isDatabaseReady() ? await dbInsertUser(newUser) : newUser;
    if (!isDatabaseReady()) {
      usersById.set(id, user);
      usersByEmail.set(email, id);
    }

    const verifyToken = await createEmailToken(id, 'verify');
    const { rawToken, expiresAt } = await createSession(id);
    res.cookie(SESSION_COOKIE, rawToken, getSessionCookieOptions(req, expiresAt));

    return res.status(201).json({
      token: rawToken,
      user: toPublicUser(user),
      devVerifyToken: emailConfigured ? undefined : verifyToken,
    });
  } catch (err) {
    console.error('[auth/register] error:', (err as Error).message);
    return res.status(500).json({ error: 'Unable to create account right now.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const ip = req.ip ?? 'local';
  if (!checkRateLimit(`login:${ip}`, 30, 60_000)) {
    return res.status(429).json({ error: 'Too many login attempts. Please wait.' });
  }
  const parsed = LoginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please enter a valid email and password.' });
  }
  try {
    const email = parsed.data.email.toLowerCase();
    const user = await getUserByEmail(email);
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    const ok = await bcrypt.compare(parsed.data.password, user.passwordHash);
    if (!ok) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    const { rawToken, expiresAt } = await createSession(user.id);
    res.cookie(SESSION_COOKIE, rawToken, getSessionCookieOptions(req, expiresAt));
    return res.json({ token: rawToken, user: toPublicUser(user) });
  } catch (err) {
    console.error('[auth/login] error:', (err as Error).message);
    return res.status(500).json({ error: 'Unable to sign in right now.' });
  }
});

app.post('/api/auth/guest', async (req, res) => {
  const ip = req.ip ?? 'local';
  if (!checkRateLimit(`guest:${ip}`, 30, 60_000)) {
    return res.status(429).json({ error: 'Too many guest sessions created. Please wait.' });
  }
  const parsed = GuestSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid guest nickname.' });
  }
  try {
    const id = `gst-${crypto.randomUUID()}`;
    const suffix = crypto.randomInt(1000, 9999);
    const cleanedName = parsed.data.displayName ? sanitizeText(parsed.data.displayName) : '';
    const displayName = cleanedName.length >= 2 ? cleanedName : `Guest ${suffix}`;
    const color =
      parsed.data.avatarColor ?? AVATAR_COLORS[crypto.randomInt(0, AVATAR_COLORS.length)];
    const guestUser: UserRecord = {
      id,
      email: `guest-${suffix}@temporary.local`,
      displayName,
      passwordHash: '',
      avatarColor: color,
      verifiedAt: Date.now(),
      isGuest: true,
      stats: {
        played: 0,
        wins: 0,
        winsByRole: { investigator: 0, archivist: 0, corrupted: 0 },
      },
      createdAt: Date.now(),
    };
    usersById.set(id, guestUser);
    const { rawToken, expiresAt } = await createSession(id);
    res.cookie(SESSION_COOKIE, rawToken, getSessionCookieOptions(req, expiresAt));
    return res.status(201).json({
      token: rawToken,
      user: toPublicUser(guestUser),
    });
  } catch (err) {
    console.error('[auth/guest] error:', (err as Error).message);
    return res.status(500).json({ error: 'Unable to start guest session right now.' });
  }
});

app.post('/api/auth/logout', async (req, res) => {
  try {
    const raw = extractRequestToken(req);
    if (raw) {
      const tokenHash = hashToken(raw);
      const memSess = sessionsByHash.get(tokenHash);
      if (memSess) {
        sessionsByHash.delete(tokenHash);
        if (isGuestId(memSess.userId)) {
          const stillActive = Array.from(sessionsByHash.values()).some((s) => s.userId === memSess.userId);
          if (!stillActive) usersById.delete(memSess.userId);
        }
      } else if (isDatabaseReady()) {
        await dbDeleteSession(tokenHash);
      }
    }
  } catch (err) {
    console.error('[auth/logout] error:', (err as Error).message);
  }
  res.clearCookie(SESSION_COOKIE, getSessionCookieOptions(req));
  res.json({ ok: true });
});

app.get('/api/auth/me', async (req, res) => {
  try {
    const user = await getUserFromToken(extractRequestToken(req));
    if (!user) return res.json({ user: null });
    return res.json({ user: toPublicUser(user) });
  } catch (err) {
    console.error('[auth/me] error:', (err as Error).message);
    return res.status(500).json({ error: 'Unable to verify session.' });
  }
});

app.get('/api/matches', async (req, res) => {
  try {
    const user = await getUserFromToken(extractRequestToken(req));
    if (!user) return res.status(401).json({ error: 'Not signed in.' });
    if (isGuestId(user.id)) return res.json({ matches: [] });
    if (isDatabaseReady()) {
      const matches = await dbGetMatchesForUser(user.id, 20);
      return res.json({ matches });
    }
    const matches = matchHistoryMemory
      .filter((m) => m.userId === user.id)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 20);
    return res.json({ matches });
  } catch (err) {
    console.error('[matches] error:', (err as Error).message);
    return res.status(500).json({ error: 'Unable to load match history.' });
  }
});

app.patch('/api/auth/profile', async (req, res) => {
  try {
    const user = await getUserFromToken(extractRequestToken(req));
    if (!user) return res.status(401).json({ error: 'Not signed in.' });
    const parsed = ProfilePatchSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid profile details.' });
    }
    const nextName = parsed.data.displayName ? sanitizeText(parsed.data.displayName) : undefined;
    const nextColor = parsed.data.avatarColor;
    let updated: UserRecord | null = user;
    if (isDatabaseReady() && !isGuestId(user.id)) {
      updated = await dbUpdateUserProfile(user.id, { displayName: nextName, avatarColor: nextColor });
    } else {
      if (nextName) user.displayName = nextName;
      if (nextColor) user.avatarColor = nextColor;
    }
    if (!updated) return res.status(404).json({ error: 'Account not found.' });

    const roomCode = userRoomMap.get(updated.id);
    if (roomCode) {
      const room = rooms.get(roomCode);
      const p = room?.players.find((pl) => pl.userId === updated.id);
      if (p && room) {
        p.displayName = updated.displayName;
        p.avatarColor = updated.avatarColor;
        emitRoomViews(room);
      }
    }
    return res.json({ user: toPublicUser(updated) });
  } catch (err) {
    console.error('[auth/profile] error:', (err as Error).message);
    return res.status(500).json({ error: 'Unable to update profile.' });
  }
});

app.post('/api/auth/verify', async (req, res) => {
  try {
    const token = typeof req.body?.token === 'string' ? req.body.token : '';
    const tokenHash = hashToken(token);
    if (isDatabaseReady()) {
      const userId = await dbConsumeEmailToken(tokenHash, 'verify');
      if (!userId) return res.status(400).json({ error: 'Verification link is invalid or expired.' });
      await dbMarkUserVerified(userId, Date.now());
      return res.json({ ok: true });
    }
    const rec = emailTokensByHash.get(tokenHash);
    if (!rec || rec.purpose !== 'verify' || rec.usedAt || rec.expiresAt < Date.now()) {
      return res.status(400).json({ error: 'Verification link is invalid or expired.' });
    }
    rec.usedAt = Date.now();
    const user = usersById.get(rec.userId);
    if (user) user.verifiedAt = Date.now();
    return res.json({ ok: true });
  } catch (err) {
    console.error('[auth/verify] error:', (err as Error).message);
    return res.status(500).json({ error: 'Unable to verify email token.' });
  }
});

app.post('/api/auth/forgot', async (req, res) => {
  const parsed = ForgotSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid email address.' });
  try {
    const user = await getUserByEmail(parsed.data.email);
    const emailConfigured = Boolean(process.env.RESEND_API_KEY);
    const token = user ? await createEmailToken(user.id, 'reset') : undefined;
    return res.json({
      ok: true,
      devResetToken: !emailConfigured ? token : undefined,
    });
  } catch (err) {
    console.error('[auth/forgot] error:', (err as Error).message);
    return res.status(500).json({ error: 'Unable to process password reset request.' });
  }
});

app.post('/api/auth/reset', async (req, res) => {
  const parsed = ResetSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid reset request.' });
  try {
    const tokenHash = hashToken(parsed.data.token);
    const passwordHash = await bcrypt.hash(parsed.data.newPassword, 10);
    if (isDatabaseReady()) {
      const userId = await dbConsumeEmailToken(tokenHash, 'reset');
      if (!userId) return res.status(400).json({ error: 'Reset token is invalid or expired.' });
      await dbUpdateUserPassword(userId, passwordHash);
      await dbDeleteSessionsForUser(userId);
      return res.json({ ok: true });
    }
    const rec = emailTokensByHash.get(tokenHash);
    if (!rec || rec.purpose !== 'reset' || rec.usedAt || rec.expiresAt < Date.now()) {
      return res.status(400).json({ error: 'Reset token is invalid or expired.' });
    }
    const user = usersById.get(rec.userId);
    if (!user) return res.status(404).json({ error: 'Account not found.' });
    user.passwordHash = passwordHash;
    rec.usedAt = Date.now();
    for (const [k, s] of sessionsByHash.entries()) {
      if (s.userId === rec.userId) sessionsByHash.delete(k);
    }
    return res.json({ ok: true });
  } catch (err) {
    console.error('[auth/reset] error:', (err as Error).message);
    return res.status(500).json({ error: 'Unable to reset password.' });
  }
});

app.post('/api/voice/token', async (req, res) => {
  try {
    const user = await getUserFromToken(extractRequestToken(req));
    if (!user) return res.status(401).json({ error: 'Not signed in.' });
    if (!user.verifiedAt) {
      return res.status(403).json({
        error: 'EMAIL_NOT_VERIFIED',
        message: 'Verify your account before joining voice chat.',
      });
    }
    if (!isLiveKitConfigured()) {
      return res.status(501).json({
        error: 'VOICE_NOT_CONFIGURED',
        message: 'LiveKit credentials (LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET) are not set on the server.',
      });
    }
    const roomCode = userRoomMap.get(user.id);
    if (!roomCode || !rooms.has(roomCode)) {
      return res.status(403).json({
        error: 'NOT_IN_ROOM',
        message: 'Join a game room before requesting a voice channel token.',
      });
    }
    const requestedRoom = typeof req.body?.roomCode === 'string' ? req.body.roomCode.trim().toUpperCase() : '';
    if (requestedRoom && requestedRoom !== roomCode) {
      return res.status(403).json({
        error: 'ROOM_MISMATCH',
        message: 'You are not authorized to join another room\'s voice channel.',
      });
    }
    const payload = await issueLiveKitToken(user, roomCode);
    return res.json(payload);
  } catch (err) {
    console.error('[voice/token] error:', (err as Error).message);
    return res.status(500).json({ error: 'Unable to issue voice token right now.' });
  }
});

const server = http.createServer(app);
const io = new SocketIOServer(server, {
  cors: {
    origin: true,
    credentials: true,
  },
});

const userSockets = new Map<string, Set<string>>();

function recordStatsIfResults(room: MatchState): void {
  if (room.phase !== 'results' || !room.results) return;
  const roundKey = `${room.roomCode}:${room.round}:${room.distortion?.triggeredAt ?? 0}`;
  if (statsRecordedForRound.has(roundKey)) return;
  statsRecordedForRound.add(roundKey);

  const winnersTeam = room.results.winner;
  const createdAt = Date.now();
  const participants = room.players
    .filter((player) => Boolean(player.role))
    .map((player) => {
      const role = player.role!;
      const won =
        (winnersTeam === 'corrupted' && role === 'corrupted') ||
        (winnersTeam === 'investigators' && role !== 'corrupted');
      const reveal = room.results?.playerReveals.find((r) => r.userId === player.userId);
      return {
        userId: player.userId,
        displayName: player.displayName,
        avatarColor: player.avatarColor,
        role,
        won,
        bonus: reveal?.bonus ?? 0,
      };
    });

  if (isDatabaseReady()) {
    const persistedPlayers = participants.filter((p) => !isGuestId(p.userId));
    for (const gp of participants.filter((p) => isGuestId(p.userId))) {
      const gu = usersById.get(gp.userId);
      if (gu) {
        gu.stats.played += 1;
        if (gp.won) {
          gu.stats.wins += 1;
          gu.stats.winsByRole[gp.role] += 1;
        }
      }
    }
    if (persistedPlayers.length > 0) {
      void dbRecordMatchResult({
        id: roundKey,
        roomCode: room.roomCode,
        scenarioSlug: room.scenarioSlug ?? room.settings.scenarioSlug,
        round: room.round,
        winner: winnersTeam,
        teamScore: room.results.teamScore,
        requiredScore: room.results.requiredScore,
        players: persistedPlayers,
        createdAt,
      }).catch((err) => {
        console.error('[db] Failed to record match result:', (err as Error).message);
      });
    }
    return;
  }

  for (const p of participants) {
    const u = usersById.get(p.userId);
    if (u) {
      u.stats.played += 1;
      if (p.won) {
        u.stats.wins += 1;
        u.stats.winsByRole[p.role] += 1;
      }
    }
    matchHistoryMemory.push({
      id: roundKey,
      userId: p.userId,
      roomCode: room.roomCode,
      scenarioSlug: room.scenarioSlug ?? room.settings.scenarioSlug,
      round: room.round,
      winner: winnersTeam,
      teamScore: room.results.teamScore,
      requiredScore: room.results.requiredScore,
      role: p.role,
      won: p.won,
      bonus: p.bonus,
      playerCount: participants.length,
      createdAt,
    });
  }
}

function emitRoomViews(room: MatchState): void {
  const now = Date.now();
  recordStatsIfResults(room);
  for (const player of room.players) {
    const sids = userSockets.get(player.userId);
    if (!sids) continue;
    const view = viewFor(room, player.userId, now);
    for (const sid of sids) {
      io.to(sid).emit('game:view', view);
    }
  }
}

function leaveRoomInternal(userId: string): void {
  const code = userRoomMap.get(userId);
  if (!code) return;
  const room = rooms.get(code);
  userRoomMap.delete(userId);
  removeParticipantFromLiveKit(code, userId);
  if (!room) return;

  if (room.phase === 'lobby') {
    room.players = room.players.filter((p) => p.userId !== userId);
    // Re-index seats
    room.players.forEach((p, idx) => {
      p.seatIndex = idx;
    });
    if (room.players.length === 0) {
      rooms.delete(code);
      return;
    }
    if (room.hostId === userId) {
      room.hostId = room.players[0].userId;
    }
    emitRoomViews(room);
  } else {
    // Mid-match: hold seat for reconnect
    const p = room.players.find((pl) => pl.userId === userId);
    if (p) {
      p.connected = false;
      p.disconnectedAt = Date.now();
    }
    checkAbortDeadline(room);
    emitRoomViews(room);
  }
}

function checkAbortDeadline(room: MatchState): void {
  if (room.phase === 'lobby' || room.phase === 'results') {
    room.abortDeadlineAt = null;
    return;
  }
  const connectedCount = room.players.filter((p) => p.connected).length;
  if (connectedCount < 3) {
    if (!room.abortDeadlineAt) {
      room.abortDeadlineAt = Date.now() + 60_000;
    }
  } else {
    room.abortDeadlineAt = null;
  }
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

io.use(async (socket, next) => {
  try {
    const authToken = typeof socket.handshake.auth?.token === 'string' ? socket.handshake.auth.token : null;
    const cookies = parseCookies(socket.handshake.headers.cookie);
    const user = await getUserFromToken(authToken ?? cookies[SESSION_COOKIE]);
    if (!user) {
      return next(new Error('UNAUTHORIZED'));
    }
    socket.data.userId = user.id;
    socket.data.user = user;
    return next();
  } catch (err) {
    console.error('[socket/auth] error:', (err as Error).message);
    return next(new Error('UNAUTHORIZED'));
  }
});

io.on('connection', (socket: Socket) => {
  const userId = socket.data.userId as string;
  const initialUser = socket.data.user as UserRecord | undefined;
  if (!initialUser) {
    socket.disconnect(true);
    return;
  }

  let sids = userSockets.get(userId);
  if (!sids) {
    sids = new Set();
    userSockets.set(userId, sids);
  }
  sids.add(socket.id);

  // Request-ID deduplication ring buffer per socket
  const seenReqIds = new Set<string>();
  const reqOrder: string[] = [];

  const handle = <T extends z.ZodTypeAny>(
    eventName: string,
    schema: T,
    fn: (payload: z.infer<T>) => AckResponse | Promise<AckResponse>
  ) => {
    socket.on(eventName, async (raw: unknown, ack?: (res: AckResponse) => void) => {
      const reply = (r: AckResponse) => {
        if (typeof ack === 'function') ack(r);
      };
      if (!checkRateLimit(`sock:${userId}:${eventName}`, eventName.startsWith('chat:') ? 12 : 40, 10_000)) {
        return reply({ ok: false, error: 'RATE_LIMITED' });
      }
      const parsed = schema.safeParse(raw);
      if (!parsed.success) {
        return reply({ ok: false, error: 'INVALID_PAYLOAD' });
      }
      const reqId = (parsed.data as { requestId: string }).requestId;
      if (seenReqIds.has(reqId)) {
        return reply({ ok: true, data: { duplicate: true } });
      }
      seenReqIds.add(reqId);
      reqOrder.push(reqId);
      if (reqOrder.length > 200) {
        const old = reqOrder.shift();
        if (old) seenReqIds.delete(old);
      }
      try {
        const res = await fn(parsed.data);
        reply(res);
      } catch (err) {
        console.error(`Socket error [${eventName}]:`, err);
        reply({ ok: false, error: 'SERVER_ERROR' });
      }
    });
  };

  // Restore seat if reconnecting mid-match
  const existingRoomCode = userRoomMap.get(userId);
  if (existingRoomCode) {
    const room = rooms.get(existingRoomCode);
    const p = room?.players.find((pl) => pl.userId === userId);
    if (room && p) {
      p.connected = true;
      p.disconnectedAt = null;
      checkAbortDeadline(room);
      socket.join(room.roomCode);
      emitRoomViews(room);
    }
  }

  handle('room:create', RoomCreatePayload, async ({ settings }) => {
    leaveRoomInternal(userId);
    const currentUser = await getUserById(userId);
    if (!currentUser) return { ok: false, error: 'UNAUTHORIZED' };
    if (!currentUser.verifiedAt) return { ok: false, error: 'EMAIL_NOT_VERIFIED' };
    const code = makeRoomCode();
    const mergedSettings = RoomSettingsSchema.parse(settings ?? {});
    const room = createRoomState(
      code,
      { userId: currentUser.id, displayName: currentUser.displayName, avatarColor: currentUser.avatarColor },
      mergedSettings
    );
    rooms.set(code, room);
    userRoomMap.set(userId, code);
    socket.join(code);
    emitRoomViews(room);
    return { ok: true, data: { code } };
  });

  handle('room:join', RoomJoinPayload, async ({ code }) => {
    const currentUser = await getUserById(userId);
    if (!currentUser) return { ok: false, error: 'UNAUTHORIZED' };
    if (!currentUser.verifiedAt) return { ok: false, error: 'EMAIL_NOT_VERIFIED' };
    const upper = code.toUpperCase();
    const room = rooms.get(upper);
    if (!room) return { ok: false, error: 'ROOM_NOT_FOUND' };

    const existing = room.players.find((p) => p.userId === userId);
    if (existing) {
      existing.connected = true;
      existing.disconnectedAt = null;
      userRoomMap.set(userId, upper);
      checkAbortDeadline(room);
      socket.join(upper);
      emitRoomViews(room);
      return { ok: true, data: { code: upper } };
    }

    if (room.phase !== 'lobby') return { ok: false, error: 'MATCH_IN_PROGRESS' };
    if (room.players.length >= room.settings.maxPlayers) return { ok: false, error: 'ROOM_FULL' };

    leaveRoomInternal(userId);
    room.players.push({
      userId: currentUser.id,
      displayName: currentUser.displayName,
      avatarColor: currentUser.avatarColor,
      seatIndex: room.players.length,
      ready: false,
      connected: true,
      disconnectedAt: null,
      role: null,
      verificationsLeft: 0,
      verifiedInstances: {},
    });
    userRoomMap.set(userId, upper);
    socket.join(upper);
    emitRoomViews(room);
    return { ok: true, data: { code: upper } };
  });

  handle('room:leave', SocketAckBase, () => {
    const code = userRoomMap.get(userId);
    if (code) socket.leave(code);
    leaveRoomInternal(userId);
    return { ok: true };
  });

  handle('room:ready', RoomReadyPayload, ({ ready }) => {
    const code = userRoomMap.get(userId);
    const room = code ? rooms.get(code) : undefined;
    if (!room || room.phase !== 'lobby') return { ok: false, error: 'INVALID_PHASE' };
    const p = room.players.find((pl) => pl.userId === userId);
    if (!p) return { ok: false, error: 'NOT_IN_ROOM' };
    p.ready = ready;
    emitRoomViews(room);
    return { ok: true };
  });

  handle('room:settings', RoomSettingsPayload, ({ settings }) => {
    const code = userRoomMap.get(userId);
    const room = code ? rooms.get(code) : undefined;
    if (!room || room.phase !== 'lobby') return { ok: false, error: 'INVALID_PHASE' };
    if (room.hostId !== userId) return { ok: false, error: 'HOST_ONLY' };
    const next = RoomSettingsSchema.parse({ ...room.settings, ...settings });
    if (next.maxPlayers < room.players.length) {
      return { ok: false, error: 'MAX_BELOW_CURRENT' };
    }
    room.settings = next;
    room.scenarioSlug = next.scenarioSlug;
    emitRoomViews(room);
    return { ok: true };
  });

  handle('room:kick', RoomKickPayload, ({ targetUserId }) => {
    const code = userRoomMap.get(userId);
    const room = code ? rooms.get(code) : undefined;
    if (!room || room.phase !== 'lobby') return { ok: false, error: 'INVALID_PHASE' };
    if (room.hostId !== userId) return { ok: false, error: 'HOST_ONLY' };
    if (targetUserId === userId) return { ok: false, error: 'CANNOT_KICK_SELF' };
    room.players = room.players.filter((p) => p.userId !== targetUserId);
    room.players.forEach((p, idx) => {
      p.seatIndex = idx;
    });
    userRoomMap.delete(targetUserId);
    removeParticipantFromLiveKit(room.roomCode, targetUserId);
    const targetSids = userSockets.get(targetUserId);
    if (targetSids) {
      for (const sid of targetSids) {
        io.to(sid).emit('room:kicked', { code });
      }
    }
    emitRoomViews(room);
    return { ok: true };
  });

  const dispatchAction = (
    build: () => Parameters<typeof applyAction>[1] | null
  ): AckResponse => {
    const code = userRoomMap.get(userId);
    const room = code ? rooms.get(code) : undefined;
    if (!room) return { ok: false, error: 'NOT_IN_ROOM' };
    const action = build();
    if (!action) return { ok: false, error: 'INVALID_ACTION' };
    const result = applyAction(room, action, Date.now());
    if (!result.ok) return { ok: false, error: result.error };
    rooms.set(code!, result.state);
    emitRoomViews(result.state);
    const eff = result.effects.find((e) => e.type === 'VERIFICATION');
    return { ok: true, data: eff };
  };

  handle('room:start', SocketAckBase, () =>
    dispatchAction(() => ({ type: 'START_MATCH', actorId: userId }))
  );

  handle('game:advance', SocketAckBase, () =>
    dispatchAction(() => ({ type: 'ADVANCE_PHASE', actorId: userId }))
  );

  handle('game:next_round', SocketAckBase, () =>
    dispatchAction(() => ({ type: 'NEXT_ROUND', actorId: userId }))
  );

  handle('game:return_lobby', SocketAckBase, () =>
    dispatchAction(() => ({ type: 'RETURN_TO_LOBBY', actorId: userId }))
  );

  handle('game:resync', SocketAckBase, () => {
    const code = userRoomMap.get(userId);
    const room = code ? rooms.get(code) : undefined;
    if (!room) return { ok: true, data: null };
    socket.join(code!);
    return { ok: true, data: viewFor(room, userId, Date.now()) };
  });

  handle('memory:share', MemorySharePayload, ({ instanceId }) =>
    dispatchAction(() => ({ type: 'SHARE_FRAGMENT', actorId: userId, instanceId }))
  );

  handle('memory:trade_offer', TradeOfferPayload, ({ toUserId, offeredInstanceId, requestedInstanceId }) =>
    dispatchAction(() => ({
      type: 'OFFER_TRADE',
      actorId: userId,
      toUserId,
      offeredInstanceId,
      requestedInstanceId,
    }))
  );

  handle('memory:trade_reply', TradeReplyPayload, ({ tradeId, accept }) =>
    dispatchAction(() => ({ type: 'REPLY_TRADE', actorId: userId, tradeId, accept }))
  );

  handle('archive:verify', ArchiveVerifyPayload, ({ instanceId }) =>
    dispatchAction(() => ({ type: 'VERIFY_FRAGMENT', actorId: userId, instanceId }))
  );

  handle('chat:send', ChatSendPayload, ({ text }) =>
    dispatchAction(() => ({ type: 'CHAT_PUBLIC', actorId: userId, text: sanitizeText(text) }))
  );

  handle('chat:private', ChatPrivatePayload, ({ channel, recipientId, text }) =>
    dispatchAction(() => ({
      type: 'CHAT_PRIVATE',
      actorId: userId,
      channel,
      recipientId,
      text: sanitizeText(text),
    }))
  );

  handle('reconstruction:propose', ReconstructionProposePayload, ({ slot, optionId }) =>
    dispatchAction(() => ({ type: 'RECON_PROPOSE', actorId: userId, slot, optionId }))
  );

  handle('reconstruction:vote', ReconstructionVotePayload, ({ slot, optionId }) =>
    dispatchAction(() => ({ type: 'RECON_VOTE', actorId: userId, slot, optionId }))
  );

  handle('reconstruction:confirm', ReconstructionConfirmPayload, ({ confirmed }) =>
    dispatchAction(() => ({ type: 'RECON_CONFIRM', actorId: userId, confirmed }))
  );

  handle('reconstruction:accuse', ReconstructionAccusePayload, ({ targetIds }) =>
    dispatchAction(() => ({ type: 'RECON_ACCUSE', actorId: userId, targetIds }))
  );

  handle('voice:token_request', SocketAckBase, async () => {
    if (!isLiveKitConfigured()) {
      return {
        ok: false,
        error: 'VOICE_NOT_CONFIGURED',
      };
    }
    const currentUser = await getUserById(userId);
    if (!currentUser) return { ok: false, error: 'UNAUTHORIZED' };
    if (!currentUser.verifiedAt) return { ok: false, error: 'EMAIL_NOT_VERIFIED' };
    const roomCode = userRoomMap.get(userId);
    if (!roomCode || !rooms.has(roomCode)) {
      return { ok: false, error: 'NOT_IN_ROOM' };
    }
    try {
      const data = await issueLiveKitToken(currentUser, roomCode);
      return { ok: true, data };
    } catch (err) {
      console.error('[socket/voice] error:', (err as Error).message);
      return { ok: false, error: 'VOICE_TOKEN_FAILED' };
    }
  });

  socket.on('disconnect', () => {
    const set = userSockets.get(userId);
    if (set) {
      set.delete(socket.id);
      if (set.size > 0) return;
      userSockets.delete(userId);
    }
    const code = userRoomMap.get(userId);
    if (!code) return;
    const room = rooms.get(code);
    if (!room) return;
    const p = room.players.find((pl) => pl.userId === userId);
    if (p) {
      p.connected = false;
      p.disconnectedAt = Date.now();
    }
    checkAbortDeadline(room);
    emitRoomViews(room);
  });
});

// Authoritative phase timer loop
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    // Check 60s abort deadline when <3 connected
    if (room.abortDeadlineAt && now >= room.abortDeadlineAt) {
      room.phase = 'lobby';
      room.phaseEndsAt = null;
      room.abortDeadlineAt = null;
      room.fragments = [];
      room.distortion = null;
      room.reconstruction = null;
      room.results = null;
      room.players.forEach((p) => {
        p.ready = false;
        p.role = null;
      });
      room.chat.push({
        id: `sys-${now}`,
        channel: 'system',
        senderId: 'system',
        senderName: 'Archive',
        text: 'Match aborted because fewer than 3 players remained connected for 60 seconds.',
        createdAt: now,
      });
      emitRoomViews(room);
      continue;
    }

    if (room.phase !== 'lobby' && room.phase !== 'results' && room.phaseEndsAt && now >= room.phaseEndsAt) {
      const result = applyAction(room, { type: 'ADVANCE_PHASE', actorId: room.hostId, force: true }, now);
      if (result.ok) {
        rooms.set(code, result.state);
        emitRoomViews(result.state);
      }
    }
  }
}, 1000);

async function startServer() {
  if (isDatabaseEnabled()) {
    try {
      await initDatabase();
      console.log('[db] Neon PostgreSQL connected and schema ready.');
    } catch (err) {
      console.error('[db] Failed to initialize Neon PostgreSQL:', (err as Error).message);
      console.error('[db] Falling back to in-memory storage until database is reachable.');
    }
  } else {
    console.log('[db] DATABASE_URL not set; running with in-memory storage.');
  }

  // Return JSON 404 for unknown /api routes instead of falling through to SPA HTML
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const candidateDirs = [
      path.resolve(import.meta.dirname, 'dist'),
      path.resolve(import.meta.dirname, '..', 'dist'),
    ];
    const distDir = candidateDirs.find((dir) => fs.existsSync(path.join(dir, 'index.html')));
    if (distDir) {
      app.use(express.static(distDir));
      app.get('/{*splat}', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    } else {
      console.warn('[server] Built frontend directory (dist/index.html) not found.');
    }
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`MEMORY LEAK server listening on http://0.0.0.0:${PORT}`);
  });
}

const handleShutdown = () => {
  void closeDatabase().finally(() => process.exit(0));
};
process.on('SIGINT', handleShutdown);
process.on('SIGTERM', handleShutdown);

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
