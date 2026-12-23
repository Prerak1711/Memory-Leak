import React, { useState } from 'react';
import { Copy, Check, ArrowLeft, Settings2, UserX, Send } from 'lucide-react';
import { useAppStore } from '@/lib/store';
import type { DistributionMode, MatchLength, RoomVisibility } from '@/shared/types';
import { PlayerVoiceIndicator, VoiceBar } from './VoiceControls';

export const LobbyView: React.FC = () => {
  const {
    gameView,
    scenarios,
    leaveRoom,
    setReady,
    updateRoomSettings,
    kickPlayer,
    startMatch,
    sendChat,
    pushToast,
    voiceParticipants,
    voiceError,
  } = useAppStore();

  const [copied, setCopied] = useState(false);
  const [chatText, setChatText] = useState('');
  const [showSettings, setShowSettings] = useState(false);

  if (!gameView) return null;

  const me = gameView.players.find((p) => p.userId === gameView.me.userId);
  const isHost = gameView.hostId === gameView.me.userId;
  const allReady = gameView.players.length >= 4 && gameView.players.every((p) => p.ready);

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(gameView.roomCode);
      setCopied(true);
      pushToast('Room code copied.', 'success');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      pushToast(`Room code: ${gameView.roomCode}`, 'info');
    }
  };

  const submitChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    await sendChat(chatText);
    setChatText('');
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4 md:p-6">
      {/* Top Bar */}
      <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <button
            onClick={() => leaveRoom()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-700/80 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-slate-500 hover:bg-slate-800/80"
            style={{ backgroundColor: 'rgba(9, 14, 24, 0.88)' }}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Leave
          </button>
          <div>
            <p className="font-display text-lg font-semibold tracking-wide text-slate-100">
              {gameView.scenario?.title ?? 'Archive Lobby'}
            </p>
            <p className="text-xs text-slate-400">
              {gameView.players.length}/{gameView.settings.maxPlayers} players · {gameView.settings.rounds}{' '}
              {gameView.settings.rounds === 1 ? 'round' : 'rounds'} · {gameView.settings.matchLength} ·{' '}
              {gameView.settings.distribution}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <VoiceBar />
          <button
            onClick={copyCode}
            className="inline-flex items-center gap-2.5 rounded-md border border-cyan-500/40 px-4 py-2 transition-colors hover:border-cyan-400"
            style={{ backgroundColor: 'rgba(9, 14, 24, 0.9)' }}
          >
            <span className="text-xs text-slate-400">Room Code</span>
            <span className="font-mono-tab text-base font-semibold tracking-widest text-cyan-300">
              {gameView.roomCode}
            </span>
            {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4 text-slate-400" />}
          </button>
        </div>
      </div>

      {/* Bottom Dock (keeps center 3D avatars 100% unobstructed) */}
      <div className="pointer-events-auto mx-auto grid w-full max-w-5xl grid-cols-1 gap-3 lg:grid-cols-12">
        {/* Players Roster */}
        <div
          className="rounded-lg border border-slate-800 p-4 lg:col-span-5"
          style={{ backgroundColor: 'rgba(9, 14, 24, 0.92)' }}
        >
          <div className="mb-2.5 flex items-center justify-between">
            <span className="text-xs font-medium text-slate-300">
              Players ({gameView.players.length}/{gameView.settings.maxPlayers})
            </span>
            {isHost && (
              <button
                onClick={() => setShowSettings((v) => !v)}
                className="inline-flex items-center gap-1 text-xs text-cyan-400 hover:text-cyan-300"
              >
                <Settings2 className="h-3.5 w-3.5" />
                {showSettings ? 'Hide Settings' : 'Room Settings'}
              </button>
            )}
          </div>

          {showSettings && isHost ? (
            <div className="space-y-2.5 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={gameView.settings.scenarioSlug}
                  onChange={(e) => updateRoomSettings({ scenarioSlug: e.target.value })}
                  className="rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-slate-100"
                >
                  {scenarios.map((s) => (
                    <option key={s.slug} value={s.slug}>
                      {s.title}
                    </option>
                  ))}
                </select>
                <select
                  value={gameView.settings.visibility}
                  onChange={(e) => updateRoomSettings({ visibility: e.target.value as RoomVisibility })}
                  className="rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-slate-100"
                >
                  <option value="public">Public</option>
                  <option value="private">Private</option>
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={gameView.settings.maxPlayers}
                  onChange={(e) => updateRoomSettings({ maxPlayers: Number(e.target.value) })}
                  className="rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-slate-100"
                >
                  {[4, 5, 6, 7, 8, 9, 10].map((n) => (
                    <option key={n} value={n}>
                      {n} max
                    </option>
                  ))}
                </select>
                <select
                  value={gameView.settings.matchLength}
                  onChange={(e) => updateRoomSettings({ matchLength: e.target.value as MatchLength })}
                  className="rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-slate-100"
                >
                  <option value="short">Short</option>
                  <option value="normal">Normal</option>
                  <option value="long">Long</option>
                </select>
                <select
                  value={gameView.settings.distribution}
                  onChange={(e) => updateRoomSettings({ distribution: e.target.value as DistributionMode })}
                  className="rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-slate-100"
                >
                  <option value="normal">Normal deal</option>
                  <option value="chaotic">Chaotic deal</option>
                </select>
              </div>
            </div>
          ) : (
            <div className="max-h-36 space-y-1.5 overflow-y-auto archive-scroll pr-1">
              {gameView.players.map((p) => {
                const vp = voiceParticipants[p.userId];
                return (
                  <div
                    key={p.userId}
                    className={`flex items-center justify-between border-b border-slate-800/70 py-1.5 text-sm last:border-b-0 ${
                      vp?.speaking ? 'bg-cyan-500/5' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`h-2.5 w-2.5 rounded-full ${vp?.speaking ? 'ring-2 ring-cyan-300/70' : ''}`}
                        style={{ backgroundColor: p.avatarColor }}
                        aria-hidden="true"
                      />
                      <span className="font-medium text-slate-100">{p.displayName}</span>
                      {p.isHost && <span className="text-xs text-amber-400">Host</span>}
                    </div>
                    <div className="flex items-center gap-2.5">
                      <PlayerVoiceIndicator participant={vp} compact />
                      <span className={`text-xs ${p.ready ? 'text-emerald-400' : 'text-slate-500'}`}>
                        {p.ready ? 'Ready' : 'Waiting'}
                      </span>
                      {isHost && p.userId !== gameView.me.userId && (
                        <button
                          onClick={() => kickPlayer(p.userId)}
                          className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-red-400"
                          title={`Remove ${p.displayName}`}
                          aria-label={`Remove ${p.displayName}`}
                        >
                          <UserX className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {voiceError && (
            <p className="mt-2 rounded border border-red-500/35 bg-red-950/35 px-2.5 py-1.5 text-[11px] text-red-200">
              {voiceError}
            </p>
          )}

          <div className="mt-3 flex gap-2">
            <button
              onClick={() => setReady(!me?.ready)}
              className={`flex-1 rounded-md px-4 py-2 text-sm font-semibold transition-colors ${
                me?.ready
                  ? 'border border-emerald-500/50 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                  : 'border border-slate-700 bg-slate-800 text-slate-100 hover:bg-slate-700'
              }`}
            >
              {me?.ready ? 'Cancel Ready' : 'Ready Up'}
            </button>
            {isHost && (
              <button
                onClick={() => startMatch()}
                disabled={!allReady}
                className="flex-1 rounded-md bg-cyan-500 px-4 py-2 text-sm font-semibold text-slate-950 transition-colors hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-45"
                title={allReady ? 'Start the match' : 'Requires 4–10 ready players'}
              >
                Start Match
              </button>
            )}
          </div>
          {gameView.players.length < 4 && (
            <p className="mt-2 text-center text-xs text-slate-500">
              Open additional browser tabs or share code {gameView.roomCode} to reach 4 players.
            </p>
          )}
        </div>

        {/* Lobby Chat */}
        <div
          className="flex flex-col rounded-lg border border-slate-800 p-4 lg:col-span-7"
          style={{ backgroundColor: 'rgba(9, 14, 24, 0.92)' }}
        >
          <p className="mb-2 text-xs font-medium text-slate-300">Room Chat</p>
          <div className="mb-2.5 max-h-28 min-h-[5.5rem] flex-1 space-y-1.5 overflow-y-auto archive-scroll pr-1 text-sm">
            {gameView.chat.length === 0 ? (
              <p className="text-xs text-slate-500">No messages yet.</p>
            ) : (
              gameView.chat.map((m) => (
                <div key={m.id} className="leading-snug">
                  <span className="font-medium text-cyan-300">{m.senderName}: </span>
                  <span className="text-slate-200">{m.text}</span>
                </div>
              ))
            )}
          </div>
          <form onSubmit={submitChat} className="flex gap-2">
            <input
              value={chatText}
              onChange={(e) => setChatText(e.target.value)}
              maxLength={400}
              placeholder="Write a message…"
              className="flex-1 rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-md bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700"
              aria-label="Send message"
            >
              <Send className="h-3.5 w-3.5" />
              Send
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
