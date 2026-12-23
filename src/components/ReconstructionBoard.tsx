import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  GitBranch,
  Clock,
  Layers,
  Link2,
  AlertTriangle,
  Trash2,
} from 'lucide-react';
import {
  RECONSTRUCTION_SLOTS,
  SLOT_LABELS,
  SLOT_POINTS,
  type FragmentView,
  type GameView,
  type PlayerSummaryView,
  type ReconstructionSlot,
} from '@/shared/types';
import { resolveEvidenceImageUrl } from '@/lib/evidenceMedia';

interface PinnedClue {
  instanceId: string;
  x: number; // % 0-100
  y: number; // % 0-100
}

interface ClueLink {
  id: string;
  from: string;
  to: string;
  kind: 'support' | 'contradiction';
}

interface ReconstructionBoardProps {
  gameView: GameView;
  visibleFragments: FragmentView[];
  otherPlayers: PlayerSummaryView[];
  accuseDraft: string[];
  onToggleAccuse: (userId: string) => void;
  onAccuseSubmit: (userIds: string[]) => void;
  onPropose: (slot: ReconstructionSlot, optionId: string) => void;
  onVote: (slot: ReconstructionSlot, optionId: string) => void;
  onConfirm: (confirmed: boolean) => void;
  onInspectFragment: (instanceId: string) => void;
}

type ReconTab = 'slots' | 'pinboard' | 'timeline';

