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

// In-memory persistence (PostgreSQL/Prisma adapter boundary documented in .env.example)
const usersById = new Map<string, UserRecord>();
const usersByEmail = new Map<string, string>();
const sessionsByHash = new Map<string, SessionRecord>();
const emailTokensByHash = new Map<string, EmailTokenRecord>();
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

function toPublicUser(user: UserRecord): UserProfile {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    avatarColor: user.avatarColor,
    verifiedAt: user.verifiedAt,
    stats: {
      played: user.stats.played,
      wins: user.stats.wins,
      winsByRole: { ...user.stats.winsByRole },
    },
  };
}

function createSession(userId: string): { rawToken: string; expiresAt: number } {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(rawToken);
  const expiresAt = Date.now() + SESSION_TTL_MS;
  sessionsByHash.set(tokenHash, { tokenHash, userId, expiresAt });
  return { rawToken, expiresAt };
}

function getUserFromToken(rawToken: string | undefined | null): UserRecord | null {
  if (!rawToken) return null;
  const sess = sessionsByHash.get(hashToken(rawToken));
  if (!sess) return null;
  if (sess.expiresAt < Date.now()) {
    sessionsByHash.delete(sess.tokenHash);
    return null;
  }
  return usersById.get(sess.userId) ?? null;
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

function createEmailToken(userId: string, purpose: 'verify' | 'reset'): string {
  const raw = crypto.randomBytes(24).toString('base64url');
  emailTokensByHash.set(hashToken(raw), {
    tokenHash: hashToken(raw),
    userId,
    purpose,
    expiresAt: Date.now() + 1000 * 60 * 30,
    usedAt: null,
  });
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
  return Boolean(process.env.LIVEKIT_URL && process.env.LIVEKIT_API_KEY && process.env.LIVEKIT_API_SECRET);
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());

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
    persistence: process.env.DATABASE_URL ? 'postgres_configured' : 'in_memory',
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
  const email = parsed.data.email.toLowerCase();
  if (usersByEmail.has(email)) {
    return res.status(409).json({ error: 'An account with that email already exists.' });
  }
  const passwordHash = await bcrypt.hash(parsed.data.password, 10);
  const id = `usr-${crypto.randomUUID()}`;
  const color = parsed.data.avatarColor ?? AVATAR_COLORS[usersById.size % AVATAR_COLORS.length];
  const emailConfigured = Boolean(process.env.RESEND_API_KEY);
  const user: UserRecord = {
    id,
    email,
    displayName: sanitizeText(parsed.data.displayName),
    passwordHash,
    avatarColor: color,
    // In local mode without an SMTP provider, auto-verify so players can enter immediately
    verifiedAt: emailConfigured ? null : Date.now(),
    stats: {
      played: 0,
      wins: 0,
      winsByRole: { investigator: 0, archivist: 0, corrupted: 0 },
    },
    createdAt: Date.now(),
  };
  usersById.set(id, user);
  usersByEmail.set(email, id);

  const verifyToken = createEmailToken(id, 'verify');
  const { rawToken, expiresAt } = createSession(id);
  res.cookie(SESSION_COOKIE, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: IS_PROD,
    expires: new Date(expiresAt),
  });

  return res.status(201).json({
    token: rawToken,
    user: toPublicUser(user),
    devVerifyToken: emailConfigured ? undefined : verifyToken,
  });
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
  const email = parsed.data.email.toLowerCase();
  const userId = usersByEmail.get(email);
  const user = userId ? usersById.get(userId) : undefined;
  if (!user) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }
  const ok = await bcrypt.compare(parsed.data.password, user.passwordHash);
  if (!ok) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }
  const { rawToken, expiresAt } = createSession(user.id);
  res.cookie(SESSION_COOKIE, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: IS_PROD,
    expires: new Date(expiresAt),
  });
  return res.json({ token: rawToken, user: toPublicUser(user) });
});

app.post('/api/auth/logout', (req, res) => {
  const raw = extractRequestToken(req);
  if (raw) {
    sessionsByHash.delete(hashToken(raw));
  }
  res.clearCookie(SESSION_COOKIE);
  res.json({ ok: true });
});

app.get('/api/auth/me', (req, res) => {
  const user = getUserFromToken(extractRequestToken(req));
  if (!user) return res.json({ user: null });
  return res.json({ user: toPublicUser(user) });
});

