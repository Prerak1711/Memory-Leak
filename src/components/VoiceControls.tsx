import React from 'react';
import {
  Mic,
  MicOff,
  PhoneCall,
  PhoneOff,
  Volume2,
  AlertCircle,
  Loader2,
  Wifi,
  WifiOff,
  RefreshCw,
} from 'lucide-react';
import { useAppStore } from '@/lib/store';
import type { VoiceConnectionStatus, VoiceMicState, VoiceParticipantState } from '@/lib/voice';

function connectionBadge(state: VoiceConnectionStatus): { label: string; colorClass: string } {
  switch (state) {
    case 'connected':
      return { label: 'Live', colorClass: 'text-emerald-300 border-emerald-500/40 bg-emerald-500/10' };
    case 'connecting':
      return { label: 'Connecting', colorClass: 'text-cyan-300 border-cyan-500/40 bg-cyan-500/10' };
    case 'reconnecting':
      return { label: 'Reconnecting', colorClass: 'text-amber-300 border-amber-500/40 bg-amber-500/10' };
    case 'error':
      return { label: 'Error', colorClass: 'text-red-300 border-red-500/40 bg-red-500/10' };
    default:
      return { label: 'Off', colorClass: 'text-slate-400 border-slate-700 bg-slate-900/70' };
  }
}

function micLabel(mic: VoiceMicState): string {
  switch (mic) {
    case 'enabled':
      return 'Mic On';
    case 'prompting':
      return 'Allow Mic…';
    case 'muted':
      return 'Muted';
    case 'denied':
      return 'Mic Denied';
    case 'unavailable':
      return 'No Mic';
    case 'error':
      return 'Mic Error';
    default:
      return 'Mic Off';
  }
}

export const PlayerVoiceIndicator: React.FC<{
  participant?: VoiceParticipantState;
  compact?: boolean;
}> = ({ participant, compact = false }) => {
  const reducedMotion = useAppStore((s) => s.reducedMotion);

  if (!participant || !participant.connected) {
    return compact ? null : (
      <span className="text-[11px] text-slate-600" title="Not in voice channel">
        —
      </span>
    );
  }

  if (participant.speaking) {
    const scale = Math.max(0.45, Math.min(1, participant.audioLevel || 0.65));
    return (
      <span
        className="inline-flex h-3.5 items-end gap-[2px]"
        title="Speaking"
        aria-label="Speaking"
      >
        <span
          className={`w-[2.5px] rounded-full bg-cyan-300 ${reducedMotion ? '' : 'voice-bar'}`}
          style={{ height: `${Math.round(scale * 12)}px` }}
        />
        <span
          className={`w-[2.5px] rounded-full bg-cyan-200 ${reducedMotion ? '' : 'voice-bar voice-bar-delay-1'}`}
          style={{ height: `${Math.round(Math.min(14, scale * 14))}px` }}
        />
        <span
          className={`w-[2.5px] rounded-full bg-cyan-400 ${reducedMotion ? '' : 'voice-bar voice-bar-delay-2'}`}
          style={{ height: `${Math.round(scale * 10)}px` }}
        />
      </span>
    );
  }

  if (participant.muted) {
    return (
      <span title="Muted" aria-label="Muted" className="inline-flex text-slate-500">
        <MicOff className="h-3.5 w-3.5" />
      </span>
    );
  }

  return (
    <span title="In voice · Mic ready" aria-label="In voice" className="inline-flex text-emerald-400/80">
      <Mic className="h-3.5 w-3.5" />
    </span>
  );
};

