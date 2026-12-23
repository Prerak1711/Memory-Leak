import React, { useState } from 'react';
import { MapPin, MessageSquare, X } from 'lucide-react';
import type { CharacterDossier, InvestigationLocationId } from '@/shared/types';
import { INVESTIGATION_LOCATIONS } from '@/shared/scenarioMedia';
import { buildCharacterPortraitUrl } from '@/lib/evidenceMedia';

interface CharacterDialogueModalProps {
  characters: CharacterDossier[];
  activeLocation: InvestigationLocationId;
  onNavigateLocation: (loc: InvestigationLocationId) => void;
  onClose: () => void;
}

export const CharacterDialogueModal: React.FC<CharacterDialogueModalProps> = ({
  characters,
  activeLocation,
  onNavigateLocation,
  onClose,
}) => {
  const [selectedId, setSelectedId] = useState<string>(characters[0]?.id ?? '');
  const [askedByChar, setAskedByChar] = useState<Record<string, number[]>>({});

  if (characters.length === 0) return null;
  const current = characters.find((c) => c.id === selectedId) ?? characters[0];
  const locMeta = INVESTIGATION_LOCATIONS.find((l) => l.id === current.locationId);
  const asked = askedByChar[current.id] ?? [];

  const handleAsk = (idx: number) => {
    setAskedByChar((prev) => {
      const list = prev[current.id] ?? [];
      if (list.includes(idx)) return prev;
      return { ...prev, [current.id]: [...list, idx] };
    });
  };

  return (
    <div
      className="pointer-events-auto relative flex max-h-full w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-cyan-500/45 shadow-2xl"
      style={{ backgroundColor: 'rgba(6, 10, 18, 0.97)' }}
      role="dialog"
      aria-label="Witness Questioning"
    >
      <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3">
        <div>
          <p className="font-mono-tab text-[10px] uppercase tracking-wider text-cyan-400">
            Personnel Dossiers · Witness Interviews
          </p>
          <h3 className="font-display text-lg font-semibold text-slate-100">
            Question Facility Staff
          </h3>
        </div>
        <button
          onClick={onClose}
          className="rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          aria-label="Close witness questioning"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="grid flex-1 grid-cols-1 overflow-y-auto archive-scroll sm:grid-cols-[210px_1fr]">
        {/* Character Roster */}
        <div className="border-b border-slate-800 bg-slate-950/60 p-2 sm:border-b-0 sm:border-r">
          {characters.map((ch) => {
            const active = ch.id === current.id;
            const atHere = ch.locationId === activeLocation;
            return (
              <button
                key={ch.id}
                onClick={() => setSelectedId(ch.id)}
                className={`mb-1.5 flex w-full items-center gap-2.5 rounded-md border p-2 text-left transition-colors ${
                  active
                    ? 'border-cyan-400/70 bg-cyan-500/15 text-slate-100'
                    : 'border-transparent hover:border-slate-700 hover:bg-slate-900/70 text-slate-300'
                }`}
              >
                <img
                  src={buildCharacterPortraitUrl(ch.name, ch.accentColor)}
                  alt={ch.name}
                  className="h-9 w-9 shrink-0 rounded border border-slate-700 object-cover"
                />
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold">{ch.name}</p>
                  <p className="truncate text-[10px] text-slate-400">
                    {atHere ? 'In this sector' : ch.roleTitle}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Selected Character Dossier & Q&A */}
        <div className="space-y-4 p-4">
          <div className="flex flex-wrap items-start gap-4">
            <img
              src={buildCharacterPortraitUrl(current.name, current.accentColor)}
              alt={current.name}
              className="h-20 w-20 shrink-0 rounded-md border border-slate-700 object-cover"
            />
            <div className="min-w-0 flex-1">
              <p className="font-mono-tab text-[10px] text-cyan-400">{current.clearance}</p>
              <h4 className="font-display text-xl font-bold text-slate-100">{current.name}</h4>
              <p className="text-xs text-slate-400">{current.roleTitle}</p>
              <button
                onClick={() => {
                  onNavigateLocation(current.locationId);
                  onClose();
                }}
                className="mt-2 inline-flex items-center gap-1 rounded border border-slate-700 px-2.5 py-1 text-[11px] text-cyan-300 hover:border-cyan-400"
              >
                <MapPin className="h-3 w-3" />
                Visit {locMeta?.shortName ?? current.locationId}
              </button>
            </div>
          </div>

          <div className="rounded-md border border-slate-800 bg-slate-950/70 p-3 text-xs">
            <p className="font-mono-tab text-[10px] uppercase tracking-wider text-slate-400">
              Stated Alibi
            </p>
            <p className="mt-1 leading-relaxed text-slate-200">{current.alibi}</p>
            <p className="mt-2 text-[11px] text-slate-400">{current.bio}</p>
          </div>

          <div className="space-y-2">
            <p className="flex items-center gap-1.5 font-mono-tab text-[10px] uppercase tracking-wider text-slate-400">
              <MessageSquare className="h-3.5 w-3.5" />
              Interview Prompts
            </p>
            {current.dialogue.map((item, idx) => {
              const revealed = asked.includes(idx);
              return (
                <div
                  key={idx}
                  className="overflow-hidden rounded-md border border-slate-800 bg-slate-950/50"
                >
                  <button
                    type="button"
                    onClick={() => handleAsk(idx)}
                    className="flex w-full items-center justify-between px-3 py-2 text-left text-xs font-medium text-cyan-200 transition-colors hover:bg-slate-900/80"
                  >
                    <span>“{item.prompt}”</span>
                    <span className="font-mono-tab ml-2 shrink-0 text-[10px] text-slate-500">
                      {revealed ? 'LOGGED' : 'ASK'}
                    </span>
                  </button>
                  {revealed && (
                    <div className="border-t border-slate-800 bg-slate-900/60 px-3 py-2 text-xs leading-relaxed text-slate-200">
                      {item.answer}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
