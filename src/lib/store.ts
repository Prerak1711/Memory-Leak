import { create } from 'zustand';
import { io, type Socket } from 'socket.io-client';
import type {
  AckResponse,
  GameView,
  PublicRoomListing,
  ReconstructionSlot,
  RoomSettings,
  UserProfile,
} from '@/shared/types';
import { audioManager, loadAudioSettings, type AudioSettings } from './audio';

export type QualityLevel = 'low' | 'medium' | 'high';
export type ModalKind = 'none' | 'auth' | 'join' | 'create' | 'how-to-play' | 'profile' | 'settings';

const TOKEN_KEY = 'ml_session_token';
const PREFS_KEY = 'ml_visual_prefs';

function loadVisualPrefs(): { quality: QualityLevel; reducedMotion: boolean } {
  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { quality: 'high', reducedMotion: prefersReduced };
    const parsed = JSON.parse(raw) as Partial<{ quality: QualityLevel; reducedMotion: boolean }>;
    return {
      quality:
        parsed.quality === 'low' || parsed.quality === 'medium' || parsed.quality === 'high'
          ? parsed.quality
          : 'high',
      reducedMotion: typeof parsed.reducedMotion === 'boolean' ? parsed.reducedMotion : prefersReduced,
    };
  } catch {
    return { quality: 'high', reducedMotion: prefersReduced };
  }
}

