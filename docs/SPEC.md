# PROJECT: MEMORY LEAK
## Full-Scale 3D Multiplayer Psychological Mystery Game
### Implementation Master Specification

You are acting as a senior game developer, 3D technical artist, multiplayer systems architect, UI/UX designer and full-stack engineer.

Your assignment is to IMPLEMENT a complete, production-quality multiplayer browser game called **MEMORY LEAK**.

Do not merely create a design proposal, landing page, static prototype or UI mockup.

Build the actual playable game with functional multiplayer networking, real-time rooms, authentication, private player information, voice communication, 3D scenes, animations, sound effects, game mechanics and a complete backend.

You must inspect the available development environment and existing project before making changes.

---

# 1. GAME IDENTITY

Name: MEMORY LEAK

Tagline: Everyone remembers something. Nobody remembers the truth.

Genre:
- Psychological mystery
- Social deduction
- Multiplayer investigation
- Cooperative reconstruction
- Deception and strategy

Players: 4–10 per room.

Platform: Desktop and mobile browsers.

Multiplayer: Online private rooms with room codes.

Accounts: Mandatory registration and authentication.

Communication:
- Real-time text chat.
- Real-time voice chat.
- Private messages where permitted.
- Microphone mute/unmute controls.

Visual direction:
Dark cinematic science fiction, atmospheric environments, realistic materials, holographic interfaces, volumetric lighting, subtle glitch effects and immersive sound design.

The game must look and feel like an actual premium indie multiplayer game.

---

# 2. NON-NEGOTIABLE REQUIREMENTS

1. Implement real multiplayer functionality.
2. Implement real authentication and persistent player accounts.
3. Implement server-authoritative game logic.
4. Implement private roles and private memories.
5. Implement real-time text communication.
6. Implement actual voice communication using WebRTC infrastructure.
7. Build immersive 3D environments.
8. Implement animated transitions and environmental effects.
9. Implement all core gameplay mechanics.
10. Implement scoring and results.
11. Make the game responsive.
12. Test the application with multiple simultaneous players.

Never represent a simulated feature as a working feature.

If a service requires credentials, configure an environment variable and provide clear setup instructions. Do not hardcode secrets.

Do not leave core gameplay buttons as placeholders.

---

# 3. TECHNOLOGY STACK

Use a modular TypeScript architecture.

Frontend:
- React
- TypeScript
- Vite
- Tailwind CSS
- React Three Fiber
- Three.js
- Drei
- Framer Motion
- Zustand for client-side state

3D:
- Three.js
- React Three Fiber
- Drei
- GLTF/GLB assets
- PBR materials
- HDR environment lighting
- Shadow mapping
- Postprocessing
- Bloom
- Depth of field where performance allows
- Selective glitch effects

Backend:
- Node.js
- TypeScript
- Express or Fastify
- Socket.IO

Database:
- PostgreSQL
- Prisma ORM

Voice:
- LiveKit
- WebRTC
- Server-generated voice access tokens

Authentication:
- Secure account registration
- Email verification
- Login/logout
- Secure password hashing using Argon2id
- Session management
- Password reset

Deployment:
- Vercel for frontend
- Persistent Node.js hosting for backend
- Managed PostgreSQL
- LiveKit Cloud or self-hosted LiveKit

Use currently supported, compatible versions of all packages. Verify package compatibility before installation.

---

# 4. VISUAL ART DIRECTION AND 3D WORLD

This is one of the most important parts of the project.

Do not create a conventional flat dashboard and put a 3D background behind it.

The 3D environment must be integrated into the actual game experience.

## 4.1 Main environment: THE ARCHIVE

Build a large futuristic underground memory archive.

The environment should include:

- Massive dark architectural spaces.
- Floating holographic memory fragments.
- Glowing cyan data conduits.
- Red emergency lighting.
- Suspended digital panels.
- Glass surfaces.
- Metallic floors.
- Tall server structures.
- Mysterious corridors.
- Volumetric light beams.
- Floating particles.
- Animated digital projections.
- Distant architectural silhouettes.

Visual references:
Premium cinematic sci-fi environments, futuristic research facilities and mysterious digital archives.

