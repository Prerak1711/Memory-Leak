import { z } from 'zod';

export type Role = 'investigator' | 'archivist' | 'corrupted';

export type GamePhase =
  | 'lobby'
  | 'roles'
  | 'exploration'
  | 'discussion'
  | 'distortion'
  | 'final_investigation'
  | 'reconstruction'
  | 'results';

export type EvidenceType = 'visual' | 'audio' | 'written' | 'corrupted';

export type MediaType = 'image' | 'cctv' | 'audio' | 'document' | 'sensor';

export type InvestigationLocationId =
  | 'core-atrium'
  | 'vault-b'
  | 'security-bay'
  | 'ops-bridge';

export interface EvidenceAnnotation {
  id: string;
  x: number; // percent 0-100
  y: number; // percent 0-100
  w?: number;
  h?: number;
  label: string;
  note: string;
  suspicious?: boolean;
}

export interface TranscriptLine {
  timeSec: number;
  speaker: string;
  text: string;
}

export interface TelemetryPoint {
  label: string;
  value: number;
  threshold?: number;
}

export interface EvidenceMedia {
  mediaType: MediaType;
  mediaKey?: string;
  mediaUrl?: string;
  thumbnailUrl?: string;
  cameraId?: string;
  durationSec?: number;
  fps?: number;
  locationId?: InvestigationLocationId;
  annotations?: EvidenceAnnotation[];
  transcript?: TranscriptLine[];
  reportLines?: string[];
  telemetryUnit?: string;
  telemetryPoints?: TelemetryPoint[];
  corruptedFrames?: number[];
  investigationMeta?: Record<string, string>;
}

export interface CharacterDossier {
  id: string;
  name: string;
  roleTitle: string;
  clearance: string;
  accentColor: string;
  locationId: InvestigationLocationId;
  alibi: string;
  bio: string;
  dialogue: Array<{ prompt: string; answer: string }>;
}

export type Authenticity = 'authentic' | 'altered';

export type VerificationVerdict = 'AUTHENTIC' | 'ALTERED' | 'INCONCLUSIVE';

export type DistortionKind =
  | 'FORGOTTEN_FACE'
  | 'FALSE_TIMELINE'
  | 'ECHO'
  | 'MEMORY_SWAP'
  | 'BLACKOUT';

export type MatchLength = 'short' | 'normal' | 'long';
export type DistributionMode = 'normal' | 'chaotic';
export type RoomVisibility = 'private' | 'public';

export type ReconstructionSlot =
  | 'incident'
  | 'location'
  | 'sequence'
  | 'identities'
  | 'corruptedEvidence';

export const RECONSTRUCTION_SLOTS: ReconstructionSlot[] = [
  'incident',
  'location',
  'sequence',
  'identities',
  'corruptedEvidence',
];

export const SLOT_POINTS: Record<ReconstructionSlot, number> = {
  incident: 30,
  location: 15,
  sequence: 20,
  identities: 15,
  corruptedEvidence: 20,
};

export const SLOT_LABELS: Record<ReconstructionSlot, string> = {
  incident: 'What happened?',
  location: 'Where did it happen?',
  sequence: 'Correct sequence',
  identities: 'Who was involved?',
  corruptedEvidence: 'Corrupted fragment',
};

export const PHASE_ORDER: GamePhase[] = [
  'lobby',
  'roles',
  'exploration',
  'discussion',
  'distortion',
  'final_investigation',
  'reconstruction',
  'results',
];

export const BASE_PHASE_SECONDS: Record<Exclude<GamePhase, 'lobby'>, number> = {
  roles: 45,
  exploration: 120,
  discussion: 180,
  distortion: 45,
  final_investigation: 120,
  reconstruction: 90,
  results: 30,
};

export const LENGTH_MULTIPLIER: Record<MatchLength, number> = {
  short: 0.7,
  normal: 1.0,
  long: 1.4,
};

export const RoomSettingsSchema = z.object({
  visibility: z.enum(['private', 'public']).default('private'),
  maxPlayers: z.number().int().min(4).max(10).default(6),
  rounds: z.union([z.literal(1), z.literal(3)]).default(1),
  matchLength: z.enum(['short', 'normal', 'long']).default('normal'),
  distribution: z.enum(['normal', 'chaotic']).default('normal'),
  scenarioSlug: z.string().min(1).default('memory-zero'),
});

