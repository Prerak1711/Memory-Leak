import {
  ConnectionQuality,
  ConnectionState,
  DisconnectReason,
  Room,
  RoomEvent,
  Track,
  type LocalParticipant,
  type Participant,
  type RemoteParticipant,
  type RemoteTrack,
  type RemoteTrackPublication,
} from 'livekit-client';

export type VoiceConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'error';

export type VoiceMicState = 'off' | 'prompting' | 'enabled' | 'muted' | 'denied' | 'unavailable' | 'error';

export type VoiceQualityLabel = 'excellent' | 'good' | 'poor' | 'lost' | 'unknown';

export interface VoiceParticipantState {
  identity: string;
  displayName: string;
  connected: boolean;
  muted: boolean;
  speaking: boolean;
  audioLevel: number;
  connectionQuality: VoiceQualityLabel;
  isLocal: boolean;
}

export interface VoiceSnapshot {
  connectionState: VoiceConnectionStatus;
  roomName: string | null;
  roomCode: string | null;
  micState: VoiceMicState;
  error: string | null;
  audioBlocked: boolean;
  canPublishMic: boolean;
  participants: Record<string, VoiceParticipantState>;
}

export interface VoiceJoinPayload {
  url: string;
  token: string;
  roomName: string;
  roomCode: string;
  identity?: string;
}

type VoiceListener = (snapshot: VoiceSnapshot) => void;

const INITIAL_SNAPSHOT: VoiceSnapshot = {
  connectionState: 'disconnected',
  roomName: null,
  roomCode: null,
  micState: 'off',
  error: null,
  audioBlocked: false,
  canPublishMic: true,
  participants: {},
};

function mapConnectionQuality(q: ConnectionQuality): VoiceQualityLabel {
  switch (q) {
    case ConnectionQuality.Excellent:
      return 'excellent';
    case ConnectionQuality.Good:
      return 'good';
    case ConnectionQuality.Poor:
      return 'poor';
    case ConnectionQuality.Lost:
      return 'lost';
    default:
      return 'unknown';
  }
}

function mapMediaError(err: unknown): { micState: VoiceMicState; message: string; canPublishMic: boolean } {
  const e = err as { name?: string; message?: string } | undefined;
  const name = e?.name ?? '';
  const msg = (e?.message ?? '').toLowerCase();

  if (
    name === 'NotAllowedError' ||
    name === 'PermissionDeniedError' ||
    msg.includes('permission') ||
    msg.includes('denied')
  ) {
    return {
      micState: 'denied',
      message: 'Microphone access denied. Enable mic permission in your browser settings to speak. You can still listen.',
      canPublishMic: false,
    };
  }
  if (
    name === 'NotFoundError' ||
    name === 'DevicesNotFoundError' ||
    msg.includes('not found') ||
    msg.includes('no audio')
  ) {
    return {
      micState: 'unavailable',
      message: 'No microphone detected. Connected in listen-only mode.',
      canPublishMic: false,
    };
  }
  if (name === 'NotReadableError' || name === 'TrackStartError' || msg.includes('in use')) {
    return {
      micState: 'error',
      message: 'Microphone is busy in another application. Close it and click Unmute to retry.',
      canPublishMic: true,
    };
  }
  return {
    micState: 'error',
    message: 'Could not activate microphone. Connected in listen-only mode.',
    canPublishMic: true,
  };
}

class ArchiveVoiceManager {
  private room: Room | null = null;
  private snapshot: VoiceSnapshot = { ...INITIAL_SNAPSHOT, participants: {} };
  private listeners = new Set<VoiceListener>();
  private audioElements = new Map<string, HTMLMediaElement>();
  private participantAudioKeys = new Map<string, Set<string>>();
  private audioRoot: HTMLDivElement | null = null;
  private outputVolume = 0.52;
  private sessionGen = 0;
  private intentionalLeave = false;
  private beforeUnloadBound = false;

  constructor() {
    if (typeof window !== 'undefined' && !this.beforeUnloadBound) {
      this.beforeUnloadBound = true;
      window.addEventListener('beforeunload', () => {
        if (this.room) {
          this.intentionalLeave = true;
          this.detachAllAudio();
          void this.room.disconnect(true);
          this.room = null;
        }
      });
    }
  }