Create a cohesive environment with consistent scale, materials and lighting.

## 4.2 Main menu 3D scene

Create a cinematic interactive main menu.

Scene:
A mysterious archive chamber with a massive floating memory core.

Animations:
- Slow camera movement.
- Floating memory fragments.
- Rotating holographic structures.
- Animated light beams.
- Subtle particles.
- Screen-space digital distortion.
- Pulsing memory core.
- Occasional distant electrical flashes.

Title:
MEMORY LEAK

The title should appear with a restrained digital glitch reveal.

Menu:
- ENTER ARCHIVE
- CREATE ROOM
- JOIN ROOM
- HOW TO PLAY
- PROFILE
- SETTINGS

Buttons must be functional.

## 4.3 Multiplayer lobby 3D scene

Create an immersive room inside the archive.

Players appear as holographic avatars or characters standing in designated positions.

Include:
- Up to ten player positions.
- Player names.
- Ready indicators.
- Host indicator.
- Animated player arrival.
- Player departure animation.
- Room identification display.
- Room code.
- Ambient lighting.

Players should visibly change appearance when their ready status changes.

## 4.4 Investigation scene

Build the main investigation environment.

The player should be able to inspect:

- Holographic photographs.
- Floating memory cards.
- Evidence records.
- Audio recordings.
- Timeline fragments.
- Digital documents.
- Corrupted memory fragments.

Use 3D object interaction with appropriate UI panels.

When a player selects an evidence object:
- Camera transitions toward the object.
- Object becomes highlighted.
- A detailed inspection panel appears.
- Evidence information is displayed.
- Player can close the panel and return to the main view.

## 4.5 Distortion scene

When the distortion phase begins, create a dramatic environmental transformation.

Possible effects:
- Sudden lighting failure.
- Red emergency lighting.
- Digital screen tearing.
- Floating objects changing position.
- Holograms breaking apart.
- Camera shake.
- Audio distortion.
- Glitch particles.
- Brief blackout.
- Recovery animation.

The selected distortion must visually correspond to the actual game event.

## 4.6 Reconstruction environment

Create a large holographic investigation table.

Players collaborate to arrange evidence and reconstruct the incident.

Include:
- A holographic timeline.
- Evidence cards.
- Character identities.
- Location markers.
- Incident sequence.
- Corruption indicators.
- Shared submission controls.

The interface must support mouse and touch interactions.

---

# 5. ANIMATION SYSTEM

Implement a consistent animation architecture.

Use Framer Motion for interface animation and Three.js animation systems for 3D.

Required animations:

Main menu:
- Cinematic title reveal.
- Holographic text transitions.
- Animated buttons.
- Background camera movement.
- Floating particles.

Lobby:
- Avatar arrival.
- Avatar departure.
- Ready state transitions.
- Player highlight effects.
- Room transition.

Gameplay:
- Memory fragment floating.
- Evidence card reveal.
- Evidence selection.
- Evidence transfer.
- Verification animation.
- Player notification.
- Timer transitions.

Distortion:
- Glitch transition.
- Lighting changes.
- Camera shake.
- Object displacement.
- Particle bursts.
- Audio transition.

Results:
- Truth reveal.
- Evidence reconstruction animation.
- Winning team presentation.
- Score count-up.
- Role reveal.
- Rematch transition.

Animations should feel cinematic, smooth and deliberate.

Avoid excessive animation that interferes with usability.

Respect reduced-motion preferences and provide sensible performance fallbacks.

---

# 6. GAMEPLAY RULES

Players are divided into three possible roles:

INVESTIGATORS
ARCHIVIST
CORRUPTED

Player distribution:

4 players: 3 Investigators, 1 Corrupted.
5 players: 4 Investigators, 1 Corrupted.
6 players: 4 Investigators, 1 Archivist, 1 Corrupted.
7 players: 5 Investigators, 1 Archivist, 1 Corrupted.
8 players: 5 Investigators, 1 Archivist, 2 Corrupted.
9 players: 6 Investigators, 1 Archivist, 2 Corrupted.
10 players: 7 Investigators, 1 Archivist, 2 Corrupted.

