import React, { useEffect, useState } from 'react';
import { X, RefreshCw, LogOut } from 'lucide-react';
import { useAppStore, type QualityLevel } from '@/lib/store';
import { AVATAR_COLORS } from '@/shared/engine';
import type { DistributionMode, MatchLength, RoomVisibility } from '@/shared/types';

export const Modals: React.FC = () => {
  const {
    activeModal,
    setActiveModal,
    user,
    scenarios,
    publicRooms,
    fetchPublicRooms,
    register,
    login,
    continueAsGuest,
    logout,
    updateProfile,
    createRoom,
    joinRoom,
    audioSettings,
    updateAudio,
    quality,
    setQuality,
    reducedMotion,
    setReducedMotion,
  } = useAppStore();

  // Auth form
  const [authMode, setAuthMode] = useState<'login' | 'register'>('register');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [guestName, setGuestName] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Create room form
  const [scenarioSlug, setScenarioSlug] = useState('memory-zero');
  const [visibility, setVisibility] = useState<RoomVisibility>('public');
  const [maxPlayers, setMaxPlayers] = useState(6);
  const [rounds, setRounds] = useState<1 | 3>(1);
  const [matchLength, setMatchLength] = useState<MatchLength>('normal');
  const [distribution, setDistribution] = useState<DistributionMode>('normal');

  // Join room form
  const [joinCode, setJoinCode] = useState('');

  // Profile form
  const [profName, setProfName] = useState('');
  const [profColor, setProfColor] = useState(AVATAR_COLORS[0]);
  const [profErr, setProfErr] = useState<string | null>(null);

  useEffect(() => {
    if (activeModal === 'join') {
      fetchPublicRooms();
    }
    if (activeModal === 'profile' && user) {
      setProfName(user.displayName);
      setProfColor(user.avatarColor);
      setProfErr(null);
    }
    if (activeModal === 'auth') {
      setAuthError(null);
    }
  }, [activeModal, user, fetchPublicRooms]);

  if (activeModal === 'none') return null;

  const close = () => setActiveModal('none');

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setAuthError(null);
    const err =
      authMode === 'register'
        ? await register(email, displayName, password)
        : await login(email, password);
    setSubmitting(false);
    if (err) setAuthError(err);
  };

  const handleGuestContinue = async () => {
    setSubmitting(true);
    setAuthError(null);
    const err = await continueAsGuest(guestName || undefined);
    setSubmitting(false);
    if (err) setAuthError(err);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    await createRoom({ scenarioSlug, visibility, maxPlayers, rounds, matchLength, distribution });
    setSubmitting(false);
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    setSubmitting(true);
    await joinRoom(joinCode);
    setSubmitting(false);
  };

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const err = await updateProfile(profName, profColor);
    setSubmitting(false);
    if (err) setProfErr(err);
    else close();
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(3, 6, 12, 0.78)' }}
      onClick={close}
    >
      <div
        className="relative max-h-[88vh] w-full max-w-lg overflow-y-auto archive-scroll rounded-lg border border-slate-700/80 p-6 text-slate-100"
        style={{ backgroundColor: 'rgba(10, 15, 26, 0.96)' }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <button
          onClick={close}
          className="absolute right-4 top-4 rounded p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          aria-label="Close dialog"
        >
          <X className="h-4 w-4" />
        </button>

        {activeModal === 'auth' && (
          <div>
            <h2 className="font-display text-2xl font-semibold tracking-wide text-slate-100">
              {authMode === 'register' ? 'Create Account' : 'Sign In'}
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              An account is required to join multiplayer rooms and save your record.
            </p>

            <div className="mt-5 flex gap-1 rounded-md border border-slate-800 bg-slate-950/60 p-1">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('register');
                  setAuthError(null);
                }}
                className={`flex-1 rounded px-3 py-1.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  authMode === 'register' ? 'bg-cyan-500/20 text-cyan-200' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Register
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  setAuthError(null);
                }}
                className={`flex-1 rounded px-3 py-1.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  authMode === 'login' ? 'bg-cyan-500/20 text-cyan-200' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Sign In
              </button>
            </div>

            <form onSubmit={handleAuthSubmit} className="mt-5 space-y-4">
              {authMode === 'register' && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">Display Name</label>
                  <input
                    required
                    minLength={2}
                    maxLength={28}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g. Dr. Vega"
                    className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                </div>
              )}
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">Email</label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="agent@archive.org"
                  className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">Password</label>
                <input
                  required
                  type="password"
                  minLength={authMode === 'register' ? 6 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                />
              </div>
              {authError && <p className="text-sm text-red-400">{authError}</p>}
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-md bg-cyan-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-cyan-400 disabled:opacity-60"
              >
                {submitting ? 'Please wait…' : authMode === 'register' ? 'Create Account' : 'Sign In'}
              </button>
            </form>

            <div className="mt-5 border-t border-slate-800 pt-4">
              <p className="mb-2 text-xs text-slate-400">
                Want to jump right in? Play immediately with a temporary guest account.
              </p>
              <div className="flex gap-2">
                <input
                  maxLength={28}
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="Optional nickname"
                  className="min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleGuestContinue}
                  className="shrink-0 rounded-md border border-cyan-500/60 bg-cyan-500/15 px-4 py-2 text-sm font-medium text-cyan-200 transition-colors hover:bg-cyan-500/25 disabled:opacity-60"
                >
                  Continue as Guest
                </button>
              </div>
            </div>
          </div>
        )}

        {activeModal === 'create' && (
          <form onSubmit={handleCreateSubmit} className="space-y-4">
            <div>
              <h2 className="font-display text-2xl font-semibold tracking-wide text-slate-100">Create Room</h2>
              <p className="mt-1 text-sm text-slate-400">Configure the match before inviting 4–10 players.</p>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Scenario</label>
              <select
                value={scenarioSlug}
                onChange={(e) => setScenarioSlug(e.target.value)}
                className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
              >
                {scenarios.map((s) => (
                  <option key={s.slug} value={s.slug}>
                    {s.title} ({s.difficulty})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">Visibility</label>
                <select
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as RoomVisibility)}
                  className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
                >
                  <option value="public">Public</option>
                  <option value="private">Private (code only)</option>
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">Max Players</label>
                <select
                  value={maxPlayers}
                  onChange={(e) => setMaxPlayers(Number(e.target.value))}
                  className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
                >
                  {[4, 5, 6, 7, 8, 9, 10].map((n) => (
                    <option key={n} value={n}>
                      {n} players
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">Rounds</label>
                <select
                  value={rounds}
                  onChange={(e) => setRounds(Number(e.target.value) as 1 | 3)}
                  className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
                >
                  <option value={1}>1 Round</option>
                  <option value={3}>3 Rounds</option>
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">Match Length</label>
                <select
                  value={matchLength}
                  onChange={(e) => setMatchLength(e.target.value as MatchLength)}
                  className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
                >
                  <option value="short">Short (0.7x)</option>
                  <option value="normal">Normal (1.0x)</option>
                  <option value="long">Long (1.4x)</option>
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">Distribution</label>
                <select
                  value={distribution}
                  onChange={(e) => setDistribution(e.target.value as DistributionMode)}
                  className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
                >
                  <option value="normal">Normal</option>
                  <option value="chaotic">Chaotic</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-md bg-cyan-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-cyan-400 disabled:opacity-60"
            >
              {submitting ? 'Creating…' : 'Create Room'}
            </button>
          </form>
        )}

        {activeModal === 'join' && (
          <div className="space-y-5">
            <div>
              <h2 className="font-display text-2xl font-semibold tracking-wide text-slate-100">Join Room</h2>
              <p className="mt-1 text-sm text-slate-400">Enter a 6-character code or pick a public lobby.</p>
            </div>

            <form onSubmit={handleJoinSubmit} className="flex gap-2">
              <input
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="ROOM CODE"
                maxLength={10}
                className="font-mono-tab flex-1 rounded-md border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm uppercase tracking-widest text-slate-100 placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
              />
              <button
                type="submit"
                disabled={submitting || !joinCode.trim()}
                className="rounded-md bg-cyan-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-cyan-400 disabled:opacity-60 whitespace-nowrap"
              >
                Join
              </button>
            </form>

            <div className="border-t border-slate-800 pt-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-medium text-slate-400">Public Rooms</span>
                <button
                  type="button"
                  onClick={() => fetchPublicRooms()}
                  className="inline-flex items-center gap-1.5 text-xs text-cyan-400 hover:text-cyan-300"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Refresh
                </button>
              </div>
              {publicRooms.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-500">No public rooms open right now.</p>
              ) : (
                <div className="divide-y divide-slate-800">
                  {publicRooms.map((r) => (
                    <div key={r.code} className="flex items-center justify-between py-2.5">
                      <div>
                        <p className="text-sm font-medium text-slate-100">
                          {r.scenarioTitle}{' '}
                          <span className="font-mono-tab text-xs text-slate-400">· {r.code}</span>
                        </p>
                        <p className="text-xs text-slate-400">
                          Host: {r.hostName} · {r.playerCount}/{r.maxPlayers} players
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={r.phase !== 'lobby' || r.playerCount >= r.maxPlayers}
                        onClick={() => joinRoom(r.code)}
                        className="rounded border border-slate-700 px-3 py-1.5 text-xs font-medium text-cyan-300 transition-colors hover:border-cyan-400 hover:bg-cyan-500/10 disabled:opacity-40 whitespace-nowrap"
                      >
                        {r.phase === 'lobby' ? 'Join' : 'In Progress'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {activeModal === 'how-to-play' && (
          <div className="space-y-4 text-sm leading-relaxed text-slate-300">
            <h2 className="font-display text-2xl font-semibold tracking-wide text-slate-100">How to Play</h2>
            <p>
              MEMORY LEAK is a 4–10 player psychological mystery set inside an underground archive.
              Every player receives private memory fragments from the same incident—but at least one
              operative is <span className="font-medium text-red-400">Corrupted</span>.
            </p>
            <div className="space-y-2 border-t border-slate-800 pt-3">
              <p><strong className="text-slate-100">Investigators:</strong> Inspect, share, and trade fragments to piece together what actually happened.</p>
              <p><strong className="text-amber-300">Archivist (6+ players):</strong> Can verify up to 2 fragments per round to reveal AUTHENTIC, ALTERED, or INCONCLUSIVE.</p>
              <p><strong className="text-red-400">Corrupted:</strong> Know fellow Corrupted operatives and have a private channel during Discussion. Win by keeping the team score below 70 or evading accusation.</p>
            </div>
            <div className="space-y-1.5 border-t border-slate-800 pt-3 text-xs text-slate-400">
              <p>Phases: Roles → Exploration → Discussion → Distortion (1 event) → Final Investigation → Reconstruction → Results.</p>
              <p>Scoring (100 pts max): Incident 30 · Location 15 · Sequence 20 · Identities 15 · Corrupted Fragment 20.</p>
              <p>Win Condition: Investigators win only if the board scores at least 70/100 AND the top accused player(s) are all Corrupted (ties count as a miss).</p>
            </div>
          </div>
        )}

        {activeModal === 'profile' && user && (
          <div className="space-y-5">
            <div>
              <h2 className="font-display text-2xl font-semibold tracking-wide text-slate-100">
                {user.isGuest ? 'Guest Profile' : 'Profile'}
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                {user.isGuest ? 'Temporary guest session — progress resets when you sign out.' : user.email}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-4 border-y border-slate-800 py-3 text-center">
              <div>
                <p className="font-mono-tab text-xl font-semibold text-slate-100">{user.stats.played}</p>
                <p className="text-xs text-slate-400">Played</p>
              </div>
              <div>
                <p className="font-mono-tab text-xl font-semibold text-cyan-300">{user.stats.wins}</p>
                <p className="text-xs text-slate-400">Wins</p>
              </div>
              <div>
                <p className="font-mono-tab text-xl font-semibold text-amber-300">
                  {user.stats.played > 0 ? Math.round((user.stats.wins / user.stats.played) * 100) : 0}%
                </p>
                <p className="text-xs text-slate-400">Win Rate</p>
              </div>
            </div>

            <form onSubmit={handleProfileSave} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">Display Name</label>
                <input
                  required
                  minLength={2}
                  maxLength={28}
                  value={profName}
                  onChange={(e) => setProfName(e.target.value)}
                  className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">Avatar Signal Color</label>
                <div className="flex flex-wrap gap-2">
                  {AVATAR_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setProfColor(hex)}
                      className={`h-8 w-8 rounded-full border-2 transition-transform ${
                        profColor === hex ? 'scale-110 border-white' : 'border-transparent opacity-75 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: hex }}
                      aria-label={`Select color ${hex}`}
                    />
                  ))}
                </div>
              </div>
              {profErr && <p className="text-sm text-red-400">{profErr}</p>}
              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => logout()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 px-3 py-2 text-xs font-medium text-slate-300 hover:border-red-500/60 hover:text-red-300"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-md bg-cyan-500 px-5 py-2 text-sm font-semibold text-slate-950 hover:bg-cyan-400"
                >
                  Save Profile
                </button>
              </div>
            </form>
          </div>
        )}

        {activeModal === 'settings' && (
          <div className="space-y-5">
            <h2 className="font-display text-2xl font-semibold tracking-wide text-slate-100">Settings</h2>

            <div className="space-y-3 border-b border-slate-800 pb-4">
              <p className="text-xs font-medium text-slate-400">Audio Levels</p>
              {(['master', 'music', 'effects', 'voice'] as const).map((key) => (
                <div key={key} className="flex items-center gap-4">
                  <label className="w-20 text-sm capitalize text-slate-300">{key}</label>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(audioSettings[key] * 100)}
                    onChange={(e) => updateAudio({ [key]: Number(e.target.value) / 100 })}
                    className="flex-1 accent-cyan-400"
                  />
                  <span className="font-mono-tab w-10 text-right text-xs text-slate-400">
                    {Math.round(audioSettings[key] * 100)}%
                  </span>
                </div>
              ))}
            </div>

            <div className="space-y-3">
              <p className="text-xs font-medium text-slate-400">Graphics & Motion</p>
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-300">Rendering Quality</span>
                <div className="flex gap-1 rounded-md border border-slate-800 bg-slate-950 p-1">
                  {(['low', 'medium', 'high'] as QualityLevel[]).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => setQuality(q)}
                      className={`rounded px-3 py-1 text-xs font-medium capitalize transition-colors ${
                        quality === q ? 'bg-cyan-500/20 text-cyan-200' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
              <label className="flex cursor-pointer items-center justify-between">
                <span className="text-sm text-slate-300">Reduced Motion</span>
                <input
                  type="checkbox"
                  checked={reducedMotion}
                  onChange={(e) => setReducedMotion(e.target.checked)}
                  className="h-4 w-4 accent-cyan-400"
                />
              </label>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
