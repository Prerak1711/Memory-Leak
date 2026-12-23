import {
  BASE_PHASE_SECONDS,
  LENGTH_MULTIPLIER,
  RECONSTRUCTION_SLOTS,
  SLOT_POINTS,
  type ChatMessageView,
  type DistortionKind,
  type EvidenceType,
  type GamePhase,
  type GameView,
  type ReconstructionSlot,
  type ResultsView,
  type Role,
  type RoomSettings,
  type ScenarioDefinition,
  type ScenarioFragment,
  type TradeOfferView,
  type VerificationVerdict,
} from './types';
import { getScenarioBySlug } from './scenarios';

export interface PlayerState {
  userId: string;
  displayName: string;
  avatarColor: string;
  seatIndex: number;
  ready: boolean;
  connected: boolean;
  disconnectedAt: number | null;
  role: Role | null;
  verificationsLeft: number;
  verifiedInstances: Record<string, VerificationVerdict>;
}

export interface FragmentInstance {
  instanceId: string;
  fragmentId: string;
  key: string;
  type: EvidenceType;
  title: string;
  timestamp: string;
  originalTimestamp?: string;
  content: string;
  detailTag?: 'identity' | 'timeline' | 'location' | 'incident' | 'sequence';
  authenticity: 'authentic' | 'altered';
  supportsSlot?: ReconstructionSlot;
  ownerIds: string[];
  shared: boolean;
  sourceByUser: Record<string, 'dealt' | 'shared' | 'traded' | 'echo' | 'swapped'>;
  hiddenByDistortion: boolean;
  isEcho: boolean;
  isShifted: boolean;
  media?: ScenarioFragment['media'];
}

export interface DistortionState {
  kind: DistortionKind;
  title: string;
  description: string;
  triggeredAt: number;
  affectedCategory?: EvidenceType;
  affectedInstanceId?: string;
  privateDetailsByUser: Record<string, string>;
}

export interface ReconstructionState {
  proposals: Record<ReconstructionSlot, Array<{ optionId: string; proposedBy: string; votes: string[] }>>;
  confirmedBy: string[];
  locked: boolean;
  accusationsByUser: Record<string, string[]>;
}

export interface TradeOfferState {
  id: string;
  fromUserId: string;
  toUserId: string;
  offeredInstanceId: string;
  requestedInstanceId: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: number;
}

export interface MatchState {
  roomCode: string;
  hostId: string;
  settings: RoomSettings;
  phase: GamePhase;
  round: number;
  phaseEndsAt: number | null;
  abortDeadlineAt: number | null;
  scenarioSlug: string | null;
  players: PlayerState[];
  fragments: FragmentInstance[];
  tradeOffers: TradeOfferState[];
  chat: ChatMessageView[];
  distortion: DistortionState | null;
  reconstruction: ReconstructionState | null;
  results: ResultsView | null;
  activityLog: Array<{ id: string; text: string; createdAt: number }>;
  seqCounter: number;
}

export const DISTORTION_META: Record<DistortionKind, { title: string; description: string }> = {
  FORGOTTEN_FACE: {
    title: 'Forgotten Face',
    description: 'An identity memory has vanished from its owner and shared views.',
  },
  FALSE_TIMELINE: {
    title: 'False Timeline',
    description: 'A single timestamp has drifted across all archive records.',
  },
  ECHO: {
    title: 'Echo',
    description: 'One memory fragment now appears twice—with one subtle detail altered.',
  },
  MEMORY_SWAP: {
    title: 'Memory Swap',
    description: 'Two investigators exchanged one fragment each during the surge.',
  },
  BLACKOUT: {
    title: 'Blackout',
    description: 'One evidence category is locked offline until Reconstruction.',
  },
};

export const AVATAR_COLORS = [
  '#22d3ee',
  '#38bdf8',
  '#f59e0b',
  '#34d399',
  '#a78bfa',
  '#fb7185',
  '#f97316',
  '#2dd4bf',
  '#60a5fa',
  '#facc15',
];

export type EngineAction =
  | { type: 'START_MATCH'; actorId: string; seed?: number }
  | { type: 'ADVANCE_PHASE'; actorId: string; force?: boolean }
  | { type: 'NEXT_ROUND'; actorId: string; seed?: number }
  | { type: 'RETURN_TO_LOBBY'; actorId: string }
  | { type: 'SHARE_FRAGMENT'; actorId: string; instanceId: string }
  | { type: 'OFFER_TRADE'; actorId: string; toUserId: string; offeredInstanceId: string; requestedInstanceId: string }
  | { type: 'REPLY_TRADE'; actorId: string; tradeId: string; accept: boolean }
  | { type: 'VERIFY_FRAGMENT'; actorId: string; instanceId: string }
  | { type: 'CHAT_PUBLIC'; actorId: string; text: string }
  | { type: 'CHAT_PRIVATE'; actorId: string; channel: 'private' | 'corrupted'; recipientId?: string; text: string }
  | { type: 'RECON_PROPOSE'; actorId: string; slot: ReconstructionSlot; optionId: string }
  | { type: 'RECON_VOTE'; actorId: string; slot: ReconstructionSlot; optionId: string }
  | { type: 'RECON_CONFIRM'; actorId: string; confirmed: boolean }
  | { type: 'RECON_ACCUSE'; actorId: string; targetIds: string[] };

export interface EngineResult {
  state: MatchState;
  ok: boolean;
  error?: string;
  effects: Array<{ type: 'SYSTEM_LOG'; text: string } | { type: 'VERIFICATION'; userId: string; verdict: VerificationVerdict; instanceId: string }>;
}