Two Corrupted players know each other.

All other roles remain secret.

## Investigator

Can:
- Inspect evidence.
- Share eligible memories.
- Trade eligible fragments.
- Discuss findings.
- Participate in reconstruction.

## Archivist

Can:
- Verify up to two eligible memory fragments.
- Receive authenticity information.
- Help the investigation.

Verification results:
- AUTHENTIC
- ALTERED
- INCONCLUSIVE

## Corrupted

Can:
- Receive misleading memories.
- Misrepresent evidence verbally.
- Trade eligible evidence.
- Influence discussion.
- Complete secret objectives.

Corrupted players cannot directly alter server data.

---

# 7. MATCH FLOW

Each match should have the following phases:

1. Role assignment: 45 seconds.
2. Memory exploration: 2 minutes.
3. Discussion: 3 minutes.
4. Memory distortion: 45 seconds.
5. Final investigation: 2 minutes.
6. Reconstruction: 90 seconds.
7. Results: 30 seconds.

Use authoritative server-side timers.

The client should display synchronized countdowns.

Players must receive phase change events from the server.

Do not trust client-side timers for game decisions.

---

# 8. MEMORY DISTORTION ENGINE

Exactly ONE major distortion per round.

Implement the following events:

FORGOTTEN FACE:
An identity memory becomes unavailable.

FALSE TIMELINE:
A timestamp becomes misleading.

ECHO:
A memory appears duplicated.

MEMORY SWAP:
Two eligible players exchange selected memory fragments.

BLACKOUT:
One evidence category becomes temporarily inaccessible.

The distortion engine must:
- Select one event on the server.
- Apply its effect to actual game state.
- Send appropriate public and private notifications.
- Prevent a second distortion from triggering.
- Record the event for the final reveal.

---

# 9. EVIDENCE SYSTEM

Evidence types:

- Visual memories.
- Audio memories.
- Written memories.
- Corrupted memories.

Evidence must be represented by structured scenario data.

Each fragment must contain:
- Unique ID.
- Type.
- Content.
- Authenticity status.
- Scenario relationship.
- Ownership.
- Visibility rules.
- Trade permissions.

The server maintains the original truth and actual evidence authenticity.

Do not expose authenticity to ordinary players.

Implement:
- Evidence inspection.
- Evidence sharing.
- Evidence trading.
- Evidence verification.
- Evidence history.
- Evidence locking when applicable.

---

# 10. COLLABORATIVE RECONSTRUCTION

This is the defining gameplay mechanic.

At the end of investigation, all players receive the shared reconstruction board.

The team must determine:

1. What happened?
2. Where did it happen?
3. Who was involved?
4. What was the correct sequence?
5. Which evidence was corrupted?

Players must collaboratively complete the board.

Any eligible player can propose changes.

All changes are synchronized.

The final submission requires confirmation.

The server compares the submitted answers with the original scenario truth.

Once submitted, answers are locked.

---

# 11. SCORING

Team score:

Correct incident: 30 points.
Correct location: 15 points.
Correct sequence: 20 points.
Correct identities: 15 points.
Correct corrupted evidence: 20 points.

Maximum: 100.

Add personal bonuses for:
- Successful verification.
- Useful evidence sharing.
- Correct secret objectives.
- Successful deception objectives.

Investigators and Archivist win if the reconstruction meets the required accuracy and the required Corrupted players are identified.

Corrupted win if the group fails either condition.

---

# 12. MULTIPLAYER ROOM SYSTEM

Implement:

CREATE ROOM
JOIN ROOM
LEAVE ROOM
ROOM CODE
PLAYER LIST
HOST MANAGEMENT
READY SYSTEM
ROOM SETTINGS
PLAYER RECONNECTION
HOST TRANSFER

Room configuration:

- Private or public.
- 4–10 players.
- 1, 3 or 5 rounds.
- Short, normal or long match settings.
- Normal or chaotic memory distribution.

Use unique room codes.

Only authenticated players can join.

Only the host can start the match.

Require every player to be ready.

Prevent joining after roles have been assigned.