export const VoiceBar: React.FC = () => {
  const {
    voiceConnectionState,
    voiceMicState,
    voiceAudioBlocked,
    voiceError,
    joinVoice,
    leaveVoice,
    toggleVoiceMute,
    unlockVoiceAudio,
  } = useAppStore();

  const isConnected = voiceConnectionState === 'connected' || voiceConnectionState === 'reconnecting';
  const isBusy = voiceConnectionState === 'connecting' || voiceMicState === 'prompting';
  const isMuted = voiceMicState !== 'enabled';
  const badge = connectionBadge(voiceConnectionState);

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {voiceAudioBlocked && isConnected && (
        <button
          onClick={() => unlockVoiceAudio()}
          className="inline-flex items-center gap-1.5 rounded-md border border-amber-400/60 bg-amber-500/15 px-2.5 py-1.5 text-xs font-medium text-amber-200 transition-colors hover:bg-amber-500/25"
        >
          <Volume2 className="h-3.5 w-3.5" />
          Enable Audio
        </button>
      )}

      {isConnected ? (
        <>
          <button
            onClick={() => toggleVoiceMute()}
            disabled={isBusy}
            aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
            title={voiceError ?? micLabel(voiceMicState)}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-60 ${
              isMuted
                ? 'border-slate-700 bg-slate-900/90 text-slate-300 hover:border-slate-500 hover:text-slate-100'
                : 'border-cyan-400/70 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25'
            }`}
          >
            {voiceMicState === 'prompting' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : isMuted ? (
              <MicOff className="h-3.5 w-3.5" />
            ) : (
              <Mic className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">{micLabel(voiceMicState)}</span>
          </button>
          <button
            onClick={() => leaveVoice()}
            aria-label="Leave voice channel"
            title="Leave voice channel"
            className="inline-flex items-center gap-1 rounded-md border border-slate-700/80 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-red-500/60 hover:text-red-300"
            style={{ backgroundColor: 'rgba(9, 14, 24, 0.92)' }}
          >
            <PhoneOff className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Voice</span>
          </button>
        </>
      ) : (
        <button
          onClick={() => joinVoice(true)}
          disabled={isBusy}
          aria-label="Join voice channel"
          title={voiceError ?? 'Join voice channel'}
          className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-60 ${
            voiceConnectionState === 'error'
              ? 'border-red-500/50 text-red-200 hover:border-red-400'
              : 'border-slate-700/80 text-slate-200 hover:border-cyan-400/70 hover:text-cyan-200'
          }`}
          style={{ backgroundColor: 'rgba(9, 14, 24, 0.92)' }}
        >
          {voiceConnectionState === 'connecting' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-300" />
          ) : (
            <PhoneCall className="h-3.5 w-3.5 text-cyan-400" />
          )}
          <span>{voiceConnectionState === 'connecting' ? 'Connecting…' : 'Join Voice'}</span>
        </button>
      )}

      {voiceConnectionState === 'reconnecting' && (
        <span
          className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium ${badge.colorClass}`}
        >
          <RefreshCw className="h-3 w-3 animate-spin" />
          {badge.label}
        </span>
      )}
    </div>
  );
};

export const VoicePanel: React.FC = () => {
  const {
    gameView,
    voiceConnectionState,
    voiceMicState,
    voiceError,
    voiceAudioBlocked,
    voiceParticipants,
    audioSettings,
    updateAudio,
    joinVoice,
    leaveVoice,
    toggleVoiceMute,
    unlockVoiceAudio,
  } = useAppStore();

  if (!gameView) return null;

  const isConnected = voiceConnectionState === 'connected' || voiceConnectionState === 'reconnecting';
  const isBusy = voiceConnectionState === 'connecting' || voiceMicState === 'prompting';
  const isMuted = voiceMicState !== 'enabled';
  const badge = connectionBadge(voiceConnectionState);
  const connectedCount = Object.keys(voiceParticipants).length;

  return (
    <div className="space-y-3 text-xs">
      {/* Status & Controls Row */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded border px-2 py-1 text-[11px] font-medium ${badge.colorClass}`}
          >
            {voiceConnectionState === 'connected' ? (
              <Wifi className="h-3 w-3" />
            ) : voiceConnectionState === 'reconnecting' || voiceConnectionState === 'connecting' ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <WifiOff className="h-3 w-3" />
            )}
            Voice {badge.label}
          </span>
          <span className="text-slate-400">
            Room <span className="font-mono-tab text-slate-200">{gameView.roomCode}</span>
            {isConnected && ` · ${connectedCount}/${gameView.players.length} in voice`}
          </span>
          <span className="text-slate-500">· {micLabel(voiceMicState)}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {voiceAudioBlocked && isConnected && (
            <button
              onClick={() => unlockVoiceAudio()}
              className="inline-flex items-center gap-1.5 rounded border border-amber-400/60 bg-amber-500/15 px-3 py-1.5 font-medium text-amber-200 transition-colors hover:bg-amber-500/25"
            >
              <Volume2 className="h-3.5 w-3.5" />
              Enable Audio
            </button>
          )}
          {isConnected ? (
            <>
              <button
                onClick={() => toggleVoiceMute()}
                disabled={isBusy}
                className={`inline-flex items-center gap-1.5 rounded border px-3 py-1.5 font-medium transition-colors disabled:opacity-60 ${
                  isMuted
                    ? 'border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-500'
                    : 'border-cyan-400/70 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25'
                }`}
              >
                {isMuted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                {isMuted ? 'Unmute Mic' : 'Mute Mic'}
              </button>
              <button
                onClick={() => leaveVoice()}
                className="inline-flex items-center gap-1.5 rounded border border-slate-700 px-3 py-1.5 font-medium text-slate-300 transition-colors hover:border-red-500/60 hover:text-red-300"
              >
                <PhoneOff className="h-3.5 w-3.5" />
                Leave Voice
              </button>
            </>
          ) : (
            <button
              onClick={() => joinVoice(true)}
              disabled={isBusy}
              className="inline-flex items-center gap-1.5 rounded bg-cyan-500 px-3.5 py-1.5 font-semibold text-slate-950 transition-colors hover:bg-cyan-400 disabled:opacity-60"
            >
              {voiceConnectionState === 'connecting' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <PhoneCall className="h-3.5 w-3.5" />
              )}
              {voiceConnectionState === 'connecting' ? 'Connecting…' : 'Join Voice Channel'}
            </button>
          )}
        </div>
      </div>

      {/* Error / Permission Notice */}
      {voiceError && (
        <div className="flex items-start gap-2 rounded border border-red-500/40 bg-red-950/35 px-3 py-2 text-[11px] text-red-200">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" />
          <span>{voiceError}</span>
        </div>
      )}

      {/* Participant Speaking Grid + Output Volume */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {gameView.players.map((player) => {
          const vp = voiceParticipants[player.userId];
          const isMe = player.userId === gameView.me.userId;
          const speaking = Boolean(vp?.speaking);
          return (
            <div
              key={player.userId}
              className={`flex items-center justify-between gap-2 rounded-md border px-2.5 py-2 transition-colors ${
                speaking
                  ? 'border-cyan-400/70 bg-cyan-500/10'
                  : 'border-slate-800 bg-slate-950/60'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                    speaking ? 'ring-2 ring-cyan-300/70' : ''
                  }`}
                  style={{ backgroundColor: player.avatarColor }}
                  aria-hidden="true"
                />
                <span className="truncate font-medium text-slate-200">
                  {player.displayName}
                  {isMe && <span className="ml-1 text-[10px] text-slate-500">(you)</span>}
                </span>
              </div>
              <PlayerVoiceIndicator participant={vp} />
            </div>
          );
        })}
      </div>

      {/* Voice Output Volume */}
      <div className="flex items-center gap-3 border-t border-slate-800/80 pt-2">
        <Volume2 className="h-3.5 w-3.5 text-slate-400" />
        <span className="text-[11px] text-slate-400">Voice Output</span>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(audioSettings.voice * 100)}
          onChange={(e) => updateAudio({ voice: Number(e.target.value) / 100 })}
          aria-label="Voice output volume"
          className="h-1 flex-1 accent-cyan-400"
        />
        <span className="font-mono-tab w-9 text-right text-[11px] text-slate-400">
          {Math.round(audioSettings.voice * 100)}%
        </span>
      </div>
    </div>
  );
};
