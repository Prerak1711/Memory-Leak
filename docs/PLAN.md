MEMORY LEAK: Implementation Plan
Prerak Prashant Nagar · 23 December 2026
How to use this plan
Keep your master specification in the repo as docs/SPEC.md and this plan as docs/PLAN.md. Give your coding agent one milestone at a time. A milestone is done only when its exit checks pass. Where the two documents differ, this plan wins, because it settles points the spec leaves open.
Decisions that close gaps in the spec
These are proposed defaults. Change any you dislike before Milestone 4.
Gap	Decision
Winning requires identifying the Corrupted, but no mechanic exists	Each player casts a secret accusation during Reconstruction. The top N accused (N = number of Corrupted) must all be correct. A tie at the cut-off counts as a miss.
Required accuracy is undefined	Team score of at least 70 out of 100.
Corrupted could block the shared board	Anyone can propose a value per slot and each player holds one vote. The leading value fills the slot; a tie leaves it empty. It locks when a majority confirms or the timer ends.
Personal bonuses have no values	Correct verification used in the final board +5, shared fragment used as correct evidence +3, secret objective +10. Bonuses never change who wins.
3 and 5 round matches	Roles and scenario reset each round. Offer 5 rounds only once 5 scenarios exist.
Short, normal, long	Multiply phase times by 0.7, 1.0 or 1.4. Normal is 10.5 minutes of phases.
Chaotic distribution	Uneven hands (1 to 4 fragments each). Normal deals evenly.
Private messages	Allowed in Discussion and Final Investigation only. The two Corrupted get their own channel.
Player leaves mid-match	Seat held for the whole match; reconnect restores it. The match aborts if fewer than 3 players stay connected for 60 seconds.
Architecture
One monorepo using pnpm workspaces:
apps/web         React, Vite, R3F, Zustand, Tailwind
apps/server      Fastify, Socket.IO, Prisma
packages/shared  Zod schemas, event types, view types
packages/engine  Pure game rules, no I/O
packages/content Scenario JSON and its validator
The engine is a pure function: apply(state, action, now) returns the new state and a list of effects. The server owns timers, sockets and database writes. This makes every rule testable without a browser.
The server never sends raw state. A single function, viewFor(state, playerId), builds what each player may see, and every outgoing game message goes through it. Authenticity, truth and other players’ roles have no fields in the view types.
Live match state stays in memory on one server instance. PostgreSQL stores accounts, scenarios, results and statistics. A server restart ends running matches. Multiple instances would need Redis and are out of scope for the first release.
Data model
Model	Key fields
User	id, email (unique), displayName, passwordHash, verifiedAt
Session	id, userId, tokenHash, expiresAt
EmailToken	userId, tokenHash, purpose (verify or reset), expiresAt, usedAt
GameRoom	id, code (unique), hostId, visibility, settings, status
RoomPlayer	roomId, userId, ready, joinedAt
Scenario	id, slug, version, difficulty, data (JSON)
GameMatch	id, roomId, scenarioId, round, startedAt, endedAt, winner
PlayerRound	matchId, userId, role, accusation, bonus
MemoryFragment	id, scenarioId, key, type, content, authenticity
PlayerMemory	matchId, userId, fragmentId, source (dealt, shared, traded)
DistortionEvent	matchId, kind, payload, triggeredAt
Reconstruction	matchId, board (JSON), submittedAt
MatchResult	matchId, teamScore, breakdown, accusedIds
PlayerStatistics	userId, played, wins, winsByRole
Game state machine
Phase	Seconds	Allowed actions	On exit
Lobby	none	ready, settings, kick, start	assign roles, deal memories
Roles	45	read role and objective	
Exploration	120	inspect, share, verify, chat	
Discussion	180	inspect, share, trade, verify, chat, private message	
Distortion	45	inspect, chat	the one distortion applies on entry
Final Investigation	120	inspect, share, trade, verify, chat, private message	
Reconstruction	90	propose, vote, confirm, accuse, chat	score and lock
Results	30	view reveal	next round or lobby
Timers are stored as an absolute phaseEndsAt. Clients receive it with the server’s current time and only draw the countdown.
Socket protocol
Every client event carries a request ID, is checked against a Zod schema and returns an acknowledgement of ok or an error code. The server checks, in order: session, room membership, phase, role, ownership, rate limit, duplicate request ID.
Group	Client to server	Server to client
Room	create, join, leave, ready, start, settings, kick	state, player_joined, player_left
Game	resync	started, phase_changed, role_assigned, view, results
Memory	inspect, share, trade_offer, trade_reply	assigned, trade_offered
Archive	verify	verification_result (Archivist only)
Distortion	none	triggered (public text, plus private detail)
Chat	send, private	message
Voice	token_request	token in the acknowledgement
Reconstruction	propose, vote, confirm, accuse	sync, submitted
Scenario and distortion rules
Build Memory Zero, The Missing Hour and Room 404 first. Each scenario JSON holds the truth, answer options, 20 to 24 fragments (enough for 2 each at 10 players), role objectives and the allowed distortions.
• Every correct answer must be supported by at least two independent fragments, so one distortion cannot make a round unsolvable.
• Altered fragments must be contradicted by at least one authentic fragment.
• Dealing is random. Never give altered fragments preferentially to Corrupted players, as that would reveal roles.
• A validator script enforces these rules and fails the build if a scenario breaks them.
Distortion	State change
Forgotten Face	One identity fragment is hidden from its owner and from shared views.
False Timeline	One timestamp is shifted in all views.
Echo	One fragment appears twice, the copy with one changed detail.
Memory Swap	Two players exchange one fragment each. Both are told privately.
Blackout	One evidence type is inaccessible until Reconstruction.
Security and accounts
• Passwords use Argon2id. Session and email tokens are random and stored only as hashes.
• Use one parent domain, for example app. for the web and api. for the server, so the session cookie works with HttpOnly, Secure and SameSite=Lax. Check the Origin header on the socket handshake.
• Rate limit login, registration, password reset, room joining and chat.
• LiveKit tokens are short-lived, issued only to current room members, and allow only that match’s voice room. Private voice is not offered.
• Render chat as plain text.
3D, animation and sound
Use one persistent Canvas with scenes swapped inside it: Menu, Lobby, Investigation, Reconstruction. Distortion is an effect layer over Investigation. Readable text and controls are HTML over the canvas.
• Build architecture from instanced modular pieces. Use CC0 assets (Poly Haven, Kenney, Quaternius) and record each source in docs/3D_ASSET_PIPELINE.md.
• Offer Low, Medium and High quality. Low turns off postprocessing and real-time shadows.
• Targets to measure: 60 fps on a mid-range laptop, 30 fps on a mid-range phone, under 10 MB for first load.
• Reduced motion disables camera shake, screen tearing and flashing.
• Every 3D evidence object also appears in a 2D list, for touch, accessibility and weak devices.
• One audio manager with Master, Music, Effects and Voice levels. Use original or CC0 audio.
Milestones
The order differs from the spec on purpose: the whole game becomes playable with plain UI before any 3D work. Problems in the rules show up early, when they are cheap to fix.
#	Build	Exit check
1	Monorepo, shared types, Postgres, Prisma, CI, .env.example	Fresh clone installs, migrates and starts with documented commands
2	Register, verify email, login, logout, reset, profile	Tests cover expired and reused tokens; unverified users cannot join rooms
3	Rooms, codes, ready, host transfer, reconnect	10 clients join one room; two rooms run side by side
4	Engine: roles, phases, timers, private views	Role counts correct for 4 to 10; no payload leaks another role
5	Evidence, sharing, trading, verification, chat, plain UI, one scenario	A full exploration and discussion works in 4 browsers
6	Distortion, reconstruction, accusation, scoring, results	A complete match is playable end to end; distortion fires exactly once
7	LiveKit voice	Two real devices hear each other; mute and reconnect work
8	Archive environment and main menu in 3D	Frame rate and load targets met
9	3D lobby, avatars, evidence inspection, reconstruction table	Works with mouse and touch
10	Distortion effects, results cinematics, sound, two more scenarios	Reduced motion and Low quality verified; validator passes
11	Load and reconnect testing, deployment, documentation	4, 5, 6, 8 and 10 player matches pass on the deployed build
Testing
• Unit tests (Vitest) for every engine rule, including ties, timeouts and each distortion.
• Integration tests with real Socket.IO clients that record every payload and assert that no secret appears.
• Browser tests (Playwright) with four contexts for one full match on shortened timers.
• Manual checks for voice, phone performance and whether each scenario is fun to solve.
Services you need to set up
Need	Options	Used from
PostgreSQL	Local Docker, then a managed database	Milestone 1
Email sending	Resend or any SMTP provider	Milestone 2
LiveKit keys	LiveKit Cloud or self-hosted	Milestone 7
Web hosting	Vercel	Milestone 11
Server hosting	A host that keeps a Node process and WebSockets running	Milestone 11
Domain	One domain with two subdomains	Milestone 11
Prompt for each milestone
Read docs/SPEC.md and docs/PLAN.md. Implement Milestone N only. First inspect the repository and list what you will change. Use current compatible package versions and commit the lockfile. Finish by running the tests and the exit check, show the output, and update docs/PROGRESS.md. Do not call anything complete that you have not run. If a credential is missing, say which one and build up to that boundary.