---

# 13. TEXT AND VOICE COMMUNICATION

## Text chat

Implement:
- Real-time room chat.
- Player names and avatars.
- Message timestamps.
- System notifications.
- Private messages where permitted.
- Message history during the current match.

## Voice chat

Use LiveKit.

Implement:
- Join voice room.
- Leave voice room.
- Mute microphone.
- Unmute microphone.
- Participant list.
- Microphone status.
- Connection state.
- Voice reconnect.

The backend must generate voice access tokens.

Never expose LiveKit API secrets to clients.

Do not use fake audio controls.

---

# 14. AUTHENTICATION

Mandatory accounts.

Build:
- Registration.
- Login.
- Logout.
- Email verification.
- Password reset.
- Profile management.
- Persistent statistics.

Use secure password hashing.

Validate all input on the server.

Implement secure session management.

---

# 15. DATABASE AND BACKEND

Create a complete Prisma schema for:

User
GameRoom
RoomPlayer
GameMatch
PlayerRound
Scenario
MemoryFragment
PlayerMemory
DistortionEvent
Reconstruction
MatchResult
PlayerStatistics

Separate public, private and server-only state.

Server-only data must never be serialised into public socket messages.

Implement role-based permissions and phase validation.

All important game decisions must be made by the server.

---

# 16. SOCKET EVENT PROTOCOL

Implement a typed event protocol.

Room:
- room:create
- room:join
- room:leave
- room:ready
- room:start
- room:state
- room:player_joined
- room:player_left

Game:
- game:started
- game:phase_changed
- game:role_assigned
- game:results

Memory:
- memory:assigned
- memory:inspect
- memory:share
- memory:trade

Distortion:
- distortion:triggered

Archive:
- archive:verify
- archive:verification_result

Communication:
- chat:send
- chat:message
- voice:token_request

Reconstruction:
- reconstruction:update
- reconstruction:sync
- reconstruction:confirm
- reconstruction:submitted

Use schema validation for all incoming events.

Implement:
- Authentication checks.
- Room membership checks.
- Phase checks.
- Player permission checks.
- Rate limiting.
- Event deduplication.
- Error handling.
- Reconnection support.

---

# 17. SCENARIO ENGINE

Implement a reusable scenario system.

Initial scenarios:

MEMORY ZERO:
The original archive disaster.

THE MISSING HOUR:
An entire hour disappeared from the archive records.

ROOM 404:
Someone appears in records but nobody remembers them.

THE LAST VISITOR:
Someone entered the building without appearing on camera.

PROJECT ECHO:
Two people remember being the same person.

Each scenario needs:
- Original truth.
- Evidence fragments.
- Evidence distribution rules.
- Distortion compatibility.
- Reconstruction answers.
- Role objectives.
- Difficulty rating.

Implement at least three complete playable scenarios in the first release.

Each scenario must be logically solvable and internally consistent.

Use structured data rather than hardcoding every scenario into UI components.

---

# 18. SECURITY AND ANTI-CHEAT

Implement:

- Server-authoritative role assignment.
- Private memory access control.
- Secure room access.
- Server-side scoring.
- Server-side timers.
- Authenticated Socket.IO connections.
- Rate limiting.
- Input validation.
- Secure voice tokens.
- Protection against room impersonation.
- Protection against duplicate submissions.

Never send original truth or private role data to unauthorised clients.

---

# 19. PERFORMANCE

The 3D environment must be visually impressive but performant.

Implement:
- Lazy-loaded 3D scenes.
- GLTF asset loading.
- Texture compression where appropriate.
- Optimised geometry.
- Instanced particles.
- Adaptive rendering quality.
- Efficient lighting.
- Reusable materials.
- Proper disposal of Three.js resources.
- Responsive Canvas sizing.
- Loading screens.
- Graceful fallbacks.

Aim for smooth desktop gameplay and acceptable mobile performance.

Do not use expensive postprocessing everywhere.

Use dynamic quality settings where appropriate.

---

# 20. SOUND DESIGN

Build an immersive sound system.

