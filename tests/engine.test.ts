import { describe, it, expect } from 'vitest';
import {
  applyAction,
  createRoomState,
  getRoleDistribution,
  triggerDistortion,
  viewFor,
  type MatchState,
} from '../src/shared/engine';
import { getScenarioBySlug, validateAllScenarios } from '../src/shared/scenarios';
import { RoomSettingsSchema, type DistortionKind } from '../src/shared/types';

function makeLobbyWithPlayers(count: number, scenarioSlug = 'memory-zero'): MatchState {
  const settings = RoomSettingsSchema.parse({
    visibility: 'private',
    maxPlayers: 10,
    rounds: 1,
    matchLength: 'normal',
    distribution: 'normal',
    scenarioSlug,
  });
  const state = createRoomState('TEST01', { userId: 'u0', displayName: 'Player 0' }, settings);
  for (let i = 1; i < count; i++) {
    state.players.push({
      userId: `u${i}`,
      displayName: `Player ${i}`,
      avatarColor: '#22d3ee',
      seatIndex: i,
      ready: true,
      connected: true,
      disconnectedAt: null,
      role: null,
      verificationsLeft: 0,
      verifiedInstances: {},
    });
  }
  state.players[0].ready = true;
  return state;
}

describe('Scenario validation', () => {
  it('validates all 3 built-in scenarios', () => {
    const results = validateAllScenarios();
    expect(results.length).toBe(3);
    for (const r of results) {
      expect(r.errors, `${r.slug} errors`).toEqual([]);
      expect(r.valid).toBe(true);
    }
  });
});

describe('Role distributions', () => {
  it('matches exact role counts for 4 to 10 players', () => {
    const expected: Record<number, { inv: number; arch: number; cor: number }> = {
      4: { inv: 3, arch: 0, cor: 1 },
      5: { inv: 4, arch: 0, cor: 1 },
      6: { inv: 4, arch: 1, cor: 1 },
      7: { inv: 5, arch: 1, cor: 1 },
      8: { inv: 5, arch: 1, cor: 2 },
      9: { inv: 6, arch: 1, cor: 2 },
      10: { inv: 7, arch: 1, cor: 2 },
    };
    for (const [countStr, exp] of Object.entries(expected)) {
      const roles = getRoleDistribution(Number(countStr));
      expect(roles.filter((r) => r === 'investigator').length).toBe(exp.inv);
      expect(roles.filter((r) => r === 'archivist').length).toBe(exp.arch);
      expect(roles.filter((r) => r === 'corrupted').length).toBe(exp.cor);
    }
  });
});

describe('Secrecy boundary in viewFor', () => {
  it('never leaks authenticity, truth, or other players roles before results', () => {
    const lobby = makeLobbyWithPlayers(8);
    const started = applyAction(lobby, { type: 'START_MATCH', actorId: 'u0', seed: 42 }, 1000);
    expect(started.ok).toBe(true);

    for (const p of started.state.players) {
      const v = viewFor(started.state, p.userId, 1000);
      const serialized = JSON.stringify(v);
      expect(serialized).not.toContain('"authenticity"');
      expect(serialized).not.toContain('"truth"');
      expect(v.results).toBeNull();
      // Players only see their own role
      expect(v.me.role).toBe(p.role);
      // Corrupted know fellow corrupted; others do not
      if (p.role === 'corrupted') {
        expect(v.me.fellowCorruptedIds.length).toBe(1);
      } else {
        expect(v.me.fellowCorruptedIds.length).toBe(0);
      }
    }
  });
});

describe('Distortion engine', () => {
  const kinds: DistortionKind[] = [
    'FORGOTTEN_FACE',
    'FALSE_TIMELINE',
    'ECHO',
    'MEMORY_SWAP',
    'BLACKOUT',
  ];

  it.each(kinds)('applies %s and prevents a second distortion', (kind) => {
    const lobby = makeLobbyWithPlayers(6);
    const started = applyAction(lobby, { type: 'START_MATCH', actorId: 'u0', seed: 99 }, 1000).state;
    const scenario = { ...getScenarioBySlug('memory-zero'), allowedDistortions: [kind] };

    triggerDistortion(started, scenario, 2000, 123);
    expect(started.distortion?.kind).toBe(kind);

    const firstTriggeredAt = started.distortion?.triggeredAt;
    triggerDistortion(started, scenario, 5000, 999);
    expect(started.distortion?.triggeredAt).toBe(firstTriggeredAt);
  });
});

