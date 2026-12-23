import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { ArchiveScene, type SceneFragmentInput } from './components/ArchiveScene';
import { LobbyView } from './components/LobbyView';
import { MatchHUD } from './components/MatchHUD';
import { Modals } from './components/Modals';
import { useAppStore } from './lib/store';
import { audioManager } from './lib/audio';
import { resolveEvidenceImageUrl } from './lib/evidenceMedia';
import type { InvestigationLocationId } from './shared/types';

export function App() {
  const {
    user,
    gameView,
    bootstrap,
    setActiveModal,
    selectedFragmentId,
    setSelectedFragmentId,
    quality,
    reducedMotion,
    toasts,
    dismissToast,
    continueAsGuest,
    pushToast,
    voiceParticipants,
  } = useAppStore();

  const [activeLocation, setActiveLocation] = useState<InvestigationLocationId>('core-atrium');
  const [hoverPrompt, setHoverPrompt] = useState<string | null>(null);

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  const speakingUserIds = useMemo(
    () =>
      Object.entries(voiceParticipants)
        .filter(([, p]) => p.speaking)
        .map(([uid]) => uid),
    [voiceParticipants]
  );

  const sceneFragments: SceneFragmentInput[] = useMemo(() => {
    if (!gameView) return [];
    const seen = new Map<string, SceneFragmentInput>();
    for (const f of [...gameView.myFragments, ...gameView.sharedFragments]) {
      if (!seen.has(f.instanceId)) {
        const obscured = f.hiddenByDistortion || Boolean(f.obstructedReason);
        seen.set(f.instanceId, {
          instanceId: f.instanceId,
          title: f.title,
          key: f.key,
          type: f.type,
          mediaType: f.media?.mediaType,
          cameraId: f.media?.cameraId,
          imageUrl: obscured ? null : resolveEvidenceImageUrl(f.media?.mediaKey, f.media?.mediaUrl),
          shared: f.shared,
          obscured,
        });
      }
    }
    return Array.from(seen.values());
  }, [gameView]);

  const handleMenuAction = async (action: 'enter' | 'create' | 'join' | 'how-to-play' | 'profile' | 'settings') => {
    audioManager.startAmbience();
    if (action === 'how-to-play' || action === 'settings') {
      setActiveModal(action);
      return;
    }
    if (action === 'profile') {
      setActiveModal(user ? 'profile' : 'auth');
      return;
    }
    if (!user) {
      const err = await continueAsGuest();
      if (err) {
        pushToast(err, 'error');
        setActiveModal('auth');
        return;
      }
    }
    if (action === 'enter' || action === 'create') {
      setActiveModal('create');
    } else if (action === 'join') {
      setActiveModal('join');
    }
  };

  const slotStates = useMemo(() => {
    if (!gameView?.reconstruction) return [0, 0, 0, 0, 0];
    return ['incident', 'location', 'sequence', 'identities', 'corruptedEvidence'].map((slot) => {
      const s = gameView.reconstruction!.slots[slot as keyof typeof gameView.reconstruction.slots];
      return s?.leadingOptionId ? 1 : 0;
    });
  }, [gameView]);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#04070d] text-slate-100">
      {/* Persistent 3D Archive Canvas */}
      <ArchiveScene
        mode={gameView ? gameView.phase : 'menu'}
        players={gameView?.players ?? []}
        fragments={sceneFragments}
        selectedFragmentId={selectedFragmentId}
        activeLocation={activeLocation}
        speakingUserIds={speakingUserIds}
        distortionActive={Boolean(gameView?.phase === 'distortion')}
        quality={quality}
        reducedMotion={reducedMotion}
        slotStates={slotStates}
        onSelectFragment={(id) => {
          if (gameView && gameView.phase !== 'lobby' && gameView.phase !== 'roles') {
            setSelectedFragmentId(id);
          }
        }}
        onSelectLocation={(loc) => setActiveLocation(loc)}
        onHoverPrompt={setHoverPrompt}
      />

      {/* Main Menu Overlay */}
      {!gameView && (
        <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-6 md:p-10">
          {/* Minimal 3-Zone Top Bar */}
          <header className="pointer-events-auto flex items-center justify-between gap-8">
            <span className="font-display text-base font-bold tracking-[0.2em] text-slate-100 whitespace-nowrap shrink-0">
              MEMORY LEAK
            </span>

            <nav className="hidden md:flex items-center gap-6 text-sm text-slate-300">
              <button
                onClick={() => handleMenuAction('how-to-play')}
                className="transition-colors hover:text-cyan-300 whitespace-nowrap shrink-0"
              >
                How to Play
              </button>
              <button
                onClick={() => handleMenuAction('settings')}
                className="transition-colors hover:text-cyan-300 whitespace-nowrap shrink-0"
              >
                Settings
              </button>
              {user && (
                <button
                  onClick={() => handleMenuAction('profile')}
                  className="transition-colors hover:text-cyan-300 whitespace-nowrap shrink-0"
                >
                  Profile
                </button>
              )}
            </nav>

            <button
              onClick={() => (user ? setActiveModal('profile') : setActiveModal('auth'))}
              className="rounded-md border border-slate-700 px-4 py-2 text-xs font-medium text-slate-100 transition-colors hover:border-cyan-400 hover:text-cyan-200 whitespace-nowrap shrink-0"
              style={{ backgroundColor: 'rgba(9, 14, 24, 0.84)' }}
            >
              {user ? (user.isGuest ? `${user.displayName} · Guest` : user.displayName) : 'Sign In'}
            </button>
          </header>

          {/* Center-Left Cinematic Title & Menu Actions */}
          <main className="pointer-events-auto my-auto max-w-xl">
            <h1 className="font-display title-reveal text-5xl font-bold tracking-[0.16em] text-slate-50 sm:text-6xl">
              MEMORY LEAK
            </h1>
            <p className="mt-3 max-w-md text-base leading-relaxed text-slate-300">
              Everyone remembers something. Nobody remembers the truth.
            </p>

            <div className="mt-8 flex flex-wrap gap-3">
              <button
                onClick={() => handleMenuAction('enter')}
                className="rounded-md bg-cyan-500 px-6 py-3 text-sm font-semibold text-slate-950 transition-colors hover:bg-cyan-400 whitespace-nowrap"
              >
                Enter Archive
              </button>
              <button
                onClick={() => handleMenuAction('create')}
                className="rounded-md border border-slate-600 px-5 py-3 text-sm font-medium text-slate-100 transition-colors hover:border-cyan-400 hover:text-cyan-200 whitespace-nowrap"
                style={{ backgroundColor: 'rgba(9, 14, 24, 0.78)' }}
              >
                Create Room
              </button>
              <button
                onClick={() => handleMenuAction('join')}
                className="rounded-md border border-slate-600 px-5 py-3 text-sm font-medium text-slate-100 transition-colors hover:border-cyan-400 hover:text-cyan-200 whitespace-nowrap"
                style={{ backgroundColor: 'rgba(9, 14, 24, 0.78)' }}
              >
                Join Room
              </button>
            </div>

            <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-400 md:hidden">
              <button onClick={() => handleMenuAction('how-to-play')} className="hover:text-cyan-300">
                How to Play
              </button>
              <button onClick={() => handleMenuAction('profile')} className="hover:text-cyan-300">
                Profile
              </button>
              <button onClick={() => handleMenuAction('settings')} className="hover:text-cyan-300">
                Settings
              </button>
            </div>
          </main>

          {/* Subtle Bottom Line */}
          <footer className="flex items-center justify-between text-xs text-slate-500">
            <span>4–10 Players · Private & Public Rooms · 3 Scenarios</span>
          </footer>
        </div>
      )}

      {/* Lobby View */}
      {gameView && gameView.phase === 'lobby' && <LobbyView />}

      {/* Active Match HUD */}
      {gameView && gameView.phase !== 'lobby' && (
        <MatchHUD
          activeLocation={activeLocation}
          onSelectLocation={(loc) => {
            setActiveLocation(loc);
            setSelectedFragmentId(null);
          }}
          hoverPrompt={hoverPrompt}
        />
      )}

      {/* Modals */}
      <Modals />

      {/* Toast Notifications */}
      <div className="pointer-events-none fixed right-4 top-16 z-50 flex w-72 flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start justify-between gap-2 rounded-md border px-3 py-2 text-xs ${
              t.tone === 'error'
                ? 'border-red-500/60 text-red-200'
                : t.tone === 'success'
                  ? 'border-emerald-500/60 text-emerald-200'
                  : 'border-slate-700 text-slate-200'
            }`}
            style={{ backgroundColor: 'rgba(9, 14, 24, 0.96)' }}
          >
            <span>{t.text}</span>
            <button onClick={() => dismissToast(t.id)} className="text-slate-400 hover:text-slate-100" aria-label="Dismiss">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export default App;
