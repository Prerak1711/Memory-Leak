import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  Share2,
  ShieldCheck,
  ArrowLeftRight,
  MessageSquare,
  Mic,
  AlertTriangle,
  FastForward,
  LogOut,
  X,
  CheckCircle2,
  Send,
} from 'lucide-react';
import { useAppStore } from '@/lib/store';
import { Countdown } from './Countdown';
import { PlayerVoiceIndicator, VoiceBar, VoicePanel } from './VoiceControls';
import {
  RECONSTRUCTION_SLOTS,
  SLOT_LABELS,
  SLOT_POINTS,
  type FragmentView,
  type ReconstructionSlot,
} from '@/shared/types';

const PHASE_TITLES: Record<string, string> = {
  roles: 'Role Assignment',
  exploration: 'Exploration',
  discussion: 'Discussion',
  distortion: 'Memory Distortion',
  final_investigation: 'Final Investigation',
  reconstruction: 'Reconstruction',
  results: 'Results',
};

type DockTab = 'evidence' | 'trades' | 'chat' | 'voice';

export const MatchHUD: React.FC = () => {
  const {
    gameView,
    serverClockOffsetMs,
    selectedFragmentId,
    setSelectedFragmentId,
    hudCollapsed,
    setHudCollapsed,
    shareFragment,
    verifyFragment,
    offerTrade,
    replyTrade,
    sendChat,
    sendPrivateChat,
    proposeSlot,
    voteSlot,
    confirmBoard,
    accusePlayers,
    advancePhase,
    nextRound,
    returnToLobby,
    leaveRoom,
    voiceParticipants,
    voiceConnectionState,
  } = useAppStore();

  const [tab, setTab] = useState<DockTab>('evidence');
  const [rolePeek, setRolePeek] = useState(false);

  // Chat state
  const [chatText, setChatText] = useState('');
  const [chatChannel, setChatChannel] = useState<'public' | 'private' | 'corrupted'>('public');
  const [dmTargetId, setDmTargetId] = useState<string>('');

  // Trade form state
  const [tradeTargetId, setTradeTargetId] = useState<string>('');
  const [offeredId, setOfferedId] = useState<string>('');
  const [requestedId, setRequestedId] = useState<string>('');

  // Accusation local selection
  const [accuseDraft, setAccuseDraft] = useState<string[]>([]);

  const allVisibleFragments = useMemo(() => {
    if (!gameView) return [] as FragmentView[];
    const map = new Map<string, FragmentView>();
    for (const f of gameView.myFragments) map.set(f.instanceId, f);
    for (const f of gameView.sharedFragments) {
      if (!map.has(f.instanceId)) map.set(f.instanceId, f);
    }
    return Array.from(map.values());
  }, [gameView]);

  if (!gameView) return null;

  const isHost = gameView.hostId === gameView.me.userId;
  const myRole = gameView.me.role;
  const phase = gameView.phase;
  const selectedFrag = selectedFragmentId
    ? allVisibleFragments.find((f) => f.instanceId === selectedFragmentId) ?? null
    : null;
  const privateChatAllowed = phase === 'discussion' || phase === 'final_investigation';
  const tradeAllowed = phase === 'discussion' || phase === 'final_investigation';
  const canShare = ['exploration', 'discussion', 'final_investigation'].includes(phase);
  const canVerify =
    myRole === 'archivist' &&
    gameView.me.verificationsLeft > 0 &&
    ['exploration', 'discussion', 'final_investigation'].includes(phase);

  const fellowCorruptedNames = gameView.me.fellowCorruptedIds
    .map((id) => gameView.players.find((p) => p.userId === id)?.displayName)
    .filter(Boolean);

  const otherPlayers = gameView.players.filter((p) => p.userId !== gameView.me.userId);
  const targetOtherFrags =
    gameView.otherPlayerFragments.find((o) => o.userId === tradeTargetId)?.fragments ?? [];

  const handleChatSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    if (chatChannel === 'public' || !privateChatAllowed) {
      await sendChat(chatText);
    } else if (chatChannel === 'corrupted') {
      await sendPrivateChat('corrupted', chatText);
    } else if (dmTargetId) {
      await sendPrivateChat('private', chatText, dmTargetId);
    }
    setChatText('');
  };

  const handleTradeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tradeTargetId || !offeredId || !requestedId) return;
    const ok = await offerTrade(tradeTargetId, offeredId, requestedId);
    if (ok) {
      setOfferedId('');
      setRequestedId('');
    }
  };

  const toggleAccuse = (uid: string) => {
    const maxN = gameView.reconstruction?.requiredAccusations ?? 1;
    setAccuseDraft((prev) => {
      if (prev.includes(uid)) return prev.filter((id) => id !== uid);
      if (prev.length >= maxN) return [...prev.slice(1), uid];
      return [...prev, uid];
    });
  };

  const roleColor =
    myRole === 'corrupted' ? 'text-red-400' : myRole === 'archivist' ? 'text-amber-300' : 'text-cyan-300';

  const roleLabel =
    myRole === 'corrupted' ? 'Corrupted' : myRole === 'archivist' ? 'Archivist' : 'Investigator';

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3 md:p-5">
      {/* Top Status Bar */}
      <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-3">
        <div
          className="flex flex-wrap items-center gap-3 rounded-md border border-slate-800 px-3.5 py-2"
          style={{ backgroundColor: 'rgba(9, 14, 24, 0.92)' }}
        >
          <span className="font-display text-sm font-semibold tracking-wider text-slate-100">
            {PHASE_TITLES[phase] ?? phase}
          </span>
          <span className="text-slate-600">·</span>
          <span className="text-xs text-slate-400">
            Round {gameView.round}/{gameView.totalRounds}
          </span>
          {gameView.phaseEndsAt && (
            <>
              <span className="text-slate-600">·</span>
              <Countdown endsAt={gameView.phaseEndsAt} clockOffsetMs={serverClockOffsetMs} className="text-sm font-semibold" />
            </>
          )}
          <span className="text-slate-600">·</span>
          <button
            onClick={() => setRolePeek((v) => !v)}
            className={`text-xs font-medium ${roleColor} hover:underline`}
          >
            Role: {rolePeek ? roleLabel : 'Hidden (reveal)'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <VoiceBar />
          {isHost && phase !== 'results' && (
            <button
              onClick={() => advancePhase()}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-cyan-400 hover:text-cyan-200"
              style={{ backgroundColor: 'rgba(9, 14, 24, 0.92)' }}
            >
              <FastForward className="h-3.5 w-3.5" />
              Next Phase
            </button>
          )}
          <button
            onClick={() => leaveRoom()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:border-red-500/60 hover:text-red-300"
            style={{ backgroundColor: 'rgba(9, 14, 24, 0.92)' }}
          >
            <LogOut className="h-3.5 w-3.5" />
            Leave
          </button>
        </div>
      </div>

      {/* Center Overlays for Specific Phases / Fragment Inspection */}
      <div className="relative flex flex-1 items-center justify-center overflow-hidden py-3">
        {gameView.abortDeadlineAt && (
          <div
            className="pointer-events-auto absolute top-0 rounded-md border border-red-500/60 px-4 py-2 text-xs text-red-200"
            style={{ backgroundColor: 'rgba(40, 8, 12, 0.94)' }}
          >
            Fewer than 3 players connected. Match aborts in{' '}
            <Countdown endsAt={gameView.abortDeadlineAt} clockOffsetMs={serverClockOffsetMs} className="font-semibold text-red-300" />
          </div>
        )}

        {/* Roles Phase Card */}
        {phase === 'roles' && (
          <div
            className="pointer-events-auto w-full max-w-md rounded-lg border border-slate-700 p-6 text-center"
            style={{ backgroundColor: 'rgba(9, 14, 24, 0.94)' }}
          >
            <p className="text-xs text-slate-400">Secret Assignment · {gameView.scenario?.title}</p>
            <h2 className={`font-display mt-2 text-3xl font-bold tracking-wider ${roleColor}`}>{roleLabel}</h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">{gameView.me.objective}</p>
            {myRole === 'corrupted' && fellowCorruptedNames.length > 0 && (
              <p className="mt-3 text-xs text-red-300">
                Fellow Corrupted operative: <strong>{fellowCorruptedNames.join(', ')}</strong>
              </p>
            )}
            {myRole === 'archivist' && (
              <p className="mt-3 text-xs text-amber-300">
                Verifications available this round: <strong>{gameView.me.verificationsLeft}</strong>
              </p>
            )}
            <p className="mt-4 text-xs text-slate-500">{gameView.scenario?.briefing}</p>
          </div>
        )}

        {/* Distortion Alert Card */}
        {phase === 'distortion' && gameView.distortion && (
          <div
            className="pointer-events-auto w-full max-w-lg rounded-lg border border-red-500/70 p-6 text-center"
            style={{ backgroundColor: 'rgba(26, 8, 12, 0.94)' }}
          >
            <AlertTriangle className="mx-auto h-7 w-7 text-red-400" />
            <p className="mt-2 text-xs text-red-300">Memory Distortion Triggered</p>
            <h2 className="font-display mt-1 text-2xl font-bold tracking-wider text-slate-100">
              {gameView.distortion.title}
            </h2>
            <p className="mt-2 text-sm text-slate-300">{gameView.distortion.description}</p>
            {gameView.distortion.privateDetail && (
              <p className="mt-3 border-t border-red-500/30 pt-3 text-xs text-amber-200">
                Private Notice: {gameView.distortion.privateDetail}
              </p>
            )}
          </div>
        )}

        {/* Fragment Inspection Panel */}
        {selectedFrag && phase !== 'roles' && phase !== 'reconstruction' && phase !== 'results' && (
          <div
            className="pointer-events-auto relative w-full max-w-md rounded-lg border border-cyan-500/50 p-5"
            style={{ backgroundColor: 'rgba(9, 14, 24, 0.95)' }}
          >
            <button
              onClick={() => setSelectedFragmentId(null)}
              className="absolute right-3 top-3 rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              aria-label="Close inspection"
            >
              <X className="h-4 w-4" />
            </button>
            <p className="font-mono-tab text-xs text-cyan-400">
              {selectedFrag.key} · {selectedFrag.type} · {selectedFrag.timestamp}
            </p>
            <h3 className="font-display mt-1 text-xl font-semibold text-slate-100">{selectedFrag.title}</h3>
            <p className="mt-3 text-sm leading-relaxed text-slate-200">{selectedFrag.content}</p>
            {selectedFrag.verificationVerdict && (
              <p
                className={`mt-3 text-xs font-semibold ${
                  selectedFrag.verificationVerdict === 'AUTHENTIC'
                    ? 'text-emerald-400'
                    : selectedFrag.verificationVerdict === 'ALTERED'
                      ? 'text-red-400'
                      : 'text-amber-300'
                }`}
              >
                Archive Verdict: {selectedFrag.verificationVerdict}
              </p>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              {canShare &&
                selectedFrag.ownerIds.includes(gameView.me.userId) &&
                !selectedFrag.shared &&
                !selectedFrag.hiddenByDistortion &&
                !selectedFrag.obstructedReason && (
                  <button
                    onClick={() => shareFragment(selectedFrag.instanceId)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-cyan-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    Share to Board
                  </button>
                )}
              {canVerify &&
                !selectedFrag.verificationVerdict &&
                !selectedFrag.hiddenByDistortion &&
                !selectedFrag.obstructedReason && (
                  <button
                    onClick={() => verifyFragment(selectedFrag.instanceId)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-amber-400/60 bg-amber-500/15 px-3.5 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Verify ({gameView.me.verificationsLeft} left)
                  </button>
                )}
            </div>
          </div>
        )}

        {/* Reconstruction Collaborative Board */}
        {phase === 'reconstruction' && gameView.reconstruction && gameView.scenario && (
          <div
            className="pointer-events-auto max-h-full w-full max-w-4xl overflow-y-auto archive-scroll rounded-lg border border-cyan-500/40 p-5"
            style={{ backgroundColor: 'rgba(9, 14, 24, 0.94)' }}
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-xl font-semibold text-slate-100">
                  Collaborative Reconstruction Board
                </h2>
                <p className="text-xs text-slate-400">
                  Propose and vote on each slot. Ties stay empty. Confirmations:{' '}
                  {gameView.reconstruction.confirmedBy.length}/{gameView.players.length}
                </p>
              </div>
              <button
                onClick={() =>
                  confirmBoard(!gameView.reconstruction!.confirmedBy.includes(gameView.me.userId))
                }
                className={`inline-flex items-center gap-1.5 rounded-md px-4 py-2 text-xs font-semibold transition-colors ${
                  gameView.reconstruction.confirmedBy.includes(gameView.me.userId)
                    ? 'border border-emerald-500/60 bg-emerald-500/20 text-emerald-300'
                    : 'bg-cyan-500 text-slate-950 hover:bg-cyan-400'
                }`}
              >
                <CheckCircle2 className="h-4 w-4" />
                {gameView.reconstruction.confirmedBy.includes(gameView.me.userId)
                  ? 'Confirmed (Click to undo)'
                  : 'Confirm & Lock Board'}
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {RECONSTRUCTION_SLOTS.map((slot: ReconstructionSlot) => {
                const slotState = gameView.reconstruction!.slots[slot];
                const options = gameView.scenario!.options[slot];
                return (
                  <div key={slot} className="rounded-md border border-slate-800 bg-slate-950/60 p-3">
                    <div className="mb-2 flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-200">{SLOT_LABELS[slot]}</span>
                      <span className="font-mono-tab text-slate-400">
                        {SLOT_POINTS[slot]} pts {slotState.tied ? '· Tied' : ''}
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {options.map((opt) => {
                        const prop = slotState.proposals.find((p) => p.optionId === opt.id);
                        const voteCount = prop?.votes.length ?? 0;
                        const myVote = prop?.votes.includes(gameView.me.userId) ?? false;
                        const isLeading = slotState.leadingOptionId === opt.id;
                        return (
                          <button
                            key={opt.id}
                            onClick={() => (prop ? voteSlot(slot, opt.id) : proposeSlot(slot, opt.id))}
                            className={`flex w-full items-center justify-between rounded border px-2.5 py-1.5 text-left text-xs transition-colors ${
                              isLeading
                                ? 'border-cyan-400/70 bg-cyan-500/15 text-cyan-100'
                                : myVote
                                  ? 'border-slate-500 bg-slate-800 text-slate-100'
                                  : 'border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-600'
                            }`}
                          >
                            <span className="pr-2">{opt.label}</span>
                            <span className="font-mono-tab shrink-0 text-slate-400">{voteCount}v</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              {/* Secret Accusation Box */}
              <div className="rounded-md border border-red-500/40 bg-slate-950/70 p-3">
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-semibold text-red-300">
                    Secret Accusation (Pick {gameView.reconstruction.requiredAccusations})
                  </span>
                  <span className="font-mono-tab text-slate-400">
                    {gameView.reconstruction.accusationSubmittedCount}/{gameView.players.length} submitted
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {otherPlayers.map((p) => {
                    const active = accuseDraft.includes(p.userId);
                    return (
                      <button
                        key={p.userId}
                        onClick={() => toggleAccuse(p.userId)}
                        className={`rounded border px-2.5 py-1.5 text-xs transition-colors ${
                          active
                            ? 'border-red-400 bg-red-500/20 text-red-200'
                            : 'border-slate-700 text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        {p.displayName}
                      </button>
                    );
                  })}
                </div>
                <button
                  disabled={accuseDraft.length === 0}
                  onClick={() => accusePlayers(accuseDraft)}
                  className="mt-3 w-full rounded bg-red-500/85 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-red-500 disabled:opacity-40"
                >
                  Submit Secret Accusation
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Results Reveal */}
        {phase === 'results' && gameView.results && gameView.scenario && (
          <div
            className="pointer-events-auto max-h-full w-full max-w-4xl overflow-y-auto archive-scroll rounded-lg border border-slate-700 p-6"
            style={{ backgroundColor: 'rgba(9, 14, 24, 0.96)' }}
          >
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-4">
              <div>
                <p className="text-xs text-slate-400">Round {gameView.results.round} Complete</p>
                <h2
                  className={`font-display text-3xl font-bold tracking-wider ${
                    gameView.results.winner === 'investigators' ? 'text-cyan-300' : 'text-red-400'
                  }`}
                >
                  {gameView.results.winner === 'investigators' ? 'Investigators Win' : 'Corrupted Win'}
                </h2>
              </div>
              <div className="text-right">
                <p className="font-mono-tab text-3xl font-bold text-slate-100">
                  {gameView.results.teamScore}
                  <span className="text-base text-slate-500">/100</span>
                </p>
                <p className="text-xs text-slate-400">
                  Need {gameView.results.requiredScore}+ & all Corrupted accused (
                  {gameView.results.accusationSucceeded
                    ? 'Accusation hit'
                    : gameView.results.accusationTie
                      ? 'Tie miss'
                      : 'Accusation miss'}
                  )
                </p>
              </div>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-slate-300">{gameView.results.truthSummary}</p>

            {gameView.results.distortion && (
              <p className="mt-2 text-xs text-amber-300">
                Distortion this round: <strong>{gameView.results.distortion.title}</strong> —{' '}
                {gameView.results.distortion.description}
              </p>
            )}

            <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <h3 className="mb-2 text-xs font-semibold text-slate-400">Reconstruction Breakdown</h3>
                <div className="divide-y divide-slate-800 text-xs">
                  {RECONSTRUCTION_SLOTS.map((slot) => {
                    const row = gameView.results!.breakdown[slot];
                    const truthLabel =
                      gameView.scenario!.options[slot].find((o) => o.id === row.truth)?.label ?? row.truth;
                    return (
                      <div key={slot} className="flex items-center justify-between py-2">
                        <div>
                          <p className="font-medium text-slate-200">{SLOT_LABELS[slot]}</p>
                          <p className="text-slate-400">Truth: {truthLabel}</p>
                        </div>
                        <span
                          className={`font-mono-tab font-semibold ${
                            row.correct ? 'text-emerald-400' : 'text-red-400'
                          }`}
                        >
                          +{row.points}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <h3 className="mb-2 text-xs font-semibold text-slate-400">Role Reveals & Bonuses</h3>
                <div className="divide-y divide-slate-800 text-xs">
                  {gameView.results.playerReveals.map((pr) => (
                    <div key={pr.userId} className="flex items-center justify-between py-2">
                      <div>
                        <p className="font-medium text-slate-100">{pr.displayName}</p>
                        <p
                          className={
                            pr.role === 'corrupted'
                              ? 'text-red-400'
                              : pr.role === 'archivist'
                                ? 'text-amber-300'
                                : 'text-cyan-300'
                          }
                        >
                          {pr.role}
                        </p>
                      </div>
                      <div className="text-right">
                        <span className="font-mono-tab text-slate-200">+{pr.bonus} bonus</span>
                        {gameView.results!.accusedCounts[pr.userId] > 0 && (
                          <p className="text-slate-400">
                            {gameView.results!.accusedCounts[pr.userId]} accusation
                            {gameView.results!.accusedCounts[pr.userId] === 1 ? '' : 's'}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {isHost && (
              <div className="mt-6 flex flex-wrap justify-end gap-2">
                {gameView.round < gameView.totalRounds && (
                  <button
                    onClick={() => nextRound()}
                    className="rounded-md bg-cyan-500 px-5 py-2 text-sm font-semibold text-slate-950 hover:bg-cyan-400"
                  >
                    Next Round
                  </button>
                )}
                <button
                  onClick={() => returnToLobby()}
                  className="rounded-md border border-slate-700 px-5 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800"
                >
                  Return to Lobby
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Collapsible Bottom Control Dock (Evidence, Trades, Chat, Voice) */}
      <div className="pointer-events-auto mx-auto w-full max-w-5xl">
        <div className="mb-1 flex justify-center">
          <button
            onClick={() => setHudCollapsed(!hudCollapsed)}
            className="inline-flex items-center gap-1 rounded-t-md border border-b-0 border-slate-800 px-3 py-1 text-xs text-slate-300 hover:text-cyan-300"
            style={{ backgroundColor: 'rgba(9, 14, 24, 0.92)' }}
          >
            {hudCollapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            {hudCollapsed ? 'Show Controls' : 'Hide Controls'}
          </button>
        </div>

        {!hudCollapsed && (
          <div
            className="rounded-lg border border-slate-800 p-3"
            style={{ backgroundColor: 'rgba(9, 14, 24, 0.94)' }}
          >
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
              <div className="flex gap-1">
                {([
                  ['evidence', 'Evidence', Eye],
                  ['trades', 'Trades', ArrowLeftRight],
                  ['chat', 'Chat', MessageSquare],
                  ['voice', 'Voice', Mic],
                ] as const).map(([key, label, Icon]) => (
                  <button
                    key={key}
                    onClick={() => setTab(key)}
                    className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      tab === key ? 'bg-cyan-500/20 text-cyan-200' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {label}
                    {key === 'voice' && voiceConnectionState === 'connected' && (
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                    )}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {gameView.players
                  .filter((p) => voiceParticipants[p.userId]?.speaking)
                  .slice(0, 2)
                  .map((p) => (
                    <span key={p.userId} className="inline-flex items-center gap-1.5 text-[11px] text-cyan-200">
                      <PlayerVoiceIndicator participant={voiceParticipants[p.userId]} compact />
                      {p.displayName}
                    </span>
                  ))}
                {gameView.distortion && phase !== 'results' && (
                  <span className="text-xs text-red-400">
                    Active Distortion: {gameView.distortion.title}
                  </span>
                )}
              </div>
            </div>

            {tab === 'evidence' && (
              <div className="grid max-h-40 grid-cols-1 gap-2 overflow-y-auto archive-scroll pr-1 sm:grid-cols-2 lg:grid-cols-3">
                {allVisibleFragments.length === 0 ? (
                  <p className="col-span-full py-4 text-center text-xs text-slate-500">
                    No memory fragments available yet.
                  </p>
                ) : (
                  allVisibleFragments.map((frag) => {
                    const isMine = frag.ownerIds.includes(gameView.me.userId);
                    const selected = selectedFragmentId === frag.instanceId;
                    return (
                      <button
                        key={frag.instanceId}
                        onClick={() => setSelectedFragmentId(frag.instanceId)}
                        className={`rounded-md border p-2.5 text-left transition-colors ${
                          selected
                            ? 'border-cyan-400 bg-cyan-500/15'
                            : 'border-slate-800 bg-slate-950/60 hover:border-slate-600'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 text-[11px]">
                          <span className="font-mono-tab text-slate-400">
                            {frag.key} · {frag.type}
                          </span>
                          <span className="text-slate-500">{isMine ? 'Mine' : 'Shared'}</span>
                        </div>
                        <p className="mt-0.5 truncate text-xs font-medium text-slate-100">{frag.title}</p>
                        {frag.verificationVerdict && (
                          <p
                            className={`mt-0.5 text-[11px] font-semibold ${
                              frag.verificationVerdict === 'AUTHENTIC'
                                ? 'text-emerald-400'
                                : frag.verificationVerdict === 'ALTERED'
                                  ? 'text-red-400'
                                  : 'text-amber-300'
                            }`}
                          >
                            {frag.verificationVerdict}
                          </p>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            )}

            {tab === 'trades' && (
              <div className="space-y-3">
                {!tradeAllowed ? (
                  <p className="py-3 text-center text-xs text-slate-500">
                    Fragment trading is open during Discussion and Final Investigation.
                  </p>
                ) : (
                  <form onSubmit={handleTradeSubmit} className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                    <select
                      value={tradeTargetId}
                      onChange={(e) => {
                        setTradeTargetId(e.target.value);
                        setRequestedId('');
                      }}
                      className="rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-100"
                    >
                      <option value="">Choose player…</option>
                      {otherPlayers.map((p) => (
                        <option key={p.userId} value={p.userId}>
                          {p.displayName}
                        </option>
                      ))}
                    </select>
                    <select
                      value={offeredId}
                      onChange={(e) => setOfferedId(e.target.value)}
                      className="rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-100"
                    >
                      <option value="">Your fragment…</option>
                      {gameView.myFragments
                        .filter((f) => !f.hiddenByDistortion)
                        .map((f) => (
                          <option key={f.instanceId} value={f.instanceId}>
                            {f.title}
                          </option>
                        ))}
                    </select>
                    <select
                      value={requestedId}
                      onChange={(e) => setRequestedId(e.target.value)}
                      className="rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-100"
                    >
                      <option value="">Their fragment…</option>
                      {targetOtherFrags
                        .filter((f) => !f.obscured)
                        .map((f) => (
                          <option key={f.instanceId} value={f.instanceId}>
                            {f.title}
                          </option>
                        ))}
                    </select>
                    <button
                      type="submit"
                      disabled={!tradeTargetId || !offeredId || !requestedId}
                      className="rounded bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-40"
                    >
                      Offer Trade
                    </button>
                  </form>
                )}

                {gameView.tradeOffers.length > 0 && (
                  <div className="max-h-24 space-y-1.5 overflow-y-auto archive-scroll text-xs">
                    {gameView.tradeOffers.map((t) => {
                      const incoming = t.toUserId === gameView.me.userId && t.status === 'pending';
                      return (
                        <div
                          key={t.id}
                          className="flex items-center justify-between rounded border border-slate-800 px-2.5 py-1.5"
                        >
                          <span className="truncate text-slate-300">
                            {t.offeredTitle} ⇄ {t.requestedTitle} ({t.status})
                          </span>
                          {incoming && (
                            <div className="flex gap-1.5">
                              <button
                                onClick={() => replyTrade(t.id, true)}
                                className="rounded bg-emerald-500/20 px-2 py-0.5 text-emerald-300 hover:bg-emerald-500/30"
                              >
                                Accept
                              </button>
                              <button
                                onClick={() => replyTrade(t.id, false)}
                                className="rounded bg-red-500/20 px-2 py-0.5 text-red-300 hover:bg-red-500/30"
                              >
                                Decline
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {tab === 'chat' && (
              <div className="space-y-2">
                <div className="flex max-h-28 min-h-[4.5rem] flex-col gap-1 overflow-y-auto archive-scroll pr-1 text-xs">
                  {gameView.chat.length === 0 ? (
                    <p className="text-slate-500">No messages yet.</p>
                  ) : (
                    gameView.chat.map((m) => (
                      <div key={m.id}>
                        <span
                          className={
                            m.channel === 'system'
                              ? 'font-medium text-amber-300'
                              : m.channel === 'corrupted'
                                ? 'font-medium text-red-400'
                                : m.channel === 'private'
                                  ? 'font-medium text-violet-300'
                                  : 'font-medium text-cyan-300'
                          }
                        >
                          {m.channel === 'private'
                            ? `[Private] ${m.senderName}`
                            : m.channel === 'corrupted'
                              ? `[Corrupted] ${m.senderName}`
                              : m.senderName}
                          :{' '}
                        </span>
                        <span className="text-slate-200">{m.text}</span>
                      </div>
                    ))
                  )}
                </div>

                <form onSubmit={handleChatSubmit} className="flex flex-wrap gap-2">
                  {privateChatAllowed && (
                    <select
                      value={chatChannel}
                      onChange={(e) => setChatChannel(e.target.value as 'public' | 'private' | 'corrupted')}
                      className="rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-200"
                    >
                      <option value="public">Public</option>
                      <option value="private">Private</option>
                      {myRole === 'corrupted' && <option value="corrupted">Corrupted</option>}
                    </select>
                  )}
                  {privateChatAllowed && chatChannel === 'private' && (
                    <select
                      value={dmTargetId}
                      onChange={(e) => setDmTargetId(e.target.value)}
                      className="rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-200"
                    >
                      <option value="">Recipient…</option>
                      {otherPlayers.map((p) => (
                        <option key={p.userId} value={p.userId}>
                          {p.displayName}
                        </option>
                      ))}
                    </select>
                  )}
                  <input
                    value={chatText}
                    onChange={(e) => setChatText(e.target.value)}
                    maxLength={400}
                    placeholder="Write a message…"
                    className="min-w-[160px] flex-1 rounded border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 rounded bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-700"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Send
                  </button>
                </form>
              </div>
            )}

            {tab === 'voice' && <VoicePanel />}
          </div>
        )}
      </div>
    </div>
  );
};