function nextReqId(): string {
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

interface ToastItem {
  id: string;
  text: string;
  tone: 'info' | 'success' | 'error';
}

export interface ScenarioSummary {
  slug: string;
  title: string;
  subtitle: string;
  difficulty: string;
  briefing: string;
  fragmentCount: number;
}

interface AppStore {
  token: string | null;
  user: UserProfile | null;
  authLoading: boolean;
  socket: Socket | null;
  connected: boolean;
  serverClockOffsetMs: number;
  gameView: GameView | null;
  scenarios: ScenarioSummary[];
  publicRooms: PublicRoomListing[];
  activeModal: ModalKind;
  selectedFragmentId: string | null;
  audioSettings: AudioSettings;
  quality: QualityLevel;
  reducedMotion: boolean;
  hudCollapsed: boolean;
  toasts: ToastItem[];
  voiceStatus: string | null;

  pushToast: (text: string, tone?: ToastItem['tone']) => void;
  dismissToast: (id: string) => void;
  setActiveModal: (modal: ModalKind) => void;
  setSelectedFragmentId: (id: string | null) => void;
  setHudCollapsed: (collapsed: boolean) => void;
  setQuality: (quality: QualityLevel) => void;
  setReducedMotion: (reduced: boolean) => void;
  updateAudio: (next: Partial<AudioSettings>) => void;

  bootstrap: () => Promise<void>;
  fetchPublicRooms: () => Promise<void>;
  register: (email: string, displayName: string, password: string) => Promise<string | null>;
  login: (email: string, password: string) => Promise<string | null>;
  logout: () => Promise<void>;
  updateProfile: (displayName: string, avatarColor: string) => Promise<string | null>;
  connectSocket: (token: string) => void;
  disconnectSocket: () => void;

  emitAck: <T = unknown>(event: string, payload?: Record<string, unknown>) => Promise<AckResponse<T>>;
  createRoom: (settings: Partial<RoomSettings>) => Promise<boolean>;
  joinRoom: (code: string) => Promise<boolean>;
  leaveRoom: () => Promise<void>;
  setReady: (ready: boolean) => Promise<void>;
  updateRoomSettings: (settings: Partial<RoomSettings>) => Promise<void>;
  kickPlayer: (targetUserId: string) => Promise<void>;
  startMatch: () => Promise<void>;
  advancePhase: () => Promise<void>;
  nextRound: () => Promise<void>;
  returnToLobby: () => Promise<void>;
  shareFragment: (instanceId: string) => Promise<void>;
  offerTrade: (toUserId: string, offeredInstanceId: string, requestedInstanceId: string) => Promise<boolean>;
  replyTrade: (tradeId: string, accept: boolean) => Promise<void>;
  verifyFragment: (instanceId: string) => Promise<void>;
  sendChat: (text: string) => Promise<void>;
  sendPrivateChat: (channel: 'private' | 'corrupted', text: string, recipientId?: string) => Promise<void>;
  proposeSlot: (slot: ReconstructionSlot, optionId: string) => Promise<void>;
  voteSlot: (slot: ReconstructionSlot, optionId: string) => Promise<void>;
  confirmBoard: (confirmed: boolean) => Promise<void>;
  accusePlayers: (targetIds: string[]) => Promise<void>;
  requestVoiceToken: () => Promise<void>;
}

const initialVisual = loadVisualPrefs();

export const useAppStore = create<AppStore>((set, get) => ({
  token: typeof window !== 'undefined' ? sessionStorage.getItem(TOKEN_KEY) : null,
  user: null,
  authLoading: true,
  socket: null,
  connected: false,
  serverClockOffsetMs: 0,
  gameView: null,
  scenarios: [],
  publicRooms: [],
  activeModal: 'none',
  selectedFragmentId: null,
  audioSettings: loadAudioSettings(),
  quality: initialVisual.quality,
  reducedMotion: initialVisual.reducedMotion,
  hudCollapsed: false,
  toasts: [],
  voiceStatus: null,

  pushToast: (text, tone = 'info') => {
    const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, tone }] }));
    setTimeout(() => get().dismissToast(id), 4200);
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  setActiveModal: (modal) => {
    audioManager.playClick();
    set({ activeModal: modal });
  },
  setSelectedFragmentId: (id) => {
    if (id) audioManager.playInspect();
    set({ selectedFragmentId: id });
  },
  setHudCollapsed: (collapsed) => set({ hudCollapsed: collapsed }),
  setQuality: (quality) => {
    set({ quality });
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({ quality, reducedMotion: get().reducedMotion }));
    } catch {
      // ignore
    }
  },
  setReducedMotion: (reducedMotion) => {
    set({ reducedMotion });
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({ quality: get().quality, reducedMotion }));
    } catch {
      // ignore
    }
  },
  updateAudio: (next) => {
    const updated = audioManager.updateSettings(next);
    set({ audioSettings: updated });
  },

  bootstrap: async () => {
    try {
      const scenRes = await fetch('/api/scenarios');
      if (scenRes.ok) {
        const scenarios = (await scenRes.json()) as ScenarioSummary[];
        set({ scenarios });
      }
    } catch {
      // ignore
    }

    const token = get().token;
    const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
    try {
      const meRes = await fetch('/api/auth/me', { headers, credentials: 'include' });
      if (meRes.ok) {
        const data = (await meRes.json()) as { user: UserProfile | null };
        if (data.user) {
          set({ user: data.user, authLoading: false });
          if (token) get().connectSocket(token);
          else get().connectSocket('');
          return;
        }
      }
    } catch {
      // ignore
    }
    sessionStorage.removeItem(TOKEN_KEY);
    set({ token: null, user: null, authLoading: false });
  },

  fetchPublicRooms: async () => {
    try {
      const res = await fetch('/api/rooms');
      if (res.ok) {
        const publicRooms = (await res.json()) as PublicRoomListing[];
        set({ publicRooms });
      }
    } catch {
      // ignore
    }
  },

  register: async (email, displayName, password) => {
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email, displayName, password }),
      });
      const data = (await res.json()) as { token?: string; user?: UserProfile; error?: string };
      if (!res.ok || !data.user || !data.token) return data.error ?? 'Registration failed.';
      sessionStorage.setItem(TOKEN_KEY, data.token);
      set({ token: data.token, user: data.user, activeModal: 'none' });
      get().connectSocket(data.token);
      audioManager.startAmbience();
      audioManager.playJoin();
      get().pushToast(`Signed in as ${data.user.displayName}.`, 'success');
      return null;
    } catch {
      return 'Unable to reach server.';
    }
  },

  login: async (email, password) => {
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email, password }),
      });
      const data = (await res.json()) as { token?: string; user?: UserProfile; error?: string };
      if (!res.ok || !data.user || !data.token) return data.error ?? 'Sign-in failed.';
      sessionStorage.setItem(TOKEN_KEY, data.token);
      set({ token: data.token, user: data.user, activeModal: 'none' });
      get().connectSocket(data.token);
      audioManager.startAmbience();
      audioManager.playJoin();
      get().pushToast(`Welcome back, ${data.user.displayName}.`, 'success');
      return null;
    } catch {
      return 'Unable to reach server.';
    }
  },

  logout: async () => {
    const token = get().token;
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: 'include',
    }).catch(() => {});
    get().disconnectSocket();
    sessionStorage.removeItem(TOKEN_KEY);
    set({ token: null, user: null, gameView: null, activeModal: 'none', selectedFragmentId: null });
    get().pushToast('Signed out.', 'info');
  },

  updateProfile: async (displayName, avatarColor) => {
    const token = get().token;
    try {
      const res = await fetch('/api/auth/profile', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        credentials: 'include',
        body: JSON.stringify({ displayName, avatarColor }),
      });
      const data = (await res.json()) as { user?: UserProfile; error?: string };
      if (!res.ok || !data.user) return data.error ?? 'Update failed.';
      set({ user: data.user });
      get().pushToast('Profile updated.', 'success');
      return null;
    } catch {
      return 'Unable to reach server.';
    }
  },

  connectSocket: (token) => {
    const existing = get().socket;
    if (existing) {
      existing.disconnect();
    }
    const socket = io({
      auth: token ? { token } : undefined,
      withCredentials: true,
      transports: ['websocket', 'polling'],
    });

    socket.on('connect', () => {
      set({ connected: true });
      socket.emit('game:resync', { requestId: nextReqId() }, (res: AckResponse<GameView | null>) => {
        if (res?.ok && res.data) {
          set({
            gameView: res.data,
            serverClockOffsetMs: res.data.serverNow - Date.now(),
          });
        }
      });
    });

    socket.on('disconnect', () => {
      set({ connected: false });
    });

    socket.on('game:view', (view: GameView) => {
      const prev = get().gameView;
      if (prev && prev.phase !== view.phase) {
        if (view.phase === 'distortion') audioManager.playDistortion();
        if (view.phase === 'results') {
          const myRole = view.me.role;
          const won =
            view.results &&
            ((view.results.winner === 'corrupted' && myRole === 'corrupted') ||
              (view.results.winner === 'investigators' && myRole !== 'corrupted'));
          if (won) audioManager.playVictory();
          else audioManager.playDefeat();
        }
      }
      if (prev && prev.players.length < view.players.length) {
        audioManager.playJoin();
      }
      set({
        gameView: view,
        serverClockOffsetMs: view.serverNow - Date.now(),
      });
    });

    socket.on('room:kicked', () => {
      set({ gameView: null, selectedFragmentId: null });
      get().pushToast('You were removed from the room by the host.', 'error');
    });

    set({ socket });
  },

  disconnectSocket: () => {
    const sock = get().socket;
    if (sock) sock.disconnect();
    set({ socket: null, connected: false });
  },

  emitAck: async <T = unknown>(event: string, payload: Record<string, unknown> = {}) => {
    const socket = get().socket;
    if (!socket || !socket.connected) {
      return { ok: false, error: 'DISCONNECTED' };
    }
    return new Promise<AckResponse<T>>((resolve) => {
      socket.emit(event, { requestId: nextReqId(), ...payload }, (res: AckResponse<T>) => {
        resolve(res ?? { ok: false, error: 'NO_ACK' });
      });
    });
  },

  createRoom: async (settings) => {
    const res = await get().emitAck<{ code: string }>('room:create', { settings });
    if (!res.ok) {
      get().pushToast(res.error ?? 'Could not create room.', 'error');
      return false;
    }
    set({ activeModal: 'none', selectedFragmentId: null });
    get().pushToast(`Room ${res.data?.code ?? ''} created.`, 'success');
    return true;
  },

  joinRoom: async (code) => {
    const res = await get().emitAck<{ code: string }>('room:join', { code: code.trim().toUpperCase() });
    if (!res.ok) {
      get().pushToast(formatError(res.error), 'error');
      return false;
    }
    set({ activeModal: 'none', selectedFragmentId: null });
    get().pushToast(`Joined room ${res.data?.code ?? code.toUpperCase()}.`, 'success');
    return true;
  },

  leaveRoom: async () => {
    await get().emitAck('room:leave');
    set({ gameView: null, selectedFragmentId: null });
  },

  setReady: async (ready) => {
    audioManager.playClick();
    const res = await get().emitAck('room:ready', { ready });
    if (!res.ok) get().pushToast(formatError(res.error), 'error');
  },

  updateRoomSettings: async (settings) => {
    const res = await get().emitAck('room:settings', { settings });
    if (!res.ok) get().pushToast(formatError(res.error), 'error');
  },

  kickPlayer: async (targetUserId) => {
    const res = await get().emitAck('room:kick', { targetUserId });
    if (!res.ok) get().pushToast(formatError(res.error), 'error');
  },

  startMatch: async () => {
    const res = await get().emitAck('room:start');
    if (!res.ok) get().pushToast(formatError(res.error), 'error');
  },

  advancePhase: async () => {
    const res = await get().emitAck('game:advance');
    if (!res.ok) get().pushToast(formatError(res.error), 'error');
  },

  nextRound: async () => {
    const res = await get().emitAck('game:next_round');
    if (!res.ok) get().pushToast(formatError(res.error), 'error');
  },

  returnToLobby: async () => {
    const res = await get().emitAck('game:return_lobby');
    if (!res.ok) get().pushToast(formatError(res.error), 'error');
    set({ selectedFragmentId: null });
  },

  shareFragment: async (instanceId) => {
    const res = await get().emitAck('memory:share', { instanceId });
    if (!res.ok) get().pushToast(formatError(res.error), 'error');
    else get().pushToast('Fragment shared to archive board.', 'success');
  },

  offerTrade: async (toUserId, offeredInstanceId, requestedInstanceId) => {
    const res = await get().emitAck('memory:trade_offer', {
      toUserId,
      offeredInstanceId,
      requestedInstanceId,
    });
    if (!res.ok) {
      get().pushToast(formatError(res.error), 'error');
      return false;
    }
    get().pushToast('Trade offer sent.', 'success');
    return true;
  },

  replyTrade: async (tradeId, accept) => {
    const res = await get().emitAck('memory:trade_reply', { tradeId, accept });
    if (!res.ok) get().pushToast(formatError(res.error), 'error');
    else get().pushToast(accept ? 'Trade completed.' : 'Trade declined.', 'info');
  },

  verifyFragment: async (instanceId) => {
    const res = await get().emitAck<{ verdict?: string }>('archive:verify', { instanceId });
    if (!res.ok) get().pushToast(formatError(res.error), 'error');
    else {
      audioManager.playVerify();
      get().pushToast(`Archive verdict: ${res.data?.verdict ?? 'recorded'}.`, 'success');
    }
  },

  sendChat: async (text) => {
    const res = await get().emitAck('chat:send', { text });
    if (!res.ok) get().pushToast(formatError(res.error), 'error');
  },

  sendPrivateChat: async (channel, text, recipientId) => {
    const res = await get().emitAck('chat:private', { channel, text, recipientId });
    if (!res.ok) get().pushToast(formatError(res.error), 'error');
  },

  proposeSlot: async (slot, optionId) => {
    audioManager.playClick();
    const res = await get().emitAck('reconstruction:propose', { slot, optionId });
    if (!res.ok) get().pushToast(formatError(res.error), 'error');
  },

  voteSlot: async (slot, optionId) => {
    audioManager.playClick();
    const res = await get().emitAck('reconstruction:vote', { slot, optionId });
    if (!res.ok) get().pushToast(formatError(res.error), 'error');
  },

  confirmBoard: async (confirmed) => {
    audioManager.playClick();
    const res = await get().emitAck('reconstruction:confirm', { confirmed });
    if (!res.ok) get().pushToast(formatError(res.error), 'error');
  },

  accusePlayers: async (targetIds) => {
    audioManager.playClick();
    const res = await get().emitAck('reconstruction:accuse', { targetIds });
    if (!res.ok) get().pushToast(formatError(res.error), 'error');
    else get().pushToast('Secret accusation updated.', 'success');
  },

  requestVoiceToken: async () => {
    const res = await get().emitAck('voice:token_request');
    if (!res.ok) {
      set({
        voiceStatus:
          res.error === 'VOICE_NOT_CONFIGURED'
            ? 'Voice requires LIVEKIT_URL, LIVEKIT_API_KEY, and LIVEKIT_API_SECRET on the server.'
            : formatError(res.error),
      });
    } else {
      set({ voiceStatus: 'Connected to voice room.' });
    }
  },
}));