Include:
- Main menu ambience.
- Archive ambient sound.
- Holographic interaction sounds.
- Memory inspection sounds.
- UI clicks.
- Player join/leave sounds.
- Distortion sound effects.
- Notification sounds.
- Reconstruction music.
- Victory and defeat music.

Implement volume settings:
- Master.
- Music.
- Effects.
- Voice.

Avoid copyright-infringing music and sound assets.

Use original, licensed or appropriately permitted audio.

---

# 21. DEVELOPMENT PROCESS

Do not attempt to build everything as one giant component.

Work in milestones.

MILESTONE 1:
Inspect environment, establish repository structure, configure frontend, backend, shared types and database.

MILESTONE 2:
Build authentication and profiles.

MILESTONE 3:
Implement real-time room management.

MILESTONE 4:
Implement game state machine and authoritative role assignment.

MILESTONE 5:
Build the 3D archive environment and main menu.

MILESTONE 6:
Build lobby and 3D character presentation.

MILESTONE 7:
Implement evidence exploration and memory mechanics.

MILESTONE 8:
Implement text and voice communication.

MILESTONE 9:
Implement distortion and reconstruction.

MILESTONE 10:
Build cinematic results, animations and sound design.

MILESTONE 11:
Integration, multiplayer testing, performance optimisation and deployment.

After each milestone:
- Run the application.
- Test the implemented features.
- Fix errors.
- Verify frontend/backend integration.
- Document progress.
- Continue to the next milestone.

Do not mark a milestone complete merely because files have been created.

---

# 22. TESTING REQUIREMENTS

Test:
- Four simultaneous players.
- Five simultaneous players.
- Six simultaneous players.
- Eight simultaneous players.
- Ten simultaneous players.

Verify:
- Every player receives the correct role.
- Secret roles remain private.
- Private memories remain private.
- Chat synchronises.
- Voice works.
- Distortion triggers once.
- Evidence trading works.
- Reconstruction synchronises.
- Scoring is correct.
- Disconnections recover correctly.
- Rematches work.
- Multiple rooms can run simultaneously.

Add automated tests for game engine logic and important security boundaries.

---

# 23. PROJECT DOCUMENTATION

Create:

README.md
docs/ARCHITECTURE.md
docs/GAME_DESIGN.md
docs/DATABASE.md
docs/SOCKET_PROTOCOL.md
docs/3D_ASSET_PIPELINE.md
docs/DEPLOYMENT.md
docs/TESTING.md

Document all environment variables.

Create a .env.example without real credentials.

Include exact development and production commands.

---

# 24. FINAL QUALITY STANDARD

The final game should have:

- A cinematic 3D main menu.
- A complete 3D archive environment.
- An immersive multiplayer lobby.
- Animated avatars.
- Interactive evidence.
- Smooth camera transitions.
- Cinematic distortion events.
- Real-time text communication.
- Real-time voice communication.
- Secure private rooms.
- Fully functional mystery gameplay.
- Collaborative reconstruction.
- Results and statistics.
- Multiple playable scenarios.
- Responsive interfaces.
- Original atmospheric sound design.

The visual experience should feel like a polished premium sci-fi indie game, not a generic admin dashboard.

The underlying multiplayer system must be genuinely functional.

---

# 25. EXECUTION INSTRUCTIONS

Start by inspecting the existing project and development environment.

Then:

1. Explain the current environment and available tools.
2. Identify any missing credentials or external services.
3. Create the implementation architecture.
4. Set up the project structure.
5. Start implementing the actual application.
6. Complete the milestones in sequence.
7. Test every major feature.
8. Keep the application runnable throughout development.
9. Show me screenshots or live previews of the actual work.
10. Document all decisions and remaining work.

Do not stop after producing a plan.

Do not replace 3D scenes with static images.

Do not replace multiplayer with local-only simulated players.

Do not fake voice communication.

Do not claim a feature is complete without testing it.

If a feature cannot be completed because a service or credential is missing, implement the appropriate integration boundary, clearly document the missing dependency and continue with everything else.

Prioritise actual implementation over lengthy explanations.

The objective is to deliver a complete, playable, immersive 3D multiplayer game called MEMORY LEAK.