describe('Full match scoring & accusation tie rule', () => {
  it('awards investigators win on 70+ score and exact accusation', () => {
    let s = makeLobbyWithPlayers(4);
    s = applyAction(s, { type: 'START_MATCH', actorId: 'u0', seed: 7 }, 1000).state;
    // Advance to reconstruction
    for (let i = 0; i < 5; i++) {
      s = applyAction(s, { type: 'ADVANCE_PHASE', actorId: 'u0', force: true }, 2000 + i).state;
    }
    expect(s.phase).toBe('reconstruction');
    const scen = getScenarioBySlug('memory-zero');
    const corrupted = s.players.find((p) => p.role === 'corrupted')!;
    const accuser = s.players.find((p) => p.userId !== corrupted.userId)!;

    // Propose & vote truth on all 5 slots (100 pts)
    for (const slot of ['incident', 'location', 'sequence', 'identities', 'corruptedEvidence'] as const) {
      s = applyAction(s, { type: 'RECON_PROPOSE', actorId: 'u0', slot, optionId: scen.truth[slot] }, 3000).state;
    }
    s = applyAction(s, { type: 'RECON_ACCUSE', actorId: accuser.userId, targetIds: [corrupted.userId] }, 3001).state;
    s = applyAction(s, { type: 'ADVANCE_PHASE', actorId: 'u0', force: true }, 4000).state;

    expect(s.phase).toBe('results');
    expect(s.results?.teamScore).toBe(100);
    expect(s.results?.accusationSucceeded).toBe(true);
    expect(s.results?.winner).toBe('investigators');
  });

  it('treats tie at accusation cut-off as a miss so corrupted win', () => {
    let s = makeLobbyWithPlayers(4);
    s = applyAction(s, { type: 'START_MATCH', actorId: 'u0', seed: 7 }, 1000).state;
    for (let i = 0; i < 5; i++) {
      s = applyAction(s, { type: 'ADVANCE_PHASE', actorId: 'u0', force: true }, 2000 + i).state;
    }
    const scen = getScenarioBySlug('memory-zero');
    for (const slot of ['incident', 'location', 'sequence', 'identities', 'corruptedEvidence'] as const) {
      s = applyAction(s, { type: 'RECON_PROPOSE', actorId: 'u0', slot, optionId: scen.truth[slot] }, 3000).state;
    }
    // Create a 1-1 tie
    s = applyAction(s, { type: 'RECON_ACCUSE', actorId: 'u0', targetIds: ['u1'] }, 3001).state;
    s = applyAction(s, { type: 'RECON_ACCUSE', actorId: 'u1', targetIds: ['u2'] }, 3002).state;
    s = applyAction(s, { type: 'ADVANCE_PHASE', actorId: 'u0', force: true }, 4000).state;

    expect(s.results?.teamScore).toBe(100);
    expect(s.results?.accusationTie).toBe(true);
    expect(s.results?.accusationSucceeded).toBe(false);
    expect(s.results?.winner).toBe('corrupted');
  });
});

describe('Forensic media metadata & distortion redaction', () => {
  it('hydrates structured media metadata and characters for all 3 scenarios without leaking truth', () => {
    for (const slug of ['memory-zero', 'the-missing-hour', 'room-404']) {
      const scen = getScenarioBySlug(slug);
      expect(scen.characters?.length ?? 0).toBeGreaterThanOrEqual(3);
      for (const f of scen.fragments) {
        expect(f.media?.mediaType, `${f.key} missing mediaType`).toBeTruthy();
      }
    }
    const mz = getScenarioBySlug('memory-zero');
    expect(mz.fragments.filter((f) => f.media?.mediaType === 'cctv').length).toBeGreaterThanOrEqual(3);
    expect(mz.fragments.filter((f) => f.media?.mediaType === 'image').length).toBeGreaterThanOrEqual(3);
    expect(mz.fragments.filter((f) => f.media?.mediaType === 'audio').length).toBeGreaterThanOrEqual(4);
    expect(mz.fragments.filter((f) => f.media?.mediaType === 'sensor').length).toBeGreaterThanOrEqual(3);
  });

  it('redacts media payload when a fragment is hidden by FORGOTTEN_FACE or BLACKOUT', () => {
    let s = makeLobbyWithPlayers(4);
    s = applyAction(s, { type: 'START_MATCH', actorId: 'u0', seed: 11 }, 1000).state;
    const mz = { ...getScenarioBySlug('memory-zero'), allowedDistortions: ['FORGOTTEN_FACE' as DistortionKind] };
    triggerDistortion(s, mz, 2000, 123);

    const hiddenFrag = s.fragments.find((f) => f.hiddenByDistortion);
    expect(hiddenFrag).toBeTruthy();
    const ownerId = hiddenFrag!.ownerIds[0];
    const v = viewFor(s, ownerId, 2000);
    const seen = v.myFragments.find((f) => f.instanceId === hiddenFrag!.instanceId);
    expect(seen?.hiddenByDistortion).toBe(true);
    expect(seen?.media).toBeUndefined();
    expect(JSON.stringify(v)).not.toContain('"contradictsKey"');
  });
});