function formatError(code?: string): string {
  switch (code) {
    case 'ROOM_NOT_FOUND':
      return 'No room found with that code.';
    case 'ROOM_FULL':
      return 'That room is already full.';
    case 'MATCH_IN_PROGRESS':
      return 'Match already started in that room.';
    case 'NEED_4_TO_10_PLAYERS':
      return 'Between 4 and 10 players are required to start.';
    case 'PLAYERS_NOT_READY':
      return 'Every player must be ready before starting.';
    case 'HOST_ONLY':
      return 'Only the host can perform that action.';
    case 'INVALID_PHASE':
      return 'That action is not available during this phase.';
    case 'PRIVATE_CHAT_CLOSED':
      return 'Private messages are only allowed during Discussion and Final Investigation.';
    case 'CATEGORY_BLACKOUT':
      return 'That evidence category is offline due to Blackout.';
    case 'FRAGMENT_HIDDEN':
      return 'That fragment was erased by Forgotten Face.';
    case 'NO_VERIFICATIONS_LEFT':
      return 'You have already used both Archive Verifications this round.';
    case 'RATE_LIMITED':
      return 'Slow down—too many requests.';
    case 'DISCONNECTED':
      return 'Disconnected from server. Reconnecting…';
    default:
      return code ? code.replace(/_/g, ' ').toLowerCase() : 'Action failed.';
  }
}