function makeSeededRng(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function shuffle<T>(arr: T[], rng: () => number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function getRoleDistribution(count: number): Role[] {
  if (count < 4 || count > 10) {
    throw new Error(`Player count must be between 4 and 10 (got ${count})`);
  }
  const table: Record<number, [number, number, number]> = {
    4: [3, 0, 1],
    5: [4, 0, 1],
    6: [4, 1, 1],
    7: [5, 1, 1],
    8: [5, 1, 2],
    9: [6, 1, 2],
    10: [7, 1, 2],
  };
  const [inv, arch, cor] = table[count];
  return [
    ...Array<Role>(inv).fill('investigator'),
    ...Array<Role>(arch).fill('archivist'),
    ...Array<Role>(cor).fill('corrupted'),
  ];
}

export function phaseDurationMs(phase: GamePhase, length: RoomSettings['matchLength']): number | null {
  if (phase === 'lobby') return null;
  return Math.round(BASE_PHASE_SECONDS[phase] * LENGTH_MULTIPLIER[length] * 1000);
}

export function createRoomState(
  roomCode: string,
  host: { userId: string; displayName: string; avatarColor?: string },
  settings: RoomSettings
): MatchState {
  return {
    roomCode,
    hostId: host.userId,
    settings,
    phase: 'lobby',
    round: 1,
    phaseEndsAt: null,
    abortDeadlineAt: null,
    scenarioSlug: settings.scenarioSlug,
    players: [
      {
        userId: host.userId,
        displayName: host.displayName,
        avatarColor: host.avatarColor ?? AVATAR_COLORS[0],
        seatIndex: 0,
        ready: false,
        connected: true,
        disconnectedAt: null,
        role: null,
        verificationsLeft: 0,
        verifiedInstances: {},
      },
    ],
    fragments: [],
    tradeOffers: [],
    chat: [],
    distortion: null,
    reconstruction: null,
    results: null,
    activityLog: [],
    seqCounter: 0,
  };
}

function nextId(state: MatchState, prefix: string): string {
  state.seqCounter += 1;
  return `${prefix}-${state.seqCounter}`;
}

function pushLog(state: MatchState, text: string, now: number): void {
  state.activityLog.push({ id: nextId(state, 'log'), text, createdAt: now });
  if (state.activityLog.length > 60) {
    state.activityLog.shift();
  }
}

function pushSystemChat(state: MatchState, text: string, now: number): void {
  state.chat.push({
    id: nextId(state, 'msg'),
    channel: 'system',
    senderId: 'system',
    senderName: 'Archive',
    text,
    createdAt: now,
  });
}

function createEmptyReconstruction(): ReconstructionState {
  return {
    proposals: {
      incident: [],
      location: [],
      sequence: [],
      identities: [],
      corruptedEvidence: [],
    },
    confirmedBy: [],
    locked: false,
    accusationsByUser: {},
  };
}

function setupRound(state: MatchState, scenario: ScenarioDefinition, now: number, seed: number): void {
  const rng = makeSeededRng(seed);
  const roles = shuffle(getRoleDistribution(state.players.length), rng);

  state.players.forEach((p, idx) => {
    p.role = roles[idx];
    p.verificationsLeft = p.role === 'archivist' ? 2 : 0;
    p.verifiedInstances = {};
  });

  // Randomly shuffle fragments — NEVER bias altered fragments toward Corrupted players
  const pool = shuffle(scenario.fragments, rng);
  const instances: FragmentInstance[] = [];
  const playerIds = state.players.map((p) => p.userId);

  const assignTo = (frag: ScenarioFragment, ownerId: string) => {
    const id = nextId(state, 'fi');
    instances.push({
      instanceId: id,
      fragmentId: frag.id,
      key: frag.key,
      type: frag.type,
      title: frag.title,
      timestamp: frag.timestamp,
      content: frag.content,
      detailTag: frag.detailTag,
      authenticity: frag.authenticity,
      supportsSlot: frag.supportsSlot,
      ownerIds: [ownerId],
      shared: false,
      sourceByUser: { [ownerId]: 'dealt' },
      hiddenByDistortion: false,
      isEcho: false,
      isShifted: false,
      media: frag.media ? structuredClone(frag.media) : undefined,
    });
  };

  if (state.settings.distribution === 'normal') {
    // Deal evenly — guarantee at least 2 fragments per player
    let cursor = 0;
    const perPlayer = Math.max(2, Math.floor(pool.length / playerIds.length));
    for (const pid of playerIds) {
      for (let i = 0; i < perPlayer && cursor < pool.length; i++) {
        assignTo(pool[cursor++], pid);
      }
    }
    // Keep remaining unallocated fragments out of hands or cycle them evenly
    while (cursor < pool.length) {
      const pid = playerIds[cursor % playerIds.length];
      assignTo(pool[cursor++], pid);
    }
  } else {
    // Chaotic: uneven hands between 1 and 4 fragments per player
    let cursor = 0;
    for (const pid of playerIds) {
      const count = 1 + Math.floor(rng() * 4);
      for (let i = 0; i < count && cursor < pool.length; i++) {
        assignTo(pool[cursor++], pid);
      }
    }
    // Ensure everyone has at least 1 fragment
    for (const pid of playerIds) {
      if (!instances.some((f) => f.ownerIds.includes(pid)) && cursor < pool.length) {
        assignTo(pool[cursor++], pid);
      }
    }
  }

  state.scenarioSlug = scenario.slug;
  state.fragments = instances;
  state.tradeOffers = [];
  state.distortion = null;
  state.reconstruction = null;
  state.results = null;
  state.phase = 'roles';
  const dur = phaseDurationMs('roles', state.settings.matchLength) ?? 45000;
  state.phaseEndsAt = now + dur;
  pushLog(state, `Round ${state.round} began (${scenario.title}).`, now);
  pushSystemChat(state, `Round ${state.round} initialized. Inspect your role assignment before exploration opens.`, now);
}

function shiftTimestamp(ts: string, minutesShift: number): string {
  const match = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(ts);
  if (!match) return ts;
  const h = Number(match[1]);
  const m = Number(match[2]);
  const s = match[3] ?? '00';
  const total = ((h * 60 + m + minutesShift) % 1440 + 1440) % 1440;
  const nh = String(Math.floor(total / 60)).padStart(2, '0');
  const nm = String(total % 60).padStart(2, '0');
  return `${nh}:${nm}:${s}`;
}

export function triggerDistortion(state: MatchState, scenario: ScenarioDefinition, now: number, seed?: number): void {
  // Strictly enforce at most ONE distortion per round
  if (state.distortion) return;

  const rng = makeSeededRng(seed ?? now);
  const allowed = scenario.allowedDistortions;
  const kind = allowed[Math.floor(rng() * allowed.length)] ?? 'BLACKOUT';
  const meta = DISTORTION_META[kind];
  const privateDetailsByUser: Record<string, string> = {};
  let affectedCategory: EvidenceType | undefined;
  let affectedInstanceId: string | undefined;

  if (kind === 'FORGOTTEN_FACE') {
    const target =
      state.fragments.find((f) => f.detailTag === 'identity' && !f.hiddenByDistortion) ??
      state.fragments[0];
    if (target) {
      target.hiddenByDistortion = true;
      affectedInstanceId = target.instanceId;
      for (const ownerId of target.ownerIds) {
        privateDetailsByUser[ownerId] = `Your identity fragment "${target.title}" was erased from memory.`;
      }
    }
  } else if (kind === 'FALSE_TIMELINE') {
    const target =
      state.fragments.find((f) => f.detailTag === 'timeline' || f.detailTag === 'sequence') ??
      state.fragments[0];
    if (target) {
      target.originalTimestamp = target.timestamp;
      target.timestamp = shiftTimestamp(target.timestamp, 17);
      target.isShifted = true;
      affectedInstanceId = target.instanceId;
    }
  } else if (kind === 'ECHO') {
    const source =
      state.fragments.find((f) => {
        const def = scenario.fragments.find((s) => s.id === f.fragmentId);
        return Boolean(def?.echoVariantContent || def?.echoVariantTimestamp);
      }) ?? state.fragments[0];
    if (source) {
      const def = scenario.fragments.find((s) => s.id === source.fragmentId);
      const echoOwner = state.players[Math.floor(rng() * state.players.length)]?.userId ?? source.ownerIds[0];
      const echoId = nextId(state, 'echo');
      state.fragments.push({
        instanceId: echoId,
        fragmentId: source.fragmentId,
        key: `${source.key}-E`,
        type: source.type,
        title: `${source.title} (Echo)`,
        timestamp: def?.echoVariantTimestamp ?? shiftTimestamp(source.timestamp, 8),
        originalTimestamp: source.timestamp,
        content: def?.echoVariantContent ?? `${source.content} [Minor discrepancy detected in record sequence.]`,
        detailTag: source.detailTag,
        authenticity: 'altered',
        ownerIds: [echoOwner],
        shared: true,
        sourceByUser: { [echoOwner]: 'echo' },
        hiddenByDistortion: false,
        isEcho: true,
        isShifted: false,
        media: source.media
          ? {
              ...structuredClone(source.media),
              corruptedFrames: source.media.corruptedFrames ?? [2, 5, 7],
            }
          : undefined,
      });
      affectedInstanceId = echoId;
      privateDetailsByUser[echoOwner] = `An echo copy of "${source.title}" materialized in your archive shard.`;
    }
  } else if (kind === 'MEMORY_SWAP') {
    const eligible = shuffle(
      state.players.filter((p) => state.fragments.some((f) => f.ownerIds.includes(p.userId) && !f.hiddenByDistortion)),
      rng
    );
    if (eligible.length >= 2) {
      const pA = eligible[0];
      const pB = eligible[1];
      const fA = state.fragments.find((f) => f.ownerIds.includes(pA.userId) && !f.hiddenByDistortion);
      const fB = state.fragments.find((f) => f.ownerIds.includes(pB.userId) && !f.hiddenByDistortion && f.instanceId !== fA?.instanceId);
      if (fA && fB) {
        fA.ownerIds = fA.ownerIds.filter((id) => id !== pA.userId);
        if (!fA.ownerIds.includes(pB.userId)) fA.ownerIds.push(pB.userId);
        fA.sourceByUser[pB.userId] = 'swapped';

        fB.ownerIds = fB.ownerIds.filter((id) => id !== pB.userId);
        if (!fB.ownerIds.includes(pA.userId)) fB.ownerIds.push(pA.userId);
        fB.sourceByUser[pA.userId] = 'swapped';

        privateDetailsByUser[pA.userId] = `You swapped "${fA.title}" with ${pB.displayName} and received "${fB.title}".`;
        privateDetailsByUser[pB.userId] = `You swapped "${fB.title}" with ${pA.displayName} and received "${fA.title}".`;
      }
    }
  } else if (kind === 'BLACKOUT') {
    const candidates: EvidenceType[] = ['visual', 'audio', 'written'];
    affectedCategory = candidates[Math.floor(rng() * candidates.length)];
  }

  state.distortion = {
    kind,
    title: meta.title,
    description:
      kind === 'BLACKOUT' && affectedCategory
        ? `${affectedCategory.toUpperCase()} fragments are locked offline until Reconstruction.`
        : meta.description,
    triggeredAt: now,
    affectedCategory,
    affectedInstanceId,
    privateDetailsByUser,
  };

  pushLog(state, `Distortion triggered: ${meta.title}.`, now);
  pushSystemChat(state, `DISTORTION — ${meta.title}: ${state.distortion.description}`, now);
}

function leadingProposal(proposals: Array<{ optionId: string; proposedBy: string; votes: string[] }>): {
  leadingOptionId: string | null;
  tied: boolean;
} {
  if (proposals.length === 0) return { leadingOptionId: null, tied: false };
  const sorted = [...proposals].sort((a, b) => b.votes.length - a.votes.length);
  if (sorted[0].votes.length === 0) return { leadingOptionId: null, tied: false };
  if (sorted.length > 1 && sorted[0].votes.length === sorted[1].votes.length) {
    return { leadingOptionId: null, tied: true };
  }
  return { leadingOptionId: sorted[0].optionId, tied: false };
}

export function scoreMatch(state: MatchState, scenario: ScenarioDefinition): ResultsView {
  const recon = state.reconstruction ?? createEmptyReconstruction();
  recon.locked = true;

  const breakdown = {} as ResultsView['breakdown'];
  let teamScore = 0;

  for (const slot of RECONSTRUCTION_SLOTS) {
    const { leadingOptionId } = leadingProposal(recon.proposals[slot]);
    const submitted = leadingOptionId;
    const truth = scenario.truth[slot];
    const correct = submitted === truth;
    const points = correct ? SLOT_POINTS[slot] : 0;
    teamScore += points;
    breakdown[slot] = { submitted, truth, correct, points };
  }

  // Count accusations
  const corruptedIds = state.players.filter((p) => p.role === 'corrupted').map((p) => p.userId);
  const requiredN = corruptedIds.length;
  const accusedCounts: Record<string, number> = {};
  for (const p of state.players) accusedCounts[p.userId] = 0;

  for (const targets of Object.values(recon.accusationsByUser)) {
    const unique = Array.from(new Set(targets)).slice(0, requiredN);
    for (const targetId of unique) {
      if (targetId in accusedCounts) accusedCounts[targetId] += 1;
    }
  }

  const ranked = [...state.players].sort((a, b) => accusedCounts[b.userId] - accusedCounts[a.userId]);
  let topAccusedIds: string[] = [];
  let accusationTie = false;
  let accusationSucceeded = false;

  if (requiredN > 0 && ranked.length >= requiredN) {
    const cutCount = accusedCounts[ranked[requiredN - 1].userId];
    if (cutCount === 0) {
      accusationSucceeded = false;
      topAccusedIds = [];
    } else if (ranked.length > requiredN && accusedCounts[ranked[requiredN].userId] === cutCount) {
      // Tie at the cut-off counts as a miss per PLAN.md
      accusationTie = true;
      accusationSucceeded = false;
      topAccusedIds = ranked.filter((p) => accusedCounts[p.userId] >= cutCount).map((p) => p.userId);
    } else {
      topAccusedIds = ranked.slice(0, requiredN).map((p) => p.userId);
      accusationSucceeded = topAccusedIds.every((id) => corruptedIds.includes(id));
    }
  }

  const requiredScore = 70;
  const winner: ResultsView['winner'] =
    teamScore >= requiredScore && accusationSucceeded ? 'investigators' : 'corrupted';

  const correctCorruptedFragId = scenario.truth.corruptedEvidence;
  const corruptedSlotCorrect = breakdown.corruptedEvidence.correct;

  const playerReveals = state.players.map((p) => {
    let bonus = 0;
    const bonusReasons: string[] = [];

    // Archivist: correct verification used in final board (+5)
    if (p.role === 'archivist') {
      for (const [instId, verdict] of Object.entries(p.verifiedInstances)) {
        const inst = state.fragments.find((f) => f.instanceId === instId);
        if (!inst) continue;
        if (verdict === 'ALTERED' && inst.fragmentId === correctCorruptedFragId && corruptedSlotCorrect) {
          bonus += 5;
          bonusReasons.push('Verified corrupted fragment used (+5)');
          break;
        }
      }
    }

    // Shared fragment used as correct evidence (+3)
    const sharedCorrect = state.fragments.some(
      (f) =>
        f.shared &&
        f.sourceByUser[p.userId] === 'dealt' &&
        f.authenticity === 'authentic' &&
        f.supportsSlot &&
        breakdown[f.supportsSlot]?.correct
    );
    if (sharedCorrect) {
      bonus += 3;
      bonusReasons.push('Shared correct evidence (+3)');
    }

    // Secret objective (+10)
    if (p.role === 'corrupted' && winner === 'corrupted') {
      bonus += 10;
      bonusReasons.push('Corrupted objective achieved (+10)');
    } else if (p.role === 'investigator' && winner === 'investigators') {
      const acc = recon.accusationsByUser[p.userId] ?? [];
      if (corruptedIds.some((cid) => acc.includes(cid))) {
        bonus += 10;
        bonusReasons.push('Identified a Corrupted operative (+10)');
      }
    } else if (p.role === 'archivist' && teamScore >= requiredScore) {
      bonus += 10;
      bonusReasons.push('Archive truth restored above 70 (+10)');
    }

    return {
      userId: p.userId,
      displayName: p.displayName,
      role: p.role ?? 'investigator',
      accusation: recon.accusationsByUser[p.userId] ?? [],
      bonus,
      bonusReasons,
    };
  });

  const fragmentReveals = state.fragments.map((f) => ({
    instanceId: f.instanceId,
    key: f.key,
    title: f.title,
    authenticity: f.authenticity,
    wasEcho: f.isEcho,
    wasShifted: f.isShifted,
    originalTimestamp: f.originalTimestamp,
  }));

  return {
    winner,
    teamScore,
    requiredScore,
    breakdown,
    truthSummary: scenario.truth.summary,
    corruptedIds,
    accusedCounts,
    topAccusedIds,
    accusationSucceeded,
    accusationTie,
    playerReveals,
    fragmentReveals,
    distortion: state.distortion
      ? {
          kind: state.distortion.kind,
          title: state.distortion.title,
          description: state.distortion.description,
        }
      : null,
    round: state.round,
    totalRounds: state.settings.rounds,
  };
}

function moveToNextPhase(state: MatchState, scenario: ScenarioDefinition, now: number, seed?: number): void {
  const nextMap: Partial<Record<GamePhase, GamePhase>> = {
    roles: 'exploration',
    exploration: 'discussion',
    discussion: 'distortion',
    distortion: 'final_investigation',
    final_investigation: 'reconstruction',
    reconstruction: 'results',
  };

  const nextPhase = nextMap[state.phase];
  if (!nextPhase) return;

  state.phase = nextPhase;
  const dur = phaseDurationMs(nextPhase, state.settings.matchLength);
  state.phaseEndsAt = dur ? now + dur : null;

  if (nextPhase === 'distortion') {
    triggerDistortion(state, scenario, now, seed);
  } else if (nextPhase === 'reconstruction') {
    state.reconstruction = createEmptyReconstruction();
    pushSystemChat(state, 'Reconstruction open. Propose answers, vote, confirm, and submit your secret accusation.', now);
  } else if (nextPhase === 'results') {
    state.results = scoreMatch(state, scenario);
    pushSystemChat(
      state,
      `Match locked. Team score ${state.results.teamScore}/100. Winner: ${
        state.results.winner === 'investigators' ? 'Investigators' : 'Corrupted'
      }.`,
      now
    );
  } else if (nextPhase === 'discussion') {
    pushSystemChat(state, 'Discussion open. Private messages and fragment trades are now enabled.', now);
  } else if (nextPhase === 'final_investigation') {
    pushSystemChat(state, 'Final Investigation open. Cross-check remaining records before Reconstruction.', now);
  } else if (nextPhase === 'exploration') {
    pushSystemChat(state, 'Exploration open. Inspect and share fragments with the team.', now);
  }
}

export function cloneState(state: MatchState): MatchState {
  return structuredClone(state);
}

export function applyAction(inputState: MatchState, action: EngineAction, now: number): EngineResult {
  const state = cloneState(inputState);
  const effects: EngineResult['effects'] = [];
  const actor = state.players.find((p) => p.userId === action.actorId);
  if (!actor) {
    return { state: inputState, ok: false, error: 'NOT_IN_ROOM', effects };
  }

  const scenario = getScenarioBySlug(state.scenarioSlug ?? state.settings.scenarioSlug);

  switch (action.type) {
    case 'START_MATCH': {
      if (state.phase !== 'lobby') return { state: inputState, ok: false, error: 'INVALID_PHASE', effects };
      if (actor.userId !== state.hostId) return { state: inputState, ok: false, error: 'HOST_ONLY', effects };
      if (state.players.length < 4 || state.players.length > 10) {
        return { state: inputState, ok: false, error: 'NEED_4_TO_10_PLAYERS', effects };
      }
      if (!state.players.every((p) => p.ready)) {
        return { state: inputState, ok: false, error: 'PLAYERS_NOT_READY', effects };
      }
      state.round = 1;
      state.chat = [];
      state.activityLog = [];
      const chosenScenario = getScenarioBySlug(state.settings.scenarioSlug);
      setupRound(state, chosenScenario, now, action.seed ?? now);
      return { state, ok: true, effects };
    }

    case 'ADVANCE_PHASE': {
      if (state.phase === 'lobby' || state.phase === 'results') {
        return { state: inputState, ok: false, error: 'INVALID_PHASE', effects };
      }
      if (!action.force && actor.userId !== state.hostId) {
        return { state: inputState, ok: false, error: 'HOST_ONLY', effects };
      }
      moveToNextPhase(state, scenario, now, now);
      return { state, ok: true, effects };
    }

    case 'NEXT_ROUND': {
      if (state.phase !== 'results') return { state: inputState, ok: false, error: 'INVALID_PHASE', effects };
      if (actor.userId !== state.hostId) return { state: inputState, ok: false, error: 'HOST_ONLY', effects };
      if (state.round >= state.settings.rounds) {
        return { state: inputState, ok: false, error: 'MATCH_COMPLETE', effects };
      }
      state.round += 1;
      const slugPool = ['memory-zero', 'the-missing-hour', 'room-404'];
      const nextSlug = slugPool[(slugPool.indexOf(scenario.slug) + 1) % slugPool.length];
      setupRound(state, getScenarioBySlug(nextSlug), now, action.seed ?? now);
      return { state, ok: true, effects };
    }

    case 'RETURN_TO_LOBBY': {
      if (actor.userId !== state.hostId) return { state: inputState, ok: false, error: 'HOST_ONLY', effects };
      state.phase = 'lobby';
      state.phaseEndsAt = null;
      state.fragments = [];
      state.tradeOffers = [];
      state.distortion = null;
      state.reconstruction = null;
      state.results = null;
      state.players.forEach((p) => {
        p.ready = false;
        p.role = null;
        p.verificationsLeft = 0;
        p.verifiedInstances = {};
      });
      pushSystemChat(state, 'Returned to lobby. Ready up for a new match.', now);
      return { state, ok: true, effects };
    }

    case 'SHARE_FRAGMENT': {
      if (!['exploration', 'discussion', 'final_investigation'].includes(state.phase)) {
        return { state: inputState, ok: false, error: 'INVALID_PHASE', effects };
      }
      const frag = state.fragments.find((f) => f.instanceId === action.instanceId);
      if (!frag || !frag.ownerIds.includes(actor.userId)) {
        return { state: inputState, ok: false, error: 'FRAGMENT_NOT_OWNED', effects };
      }
      if (frag.hiddenByDistortion) {
        return { state: inputState, ok: false, error: 'FRAGMENT_HIDDEN', effects };
      }
      if (state.distortion?.kind === 'BLACKOUT' && frag.type === state.distortion.affectedCategory) {
        return { state: inputState, ok: false, error: 'CATEGORY_BLACKOUT', effects };
      }
      frag.shared = true;
      pushLog(state, `${actor.displayName} shared "${frag.title}" with the archive board.`, now);
      return { state, ok: true, effects };
    }

    case 'OFFER_TRADE': {
      if (!['discussion', 'final_investigation'].includes(state.phase)) {
        return { state: inputState, ok: false, error: 'INVALID_PHASE', effects };
      }
      if (action.toUserId === actor.userId) {
        return { state: inputState, ok: false, error: 'INVALID_TARGET', effects };
      }
      const targetPlayer = state.players.find((p) => p.userId === action.toUserId);
      const offered = state.fragments.find((f) => f.instanceId === action.offeredInstanceId);
      const requested = state.fragments.find((f) => f.instanceId === action.requestedInstanceId);
      if (!targetPlayer || !offered || !requested) {
        return { state: inputState, ok: false, error: 'TRADE_INVALID', effects };
      }
      if (!offered.ownerIds.includes(actor.userId) || !requested.ownerIds.includes(targetPlayer.userId)) {
        return { state: inputState, ok: false, error: 'TRADE_OWNERSHIP_INVALID', effects };
      }
      if (offered.hiddenByDistortion || requested.hiddenByDistortion) {
        return { state: inputState, ok: false, error: 'FRAGMENT_HIDDEN', effects };
      }
      state.tradeOffers.push({
        id: nextId(state, 'tr'),
        fromUserId: actor.userId,
        toUserId: targetPlayer.userId,
        offeredInstanceId: offered.instanceId,
        requestedInstanceId: requested.instanceId,
        status: 'pending',
        createdAt: now,
      });
      pushLog(state, `${actor.displayName} proposed a fragment trade to ${targetPlayer.displayName}.`, now);
      return { state, ok: true, effects };
    }

    case 'REPLY_TRADE': {
      if (!['discussion', 'final_investigation'].includes(state.phase)) {
        return { state: inputState, ok: false, error: 'INVALID_PHASE', effects };
      }
      const offer = state.tradeOffers.find((t) => t.id === action.tradeId);
      if (!offer || offer.toUserId !== actor.userId || offer.status !== 'pending') {
        return { state: inputState, ok: false, error: 'TRADE_NOT_FOUND', effects };
      }
      if (!action.accept) {
        offer.status = 'declined';
        return { state, ok: true, effects };
      }
      const fOffer = state.fragments.find((f) => f.instanceId === offer.offeredInstanceId);
      const fReq = state.fragments.find((f) => f.instanceId === offer.requestedInstanceId);
      if (
        !fOffer ||
        !fReq ||
        !fOffer.ownerIds.includes(offer.fromUserId) ||
        !fReq.ownerIds.includes(offer.toUserId)
      ) {
        offer.status = 'declined';
        return { state: inputState, ok: false, error: 'TRADE_EXPIRED', effects };
      }
      fOffer.ownerIds = fOffer.ownerIds.filter((id) => id !== offer.fromUserId);
      if (!fOffer.ownerIds.includes(offer.toUserId)) fOffer.ownerIds.push(offer.toUserId);
      fOffer.sourceByUser[offer.toUserId] = 'traded';

      fReq.ownerIds = fReq.ownerIds.filter((id) => id !== offer.toUserId);
      if (!fReq.ownerIds.includes(offer.fromUserId)) fReq.ownerIds.push(offer.fromUserId);
      fReq.sourceByUser[offer.fromUserId] = 'traded';

      offer.status = 'accepted';
      const sender = state.players.find((p) => p.userId === offer.fromUserId);
      pushLog(state, `${sender?.displayName ?? 'Player'} and ${actor.displayName} completed a fragment trade.`, now);
      return { state, ok: true, effects };
    }

    case 'VERIFY_FRAGMENT': {
      if (!['exploration', 'discussion', 'final_investigation'].includes(state.phase)) {
        return { state: inputState, ok: false, error: 'INVALID_PHASE', effects };
      }
      if (actor.role !== 'archivist') {
        return { state: inputState, ok: false, error: 'ARCHIVIST_ONLY', effects };
      }
      if (actor.verificationsLeft <= 0) {
        return { state: inputState, ok: false, error: 'NO_VERIFICATIONS_LEFT', effects };
      }
      const frag = state.fragments.find((f) => f.instanceId === action.instanceId);
      if (!frag || (!frag.shared && !frag.ownerIds.includes(actor.userId))) {
        return { state: inputState, ok: false, error: 'FRAGMENT_NOT_VISIBLE', effects };
      }
      if (frag.hiddenByDistortion) {
        return { state: inputState, ok: false, error: 'FRAGMENT_HIDDEN', effects };
      }
      if (state.distortion?.kind === 'BLACKOUT' && frag.type === state.distortion.affectedCategory) {
        return { state: inputState, ok: false, error: 'CATEGORY_BLACKOUT', effects };
      }
      if (actor.verifiedInstances[frag.instanceId]) {
        return { state: inputState, ok: false, error: 'ALREADY_VERIFIED', effects };
      }
      const verdict: VerificationVerdict = frag.isEcho
        ? 'INCONCLUSIVE'
        : frag.authenticity === 'authentic'
          ? 'AUTHENTIC'
          : 'ALTERED';
      actor.verificationsLeft -= 1;
      actor.verifiedInstances[frag.instanceId] = verdict;
      effects.push({ type: 'VERIFICATION', userId: actor.userId, verdict, instanceId: frag.instanceId });
      return { state, ok: true, effects };
    }

    case 'CHAT_PUBLIC': {
      if (state.phase === 'roles') {
        return { state: inputState, ok: false, error: 'INVALID_PHASE', effects };
      }
      const text = action.text.trim().slice(0, 400);
      if (!text) return { state: inputState, ok: false, error: 'EMPTY_MESSAGE', effects };
      state.chat.push({
        id: nextId(state, 'msg'),
        channel: 'public',
        senderId: actor.userId,
        senderName: actor.displayName,
        text,
        createdAt: now,
      });
      if (state.chat.length > 250) state.chat.shift();
      return { state, ok: true, effects };
    }

    case 'CHAT_PRIVATE': {
      if (!['discussion', 'final_investigation'].includes(state.phase)) {
        return { state: inputState, ok: false, error: 'PRIVATE_CHAT_CLOSED', effects };
      }
      const text = action.text.trim().slice(0, 400);
      if (!text) return { state: inputState, ok: false, error: 'EMPTY_MESSAGE', effects };
      if (action.channel === 'corrupted') {
        if (actor.role !== 'corrupted') {
          return { state: inputState, ok: false, error: 'CORRUPTED_ONLY', effects };
        }
        state.chat.push({
          id: nextId(state, 'msg'),
          channel: 'corrupted',
          senderId: actor.userId,
          senderName: actor.displayName,
          text,
          createdAt: now,
        });
      } else {
        if (!action.recipientId || action.recipientId === actor.userId) {
          return { state: inputState, ok: false, error: 'INVALID_RECIPIENT', effects };
        }
        const exists = state.players.some((p) => p.userId === action.recipientId);
        if (!exists) return { state: inputState, ok: false, error: 'RECIPIENT_NOT_FOUND', effects };
        state.chat.push({
          id: nextId(state, 'msg'),
          channel: 'private',
          senderId: actor.userId,
          senderName: actor.displayName,
          recipientId: action.recipientId,
          text,
          createdAt: now,
        });
      }
      if (state.chat.length > 250) state.chat.shift();
      return { state, ok: true, effects };
    }

    case 'RECON_PROPOSE': {
      if (state.phase !== 'reconstruction' || !state.reconstruction || state.reconstruction.locked) {
        return { state: inputState, ok: false, error: 'INVALID_PHASE', effects };
      }
      const valid = scenario.options[action.slot].some((o) => o.id === action.optionId);
      if (!valid) return { state: inputState, ok: false, error: 'INVALID_OPTION', effects };
      const list = state.reconstruction.proposals[action.slot];
      let prop = list.find((p) => p.optionId === action.optionId);
      if (!prop) {
        prop = { optionId: action.optionId, proposedBy: actor.userId, votes: [] };
        list.push(prop);
      }
      // Remove actor's prior vote from other options in this slot, then vote for proposed option
      for (const item of list) {
        item.votes = item.votes.filter((id) => id !== actor.userId);
      }
      prop.votes.push(actor.userId);
      return { state, ok: true, effects };
    }

    case 'RECON_VOTE': {
      if (state.phase !== 'reconstruction' || !state.reconstruction || state.reconstruction.locked) {
        return { state: inputState, ok: false, error: 'INVALID_PHASE', effects };
      }
      const list = state.reconstruction.proposals[action.slot];
      const prop = list.find((p) => p.optionId === action.optionId);
      if (!prop) return { state: inputState, ok: false, error: 'PROPOSAL_NOT_FOUND', effects };
      for (const item of list) {
        item.votes = item.votes.filter((id) => id !== actor.userId);
      }
      prop.votes.push(actor.userId);
      return { state, ok: true, effects };
    }

    case 'RECON_CONFIRM': {
      if (state.phase !== 'reconstruction' || !state.reconstruction || state.reconstruction.locked) {
        return { state: inputState, ok: false, error: 'INVALID_PHASE', effects };
      }
      const list = state.reconstruction.confirmedBy.filter((id) => id !== actor.userId);
      if (action.confirmed) list.push(actor.userId);
      state.reconstruction.confirmedBy = list;
      // Majority confirmation locks the board and enters results
      if (list.length > state.players.length / 2) {
        moveToNextPhase(state, scenario, now, now);
      }
      return { state, ok: true, effects };
    }

    case 'RECON_ACCUSE': {
      if (state.phase !== 'reconstruction' || !state.reconstruction || state.reconstruction.locked) {
        return { state: inputState, ok: false, error: 'INVALID_PHASE', effects };
      }
      const maxN = state.players.filter((p) => p.role === 'corrupted').length;
      const cleaned = Array.from(
        new Set(
          action.targetIds.filter(
            (id) => id !== actor.userId && state.players.some((p) => p.userId === id)
          )
        )
      ).slice(0, maxN);
      state.reconstruction.accusationsByUser[actor.userId] = cleaned;
      return { state, ok: true, effects };
    }
  }
}

export function viewFor(state: MatchState, viewerUserId: string, serverNow: number): GameView {
  const viewer = state.players.find((p) => p.userId === viewerUserId);
  const scenario = state.scenarioSlug ? getScenarioBySlug(state.scenarioSlug) : null;
  const blackoutCategory =
    state.distortion?.kind === 'BLACKOUT' && state.phase !== 'reconstruction' && state.phase !== 'results'
      ? state.distortion.affectedCategory
      : undefined;

  const myRole = viewer?.role ?? null;
  const objective =
    scenario && myRole
      ? myRole === 'corrupted'
        ? scenario.objectives.corrupted
        : myRole === 'archivist'
          ? scenario.objectives.archivist
          : scenario.objectives.investigator
      : null;

  const fellowCorruptedIds =
    myRole === 'corrupted'
      ? state.players.filter((p) => p.role === 'corrupted' && p.userId !== viewerUserId).map((p) => p.userId)
      : [];

  const toFragmentView = (f: FragmentInstance) => {
    const obstructed = Boolean(blackoutCategory && f.type === blackoutCategory);
    const hidden = f.hiddenByDistortion && state.phase !== 'results';
    return {
      instanceId: f.instanceId,
      key: f.key,
      type: f.type,
      title: hidden ? 'Redacted Identity Record' : obstructed ? 'Signal Offline' : f.title,
      timestamp: hidden || obstructed ? '--:--:--' : f.timestamp,
      content: hidden
        ? 'This identity fragment was erased by a Forgotten Face distortion.'
        : obstructed
          ? `${f.type.toUpperCase()} records are unavailable during Blackout until Reconstruction.`
          : f.content,
      detailTag: f.detailTag,
      source: f.sourceByUser[viewerUserId] ?? (f.shared ? 'shared' : 'dealt'),
      ownerIds: [...f.ownerIds],
      shared: f.shared,
      hiddenByDistortion: hidden,
      obstructedReason: obstructed ? 'BLACKOUT' : hidden ? 'FORGOTTEN_FACE' : undefined,
      verificationVerdict: viewer?.verifiedInstances[f.instanceId],
      media: hidden || obstructed ? undefined : f.media,
    };
  };

  const myFragments = state.fragments.filter((f) => f.ownerIds.includes(viewerUserId)).map(toFragmentView);
  const sharedFragments = state.fragments.filter((f) => f.shared).map(toFragmentView);

  // Other players' tradeable fragment titles only (never content or authenticity)
  const otherPlayerFragments = state.players
    .filter((p) => p.userId !== viewerUserId)
    .map((p) => ({
      userId: p.userId,
      fragments: state.fragments
        .filter((f) => f.ownerIds.includes(p.userId))
        .map((f) => ({
          instanceId: f.instanceId,
          title: f.hiddenByDistortion ? 'Redacted Fragment' : f.title,
          type: f.type,
          obscured: f.hiddenByDistortion || Boolean(blackoutCategory && f.type === blackoutCategory),
        })),
    }));

  // Filter chat strictly by permission
  const visibleChat = state.chat.filter((m) => {
    if (m.channel === 'public' || m.channel === 'system') return true;
    if (m.channel === 'corrupted') return myRole === 'corrupted' || state.phase === 'results';
    if (m.channel === 'private') {
      return m.senderId === viewerUserId || m.recipientId === viewerUserId;
    }
    return false;
  });

  // Filter trades strictly to participants
  const tradeOffers: TradeOfferView[] = state.tradeOffers
    .filter((t) => t.fromUserId === viewerUserId || t.toUserId === viewerUserId)
    .map((t) => ({
      id: t.id,
      fromUserId: t.fromUserId,
      toUserId: t.toUserId,
      offeredInstanceId: t.offeredInstanceId,
      offeredTitle: state.fragments.find((f) => f.instanceId === t.offeredInstanceId)?.title ?? 'Fragment',
      requestedInstanceId: t.requestedInstanceId,
      requestedTitle: state.fragments.find((f) => f.instanceId === t.requestedInstanceId)?.title ?? 'Fragment',
      status: t.status,
      createdAt: t.createdAt,
    }));

  const reconstructionView = state.reconstruction
    ? {
        slots: Object.fromEntries(
          RECONSTRUCTION_SLOTS.map((slot) => {
            const list = state.reconstruction!.proposals[slot];
            const { leadingOptionId, tied } = leadingProposal(list);
            return [
              slot,
              {
                proposals: list.map((item) => ({
                  optionId: item.optionId,
                  proposedBy: item.proposedBy,
                  votes: [...item.votes],
                })),
                leadingOptionId,
                tied,
              },
            ];
          })
        ) as GameView['reconstruction'] extends infer R ? (R extends { slots: infer S } ? S : never) : never,
        confirmedBy: [...state.reconstruction.confirmedBy],
        locked: state.reconstruction.locked,
        myAccusation: [...(state.reconstruction.accusationsByUser[viewerUserId] ?? [])],
        accusationSubmittedCount: Object.values(state.reconstruction.accusationsByUser).filter(
          (arr) => arr.length > 0
        ).length,
        requiredAccusations: state.players.filter((p) => p.role === 'corrupted').length,
      }
    : null;

  return {
    roomCode: state.roomCode,
    phase: state.phase,
    round: state.round,
    totalRounds: state.settings.rounds,
    settings: { ...state.settings },
    hostId: state.hostId,
    serverNow,
    phaseEndsAt: state.phaseEndsAt,
    abortDeadlineAt: state.abortDeadlineAt,
    scenario: scenario
      ? {
          slug: scenario.slug,
          title: scenario.title,
          subtitle: scenario.subtitle,
          briefing: scenario.briefing,
          difficulty: scenario.difficulty,
          options: scenario.options,
          characters: scenario.characters ?? [],
        }
      : null,
    players: state.players.map((p) => ({
      userId: p.userId,
      displayName: p.displayName,
      avatarColor: p.avatarColor,
      seatIndex: p.seatIndex,
      ready: p.ready,
      connected: p.connected,
      isHost: p.userId === state.hostId,
    })),
    me: {
      userId: viewerUserId,
      role: myRole,
      objective,
      fellowCorruptedIds,
      verificationsLeft: viewer?.verificationsLeft ?? 0,
    },
    myFragments,
    sharedFragments,
    otherPlayerFragments,
    tradeOffers,
    chat: visibleChat,
    distortion: state.distortion
      ? {
          kind: state.distortion.kind,
          title: state.distortion.title,
          description: state.distortion.description,
          triggeredAt: state.distortion.triggeredAt,
          affectedCategory: state.distortion.affectedCategory,
          privateDetail: state.distortion.privateDetailsByUser[viewerUserId],
        }
      : null,
    reconstruction: reconstructionView,
    results: state.phase === 'results' ? state.results : null,
    activityLog: [...state.activityLog].slice(-25),
  };
}