export type RoomSettings = z.infer<typeof RoomSettingsSchema>;

export interface FragmentOption {
  id: string;
  label: string;
}

export interface ScenarioFragment {
  id: string;
  key: string;
  type: EvidenceType;
  title: string;
  timestamp: string;
  content: string;
  detailTag?: 'identity' | 'timeline' | 'location' | 'incident' | 'sequence';
  authenticity: Authenticity;
  supportsSlot?: ReconstructionSlot;
  contradictsKey?: string;
  echoVariantContent?: string;
  echoVariantTimestamp?: string;
  media?: EvidenceMedia;
}

export interface ScenarioTruth {
  incident: string;
  location: string;
  sequence: string;
  identities: string;
  corruptedEvidence: string;
  summary: string;
}

export interface ScenarioOptions {
  incident: FragmentOption[];
  location: FragmentOption[];
  sequence: FragmentOption[];
  identities: FragmentOption[];
  corruptedEvidence: FragmentOption[];
}

export interface ScenarioDefinition {
  id: string;
  slug: string;
  version: number;
  title: string;
  subtitle: string;
  difficulty: 'Standard' | 'Moderate' | 'Complex';
  briefing: string;
  truth: ScenarioTruth;
  options: ScenarioOptions;
  fragments: ScenarioFragment[];
  allowedDistortions: DistortionKind[];
  characters?: CharacterDossier[];
  objectives: {
    investigator: string;
    archivist: string;
    corrupted: string;
  };
}

export interface FragmentView {
  instanceId: string;
  key: string;
  type: EvidenceType;
  title: string;
  timestamp: string;
  content: string;
  detailTag?: 'identity' | 'timeline' | 'location' | 'incident' | 'sequence';
  source: 'dealt' | 'shared' | 'traded' | 'echo' | 'swapped';
  ownerIds: string[];
  shared: boolean;
  hiddenByDistortion: boolean;
  obstructedReason?: string;
  verificationVerdict?: VerificationVerdict;
  media?: EvidenceMedia;
}

export interface PlayerSummaryView {
  userId: string;
  displayName: string;
  avatarColor: string;
  seatIndex: number;
  ready: boolean;
  connected: boolean;
  isHost: boolean;
}

export interface TradeOfferView {
  id: string;
  fromUserId: string;
  toUserId: string;
  offeredInstanceId: string;
  offeredTitle: string;
  requestedInstanceId: string;
  requestedTitle: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: number;
}

export interface ChatMessageView {
  id: string;
  channel: 'public' | 'private' | 'corrupted' | 'system';
  senderId: string;
  senderName: string;
  recipientId?: string;
  text: string;
  createdAt: number;
}

export interface ReconstructionSlotView {
  proposals: Array<{
    optionId: string;
    proposedBy: string;
    votes: string[];
  }>;
  leadingOptionId: string | null;
  tied: boolean;
}

export interface ReconstructionView {
  slots: Record<ReconstructionSlot, ReconstructionSlotView>;
  confirmedBy: string[];
  locked: boolean;
  myAccusation: string[];
  accusationSubmittedCount: number;
  requiredAccusations: number;
}

export interface DistortionPublicView {
  kind: DistortionKind;
  title: string;
  description: string;
  triggeredAt: number;
  affectedCategory?: EvidenceType;
  privateDetail?: string;
}

export interface ResultsView {
  winner: 'investigators' | 'corrupted';
  teamScore: number;
  requiredScore: number;
  breakdown: Record<ReconstructionSlot, { submitted: string | null; truth: string; correct: boolean; points: number }>;
  truthSummary: string;
  corruptedIds: string[];
  accusedCounts: Record<string, number>;
  topAccusedIds: string[];
  accusationSucceeded: boolean;
  accusationTie: boolean;
  playerReveals: Array<{
    userId: string;
    displayName: string;
    role: Role;
    accusation: string[];
    bonus: number;
    bonusReasons: string[];
  }>;
  fragmentReveals: Array<{
    instanceId: string;
    key: string;
    title: string;
    authenticity: Authenticity;
    wasEcho: boolean;
    wasShifted: boolean;
    originalTimestamp?: string;
  }>;
  distortion: {
    kind: DistortionKind;
    title: string;
    description: string;
  } | null;
  round: number;
  totalRounds: number;
}