  subscribe(listener: VoiceListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  getSnapshot(): VoiceSnapshot {
    return {
      ...this.snapshot,
      participants: { ...this.snapshot.participants },
    };
  }

  private emit(patch?: Partial<VoiceSnapshot>): void {
    if (patch) {
      this.snapshot = { ...this.snapshot, ...patch };
    }
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  private ensureAudioRoot(): HTMLDivElement | null {
    if (typeof document === 'undefined') return null;
    if (this.audioRoot && document.body.contains(this.audioRoot)) {
      return this.audioRoot;
    }
    const existing = document.getElementById('ml-voice-audio-root') as HTMLDivElement | null;
    if (existing) {
      this.audioRoot = existing;
      return existing;
    }
    const el = document.createElement('div');
    el.id = 'ml-voice-audio-root';
    el.setAttribute('aria-hidden', 'true');
    el.style.display = 'none';
    document.body.appendChild(el);
    this.audioRoot = el;
    return el;
  }

  setOutputVolume(volume01: number): void {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(volume01) ? volume01 : 0.5));
    this.outputVolume = clamped;
    for (const el of this.audioElements.values()) {
      el.volume = clamped;
      el.muted = clamped <= 0.001;
    }
  }

  private trackKey(participant: Participant, track: RemoteTrack, pub?: RemoteTrackPublication): string {
    return pub?.trackSid ?? track.sid ?? `${participant.identity}-${track.source}`;
  }