app.patch('/api/auth/profile', (req, res) => {
  const user = getUserFromToken(extractRequestToken(req));
  if (!user) return res.status(401).json({ error: 'Not signed in.' });
  const parsed = ProfilePatchSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid profile details.' });
  }
  if (parsed.data.displayName) user.displayName = sanitizeText(parsed.data.displayName);
  if (parsed.data.avatarColor) user.avatarColor = parsed.data.avatarColor;

  // Reflect update inside active room
  const roomCode = userRoomMap.get(user.id);
  if (roomCode) {
    const room = rooms.get(roomCode);
    const p = room?.players.find((pl) => pl.userId === user.id);
    if (p && room) {
      p.displayName = user.displayName;
      p.avatarColor = user.avatarColor;
      emitRoomViews(room);
    }
  }
  return res.json({ user: toPublicUser(user) });
});

app.post('/api/auth/verify', (req, res) => {
  const token = typeof req.body?.token === 'string' ? req.body.token : '';
  const rec = emailTokensByHash.get(hashToken(token));
  if (!rec || rec.purpose !== 'verify' || rec.usedAt || rec.expiresAt < Date.now()) {
    return res.status(400).json({ error: 'Verification link is invalid or expired.' });
  }
  rec.usedAt = Date.now();
  const user = usersById.get(rec.userId);
  if (user) user.verifiedAt = Date.now();
  return res.json({ ok: true });
});

app.post('/api/auth/forgot', (req, res) => {
  const parsed = ForgotSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid email address.' });
  const userId = usersByEmail.get(parsed.data.email.toLowerCase());
  const emailConfigured = Boolean(process.env.RESEND_API_KEY);
  const token = userId ? createEmailToken(userId, 'reset') : undefined;
  return res.json({
    ok: true,
    devResetToken: !emailConfigured ? token : undefined,
  });
});

app.post('/api/auth/reset', async (req, res) => {
  const parsed = ResetSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid reset request.' });
  const rec = emailTokensByHash.get(hashToken(parsed.data.token));
  if (!rec || rec.purpose !== 'reset' || rec.usedAt || rec.expiresAt < Date.now()) {
    return res.status(400).json({ error: 'Reset token is invalid or expired.' });
  }
  const user = usersById.get(rec.userId);
  if (!user) return res.status(404).json({ error: 'Account not found.' });
  user.passwordHash = await bcrypt.hash(parsed.data.newPassword, 10);
  rec.usedAt = Date.now();
  return res.json({ ok: true });
});

app.post('/api/voice/token', (req, res) => {
  const user = getUserFromToken(extractRequestToken(req));
  if (!user) return res.status(401).json({ error: 'Not signed in.' });
  if (!isLiveKitConfigured()) {
    return res.status(501).json({
      error: 'VOICE_NOT_CONFIGURED',
      message: 'LiveKit credentials (LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET) are not set on the server.',
    });
  }
  return res.status(501).json({
    error: 'VOICE_SDK_NOT_INSTALLED',
    message: 'Install livekit-server-sdk and configure LIVEKIT_* environment variables to issue WebRTC tokens.',
  });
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
  for (const player of room.players) {
    const u = usersById.get(player.userId);
    if (!u || !player.role) continue;
    u.stats.played += 1;
    const won =
      (winnersTeam === 'corrupted' && player.role === 'corrupted') ||
      (winnersTeam === 'investigators' && player.role !== 'corrupted');
    if (won) {
      u.stats.wins += 1;
      u.stats.winsByRole[player.role] += 1;
    }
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

io.use((socket, next) => {
  const authToken = typeof socket.handshake.auth?.token === 'string' ? socket.handshake.auth.token : null;
  const cookies = parseCookies(socket.handshake.headers.cookie);
  const user = getUserFromToken(authToken ?? cookies[SESSION_COOKIE]);
  if (!user) {
    return next(new Error('UNAUTHORIZED'));
  }
  socket.data.userId = user.id;
  return next();
});

io.on('connection', (socket: Socket) => {
  const userId = socket.data.userId as string;
  const user = usersById.get(userId);
  if (!user) {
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

  handle('room:create', RoomCreatePayload, ({ settings }) => {
    leaveRoomInternal(userId);
    const currentUser = usersById.get(userId);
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

  handle('room:join', RoomJoinPayload, ({ code }) => {
    const currentUser = usersById.get(userId);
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

  handle('voice:token_request', SocketAckBase, () => {
    if (!isLiveKitConfigured()) {
      return {
        ok: false,
        error: 'VOICE_NOT_CONFIGURED',
      };
    }
    return {
      ok: false,
      error: 'VOICE_SDK_NOT_INSTALLED',
    };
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
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(import.meta.dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('/{*splat}', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`MEMORY LEAK server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