function timestampSortValue(ts: string): number {
  const m = /^(\d{2}):(\d{2}):(\d{2})$/.exec(ts);
  if (!m) return 999999;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

export const ReconstructionBoard: React.FC<ReconstructionBoardProps> = ({
  gameView,
  visibleFragments,
  otherPlayers,
  accuseDraft,
  onToggleAccuse,
  onAccuseSubmit,
  onPropose,
  onVote,
  onConfirm,
  onInspectFragment,
}) => {
  const [activeTab, setActiveTab] = useState<ReconTab>('slots');

  // Local collaborative analysis board state (pinboard clues + SVG support/contradiction links)
  const [pins, setPins] = useState<PinnedClue[]>(() =>
    visibleFragments.slice(0, 4).map((f, i) => ({
      instanceId: f.instanceId,
      x: 18 + (i % 2) * 44,
      y: 26 + Math.floor(i / 2) * 44,
    }))
  );
  const [links, setLinks] = useState<ClueLink[]>([]);
  const [linkMode, setLinkMode] = useState<'off' | 'support' | 'contradiction'>('off');
  const [linkStartId, setLinkStartId] = useState<string | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);

  const timelineSorted = useMemo(() => {
    return [...visibleFragments].sort(
      (a, b) => timestampSortValue(a.timestamp) - timestampSortValue(b.timestamp)
    );
  }, [visibleFragments]);

  if (!gameView.reconstruction || !gameView.scenario) return null;

  const isConfirmed = gameView.reconstruction.confirmedBy.includes(gameView.me.userId);

  const addPin = (instanceId: string, x?: number, y?: number) => {
    setPins((prev) => {
      if (prev.some((p) => p.instanceId === instanceId)) {
        if (x !== undefined && y !== undefined) {
          return prev.map((p) => (p.instanceId === instanceId ? { ...p, x, y } : p));
        }
        return prev;
      }
      const idx = prev.length;
      return [
        ...prev,
        {
          instanceId,
          x: x ?? (22 + (idx % 3) * 28),
          y: y ?? (26 + (Math.floor(idx / 3) % 2) * 42),
        },
      ];
    });
  };

  const removePin = (instanceId: string) => {
    setPins((prev) => prev.filter((p) => p.instanceId !== instanceId));
    setLinks((prev) => prev.filter((l) => l.from !== instanceId && l.to !== instanceId));
    if (linkStartId === instanceId) setLinkStartId(null);
  };

  const handlePinClick = (instanceId: string) => {
    if (linkMode === 'off') {
      onInspectFragment(instanceId);
      return;
    }
    if (!linkStartId) {
      setLinkStartId(instanceId);
      return;
    }
    if (linkStartId === instanceId) {
      setLinkStartId(null);
      return;
    }
    const existing = links.find(
      (l) =>
        (l.from === linkStartId && l.to === instanceId) ||
        (l.from === instanceId && l.to === linkStartId)
    );
    if (!existing) {
      setLinks((prev) => [
        ...prev,
        { id: `${linkStartId}-${instanceId}`, from: linkStartId, to: instanceId, kind: linkMode },
      ]);
    } else {
      setLinks((prev) =>
        prev.map((l) => (l.id === existing.id ? { ...l, kind: linkMode } : l))
      );
    }
    setLinkStartId(null);
  };

  const handleBoardDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const id = draggedId || e.dataTransfer.getData('text/plain');
    if (!id) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(10, Math.min(90, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(14, Math.min(86, ((e.clientY - rect.top) / rect.height) * 100));
    addPin(id, x, y);
    setDraggedId(null);
  };

  return (
    <div
      className="pointer-events-auto flex max-h-full w-full max-w-5xl flex-col overflow-hidden rounded-lg border border-cyan-500/45 shadow-2xl"
      style={{ backgroundColor: 'rgba(7, 11, 20, 0.96)' }}
    >
      {/* Header + Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-3.5">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-100 md:text-xl">
            Collaborative Reconstruction Board
          </h2>
          <p className="text-xs text-slate-400">
            Link evidence, verify the timeline, vote on the 5 answers, and confirm. ({gameView.reconstruction.confirmedBy.length}/{gameView.players.length} confirmed)
          </p>
        </div>
        <button
          onClick={() => onConfirm(!isConfirmed)}
          className={`inline-flex items-center gap-1.5 rounded-md px-4 py-2 text-xs font-semibold transition-colors ${
            isConfirmed
              ? 'border border-emerald-500/60 bg-emerald-500/20 text-emerald-300'
              : 'bg-cyan-500 text-slate-950 hover:bg-cyan-400'
          }`}
        >
          <CheckCircle2 className="h-4 w-4" />
          {isConfirmed ? 'Confirmed (Undo)' : 'Confirm & Lock Board'}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1 border-b border-slate-800 bg-slate-950/60 px-5 py-2">
        {([
          ['slots', 'Votes & Final Verdict', Layers],
          ['pinboard', 'Evidence Pinboard & Links', GitBranch],
          ['timeline', 'Chronological Timeline', Clock],
        ] as const).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setActiveTab(key)}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors ${
              activeTab === key
                ? 'bg-cyan-500/20 text-cyan-200'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto archive-scroll p-4 md:p-5">
        {activeTab === 'slots' && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {RECONSTRUCTION_SLOTS.map((slot: ReconstructionSlot) => {
              const slotState = gameView.reconstruction!.slots[slot];
              const options = gameView.scenario!.options[slot];
              return (
                <div key={slot} className="rounded-md border border-slate-800 bg-slate-950/65 p-3">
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
                          onClick={() => (prop ? onVote(slot, opt.id) : onPropose(slot, opt.id))}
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
            <div className="rounded-md border border-red-500/40 bg-slate-950/75 p-3">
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
                      onClick={() => onToggleAccuse(p.userId)}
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
                onClick={() => onAccuseSubmit(accuseDraft)}
                className="mt-3 w-full rounded bg-red-500/85 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-red-500 disabled:opacity-40"
              >
                Submit Secret Accusation
              </button>
            </div>
          </div>
        )}

        {activeTab === 'pinboard' && (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-[220px_1fr]">
            {/* Unpinned / Available Clue Palette */}
            <div className="space-y-2 rounded-md border border-slate-800 bg-slate-950/70 p-2.5">
              <p className="font-mono-tab text-[10px] uppercase tracking-wider text-slate-400">
                Drag or Click to Pin
              </p>
              <div className="max-h-72 space-y-1.5 overflow-y-auto archive-scroll pr-1">
                {visibleFragments.map((frag) => {
                  const isPinned = pins.some((p) => p.instanceId === frag.instanceId);
                  return (
                    <button
                      key={frag.instanceId}
                      draggable
                      onDragStart={(e) => {
                        setDraggedId(frag.instanceId);
                        e.dataTransfer.setData('text/plain', frag.instanceId);
                      }}
                      onClick={() => addPin(frag.instanceId)}
                      className={`w-full rounded border px-2 py-1.5 text-left text-[11px] transition-colors ${
                        isPinned
                          ? 'border-cyan-500/40 bg-cyan-950/30 text-cyan-200'
                          : 'border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <span className="font-mono-tab text-[10px] text-slate-400">
                        {frag.key} · {frag.timestamp}
                      </span>
                      <p className="truncate font-medium">{frag.title}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Interactive SVG-Linked Evidence Board Canvas */}
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setLinkMode(linkMode === 'support' ? 'off' : 'support');
                    setLinkStartId(null);
                  }}
                  className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 ${
                    linkMode === 'support'
                      ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                      : 'border-slate-700 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <Link2 className="h-3.5 w-3.5" />
                  Link Support
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLinkMode(linkMode === 'contradiction' ? 'off' : 'contradiction');
                    setLinkStartId(null);
                  }}
                  className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 ${
                    linkMode === 'contradiction'
                      ? 'border-red-400 bg-red-500/20 text-red-200'
                      : 'border-slate-700 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Flag Contradiction
                </button>
                {links.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setLinks([])}
                    className="ml-auto inline-flex items-center gap-1 rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-400 hover:text-slate-100"
                  >
                    <Trash2 className="h-3 w-3" />
                    Clear Links ({links.length})
                  </button>
                )}
              </div>

              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={handleBoardDrop}
                className="relative h-[340px] w-full overflow-hidden rounded-md border border-slate-700 bg-[#050a14]"
                style={{
                  backgroundImage:
                    'radial-gradient(rgba(148,163,184,0.14) 1px, transparent 1px)',
                  backgroundSize: '24px 24px',
                }}
              >
                <svg className="pointer-events-none absolute inset-0 h-full w-full">
                  {links.map((lk) => {
                    const a = pins.find((p) => p.instanceId === lk.from);
                    const b = pins.find((p) => p.instanceId === lk.to);
                    if (!a || !b) return null;
                    return (
                      <line
                        key={lk.id}
                        x1={`${a.x}%`}
                        y1={`${a.y}%`}
                        x2={`${b.x}%`}
                        y2={`${b.y}%`}
                        stroke={lk.kind === 'contradiction' ? '#f87171' : '#22d3ee'}
                        strokeWidth={2.5}
                        strokeDasharray={lk.kind === 'contradiction' ? '7 5' : undefined}
                      />
                    );
                  })}
                </svg>

                {pins.map((pin) => {
                  const frag = visibleFragments.find((f) => f.instanceId === pin.instanceId);
                  if (!frag) return null;
                  const thumb = resolveEvidenceImageUrl(frag.media?.mediaKey, frag.media?.mediaUrl);
                  const isStart = linkStartId === pin.instanceId;
                  return (
                    <div
                      key={pin.instanceId}
                      draggable
                      onDragStart={(e) => {
                        setDraggedId(pin.instanceId);
                        e.dataTransfer.setData('text/plain', pin.instanceId);
                      }}
                      onClick={() => handlePinClick(pin.instanceId)}
                      style={{
                        left: `${pin.x}%`,
                        top: `${pin.y}%`,
                        transform: 'translate(-50%, -50%)',
                      }}
                      className={`absolute w-36 cursor-pointer overflow-hidden rounded border bg-slate-950/95 shadow-lg transition-colors ${
                        isStart
                          ? 'border-amber-300 ring-2 ring-amber-400/50'
                          : 'border-slate-600 hover:border-cyan-400'
                      }`}
                    >
                      {thumb && (
                        <img
                          src={thumb}
                          alt={frag.title}
                          referrerPolicy="no-referrer"
                          className="h-14 w-full object-cover"
                        />
                      )}
                      <div className="p-1.5">
                        <div className="flex items-center justify-between font-mono-tab text-[9px] text-cyan-400">
                          <span>{frag.key}</span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              removePin(pin.instanceId);
                            }}
                            className="text-slate-500 hover:text-red-400"
                            aria-label={`Remove ${frag.key}`}
                          >
                            ×
                          </button>
                        </div>
                        <p className="truncate text-[10px] font-medium text-slate-100">{frag.title}</p>
                      </div>
                    </div>
                  );
                })}

                {pins.length === 0 && (
                  <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-slate-500">
                    Drag clues here to connect supporting evidence or flag contradictions.
                  </p>
                )}
              </div>
              {linkMode !== 'off' && (
                <p className="text-[11px] text-amber-200">
                  {linkStartId
                    ? 'Now click a second pinned clue to complete the link.'
                    : `Click two pinned clues to add a ${linkMode} line.`}
                </p>
              )}
            </div>
          </div>
        )}

        {activeTab === 'timeline' && (
          <div className="relative space-y-2.5 pl-5 before:absolute before:bottom-2 before:left-2 before:top-2 before:w-px before:bg-slate-700">
            {timelineSorted.map((frag) => (
              <button
                key={frag.instanceId}
                type="button"
                onClick={() => onInspectFragment(frag.instanceId)}
                className="relative flex w-full flex-col rounded-md border border-slate-800 bg-slate-950/75 px-3.5 py-2.5 text-left transition-colors hover:border-cyan-400/70 sm:flex-row sm:items-center sm:justify-between"
              >
                <span className="absolute -left-[15px] top-4 h-2.5 w-2.5 rounded-full border border-cyan-300 bg-slate-950" />
                <div>
                  <span className="font-mono-tab text-[11px] font-semibold text-cyan-400">
                    {frag.timestamp} · {frag.key} · {frag.type}
                  </span>
                  <p className="text-xs font-medium text-slate-100">{frag.title}</p>
                  <p className="mt-0.5 line-clamp-1 text-[11px] text-slate-400">{frag.content}</p>
                </div>
                {frag.verificationVerdict && (
                  <span
                    className={`mt-1 font-mono-tab text-[10px] font-semibold sm:mt-0 sm:ml-3 ${
                      frag.verificationVerdict === 'AUTHENTIC'
                        ? 'text-emerald-400'
                        : frag.verificationVerdict === 'ALTERED'
                          ? 'text-red-400'
                          : 'text-amber-300'
                    }`}
                  >
                    {frag.verificationVerdict}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