  private attachRemoteAudio(track: RemoteTrack, pub: RemoteTrackPublication, participant: RemoteParticipant): void {
    if (track.kind !== Track.Kind.Audio) return;
    const root = this.ensureAudioRoot();
    if (!root) return;
    const key = this.trackKey(participant, track, pub);
    const prev = this.audioElements.get(key);
    if (prev) {
      try {
        track.detach(prev);
      } catch {
        // ignore
      }
      prev.remove();
      this.audioElements.delete(key);
    }

    const mediaEl = track.attach();
    mediaEl.autoplay = true;
    mediaEl.volume = this.outputVolume;
    mediaEl.muted = this.outputVolume <= 0.001;
    mediaEl.dataset.participant = participant.identity;
    root.appendChild(mediaEl);
    this.audioElements.set(key, mediaEl);

    let keys = this.participantAudioKeys.get(participant.identity);
    if (!keys) {
      keys = new Set();
      this.participantAudioKeys.set(participant.identity, keys);
    }
    keys.add(key);

    const playPromise = mediaEl.play?.();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        if (this.room && !this.room.canPlaybackAudio) {
          this.emit({ audioBlocked: true });
        }
      });
    }
  }

  private detachRemoteAudio(track: RemoteTrack, pub: RemoteTrackPublication, participant: RemoteParticipant): void {
    const key = this.trackKey(participant, track, pub);
    const el = this.audioElements.get(key);
    if (el) {
      try {
        track.detach(el);
      } catch {
        // ignore
      }
      el.remove();
      this.audioElements.delete(key);
    }
    const keys = this.participantAudioKeys.get(participant.identity);
    if (keys) {
      keys.delete(key);
      if (keys.size === 0) this.participantAudioKeys.delete(participant.identity);
    }
  }

  private detachParticipantAudio(identity: string): void {
    const keys = this.participantAudioKeys.get(identity);
    if (!keys) return;
    for (const key of keys) {
      const el = this.audioElements.get(key);
      if (el) {
        el.srcObject = null;
        el.remove();
        this.audioElements.delete(key);
      }
    }
    this.participantAudioKeys.delete(identity);
  }

  private detachAllAudio(): void {
    for (const el of this.audioElements.values()) {
      el.srcObject = null;
      el.remove();
    }
    this.audioElements.clear();
    this.participantAudioKeys.clear();
  }

  private buildParticipantState(participant: Participant, isLocal: boolean): VoiceParticipantState {
    const audioPub = participant.getTrackPublication(Track.Source.Microphone);
    const muted = audioPub ? audioPub.isMuted : !participant.isMicrophoneEnabled;
    return {
      identity: participant.identity,
      displayName: participant.name || participant.identity,
      connected: true,
      muted,
      speaking: participant.isSpeaking,
      audioLevel: Math.max(0, Math.min(1, participant.audioLevel || 0)),
      connectionQuality: mapConnectionQuality(participant.connectionQuality),
      isLocal,
    };
  }

  private syncParticipants(): void {
    const room = this.room;
    if (!room) {
      this.emit({ participants: {} });
      return;
    }
    const map: Record<string, VoiceParticipantState> = {};
    const local: LocalParticipant = room.localParticipant;
    if (local.identity) {
      map[local.identity] = this.buildParticipantState(local, true);
    }
    for (const remote of room.remoteParticipants.values()) {
      map[remote.identity] = this.buildParticipantState(remote, false);
    }
    this.emit({ participants: map });
  }

  private bindRoomEvents(room: Room, gen: number): void {
    const isStale = () => gen !== this.sessionGen || this.room !== room;

    room.on(RoomEvent.ConnectionStateChanged, (state: ConnectionState) => {
      if (isStale()) return;
      if (state === ConnectionState.Connected) {
        this.emit({
          connectionState: 'connected',
          audioBlocked: !room.canPlaybackAudio,
        });
        this.syncParticipants();
      } else if (state === ConnectionState.Reconnecting) {
        this.emit({ connectionState: 'reconnecting' });
      } else if (state === ConnectionState.Connecting) {
        this.emit({ connectionState: 'connecting' });
      }
    });

    room.on(RoomEvent.Reconnecting, () => {
      if (isStale()) return;
      this.emit({ connectionState: 'reconnecting', error: null });
    });

    room.on(RoomEvent.Reconnected, () => {
      if (isStale()) return;
      this.emit({
        connectionState: 'connected',
        error: null,
        audioBlocked: !room.canPlaybackAudio,
      });
      this.syncParticipants();
    });

    room.on(RoomEvent.Disconnected, (reason?: DisconnectReason) => {
      if (isStale()) return;
      this.detachAllAudio();
      room.removeAllListeners();
      this.room = null;

      if (this.intentionalLeave) {
        this.intentionalLeave = false;
        this.emit({ ...INITIAL_SNAPSHOT, participants: {} });
        return;
      }

      const reasonMsg =
        reason === DisconnectReason.PARTICIPANT_REMOVED
          ? 'Removed from voice channel.'
          : reason === DisconnectReason.DUPLICATE_IDENTITY
            ? 'Voice session opened in another window.'
            : reason === DisconnectReason.ROOM_DELETED
              ? 'Voice room closed.'
              : reason === DisconnectReason.CLIENT_INITIATED
                ? null
                : 'Disconnected from voice server. Rejoin to reconnect.';

      this.emit({
        ...INITIAL_SNAPSHOT,
        participants: {},
        connectionState: reasonMsg ? 'error' : 'disconnected',
        error: reasonMsg,
      });
    });

    room.on(RoomEvent.ParticipantConnected, () => {
      if (isStale()) return;
      this.syncParticipants();
    });

    room.on(RoomEvent.ParticipantDisconnected, (participant: RemoteParticipant) => {
      if (isStale()) return;
      this.detachParticipantAudio(participant.identity);
      this.syncParticipants();
    });

    room.on(RoomEvent.ActiveSpeakersChanged, (speakers: Participant[]) => {
      if (isStale()) return;
      const speakingSet = new Map<string, number>();
      for (const s of speakers) {
        speakingSet.set(s.identity, Math.max(0.15, Math.min(1, s.audioLevel || 0.45)));
      }
      const next: Record<string, VoiceParticipantState> = { ...this.snapshot.participants };
      for (const [id, entry] of Object.entries(next)) {
        const level = speakingSet.get(id) ?? 0;
        next[id] = {
          ...entry,
          speaking: level > 0,
          audioLevel: level,
        };
      }
      this.emit({ participants: next });
    });

    room.on(RoomEvent.TrackMuted, () => {
      if (isStale()) return;
      this.syncLocalMicStateFromRoom(room);
      this.syncParticipants();
    });

    room.on(RoomEvent.TrackUnmuted, () => {
      if (isStale()) return;
      this.syncLocalMicStateFromRoom(room);
      this.syncParticipants();
    });

    room.on(RoomEvent.LocalTrackPublished, () => {
      if (isStale()) return;
      this.syncLocalMicStateFromRoom(room);
      this.syncParticipants();
    });

    room.on(RoomEvent.LocalTrackUnpublished, () => {
      if (isStale()) return;
      this.syncLocalMicStateFromRoom(room);
      this.syncParticipants();
    });

    room.on(RoomEvent.TrackPublished, () => {
      if (isStale()) return;
      this.syncParticipants();
    });

    room.on(RoomEvent.TrackUnpublished, () => {
      if (isStale()) return;
      this.syncParticipants();
    });

    room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack, pub: RemoteTrackPublication, participant: RemoteParticipant) => {
      if (isStale()) return;
      this.attachRemoteAudio(track, pub, participant);
      this.syncParticipants();
    });

    room.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack, pub: RemoteTrackPublication, participant: RemoteParticipant) => {
      if (isStale()) return;
      this.detachRemoteAudio(track, pub, participant);
      this.syncParticipants();
    });

    room.on(RoomEvent.AudioPlaybackStatusChanged, () => {
      if (isStale()) return;
      this.emit({ audioBlocked: !room.canPlaybackAudio });
    });

    room.on(RoomEvent.ConnectionQualityChanged, () => {
      if (isStale()) return;
      this.syncParticipants();
    });

    room.on(RoomEvent.MediaDevicesError, (err: Error) => {
      if (isStale()) return;
      const mapped = mapMediaError(err);
      this.emit({
        micState: mapped.micState,
        error: mapped.message,
        canPublishMic: mapped.canPublishMic,
      });
    });
  }

  private syncLocalMicStateFromRoom(room: Room): void {
    const enabled = room.localParticipant.isMicrophoneEnabled;
    if (enabled) {
      this.emit({ micState: 'enabled', canPublishMic: true });
    } else if (this.snapshot.micState === 'enabled' || this.snapshot.micState === 'prompting') {
      this.emit({ micState: 'muted' });
    }
  }

  async join(payload: VoiceJoinPayload, enableMicOnJoin = true): Promise<boolean> {
    await this.leave();
    const gen = ++this.sessionGen;
    this.intentionalLeave = false;

    this.emit({
      connectionState: 'connecting',
      roomName: payload.roomName,
      roomCode: payload.roomCode,
      micState: 'off',
      error: null,
      audioBlocked: false,
      canPublishMic: true,
      participants: {},
    });

    const room = new Room({
      adaptiveStream: true,
      dynacast: true,
      audioCaptureDefaults: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
      publishDefaults: {
        dtx: true,
        red: true,
      },
    });

    this.room = room;
    this.bindRoomEvents(room, gen);

    try {
      await room.connect(payload.url, payload.token);
    } catch (err) {
      if (gen !== this.sessionGen) return false;
      this.detachAllAudio();
      room.removeAllListeners();
      this.room = null;
      const rawMsg = (err as Error)?.message ?? 'Unable to connect to voice server.';
      this.emit({
        ...INITIAL_SNAPSHOT,
        participants: {},
        connectionState: 'error',
        error: rawMsg.length > 140 ? 'Unable to connect to voice server.' : rawMsg,
      });
      return false;
    }

    if (gen !== this.sessionGen || this.room !== room) {
      void room.disconnect(true);
      return false;
    }

    // Attach any remote audio tracks already subscribed upon join
    for (const remote of room.remoteParticipants.values()) {
      for (const pub of remote.audioTrackPublications.values()) {
        if (pub.isSubscribed && pub.track && pub.track.kind === Track.Kind.Audio) {
          this.attachRemoteAudio(pub.track as RemoteTrack, pub, remote);
        }
      }
    }

    this.emit({
      connectionState: 'connected',
      audioBlocked: !room.canPlaybackAudio,
    });
    this.syncParticipants();

    if (enableMicOnJoin) {
      await this.setMuted(false);
    } else {
      this.emit({ micState: 'muted' });
    }
    return true;
  }

  async setMuted(muted: boolean): Promise<void> {
    const room = this.room;
    if (!room || room.state !== ConnectionState.Connected) return;

    if (muted) {
      try {
        await room.localParticipant.setMicrophoneEnabled(false);
      } catch {
        // ignore mute teardown errors
      }
      this.emit({ micState: 'muted' });
      this.syncParticipants();
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.emit({
        micState: 'unavailable',
        canPublishMic: false,
        error: 'Microphone is unavailable in this browser context. Connected in listen-only mode.',
      });
      return;
    }

    this.emit({ micState: 'prompting', error: null });
    try {
      await room.localParticipant.setMicrophoneEnabled(true);
      this.emit({ micState: 'enabled', canPublishMic: true, error: null });
    } catch (err) {
      const mapped = mapMediaError(err);
      this.emit({
        micState: mapped.micState,
        error: mapped.message,
        canPublishMic: mapped.canPublishMic,
      });
    }
    this.syncParticipants();
  }

  async toggleMute(): Promise<void> {
    const isMuted = this.snapshot.micState !== 'enabled';
    await this.setMuted(!isMuted);
  }

  async unlockAudio(): Promise<void> {
    const room = this.room;
    if (!room) return;
    try {
      await room.startAudio();
      this.emit({ audioBlocked: !room.canPlaybackAudio });
    } catch {
      this.emit({ audioBlocked: !room.canPlaybackAudio });
    }
  }

  async leave(): Promise<void> {
    this.sessionGen++;
    const room = this.room;
    this.room = null;
    this.detachAllAudio();

    if (room) {
      this.intentionalLeave = true;
      try {
        await room.localParticipant.setMicrophoneEnabled(false);
      } catch {
        // ignore
      }
      room.removeAllListeners();
      try {
        await room.disconnect(true);
      } catch {
        // ignore
      }
      this.intentionalLeave = false;
    }

    this.emit({ ...INITIAL_SNAPSHOT, participants: {} });
  }

  syncRoomCode(expectedRoomCode: string | null): void {
    if (!this.snapshot.roomCode && !this.room) return;
    if (!expectedRoomCode || this.snapshot.roomCode !== expectedRoomCode) {
      void this.leave();
    }
  }
}

export const archiveVoiceManager = new ArchiveVoiceManager();