export interface GameView {
  roomCode: string;
  phase: GamePhase;
  round: number;
  totalRounds: number;
  settings: RoomSettings;
  hostId: string;
  serverNow: number;
  phaseEndsAt: number | null;
  abortDeadlineAt: number | null;
  scenario: {
    slug: string;
    title: string;
    subtitle: string;
    briefing: string;
    difficulty: string;
    options: ScenarioOptions;
    characters?: CharacterDossier[];
  } | null;
  players: PlayerSummaryView[];
  me: {
    userId: string;
    role: Role | null;
    objective: string | null;
    fellowCorruptedIds: string[];
    verificationsLeft: number;
  };
  myFragments: FragmentView[];
  sharedFragments: FragmentView[];
  otherPlayerFragments: Array<{
    userId: string;
    fragments: Array<{ instanceId: string; title: string; type: EvidenceType; obscured: boolean }>;
  }>;
  tradeOffers: TradeOfferView[];
  chat: ChatMessageView[];
  distortion: DistortionPublicView | null;
  reconstruction: ReconstructionView | null;
  results: ResultsView | null;
  activityLog: Array<{ id: string; text: string; createdAt: number }>;
}

export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  avatarColor: string;
  verifiedAt: number | null;
  isGuest?: boolean;
  stats: {
    played: number;
    wins: number;
    winsByRole: Record<Role, number>;
  };
}

export interface PublicRoomListing {
  code: string;
  hostName: string;
  playerCount: number;
  maxPlayers: number;
  scenarioTitle: string;
  phase: GamePhase;
}

export const SocketAckBase = z.object({
  requestId: z.string().min(1).max(80),
});

export const RoomCreatePayload = SocketAckBase.extend({
  settings: RoomSettingsSchema.partial().optional(),
});

export const RoomJoinPayload = SocketAckBase.extend({
  code: z.string().trim().min(4).max(12),
});

export const RoomReadyPayload = SocketAckBase.extend({
  ready: z.boolean(),
});

export const RoomSettingsPayload = SocketAckBase.extend({
  settings: RoomSettingsSchema.partial(),
});

export const RoomKickPayload = SocketAckBase.extend({
  targetUserId: z.string().min(1),
});

export const MemoryInspectPayload = SocketAckBase.extend({
  instanceId: z.string().min(1),
});

export const MemorySharePayload = SocketAckBase.extend({
  instanceId: z.string().min(1),
});

export const TradeOfferPayload = SocketAckBase.extend({
  toUserId: z.string().min(1),
  offeredInstanceId: z.string().min(1),
  requestedInstanceId: z.string().min(1),
});

export const TradeReplyPayload = SocketAckBase.extend({
  tradeId: z.string().min(1),
  accept: z.boolean(),
});

export const ArchiveVerifyPayload = SocketAckBase.extend({
  instanceId: z.string().min(1),
});

export const ChatSendPayload = SocketAckBase.extend({
  text: z.string().trim().min(1).max(400),
});

export const ChatPrivatePayload = SocketAckBase.extend({
  channel: z.enum(['private', 'corrupted']),
  recipientId: z.string().optional(),
  text: z.string().trim().min(1).max(400),
});

export const ReconstructionProposePayload = SocketAckBase.extend({
  slot: z.enum(['incident', 'location', 'sequence', 'identities', 'corruptedEvidence']),
  optionId: z.string().min(1),
});

export const ReconstructionVotePayload = SocketAckBase.extend({
  slot: z.enum(['incident', 'location', 'sequence', 'identities', 'corruptedEvidence']),
  optionId: z.string().min(1),
});

export const ReconstructionConfirmPayload = SocketAckBase.extend({
  confirmed: z.boolean(),
});

export const ReconstructionAccusePayload = SocketAckBase.extend({
  targetIds: z.array(z.string().min(1)).max(3),
});

export interface AckResponse<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
}
