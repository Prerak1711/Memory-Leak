// server.ts
import express from "express";
import http from "node:http";
import crypto from "node:crypto";
import path2 from "node:path";
import fs2 from "node:fs";
import cookieParser from "cookie-parser";
import bcrypt from "bcryptjs";
import { Server as SocketIOServer } from "socket.io";
import { z as z2 } from "zod";

// src/shared/types.ts
import { z } from "zod";
var RECONSTRUCTION_SLOTS = [
  "incident",
  "location",
  "sequence",
  "identities",
  "corruptedEvidence"
];
var SLOT_POINTS = {
  incident: 30,
  location: 15,
  sequence: 20,
  identities: 15,
  corruptedEvidence: 20
};
var BASE_PHASE_SECONDS = {
  roles: 45,
  exploration: 120,
  discussion: 180,
  distortion: 45,
  final_investigation: 120,
  reconstruction: 90,
  results: 30
};
var LENGTH_MULTIPLIER = {
  short: 0.7,
  normal: 1,
  long: 1.4
};
var RoomSettingsSchema = z.object({
  visibility: z.enum(["private", "public"]).default("private"),
  maxPlayers: z.number().int().min(4).max(10).default(6),
  rounds: z.union([z.literal(1), z.literal(3)]).default(1),
  matchLength: z.enum(["short", "normal", "long"]).default("normal"),
  distribution: z.enum(["normal", "chaotic"]).default("normal"),
  scenarioSlug: z.string().min(1).default("memory-zero")
});
var SocketAckBase = z.object({
  requestId: z.string().min(1).max(80)
});
var RoomCreatePayload = SocketAckBase.extend({
  settings: RoomSettingsSchema.partial().optional()
});
var RoomJoinPayload = SocketAckBase.extend({
  code: z.string().trim().min(4).max(12)
});
var RoomReadyPayload = SocketAckBase.extend({
  ready: z.boolean()
});
var RoomSettingsPayload = SocketAckBase.extend({
  settings: RoomSettingsSchema.partial()
});
var RoomKickPayload = SocketAckBase.extend({
  targetUserId: z.string().min(1)
});
var MemoryInspectPayload = SocketAckBase.extend({
  instanceId: z.string().min(1)
});
var MemorySharePayload = SocketAckBase.extend({
  instanceId: z.string().min(1)
});
var TradeOfferPayload = SocketAckBase.extend({
  toUserId: z.string().min(1),
  offeredInstanceId: z.string().min(1),
  requestedInstanceId: z.string().min(1)
});
var TradeReplyPayload = SocketAckBase.extend({
  tradeId: z.string().min(1),
  accept: z.boolean()
});
var ArchiveVerifyPayload = SocketAckBase.extend({
  instanceId: z.string().min(1)
});
var ChatSendPayload = SocketAckBase.extend({
  text: z.string().trim().min(1).max(400)
});
var ChatPrivatePayload = SocketAckBase.extend({
  channel: z.enum(["private", "corrupted"]),
  recipientId: z.string().optional(),
  text: z.string().trim().min(1).max(400)
});
var ReconstructionProposePayload = SocketAckBase.extend({
  slot: z.enum(["incident", "location", "sequence", "identities", "corruptedEvidence"]),
  optionId: z.string().min(1)
});
var ReconstructionVotePayload = SocketAckBase.extend({
  slot: z.enum(["incident", "location", "sequence", "identities", "corruptedEvidence"]),
  optionId: z.string().min(1)
});
var ReconstructionConfirmPayload = SocketAckBase.extend({
  confirmed: z.boolean()
});
var ReconstructionAccusePayload = SocketAckBase.extend({
  targetIds: z.array(z.string().min(1)).max(3)
});

// src/shared/scenarioMedia.ts
var SCENARIO_CHARACTERS = {
  "memory-zero": [
    {
      id: "char-sato",
      name: "Dr. Mara Sato",
      roleTitle: "Lead Archive Scientist",
      clearance: "L4 \xB7 VAULT ACCESS",
      accentColor: "#38bdf8",
      locationId: "vault-b",
      alibi: "Claims she reviewed cold-storage checksums remotely from the Operations Bridge until the alarm sounded.",
      bio: "Oversees deep-storage integrity inside Sub-Level 4. Wears a white lab coat with blue ink pen pockets.",
      dialogue: [
        {
          prompt: "Where were you at 02:11?",
          answer: "I logged into the bridge workstation to double-check index parity. My coat stays in the locker outside Vault B."
        },
        {
          prompt: "Did you use the physical purge key?",
          answer: "No. You cannot purge a root index without bypassing the thermal interlock, and I never carry maintenance tools."
        },
        {
          prompt: "What do you think caused the shutdown?",
          answer: "The coolant audio tape sounded like a catastrophic pump failure. That explains why the strobes went red."
        }
      ]
    },
    {
      id: "char-kessler",
      name: "Jonas Kessler",
      roleTitle: "Senior Systems Engineer",
      clearance: "L3 \xB7 MAINTENANCE",
      accentColor: "#f59e0b",
      locationId: "vault-b",
      alibi: "Claims he signed out the bypass wrench earlier for a routine daytime calibration and never opened the panel.",
      bio: "Maintains physical interlocks, cooling loops, and server racks. Carries a muted yellow canvas tool satchel.",
      dialogue: [
        {
          prompt: "Why is your badge on the Vault B airlock log?",
          answer: "Door sensors sometimes lag after a surge. I walked down near 01:55, checked the latches, and left before two."
        },
        {
          prompt: "What about the coolant loops?",
          answer: "If Loop B ruptured, the grating floor would be flooded. Nobody has checked the dry pressure logs closely enough."
        },
        {
          prompt: "Did anyone help you inspect Terminal 04?",
          answer: "I work solo on maintenance rounds. Ask Dr. Sato if she saw anything unusual on her telemetry screen."
        }
      ]
    },
    {
      id: "char-lin",
      name: "Director Lin",
      roleTitle: "Night Operations Director",
      clearance: "L4 \xB7 READ-ONLY OPS",
      accentColor: "#a78bfa",
      locationId: "ops-bridge",
      alibi: "Was upstairs on the Operations Bridge drinking coffee during the entire purge window.",
      bio: "Commands administrative oversight from Sub-Level 3. Operations Bridge consoles lack purge privileges.",
      dialogue: [
        {
          prompt: "Could the purge have been triggered from here?",
          answer: "Impossible. The bridge and Substation 2 are strictly read-only monitoring zones after 22:00."
        },
        {
          prompt: "Did you hear anything over the intercom?",
          answer: "Only a brief hiss before the fire strobes triggered. Then someone dropped a panicked pump clip on node nine."
        },
        {
          prompt: "Was there a grid brownout tonight?",
          answer: "Substation load stayed dead flat. The UPS racks never even flickered onto battery."
        }
      ]
    },
    {
      id: "char-omar",
      name: "Security Omar",
      roleTitle: "Perimeter Guard",
      clearance: "L2 \xB7 STAIRWELL & DOCK",
      accentColor: "#34d399",
      locationId: "security-bay",
      alibi: "Locking the upper stairwell gate and exterior loading dock latch between 02:08 and 02:13.",
      bio: "Night-shift perimeter guard assigned to upper corridor gates and external access hatches.",
      dialogue: [
        {
          prompt: "Did anyone enter from outside Sub-Level 4?",
          answer: "Zero. The stairwell gate was padlocked on camera at 02:08:59, and the dock latch never moved."
        },
        {
          prompt: "What did you see on the glass corridor cam?",
          answer: "I caught a reflection near Vault B\u2014someone in white with a yellow satchel. Hard to make out a face."
        },
        {
          prompt: "Did you hear the alarm before the override?",
          answer: "Check the command timestamps carefully. The console chime came before the red strobes in my log."
        }
      ]
    }
  ],
  "the-missing-hour": [
    {
      id: "char-vance",
      name: "Elena Vance",
      roleTitle: "Senior Archive Auditor",
      clearance: "L4 \xB7 AUDIT & REELS",
      accentColor: "#38bdf8",
      locationId: "ops-bridge",
      alibi: "Says she was auditing firmware release notes when every workstation jumped from 01:00 to 02:00.",
      bio: "Coordinates chain-of-custody logs for physical archive reels and vendor compliance notices.",
      dialogue: [
        {
          prompt: "What happened to the missing hour?",
          answer: "We assumed Chronos v3.4 hit a leap-second overflow until people started checking mechanical wall clocks."
        },
        {
          prompt: "Did you enter the Timing Sync Chamber?",
          answer: "Only to check if the rack clocks reset properly after 02:00."
        }
      ]
    },
    {
      id: "char-chen",
      name: "Wei Chen",
      roleTitle: "Systems Lead",
      clearance: "L4 \xB7 TIMING BUS",
      accentColor: "#f59e0b",
      locationId: "vault-b",
      alibi: "Claims he stayed at workstation CHEN-02 drafting a vendor incident bulletin.",
      bio: "Oversees hardware NTP synchronization and magnetic reel transfer chutes.",
      dialogue: [
        {
          prompt: "Can firmware really jump sixty minutes?",
          answer: "Older drafts said it could under rare overflow conditions. Look closely at the advisory memo header."
        },
        {
          prompt: "Were the corridor doors wedged?",
          answer: "Maintenance leaves brass shims near the north chute sometimes. Could be unrelated."
        }
      ]
    },
    {
      id: "char-nair",
      name: "Priya Nair",
      roleTitle: "Records Specialist",
      clearance: "L2 \xB7 ANNEX",
      accentColor: "#34d399",
      locationId: "security-bay",
      alibi: "Conducting an inventory checklist at the exterior parking gate with Officer Gomez.",
      bio: "Logs exterior shipments and archive canister manifests.",
      dialogue: [
        {
          prompt: "Were you near North Airlock at 01:40?",
          answer: "No. Officer Gomez and I were reading serial numbers over the gatehouse radio from 01:15 to 01:55."
        }
      ]
    },
    {
      id: "char-gomez",
      name: "Officer Gomez",
      roleTitle: "Gatehouse Security",
      clearance: "L2 \xB7 EXTERIOR",
      accentColor: "#a78bfa",
      locationId: "security-bay",
      alibi: "Radio-logged at the exterior gatehouse alongside Priya Nair throughout the hour.",
      bio: "Controls vehicle access and Polaroid rounds for analog clock checks.",
      dialogue: [
        {
          prompt: "What did the analog pendulum clock show?",
          answer: "01:27 dead on, right while the wall display beside it insisted it was 02:00."
        }
      ]
    }
  ],
  "room-404": [
    {
      id: "char-mercer",
      name: "Dr. Owen Mercer",
      roleTitle: "HR & Research Lead",
      clearance: "L4 \xB7 PERSONNEL",
      accentColor: "#f59e0b",
      locationId: "ops-bridge",
      alibi: "Suggests R. Hale is a legacy SQL ghost record left behind during a 2019 migration.",
      bio: "Manages personnel provisioning and restricted research reel assignments.",
      dialogue: [
        {
          prompt: "Who is Analyst R. Hale?",
          answer: "Honestly? I think our payroll migration spawned a phantom row. Nobody I know has ever met Hale."
        }
      ]
    },
    {
      id: "char-alvarez",
      name: "Sofia Alvarez",
      roleTitle: "Facilities Archivist",
      clearance: "L3 \xB7 BADGES & PLANS",
      accentColor: "#38bdf8",
      locationId: "security-bay",
      alibi: "Claims municipal records confirm Room 404 was demolished and filled with concrete in 2021.",
      bio: "Operates badge printing equipment and Sector 4 renovation invoices.",
      dialogue: [
        {
          prompt: "Why is there a blueprint stamp for 2021?",
          answer: "If the city demolished it, that explains why the rear wall of Sector 4 feels shorter than the map."
        }
      ]
    },
    {
      id: "char-grant",
      name: "Director Grant",
      roleTitle: "Executive Director",
      clearance: "L4 \xB7 OVERSIGHT",
      accentColor: "#a78bfa",
      locationId: "core-atrium",
      alibi: "Attending an offshore summit during the entire week R. Hale\u2019s alias and badge appeared.",
      bio: "Oversees quarterly archive audits from headquarters.",
      dialogue: [
        {
          prompt: "Did you authorize any covert relocation?",
          answer: "Never. And I was out of the country when the drywall invoice and badge were issued."
        }
      ]
    }
  ]
};
var FRAGMENT_MEDIA = {
  // === MEMORY ZERO (All 22 fragments with accurate media, annotations, transcripts & telemetry) ===
  "frag-mz-01": {
    mediaType: "cctv",
    mediaKey: "mz-01",
    cameraId: "CAM-VB-04",
    durationSec: 18,
    fps: 12,
    locationId: "vault-b",
    annotations: [
      { id: "mz01-a1", x: 61, y: 54, w: 18, h: 28, label: "Two technicians", note: "Two figures kneel directly beside Terminal 04 in dark utility gear.", suspicious: true },
      { id: "mz01-a2", x: 42, y: 76, w: 22, h: 14, label: "Dry grating floor", note: "No coolant puddles, condensation leaks, or vapor plumes anywhere on the floor." },
      { id: "mz01-a3", x: 32, y: 38, w: 14, h: 16, label: "Rack frost normal", note: "Surface frost remains intact \u2014 rack temperature holds steady at 14 \xB0C." }
    ],
    investigationMeta: { Sensor: "Cold-Storage Overhead CCTV", Temp: "14.0 \xB0C (Nominal)", Status: "Unbroken Feed" }
  },
  "frag-mz-02": {
    mediaType: "document",
    mediaKey: "mz-02",
    locationId: "security-bay",
    reportLines: [
      "AIRLOCK ACCESS LEDGER \u2014 SUB-LEVEL 4 / VAULT B",
      "--------------------------------------------------",
      "01:58:14  LOCK_STATUS     SEALED (ARMED)",
      "02:09:42  BADGE_READ_1    M. SATO      [L4 \xB7 VALID]",
      "02:09:53  BADGE_READ_2    J. KESSLER   [L3 \xB7 VALID]",
      "02:09:55  DOOR_ACTUATE    OPEN (11s dual-key interval)",
      "02:15:08  DOOR_ACTUATE    CLOSE / RE-ARM",
      "NOTE: Optical door-strike sensor confirmed physical card swipe."
    ],
    annotations: [
      { id: "mz02-a1", x: 45, y: 42, label: "Dual entry", note: "M. SATO and J. KESSLER entered just 11 seconds apart.", suspicious: true }
    ],
    investigationMeta: { Reader: "VB-AIRLOCK-01", AuthMode: "Dual Keycard", Integrity: "Signed Ribbon" }
  },
  "frag-mz-03": {
    mediaType: "audio",
    mediaKey: "mz-03",
    cameraId: "MIC-INT-02",
    durationSec: 12,
    locationId: "vault-b",
    transcript: [
      { timeSec: 0, speaker: "AMBIENT", text: "[Sub-zero compressor hum, 42 Hz steady floor]" },
      { timeSec: 2, speaker: "SFX", text: "[Muted latch hiss \u2014 intercom line left open]" },
      { timeSec: 5, speaker: "J. KESSLER", text: '"Interlock bypassed, Mara."' },
      { timeSec: 8, speaker: "J. KESSLER", text: '"Enter the purge key before the strobes wake upstairs."' }
    ],
    investigationMeta: { Channel: "Intercom Bleed CH-02", SampleRate: "48 kHz PCM", NoiseFloor: "42 Hz Native" }
  },
  "frag-mz-04": {
    mediaType: "document",
    mediaKey: "mz-04",
    locationId: "vault-b",
    reportLines: [
      "LOCAL_TTY_04 // VAULT B CONSOLE AUDIT",
      "--------------------------------------------------",
      "02:12:51  USER_SESSION    LOCAL_PHYSICAL_CONSOLE",
      "02:12:55  CMD             /archive/override --disable-interlock",
      "02:12:55  EXIT_CODE       0 (SUCCESS)",
      "02:13:39  BUS_EVENT       FIRE_STROBE_RELAY_TRIPPED (+44s)",
      "02:14:22  CMD             PURGE_ROOT_INDEX --toggle-key",
      "REMOTE_SSH: DISABLED (AIR-GAP)"
    ],
    investigationMeta: { Terminal: "LOCAL_TTY_04", Network: "Air-Gapped", Offset: "-44s pre-alarm" }
  },
  "frag-mz-05": {
    mediaType: "cctv",
    mediaKey: "mz-05",
    cameraId: "CAM-VB-02",
    durationSec: 15,
    fps: 10,
    locationId: "vault-b",
    annotations: [
      { id: "mz05-a1", x: 50, y: 26, w: 38, h: 16, label: "Red strobe active", note: "Suppression beacons tripped at 02:13:39 in Vault B only.", suspicious: true },
      { id: "mz05-a2", x: 50, y: 58, w: 46, h: 24, label: "Zero smoke / haze", note: "Optically clear corridor; particulate bus measured 0.00 mg/m\xB3." }
    ],
    telemetryUnit: "mg/m\xB3",
    telemetryPoints: [
      { label: "02:11", value: 0.01, threshold: 2 },
      { label: "02:12", value: 0.01, threshold: 2 },
      { label: "02:13:39", value: 0.02, threshold: 2 },
      { label: "02:14", value: 0.01, threshold: 2 },
      { label: "02:15", value: 0.01, threshold: 2 }
    ],
    investigationMeta: { Sensor: "CAM-VB-02 + Optical Bus", Particulate: "0.02 max (Threshold 2.0)", Zone: "Vault B Only" }
  },
  "frag-mz-06": {
    mediaType: "document",
    mediaKey: "mz-06",
    locationId: "vault-b",
    reportLines: [
      "ARCHIVE ROOT PURGE RECEIPT",
      "--------------------------------------------------",
      "EVENT_ID:       PRG-021422-VB",
      "COMMAND:        PURGE_ROOT_INDEX",
      "AUTH_HARDWARE:  PHYSICAL_TOGGLE_KEY_VB04",
      "COMPLETED_AT:   02:14:22 UTC",
      "NETWORK_STATE:  INGRESS_OFFLINE",
      "VERIFIED_BY:    LOCAL_BUS_SIGNATURE"
    ],
    investigationMeta: { Trigger: "Physical Toggle Key", Ingress: "OFFLINE", Zone: "Vault B" }
  },
  "frag-mz-07": {
    mediaType: "image",
    mediaKey: "mz-07",
    cameraId: "CAM-COR-07",
    locationId: "security-bay",
    annotations: [
      { id: "mz07-a1", x: 56, y: 49, w: 15, h: 30, label: "White lab coat sleeve", note: "Stitched white cuff matches Dr. Mara Sato\u2019s assigned laboratory coat.", suspicious: true },
      { id: "mz07-a2", x: 61, y: 74, w: 16, h: 20, label: "Yellow tool satchel", note: "Muted yellow canvas satchel matches Jonas Kessler\u2019s maintenance kit.", suspicious: true },
      { id: "mz07-a3", x: 84, y: 45, w: 16, h: 34, label: "Vault B bulkhead", note: "Reflection captured on corridor glass directly facing Vault B door." }
    ],
    investigationMeta: { Camera: "CAM-COR-07", Angle: "Glass Partition", Time: "02:10:51" }
  },
  "frag-mz-08": {
    mediaType: "sensor",
    mediaKey: "mz-08",
    locationId: "ops-bridge",
    telemetryUnit: "bar",
    telemetryPoints: [
      { label: "01:00", value: 4.2, threshold: 4.8 },
      { label: "01:30", value: 4.2, threshold: 4.8 },
      { label: "02:00", value: 4.2, threshold: 4.8 },
      { label: "02:13", value: 4.2, threshold: 4.8 },
      { label: "02:30", value: 4.2, threshold: 4.8 },
      { label: "03:00", value: 4.2, threshold: 4.8 }
    ],
    reportLines: [
      "COOLANT LOOP A & B PRESSURE LEDGER",
      "LOOP A: 4.20 bar steady (01:00 - 03:00)",
      "LOOP B: 4.20 bar steady (01:00 - 03:00)",
      "LEAK_VALVES_OPENED: 0"
    ],
    investigationMeta: { Source: "Ops Bridge PLC", Nominal: "4.2 bar", LeakValves: "0 Triggered" }
  },
  "frag-mz-09": {
    mediaType: "audio",
    mediaKey: "mz-09",
    cameraId: "PA-ATR-09",
    durationSec: 11,
    locationId: "core-atrium",
    corruptedFrames: [3, 4, 5, 8],
    transcript: [
      { timeSec: 0, speaker: "SIGNAL", text: "[60 Hz electrical hum \u2014 anomalous baseline]" },
      { timeSec: 2, speaker: "PA FEED", text: "[Metallic bang + rushing fluid audio effect]" },
      { timeSec: 4.2, speaker: "ANOMALY", text: "[Hard waveform discontinuity / splice artifact]" },
      { timeSec: 7, speaker: "ALARM", text: '[Synthesized surge siren \u2014 "CORE SHUTDOWN"]' }
    ],
    investigationMeta: { Node: "PA-ATR-09", NoiseFloor: "60 Hz Mismatch", Integrity: "Signal Anomalies" }
  },
  "frag-mz-10": {
    mediaType: "sensor",
    mediaKey: "mz-10",
    locationId: "ops-bridge",
    telemetryUnit: "% nom",
    telemetryPoints: [
      { label: "01:00", value: 99.8, threshold: 95 },
      { label: "01:45", value: 100.1, threshold: 95 },
      { label: "02:13", value: 100.3, threshold: 95 },
      { label: "02:14", value: 99.9, threshold: 95 },
      { label: "02:30", value: 100.2, threshold: 95 },
      { label: "03:00", value: 100, threshold: 95 }
    ],
    reportLines: [
      "SUBSTATION 2 LOAD REPORT",
      "Grid deviation remained within \xB10.4% of nominal.",
      "Backup UPS battery discharge events: 0."
    ],
    investigationMeta: { Substation: "SUB-02", Variance: "\xB10.4%", UPSDrain: "NONE" }
  },
  "frag-mz-11": {
    mediaType: "audio",
    mediaKey: "mz-11",
    cameraId: "MIC-OPS-01",
    durationSec: 10,
    locationId: "ops-bridge",
    transcript: [
      { timeSec: 0, speaker: "AMBIENT", text: "[Quiet coffee maker drip + radio murmur]" },
      { timeSec: 3, speaker: "DIRECTOR LIN", text: '"Two dark roasts when the kettle clicks, please."' },
      { timeSec: 7, speaker: "OMAR (RADIO)", text: '"Copy that. Exterior dock latch locked solid."' }
    ],
    investigationMeta: { Zone: "Ops Bridge (Sub-3)", Channel: "Night Shift Log", Time: "02:12:00" }
  },
  "frag-mz-12": {
    mediaType: "image",
    mediaKey: "mz-12",
    cameraId: "EVID-PHOTO-12",
    locationId: "vault-b",
    annotations: [
      { id: "mz12-a1", x: 50, y: 48, w: 46, h: 52, label: "Dry chalk-outlined boot prints", note: "Crisp tread marks facing Terminal 04 \u2014 zero wet smears or water residue.", suspicious: true },
      { id: "mz12-a2", x: 50, y: 88, w: 62, h: 16, label: "Terminal 04 pedestal", note: "Base of the physical override console where the purge key sits." }
    ],
    investigationMeta: { Evidence: "Forensic Flash Photo", Surface: "Dry Metal Grating", Zone: "Vault B / Term 04" }
  },
  "frag-mz-13": {
    mediaType: "document",
    mediaKey: "mz-13",
    locationId: "security-bay",
    reportLines: [
      "FIREWALL PACKET AUDIT // AIR-GAPPED VLAN-04",
      "--------------------------------------------------",
      "WINDOW:          23:00:00 -> 04:00:00",
      "EXT_INGRESS:     0 packets",
      "EXT_EGRESS:      0 packets",
      "LOCAL_ORIGINS:   LOCAL_TTY_04 (100%)",
      "VPN_TUNNELS:     NOT MOUNTED"
    ],
    investigationMeta: { Network: "VLAN-04 (Isolated)", ExternalPackets: "0", Origin: "LOCAL_TTY_04" }
  },
  "frag-mz-14": {
    mediaType: "cctv",
    mediaKey: "mz-14",
    cameraId: "CAM-STW-01",
    durationSec: 14,
    fps: 12,
    locationId: "security-bay",
    annotations: [
      { id: "mz14-a1", x: 50, y: 55, w: 22, h: 42, label: "Security Omar", note: "Officer remains calmly at the upper stairwell gate \u2014 far from Vault B." },
      { id: "mz14-a2", x: 74, y: 44, w: 22, h: 42, label: "Padlocked gate", note: "Heavy steel stairwell gate verified shut and locked at 02:08:59." }
    ],
    investigationMeta: { Camera: "CAM-STW-01", Zone: "Upper Stairwell", Time: "02:08:59" }
  },
  "frag-mz-15": {
    mediaType: "audio",
    mediaKey: "mz-15",
    cameraId: "MIC-VB-VENT",
    durationSec: 9,
    locationId: "vault-b",
    transcript: [
      { timeSec: 1, speaker: "SFX", text: "[Two crisp metallic toggle-key clicks in unison]" },
      { timeSec: 4, speaker: "CONSOLE", text: "[Deep three-note archive purge confirmation chime]" },
      { timeSec: 7, speaker: "DR. SATO", text: "[Quiet, muffled exhale near the return vent]" }
    ],
    investigationMeta: { Mic: "Vault B Return Vent", Time: "02:14:20", Channel: "48 kHz Raw" }
  },
  "frag-mz-16": {
    mediaType: "document",
    mediaKey: "mz-16",
    locationId: "security-bay",
    reportLines: [
      "TOOL CRIB SIGN-OUT LOG \u2014 MAINTENANCE BAY",
      "--------------------------------------------------",
      "TIME:          01:55:00",
      "ITEM:          INTERLOCK_BYPASS_WRENCH (#MW-09)",
      "CHECKED_OUT:   J. KESSLER [L3]",
      'REASON:        "Scheduled Vault B inspection"',
      "SUPERVISOR:    [MISSING COUNTERSIGNATURE]"
    ],
    investigationMeta: { Item: "Bypass Wrench #MW-09", Countersigned: "NO", Holder: "J. Kessler" }
  },
  "frag-mz-17": {
    mediaType: "cctv",
    mediaKey: "mz-17",
    cameraId: "CAM-ATR-ERR",
    durationSec: 10,
    fps: 8,
    locationId: "core-atrium",
    corruptedFrames: [1, 2, 4, 6, 7, 9],
    reportLines: [
      "ALERT // SERVER ATRIUM THERMAL FAULT",
      "02:10:02  TEMP_SPIKE      82.4 \xB0C [CRITICAL]",
      "02:10:04  POWER_EVENT     BROWNOUT DETECTED",
      "02:10:09  AUTO_PURGE      INDEX WIPED"
    ],
    investigationMeta: { Node: "ATR-ERR-01", PacketLoss: "48%", Status: "Dropped Frames" }
  },
  "frag-mz-18": {
    mediaType: "sensor",
    mediaKey: "mz-18",
    locationId: "security-bay",
    telemetryUnit: "Hz",
    telemetryPoints: [
      { label: "00:01", value: 42, threshold: 50 },
      { label: "00:03", value: 42, threshold: 50 },
      { label: "00:04.2", value: 60, threshold: 50 },
      { label: "00:06", value: 60, threshold: 50 },
      { label: "00:09", value: 60, threshold: 50 }
    ],
    reportLines: [
      "AUDIO FORENSICS // SPECTRUM ANALYSIS OF MZ-09",
      "Native intercom floor:   42 Hz (compressor resonance)",
      "MZ-09 recording floor:   60 Hz (non-native AC hum)",
      "Hard discontinuity at:   00:04.2 sec (cut/splice mark)"
    ],
    investigationMeta: { Target: "MZ-09 Recording", SpliceMark: "00:04.2s", HumShift: "42Hz -> 60Hz" }
  },
  "frag-mz-19": {
    mediaType: "sensor",
    mediaKey: "mz-19",
    locationId: "ops-bridge",
    telemetryUnit: "A",
    telemetryPoints: [
      { label: "02:12:40", value: 0.4, threshold: 1.5 },
      { label: "02:12:55", value: 1.8, threshold: 1.5 },
      { label: "02:13:05", value: 2.4, threshold: 1.5 },
      { label: "02:13:39", value: 2.1, threshold: 1.5 },
      { label: "02:14:22", value: 2.6, threshold: 1.5 }
    ],
    reportLines: [
      "BACKUP BATTERY TELEMETRY \u2014 PANEL VB-04",
      "02:13:05  CURRENT_DRAW    2.4 A spike (physical override)",
      "02:13:39  BEACON_DRAW     2.1 A (emergency strobe start)"
    ],
    investigationMeta: { Panel: "VB-04 Auxiliary", PeakDraw: "2.6 A", Order: "Override -> Strobe" }
  },
  "frag-mz-20": {
    mediaType: "image",
    mediaKey: "mz-20",
    cameraId: "EVID-PHOTO-20",
    locationId: "vault-b",
    annotations: [
      { id: "mz20-a1", x: 38, y: 58, w: 18, h: 20, label: "Blue ink smudge", note: "Matches Dr. Sato\u2019s lab coat pen ink transferred onto torn white backing paper.", suspicious: true },
      { id: "mz20-a2", x: 64, y: 52, w: 28, h: 22, label: "Broken metallic seal", note: "Freshly torn tamper-evident security foil beneath Server Rack B-04." }
    ],
    investigationMeta: { Location: "Under Rack B-04", Residue: "Blue Pen Ink", SealState: "Freshly Torn" }
  },
  "frag-mz-21": {
    mediaType: "document",
    mediaKey: "mz-21",
    locationId: "ops-bridge",
    reportLines: [
      "NIGHT-SHIFT HANDOVER MEMO (00:30 UTC)",
      "--------------------------------------------------",
      "1. Only VAULT B retains an active physical purge key.",
      "2. Operations Bridge & Substation 2 are READ-ONLY.",
      "3. Standard night staffing: Lin (Ops), Omar (Gate)."
    ],
    investigationMeta: { Author: "Evening Lead", PurgeZone: "Vault B Only" }
  },
  "frag-mz-22": {
    mediaType: "audio",
    mediaKey: "mz-22",
    cameraId: "MIC-STW-ECHO",
    durationSec: 10,
    locationId: "security-bay",
    transcript: [
      { timeSec: 1, speaker: "SFX", text: "[Rapid echoing footsteps moving away from Vault B]" },
      { timeSec: 4, speaker: "MALE VOICE", text: '"Move\u2014service lift is waiting."' },
      { timeSec: 6, speaker: "MALE VOICE", text: '"Drop the fake pump tape on node nine."' }
    ],
    investigationMeta: { Mic: "Service Lift Stairwell", Time: "02:15:11", Source: "Echo Capture" }
  },
  // === THE MISSING HOUR (Procedural forensic visuals for every key evidence type) ===
  "frag-mh-01": { mediaType: "document", mediaKey: "mh-01", locationId: "vault-b", reportLines: ["TIMING SYNC CHAMBER // NTP KILL LOG", "01:02:11  NTP_BUS    MANUAL_HOLD", "01:14:09  DOORS_BC   HOLD_OPEN (+12m)"] },
  "frag-mh-02": { mediaType: "image", mediaKey: "mh-clock", cameraId: "POLAROID-02", locationId: "core-atrium", annotations: [{ id: "mh02-a1", x: 30, y: 50, label: "Analog clock: 01:27", note: "Mechanical pendulum shows true elapsed time." }, { id: "mh02-a2", x: 70, y: 50, label: "Digital display: 02:00", note: "Frozen digital read-out skips sixty minutes.", suspicious: true }] },
  "frag-mh-03": { mediaType: "audio", mediaKey: "mh-03", durationSec: 10, locationId: "security-bay", transcript: [{ timeSec: 1, speaker: "SFX", text: "[Heavy aluminum case wheels rolling]" }, { timeSec: 5, speaker: "W. CHEN", text: '"Put the dummy reel back before NTP wakes."' }] },
  "frag-mh-04": { mediaType: "document", mediaKey: "mh-04", locationId: "security-bay", reportLines: ["DOOR WEDGE SENSOR LOG", "01:14:09  DOOR_B   FORCED_HOLD_OPEN", "01:14:11  DOOR_C   FORCED_HOLD_OPEN"] },
  "frag-mh-05": { mediaType: "image", mediaKey: "mh-ribbon", cameraId: "PRINTER-05", locationId: "security-bay", annotations: [{ id: "mh05-a1", x: 50, y: 50, label: "Dual entry ribbon", note: "E. VANCE + W. CHEN logged at 01:01:05.", suspicious: true }] },
  "frag-mh-06": { mediaType: "document", mediaKey: "mh-06", locationId: "ops-bridge", reportLines: ["CHRONOS SYSTEMS VENDOR BULLETIN", "Max drift error in firmware v3.4: 0.8 seconds.", "A 60-minute jump is mathematically impossible."] },
  "frag-mh-08": { mediaType: "document", mediaKey: "mh-08", locationId: "ops-bridge", corruptedFrames: [2, 3], reportLines: ["[UNSIGNED] FIRMWARE BUG ADVISORY", "Blames leap-second overflow on Chronos v3.4.", "NO GPG SIGNATURE // LOCAL WORDPAD TEMPLATE"] },
  "frag-mh-10": { mediaType: "sensor", mediaKey: "mh-10", locationId: "ops-bridge", telemetryUnit: "Kp", telemetryPoints: [{ label: "00:30", value: 1, threshold: 5 }, { label: "01:00", value: 1, threshold: 5 }, { label: "01:30", value: 1, threshold: 5 }, { label: "02:00", value: 1, threshold: 5 }] },
  "frag-mh-19": { mediaType: "image", mediaKey: "mh-whiteboard", cameraId: "EVID-WB-19", locationId: "vault-b", annotations: [{ id: "mh19-a1", x: 52, y: 48, label: "Smudged checklist", note: '"1. Kill NTP  2. Wedge doors  3. Swap 07"', suspicious: true }] },
  // === ROOM 404 (Procedural forensic visuals for floorplans, notes, and logs) ===
  "frag-r4-01": { mediaType: "image", mediaKey: "r4-floorplan", cameraId: "LIDAR-404", locationId: "vault-b", annotations: [{ id: "r401-a1", x: 76, y: 52, w: 22, h: 64, label: "24 sq m hidden void", note: "Interior scan ends 4.8m short of the concrete slab exterior.", suspicious: true }] },
  "frag-r4-02": { mediaType: "document", mediaKey: "r4-02", locationId: "security-bay", reportLines: ["BADGE ISSUANCE AUDIT", "PRINTER: ALVAREZ_DESK_01", "BADGE:   #404-HALE", "ISSUED:  +14 DAYS AFTER HR ALIAS"] },
  "frag-r4-04": { mediaType: "document", mediaKey: "r4-04", locationId: "ops-bridge", reportLines: ["HR PAYROLL AUDIT", "USER:    O_MERCER", 'ACTION:  CREATE_EMPLOYEE "R. Hale"', "PHOTO:   [BLANK]  CONTACTS: [NONE]"] },
  "frag-r4-07": { mediaType: "image", mediaKey: "r4-blueprint", cameraId: "DOC-404-ERR", locationId: "security-bay", corruptedFrames: [1, 4], annotations: [{ id: "r407-a1", x: 55, y: 52, label: "Stamp mismatch", note: "Stamped 2021 demolition, yet city permit registry has zero record.", suspicious: true }] },
  "frag-r4-08": { mediaType: "audio", mediaKey: "r4-08", durationSec: 11, locationId: "ops-bridge", transcript: [{ timeSec: 2, speaker: "O. MERCER", text: '"Keep Hale on payroll until we finish boxing the restricted reels behind the Annex wall."' }] },
  "frag-r4-10": { mediaType: "sensor", mediaKey: "r4-10", locationId: "ops-bridge", telemetryUnit: "ppm", telemetryPoints: [{ label: "Day 1", value: 12, threshold: 50 }, { label: "Day 30", value: 11, threshold: 50 }, { label: "Day 60", value: 13, threshold: 50 }, { label: "Day 90", value: 12, threshold: 50 }] },
  "frag-r4-12": { mediaType: "audio", mediaKey: "r4-12", durationSec: 8, locationId: "vault-b", transcript: [{ timeSec: 1, speaker: "SFX", text: "[Dull thud on solid outer wall]" }, { timeSec: 4, speaker: "SFX", text: "[Sharp hollow knock behind Sector 4 Annex drywall]" }] },
  "frag-r4-19": { mediaType: "image", mediaKey: "r4-notepad", cameraId: "EVID-NOTE-19", locationId: "ops-bridge", annotations: [{ id: "r419-a1", x: 50, y: 50, label: "Torn checklist", note: '"1) Seed Hale in HR  2) Print badge  3) Put up Annex drywall."', suspicious: true }] }
};

// src/shared/scenarios.ts
var RAW_SCENARIOS = [
  {
    id: "scen-memory-zero",
    slug: "memory-zero",
    version: 1,
    title: "Memory Zero",
    subtitle: "The original archive disaster",
    difficulty: "Standard",
    briefing: "At 02:14, an unauthorized purge wiped the deep-storage index inside Sub-Level 4. The backup core survived, but several records were tampered with during the chaos. Cross-reference visual, audio, and written fragments to reconstruct what really happened and identify who corrupted the archive.",
    truth: {
      incident: "manual-purge",
      location: "vault-b",
      sequence: "override-alarm-purge",
      identities: "sato-kessler",
      corruptedEvidence: "frag-mz-09",
      summary: "Dr. Mara Sato and Engineer Jonas Kessler bypassed the thermal interlock in Vault B, triggered the manual override before the fire alarm sounded, and executed a manual index purge. Audio log mz-09 was spliced afterward to blame the coolant pump."
    },
    options: {
      incident: [
        { id: "manual-purge", label: "Manual index purge executed" },
        { id: "power-surge", label: "Grid power surge fried racks" },
        { id: "coolant-flood", label: "Coolant pipe burst in core" },
        { id: "remote-hack", label: "External remote intrusion" }
      ],
      location: [
        { id: "vault-b", label: "Vault B (Cold Storage)" },
        { id: "server-atrium", label: "Main Server Atrium" },
        { id: "ops-bridge", label: "Operations Bridge" },
        { id: "substation-2", label: "Substation 2" }
      ],
      sequence: [
        { id: "override-alarm-purge", label: "Override -> Alarm -> Purge" },
        { id: "alarm-override-purge", label: "Alarm -> Override -> Purge" },
        { id: "purge-alarm-override", label: "Purge -> Alarm -> Override" },
        { id: "flood-shutdown-alarm", label: "Flood -> Shutdown -> Alarm" }
      ],
      identities: [
        { id: "sato-kessler", label: "Dr. Mara Sato & Jonas Kessler" },
        { id: "lin-omar", label: "Director Lin & Security Omar" },
        { id: "kessler-alone", label: "Jonas Kessler acting alone" },
        { id: "sato-lin", label: "Dr. Mara Sato & Director Lin" }
      ],
      corruptedEvidence: [
        { id: "frag-mz-09", label: "MZ-09: Coolant pump audio capture" },
        { id: "frag-mz-01", label: "MZ-01: Vault B thermal camera frame" },
        { id: "frag-mz-04", label: "MZ-04: Override console command log" },
        { id: "frag-mz-14", label: "MZ-14: Security corridor badge scan" }
      ]
    },
    allowedDistortions: [
      "FORGOTTEN_FACE",
      "FALSE_TIMELINE",
      "ECHO",
      "MEMORY_SWAP",
      "BLACKOUT"
    ],
    objectives: {
      investigator: "Cross-check every fragment, score at least 70/100 on the reconstruction board, and expose every Corrupted operative.",
      archivist: "Use your 2 Archive Verifications wisely to expose altered fragments and guide the team above 70/100.",
      corrupted: "Keep the team below 70/100 on the reconstruction board or divert accusations away from your identity."
    },
    fragments: [
      {
        id: "frag-mz-01",
        key: "MZ-01",
        type: "visual",
        title: "Vault B thermal camera frame",
        timestamp: "02:11:04",
        content: "Two distinct heat signatures kneel beside the Vault B cold-storage terminal while rack temperatures remain stable at 14 C.",
        detailTag: "location",
        authenticity: "authentic",
        supportsSlot: "location",
        echoVariantContent: "One heat signature stands near the Server Atrium pillar while rack temperatures spike to 29 C.",
        echoVariantTimestamp: "02:19:04"
      },
      {
        id: "frag-mz-02",
        key: "MZ-02",
        type: "written",
        title: "Physical keycard door log",
        timestamp: "02:09:42",
        content: "Vault B airlock opened using dual credentials: M. SATO (clearance L4) followed 11 seconds later by J. KESSLER (maintenance L3).",
        detailTag: "identity",
        authenticity: "authentic",
        supportsSlot: "identities",
        echoVariantContent: "Vault B airlock opened using only J. KESSLER (maintenance L3); no second badge scanned."
      },
      {
        id: "frag-mz-03",
        key: "MZ-03",
        type: "audio",
        title: "Intercom bleed recording",
        timestamp: "02:13:18",
        content: 'A muted hiss followed by Jonas Kessler whispering: "Interlock bypassed, Mara. Enter the purge key before the strobes wake upstairs."',
        detailTag: "incident",
        authenticity: "authentic",
        supportsSlot: "incident"
      },
      {
        id: "frag-mz-04",
        key: "MZ-04",
        type: "written",
        title: "Override console command log",
        timestamp: "02:12:55",
        content: "LOCAL_TTY_04 executed: /archive/override --disable-interlock -> SUCCESS. Executed 44 seconds prior to fire alarm trip.",
        detailTag: "sequence",
        authenticity: "authentic",
        supportsSlot: "sequence"
      },
      {
        id: "frag-mz-05",
        key: "MZ-05",
        type: "visual",
        title: "Fire strobe sensor graph",
        timestamp: "02:13:39",
        content: "Red suppression strobes fired at 02:13:39 in Vault B only. No smoke particulates were measured anywhere on the sensor bus.",
        detailTag: "sequence",
        authenticity: "authentic",
        supportsSlot: "sequence"
      },
      {
        id: "frag-mz-06",
        key: "MZ-06",
        type: "written",
        title: "Index erasure receipt",
        timestamp: "02:14:22",
        content: "Command PURGE_ROOT_INDEX confirmed via physical toggle key inside Vault B. Operation completed at 02:14:22; network ingress was offline.",
        detailTag: "incident",
        authenticity: "authentic",
        supportsSlot: "incident"
      },
      {
        id: "frag-mz-07",
        key: "MZ-07",
        type: "visual",
        title: "Glass partition reflection",
        timestamp: "02:10:51",
        content: "Reflective glass outside Vault B captures a white lab coat with Sato\u2019s stitched cuff beside Kessler\u2019s yellow tool satchel.",
        detailTag: "identity",
        authenticity: "authentic",
        supportsSlot: "identities"
      },
      {
        id: "frag-mz-08",
        key: "MZ-08",
        type: "written",
        title: "Coolant pressure ledger",
        timestamp: "02:14:00",
        content: "Loop A and Loop B pressures held steady at 4.2 bar from 01:00 through 03:00. Zero leak valves opened during the incident.",
        detailTag: "incident",
        authenticity: "authentic",
        supportsSlot: "corruptedEvidence"
      },
      {
        id: "frag-mz-09",
        key: "MZ-09",
        type: "corrupted",
        title: "Coolant pump audio capture",
        timestamp: "02:13:12",
        content: "Violent pipe rupture echoes over the Atrium PA followed by automated surge alarms shutting down the cold-storage core.",
        detailTag: "incident",
        authenticity: "altered",
        contradictsKey: "MZ-08",
        supportsSlot: "corruptedEvidence"
      },
      {
        id: "frag-mz-10",
        key: "MZ-10",
        type: "written",
        title: "Substation load report",
        timestamp: "02:15:00",
        content: "Utility voltage stayed within +/- 0.4% of nominal load all night. Backup UPS units never entered battery discharge.",
        detailTag: "incident",
        authenticity: "authentic",
        supportsSlot: "incident"
      },
      {
        id: "frag-mz-11",
        key: "MZ-11",
        type: "audio",
        title: "Ops bridge night-shift log",
        timestamp: "02:12:00",
        content: "Director Lin is heard ordering coffee upstairs on the Operations Bridge while Omar checks an exterior loading dock latch.",
        detailTag: "identity",
        authenticity: "authentic",
        supportsSlot: "identities"
      },
      {
        id: "frag-mz-12",
        key: "MZ-12",
        type: "visual",
        title: "Vault B floor footprint photo",
        timestamp: "02:45:10",
        content: "Dry chalk dust outlines two pairs of shoes leading straight to Terminal 04 inside Vault B. Floor grating is completely dry.",
        detailTag: "location",
        authenticity: "authentic",
        supportsSlot: "location"
      },
      {
        id: "frag-mz-13",
        key: "MZ-13",
        type: "written",
        title: "Firewall packet audit",
        timestamp: "02:20:00",
        content: "Air-gapped archive VLAN recorded zero external packets between 23:00 and 04:00. All commands came from local console TTY_04.",
        detailTag: "incident",
        authenticity: "authentic",
        supportsSlot: "incident"
      },
      {
        id: "frag-mz-14",
        key: "MZ-14",
        type: "visual",
        title: "Security corridor badge scan",
        timestamp: "02:08:59",
        content: "CCTV still confirms Omar locking the upper stairwell gate, far from Sub-Level 4 Vault B.",
        detailTag: "identity",
        authenticity: "authentic",
        supportsSlot: "identities"
      },
      {
        id: "frag-mz-15",
        key: "MZ-15",
        type: "audio",
        title: "Vault B vent microphone",
        timestamp: "02:14:20",
        content: "Two sharp key turns click in unison, followed by the heavy purge chime and a muffled sigh from Dr. Sato.",
        detailTag: "sequence",
        authenticity: "authentic",
        supportsSlot: "sequence"
      },
      {
        id: "frag-mz-16",
        key: "MZ-16",
        type: "written",
        title: "Maintenance checklist excerpt",
        timestamp: "01:55:00",
        content: 'Kessler signed out the physical interlock bypass wrench for "scheduled Vault B inspection" without supervisor countersignature.',
        detailTag: "location",
        authenticity: "authentic",
        supportsSlot: "location"
      },
      {
        id: "frag-mz-17",
        key: "MZ-17",
        type: "corrupted",
        title: "Altered server atrium alert",
        timestamp: "02:10:02",
        content: "Archive index auto-deleted from Server Atrium after thermal sensors climbed past 82 C during an electrical brownout.",
        detailTag: "location",
        authenticity: "altered",
        contradictsKey: "MZ-01"
      },
      {
        id: "frag-mz-18",
        key: "MZ-18",
        type: "audio",
        title: "Noise-floor forensic note",
        timestamp: "03:18:40",
        content: "Audio trace MZ-09 contains a 60 Hz hum mismatch and a hard splice at 00:04.2, absent from native intercom recordings.",
        detailTag: "incident",
        authenticity: "authentic",
        supportsSlot: "corruptedEvidence"
      },
      {
        id: "frag-mz-19",
        key: "MZ-19",
        type: "written",
        title: "Backup battery telemetry",
        timestamp: "02:13:05",
        content: "Vault B panel drew 2.4 A spike when physical override switch toggled before emergency beacon activation.",
        detailTag: "sequence",
        authenticity: "authentic",
        supportsSlot: "sequence"
      },
      {
        id: "frag-mz-20",
        key: "MZ-20",
        type: "visual",
        title: "Wiped label residue photo",
        timestamp: "02:51:15",
        content: "Freshly torn tamper seal lies under Rack B-04 inside Vault B with Dr. Sato\u2019s blue ink smudge on the backing paper.",
        detailTag: "location",
        authenticity: "authentic",
        supportsSlot: "location"
      },
      {
        id: "frag-mz-21",
        key: "MZ-21",
        type: "written",
        title: "Night-shift handover memo",
        timestamp: "00:30:00",
        content: "Only Vault B retains a physical purge toggle key. Operations Bridge and Substation 2 are read-only monitoring zones.",
        detailTag: "incident",
        authenticity: "authentic",
        supportsSlot: "incident"
      },
      {
        id: "frag-mz-22",
        key: "MZ-22",
        type: "audio",
        title: "Emergency stairwell echo",
        timestamp: "02:15:11",
        content: 'Rapid footsteps exit Vault B toward the service lift; a male voice mutters "Drop the fake pump tape on node nine."',
        detailTag: "incident",
        authenticity: "authentic",
        supportsSlot: "corruptedEvidence"
      }
    ]
  },
  {
    id: "scen-missing-hour",
    slug: "the-missing-hour",
    version: 1,
    title: "The Missing Hour",
    subtitle: "Sixty minutes erased from every clock",
    difficulty: "Moderate",
    briefing: "Every workstation clock inside the archive jumped straight from 01:00 to 02:00. One full hour of surveillance, memory writes, and corridor traffic vanished\u2014except for scattered analog fragments left behind.",
    truth: {
      incident: "clock-desync-extraction",
      location: "sync-chamber",
      sequence: "ntp-kill-door-swap",
      identities: "vance-chen",
      corruptedEvidence: "frag-mh-08",
      summary: "Auditor Elena Vance and Systems Lead Wei Chen disabled the NTP master in the Sync Chamber, held the corridor doors open, and extracted an unlogged archive reel during the missing hour. Written memo mh-08 was forged to blame a leap-second firmware bug."
    },
    options: {
      incident: [
        { id: "clock-desync-extraction", label: "Clock desync to cover extraction" },
        { id: "leap-second-bug", label: "Firmware leap-second glitch" },
        { id: "magnetic-storm", label: "Geomagnetic interference spike" },
        { id: "scheduled-maintenance", label: "Approved clock recalibration" }
      ],
      location: [
        { id: "sync-chamber", label: "Timing Sync Chamber" },
        { id: "tape-annex", label: "Magnetic Tape Annex" },
        { id: "north-airlock", label: "North Airlock" },
        { id: "roof-relay", label: "Rooftop Relay Mast" }
      ],
      sequence: [
        { id: "ntp-kill-door-swap", label: "Kill NTP -> Hold doors -> Swap reel" },
        { id: "door-ntp-swap", label: "Hold doors -> Kill NTP -> Swap reel" },
        { id: "swap-ntp-door", label: "Swap reel -> Kill NTP -> Hold doors" },
        { id: "bug-reboot-wipe", label: "Firmware crash -> Reboot -> Wipe" }
      ],
      identities: [
        { id: "vance-chen", label: "Elena Vance & Wei Chen" },
        { id: "chen-only", label: "Wei Chen acting alone" },
        { id: "priya-gomez", label: "Priya Nair & Officer Gomez" },
        { id: "vance-gomez", label: "Elena Vance & Officer Gomez" }
      ],
      corruptedEvidence: [
        { id: "frag-mh-08", label: "MH-08: Firmware bug advisory memo" },
        { id: "frag-mh-02", label: "MH-02: Analog wall clock photo" },
        { id: "frag-mh-05", label: "MH-05: Sync Chamber access strip" },
        { id: "frag-mh-13", label: "MH-13: Courier reel weigh-in" }
      ]
    },
    allowedDistortions: ["FALSE_TIMELINE", "ECHO", "MEMORY_SWAP", "BLACKOUT", "FORGOTTEN_FACE"],
    objectives: {
      investigator: "Piece together the missing hour across analog logs, score 70+, and accuse the Corrupted.",
      archivist: "Verify up to 2 records to expose the forged firmware memo or altered timelines.",
      corrupted: "Spread doubt around the timeline sequence and keep the team from reaching 70+ or catching you."
    },
    fragments: [
      {
        id: "frag-mh-01",
        key: "MH-01",
        type: "written",
        title: "NTP master kill switch log",
        timestamp: "01:02:11",
        content: "Hardware clock bus dropped to manual hold inside Timing Sync Chamber at 01:02, preceding every door override.",
        detailTag: "sequence",
        authenticity: "authentic",
        supportsSlot: "sequence"
      },
      {
        id: "frag-mh-02",
        key: "MH-02",
        type: "visual",
        title: "Analog wall clock photo",
        timestamp: "01:27:00",
        content: "Security Polaroid shows the mechanical pendulum clock at 01:27 while digital displays beside it read 02:00.",
        detailTag: "timeline",
        authenticity: "authentic",
        supportsSlot: "incident",
        echoVariantTimestamp: "02:03:00"
      },
      {
        id: "frag-mh-03",
        key: "MH-03",
        type: "audio",
        title: "Reel cart wheel recording",
        timestamp: "01:41:18",
        content: 'Heavy aluminum case rolls past the hallway acoustic strip. Wei Chen whispers: "Put the dummy reel back before NTP wakes."',
        detailTag: "incident",
        authenticity: "authentic",
        supportsSlot: "incident"
      },
      {
        id: "frag-mh-04",
        key: "MH-04",
        type: "written",
        title: "Electromagnetic door wedge report",
        timestamp: "01:14:09",
        content: "Corridor doors B and C entered hold-open mode 12 minutes after the NTP bus stopped responding.",
        detailTag: "sequence",
        authenticity: "authentic",
        supportsSlot: "sequence"
      },
      {
        id: "frag-mh-05",
        key: "MH-05",
        type: "visual",
        title: "Sync Chamber access strip",
        timestamp: "01:01:05",
        content: "Badge printer ribbon records E. VANCE and W. CHEN entering Timing Sync Chamber together one minute past one.",
        detailTag: "identity",
        authenticity: "authentic",
        supportsSlot: "identities"
      },
      {
        id: "frag-mh-06",
        key: "MH-06",
        type: "written",
        title: "Vendor firmware bulletin",
        timestamp: "09:00:00",
        content: "Chronos Systems confirms their clock firmware cannot jump by 60 minutes; maximum drift error is 0.8 seconds.",
        detailTag: "incident",
        authenticity: "authentic",
        supportsSlot: "corruptedEvidence"
      },
      {
        id: "frag-mh-07",
        key: "MH-07",
        type: "visual",
        title: "Door hinge copper shim photo",
        timestamp: "01:58:22",
        content: "A taped brass shim kept the Timing Sync Chamber sensor latched open during the entire unlogged interval.",
        detailTag: "location",
        authenticity: "authentic",
        supportsSlot: "location"
      },
      {
        id: "frag-mh-08",
        key: "MH-08",
        type: "corrupted",
        title: "Firmware bug advisory memo",
        timestamp: "02:05:00",
        content: "Automated vendor bulletin blames a sudden 60-minute leap-second overflow on Chronos firmware v3.4.",
        detailTag: "incident",
        authenticity: "altered",
        contradictsKey: "MH-06",
        supportsSlot: "corruptedEvidence"
      },
      {
        id: "frag-mh-09",
        key: "MH-09",
        type: "audio",
        title: "Vance voice memo fragment",
        timestamp: "01:36:44",
        content: 'Elena Vance dictates: "Master reel seven is lighter than the dummy. We have twenty minutes left before Wei flips sync back."',
        detailTag: "identity",
        authenticity: "authentic",
        supportsSlot: "identities"
      },
      {
        id: "frag-mh-10",
        key: "MH-10",
        type: "written",
        title: "Rooftop solar flux reading",
        timestamp: "01:30:00",
        content: "Magnetometer readings remained flat at Kp 1 all evening. Zero geomagnetic disturbances detected.",
        detailTag: "incident",
        authenticity: "authentic",
        supportsSlot: "incident"
      },
      {
        id: "frag-mh-11",
        key: "MH-11",
        type: "visual",
        title: "Sync Chamber thermal smudge",
        timestamp: "02:02:19",
        content: "Two sets of warm palm prints glow on the manual NTP breaker panel inside the Timing Sync Chamber.",
        detailTag: "location",
        authenticity: "authentic",
        supportsSlot: "location"
      },
      {
        id: "frag-mh-12",
        key: "MH-12",
        type: "audio",
        title: "Gatehouse radio check",
        timestamp: "01:22:00",
        content: "Officer Gomez and Priya Nair read a checklist aloud at the exterior parking gate throughout the missing hour.",
        detailTag: "identity",
        authenticity: "authentic",
        supportsSlot: "identities"
      },
      {
        id: "frag-mh-13",
        key: "MH-13",
        type: "written",
        title: "Courier reel weigh-in",
        timestamp: "01:49:10",
        content: "Archive reel slot 7 dropped 420 grams after swap\u2014matching the weight of the aluminum prototype core.",
        detailTag: "sequence",
        authenticity: "authentic",
        supportsSlot: "sequence"
      },
      {
        id: "frag-mh-14",
        key: "MH-14",
        type: "written",
        title: "Maintenance calendar snapshot",
        timestamp: "00:10:00",
        content: "No clock recalibrations were approved for December 22. Next scheduled window is January 14.",
        detailTag: "incident",
        authenticity: "authentic",
        supportsSlot: "incident"
      },
      {
        id: "frag-mh-15",
        key: "MH-15",
        type: "corrupted",
        title: "Altered North Airlock swipe",
        timestamp: "01:40:00",
        content: "Priya Nair wheeled an unsealed archive canister out through the North Airlock alone.",
        detailTag: "location",
        authenticity: "altered",
        contradictsKey: "MH-12"
      },
      {
        id: "frag-mh-16",
        key: "MH-16",
        type: "visual",
        title: "Tape Annex dust layer",
        timestamp: "02:15:00",
        content: "Magnetic Tape Annex floor dust is completely undisturbed; the swap occurred near the Sync Chamber vault chute.",
        detailTag: "location",
        authenticity: "authentic",
        supportsSlot: "location"
      },
      {
        id: "frag-mh-17",
        key: "MH-17",
        type: "audio",
        title: "Breaker snap recording",
        timestamp: "01:59:51",
        content: "One crisp relay click restores the Sync Chamber chime, immediately followed by forty queued alarm notifications.",
        detailTag: "sequence",
        authenticity: "authentic",
        supportsSlot: "sequence"
      },
      {
        id: "frag-mh-18",
        key: "MH-18",
        type: "written",
        title: "Digital signature mismatch",
        timestamp: "02:06:10",
        content: "Memo MH-08 carries no Chronos GPG signature and was saved from a local WordPad template on workstation CHEN-02.",
        detailTag: "incident",
        authenticity: "authentic",
        supportsSlot: "corruptedEvidence"
      },
      {
        id: "frag-mh-19",
        key: "MH-19",
        type: "visual",
        title: "Whiteboard smudge photo",
        timestamp: "02:18:45",
        content: 'Half-erased timeline in Sync Chamber still reads: "1. Kill NTP  2. Wedge doors  3. Swap 07".',
        detailTag: "sequence",
        authenticity: "authentic",
        supportsSlot: "sequence"
      },
      {
        id: "frag-mh-20",
        key: "MH-20",
        type: "audio",
        title: "Stairwell badge chime",
        timestamp: "01:54:03",
        content: "Vance\u2019s high heels and Chen\u2019s heavy boots descend from the Sync Chamber corridor carrying a metallic case.",
        detailTag: "identity",
        authenticity: "authentic",
        supportsSlot: "identities"
      }
    ]
  },
  {
    id: "scen-room-404",
    slug: "room-404",
    version: 1,
    title: "Room 404",
    subtitle: "Someone appears in records nobody remembers",
    difficulty: "Complex",
    briefing: 'Every payroll, coffee receipt, and badge scan lists "Analyst R. Hale" assigned to Room 404. Yet no floor plan includes Room 404, and nobody on staff recalls meeting them.',
    truth: {
      incident: "phantom-identity",
      location: "annex-wall",
      sequence: "alias-badge-partition",
      identities: "dr-mercer-alvarez",
      corruptedEvidence: "frag-r4-07",
      summary: "Dr. Owen Mercer and Archivist Sofia Alvarez fabricated the phantom employee R. Hale, issued a real badge alias, and walled off a hidden partition behind Sector 4 Annex to siphon restricted files. Blueprint r4-07 was doctored to claim Room 404 had been demolished."
    },
    options: {
      incident: [
        { id: "phantom-identity", label: "Phantom employee siphoning files" },
        { id: "memory-wipe-gas", label: "Accidental memory-suppressant leak" },
        { id: "ai-payroll-bug", label: "Database ghost record bug" },
        { id: "witness-protection", label: "Authorized covert relocation" }
      ],
      location: [
        { id: "annex-wall", label: "Hidden partition in Sector 4 Annex" },
        { id: "sub-basement-c", label: "Sub-Basement C Drainage" },
        { id: "cafeteria-loft", label: "Cafeteria Mezzanine" },
        { id: "records-elevator", label: "Decommissioned Lift Shaft" }
      ],
      sequence: [
        { id: "alias-badge-partition", label: "Create alias -> Issue badge -> Seal wall" },
        { id: "partition-alias-badge", label: "Seal wall -> Create alias -> Issue badge" },
        { id: "leak-wipe-demolish", label: "Gas leak -> Wipe -> Demolish room" },
        { id: "relocate-seal-audit", label: "Relocate -> Seal -> Run audit" }
      ],
      identities: [
        { id: "dr-mercer-alvarez", label: "Dr. Owen Mercer & Sofia Alvarez" },
        { id: "hale-real", label: "R. Hale acting alone" },
        { id: "alvarez-alone", label: "Sofia Alvarez acting alone" },
        { id: "mercer-grant", label: "Dr. Owen Mercer & Director Grant" }
      ],
      corruptedEvidence: [
        { id: "frag-r4-07", label: "R4-07: Demolition order blueprint" },
        { id: "frag-r4-01", label: "R4-01: Laser rangefinder scan" },
        { id: "frag-r4-04", label: "R4-04: Payroll alias creation log" },
        { id: "frag-r4-12", label: "R4-12: Acoustic tap recording" }
      ]
    },
    allowedDistortions: ["FORGOTTEN_FACE", "BLACKOUT", "ECHO", "FALSE_TIMELINE", "MEMORY_SWAP"],
    objectives: {
      investigator: "Uncover the hidden partition behind Sector 4 Annex, score 70+, and identify the Corrupted.",
      archivist: "Use your 2 verifications carefully to expose the falsified demolition blueprint.",
      corrupted: "Convince the group Room 404 is a database glitch or leak and block a 70+ consensus."
    },
    fragments: [
      {
        id: "frag-r4-01",
        key: "R4-01",
        type: "visual",
        title: "Laser rangefinder scan",
        timestamp: "14:04:12",
        content: "Sector 4 Annex interior measures 4.8 meters shorter than the exterior concrete slab, leaving a hollow 24 sq m void.",
        detailTag: "location",
        authenticity: "authentic",
        supportsSlot: "location"
      },
      {
        id: "frag-r4-02",
        key: "R4-02",
        type: "written",
        title: "Badge issuance audit",
        timestamp: "11:18:00",
        content: "Physical badge #404-HALE was printed at Sofia Alvarez\u2019s desk two weeks AFTER the alias appeared in HR payroll.",
        detailTag: "sequence",
        authenticity: "authentic",
        supportsSlot: "sequence"
      },
      {
        id: "frag-r4-03",
        key: "R4-03",
        type: "audio",
        title: "HVAC airflow recording",
        timestamp: "15:22:30",
        content: "Steady cooling-fan hum vibrates straight through the fresh drywall panel at the rear of Sector 4 Annex.",
        detailTag: "location",
        authenticity: "authentic",
        supportsSlot: "location"
      },
      {
        id: "frag-r4-04",
        key: "R4-04",
        type: "written",
        title: "Payroll alias creation log",
        timestamp: "08:40:15",
        content: 'User O_MERCER created employee record "R. Hale" manually with blank photo and zero emergency contacts.',
        detailTag: "identity",
        authenticity: "authentic",
        supportsSlot: "identities",
        echoVariantContent: 'HR automated batch sync imported employee record "R. Hale" from an old 2019 archive.'
      },
      {
        id: "frag-r4-05",
        key: "R4-05",
        type: "visual",
        title: "Coffee cup thermal receipt",
        timestamp: "09:12:04",
        content: "Badge #404-HALE bought two espressos every morning and walked straight to Dr. Mercer\u2019s office corridor.",
        detailTag: "incident",
        authenticity: "authentic",
        supportsSlot: "incident"
      },
      {
        id: "frag-r4-06",
        key: "R4-06",
        type: "written",
        title: "Drywall invoice receipt",
        timestamp: "17:05:44",
        content: "Acoustic plasterboard and matte paint delivered to Sector 4 Annex after hours; signed off by S. Alvarez.",
        detailTag: "sequence",
        authenticity: "authentic",
        supportsSlot: "sequence"
      },
      {
        id: "frag-r4-07",
        key: "R4-07",
        type: "corrupted",
        title: "Demolition order blueprint",
        timestamp: "13:30:00",
        content: "Municipal blueprint stamped 2021 claims Room 404 was collapsed and filled with structural concrete.",
        detailTag: "location",
        authenticity: "altered",
        contradictsKey: "R4-01",
        supportsSlot: "corruptedEvidence"
      },
      {
        id: "frag-r4-08",
        key: "R4-08",
        type: "audio",
        title: "Dr. Mercer phone clip",
        timestamp: "19:47:11",
        content: 'Owen Mercer says softly: "Keep Hale on payroll until we finish boxing the restricted reels behind the Annex wall."',
        detailTag: "incident",
        authenticity: "authentic",
        supportsSlot: "incident"
      },
      {
        id: "frag-r4-09",
        key: "R4-09",
        type: "written",
        title: "Municipal archive reply",
        timestamp: "16:10:00",
        content: "City permits office holds zero demolition orders for Sector 4 Annex between 2018 and 2026.",
        detailTag: "location",
        authenticity: "authentic",
        supportsSlot: "corruptedEvidence"
      },
      {
        id: "frag-r4-10",
        key: "R4-10",
        type: "written",
        title: "Air quality monitor graph",
        timestamp: "12:00:00",
        content: "CO2, VOC, and sedative trace gas sensors registered baseline air quality across all floors for 90 days.",
        detailTag: "incident",
        authenticity: "authentic",
        supportsSlot: "incident"
      },
      {
        id: "frag-r4-11",
        key: "R4-11",
        type: "visual",
        title: "Hidden hinge scratch photo",
        timestamp: "16:41:02",
        content: "Fresh paint chips along a vertical seam in Sector 4 Annex reveal recessed magnetic hinges behind a fake poster.",
        detailTag: "location",
        authenticity: "authentic",
        supportsSlot: "location"
      },
      {
        id: "frag-r4-12",
        key: "R4-12",
        type: "audio",
        title: "Acoustic tap recording",
        timestamp: "14:15:55",
        content: "Inspector taps the Annex rear wall: sharp hollow resonance compared with the dull thud of solid concrete.",
        detailTag: "location",
        authenticity: "authentic",
        supportsSlot: "corruptedEvidence"
      },
      {
        id: "frag-r4-13",
        key: "R4-13",
        type: "written",
        title: "Director Grant travel log",
        timestamp: "08:00:00",
        content: "Director Grant was attending an offshore summit during the entire week the alias, badge, and wall were built.",
        detailTag: "identity",
        authenticity: "authentic",
        supportsSlot: "identities"
      },
      {
        id: "frag-r4-14",
        key: "R4-14",
        type: "corrupted",
        title: "Altered gas detector dump",
        timestamp: "10:02:18",
        content: "Emergency vent log blames a localized memory-suppressant mist inside Room 404 for staff amnesia.",
        detailTag: "incident",
        authenticity: "altered",
        contradictsKey: "R4-10"
      },
      {
        id: "frag-r4-15",
        key: "R4-15",
        type: "visual",
        title: "Printer toner chip log",
        timestamp: "18:30:20",
        content: "Sofia Alvarez\u2019s personal printer produced the laminated R. Hale badge photo using a stock silhouette image.",
        detailTag: "identity",
        authenticity: "authentic",
        supportsSlot: "identities"
      },
      {
        id: "frag-r4-16",
        key: "R4-16",
        type: "audio",
        title: "Night drill recording",
        timestamp: "22:14:09",
        content: "Cordless drill and drywall screws echo from Sector 4 Annex three days after badge #404-HALE was issued.",
        detailTag: "sequence",
        authenticity: "authentic",
        supportsSlot: "sequence"
      },
      {
        id: "frag-r4-17",
        key: "R4-17",
        type: "written",
        title: "Restricted reel access log",
        timestamp: "20:11:42",
        content: "Badge #404-HALE accessed 18 restricted case reels and never returned them to the vault index.",
        detailTag: "incident",
        authenticity: "authentic",
        supportsSlot: "incident"
      },
      {
        id: "frag-r4-18",
        key: "R4-18",
        type: "written",
        title: "Database integrity checksum",
        timestamp: "09:50:00",
        content: "Payroll SQL tables passed full integrity verification with zero ghost rows or replication faults.",
        detailTag: "incident",
        authenticity: "authentic",
        supportsSlot: "incident"
      },
      {
        id: "frag-r4-19",
        key: "R4-19",
        type: "visual",
        title: "Handwritten step note",
        timestamp: "21:05:13",
        content: 'Torn notepad inside Mercer\u2019s bin reads: "1) Seed Hale in HR  2) Print badge  3) Put up Annex drywall."',
        detailTag: "sequence",
        authenticity: "authentic",
        supportsSlot: "sequence"
      },
      {
        id: "frag-r4-20",
        key: "R4-20",
        type: "audio",
        title: "Elevator chime log",
        timestamp: "18:55:00",
        content: "Service elevator stopped strictly on Floor 4; the decommissioned shaft remains welded shut.",
        detailTag: "location",
        authenticity: "authentic",
        supportsSlot: "location"
      }
    ]
  }
];
var SCENARIOS = RAW_SCENARIOS.map((scen) => ({
  ...scen,
  characters: scen.characters ?? SCENARIO_CHARACTERS[scen.slug] ?? [],
  fragments: scen.fragments.map((frag) => {
    const media = frag.media ?? FRAGMENT_MEDIA[frag.id];
    if (media) return { ...frag, media };
    const fallbackType = frag.type === "audio" ? "audio" : frag.type === "visual" ? "image" : "document";
    return {
      ...frag,
      media: {
        mediaType: fallbackType,
        mediaKey: frag.id.replace("frag-", ""),
        locationId: "core-atrium",
        reportLines: [frag.title.toUpperCase(), "----------------------------------------", frag.content]
      }
    };
  })
}));
function getScenarioBySlug(slug) {
  return SCENARIOS.find((s) => s.slug === slug) ?? SCENARIOS[0];
}

// src/shared/engine.ts
var DISTORTION_META = {
  FORGOTTEN_FACE: {
    title: "Forgotten Face",
    description: "An identity memory has vanished from its owner and shared views."
  },
  FALSE_TIMELINE: {
    title: "False Timeline",
    description: "A single timestamp has drifted across all archive records."
  },
  ECHO: {
    title: "Echo",
    description: "One memory fragment now appears twice\u2014with one subtle detail altered."
  },
  MEMORY_SWAP: {
    title: "Memory Swap",
    description: "Two investigators exchanged one fragment each during the surge."
  },
  BLACKOUT: {
    title: "Blackout",
    description: "One evidence category is locked offline until Reconstruction."
  }
};
var AVATAR_COLORS = [
  "#22d3ee",
  "#38bdf8",
  "#f59e0b",
  "#34d399",
  "#a78bfa",
  "#fb7185",
  "#f97316",
  "#2dd4bf",
  "#60a5fa",
  "#facc15"
];
function makeSeededRng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = s * 1664525 + 1013904223 >>> 0;
    return s / 4294967296;
  };
}
function shuffle(arr, rng) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
function getRoleDistribution(count) {
  if (count < 4 || count > 10) {
    throw new Error(`Player count must be between 4 and 10 (got ${count})`);
  }
  const table = {
    4: [3, 0, 1],
    5: [4, 0, 1],
    6: [4, 1, 1],
    7: [5, 1, 1],
    8: [5, 1, 2],
    9: [6, 1, 2],
    10: [7, 1, 2]
  };
  const [inv, arch, cor] = table[count];
  return [
    ...Array(inv).fill("investigator"),
    ...Array(arch).fill("archivist"),
    ...Array(cor).fill("corrupted")
  ];
}
function phaseDurationMs(phase, length) {
  if (phase === "lobby") return null;
  return Math.round(BASE_PHASE_SECONDS[phase] * LENGTH_MULTIPLIER[length] * 1e3);
}
function createRoomState(roomCode, host, settings) {
  return {
    roomCode,
    hostId: host.userId,
    settings,
    phase: "lobby",
    round: 1,
    phaseEndsAt: null,
    abortDeadlineAt: null,
    scenarioSlug: settings.scenarioSlug,
    players: [
      {
        userId: host.userId,
        displayName: host.displayName,
        avatarColor: host.avatarColor ?? AVATAR_COLORS[0],
        seatIndex: 0,
        ready: false,
        connected: true,
        disconnectedAt: null,
        role: null,
        verificationsLeft: 0,
        verifiedInstances: {}
      }
    ],
    fragments: [],
    tradeOffers: [],
    chat: [],
    distortion: null,
    reconstruction: null,
    results: null,
    activityLog: [],
    seqCounter: 0
  };
}
function nextId(state, prefix) {
  state.seqCounter += 1;
  return `${prefix}-${state.seqCounter}`;
}
function pushLog(state, text, now) {
  state.activityLog.push({ id: nextId(state, "log"), text, createdAt: now });
  if (state.activityLog.length > 60) {
    state.activityLog.shift();
  }
}
function pushSystemChat(state, text, now) {
  state.chat.push({
    id: nextId(state, "msg"),
    channel: "system",
    senderId: "system",
    senderName: "Archive",
    text,
    createdAt: now
  });
}
function createEmptyReconstruction() {
  return {
    proposals: {
      incident: [],
      location: [],
      sequence: [],
      identities: [],
      corruptedEvidence: []
    },
    confirmedBy: [],
    locked: false,
    accusationsByUser: {}
  };
}
function setupRound(state, scenario, now, seed) {
  const rng = makeSeededRng(seed);
  const roles = shuffle(getRoleDistribution(state.players.length), rng);
  state.players.forEach((p, idx) => {
    p.role = roles[idx];
    p.verificationsLeft = p.role === "archivist" ? 2 : 0;
    p.verifiedInstances = {};
  });
  const pool2 = shuffle(scenario.fragments, rng);
  const instances = [];
  const playerIds = state.players.map((p) => p.userId);
  const assignTo = (frag, ownerId) => {
    const id = nextId(state, "fi");
    instances.push({
      instanceId: id,
      fragmentId: frag.id,
      key: frag.key,
      type: frag.type,
      title: frag.title,
      timestamp: frag.timestamp,
      content: frag.content,
      detailTag: frag.detailTag,
      authenticity: frag.authenticity,
      supportsSlot: frag.supportsSlot,
      ownerIds: [ownerId],
      shared: false,
      sourceByUser: { [ownerId]: "dealt" },
      hiddenByDistortion: false,
      isEcho: false,
      isShifted: false,
      media: frag.media ? structuredClone(frag.media) : void 0
    });
  };
  if (state.settings.distribution === "normal") {
    let cursor = 0;
    const perPlayer = Math.max(2, Math.floor(pool2.length / playerIds.length));
    for (const pid of playerIds) {
      for (let i = 0; i < perPlayer && cursor < pool2.length; i++) {
        assignTo(pool2[cursor++], pid);
      }
    }
    while (cursor < pool2.length) {
      const pid = playerIds[cursor % playerIds.length];
      assignTo(pool2[cursor++], pid);
    }
  } else {
    let cursor = 0;
    for (const pid of playerIds) {
      const count = 1 + Math.floor(rng() * 4);
      for (let i = 0; i < count && cursor < pool2.length; i++) {
        assignTo(pool2[cursor++], pid);
      }
    }
    for (const pid of playerIds) {
      if (!instances.some((f) => f.ownerIds.includes(pid)) && cursor < pool2.length) {
        assignTo(pool2[cursor++], pid);
      }
    }
  }
  state.scenarioSlug = scenario.slug;
  state.fragments = instances;
  state.tradeOffers = [];
  state.distortion = null;
  state.reconstruction = null;
  state.results = null;
  state.phase = "roles";
  const dur = phaseDurationMs("roles", state.settings.matchLength) ?? 45e3;
  state.phaseEndsAt = now + dur;
  pushLog(state, `Round ${state.round} began (${scenario.title}).`, now);
  pushSystemChat(state, `Round ${state.round} initialized. Inspect your role assignment before exploration opens.`, now);
}
function shiftTimestamp(ts, minutesShift) {
  const match = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(ts);
  if (!match) return ts;
  const h = Number(match[1]);
  const m = Number(match[2]);
  const s = match[3] ?? "00";
  const total = ((h * 60 + m + minutesShift) % 1440 + 1440) % 1440;
  const nh = String(Math.floor(total / 60)).padStart(2, "0");
  const nm = String(total % 60).padStart(2, "0");
  return `${nh}:${nm}:${s}`;
}
function triggerDistortion(state, scenario, now, seed) {
  if (state.distortion) return;
  const rng = makeSeededRng(seed ?? now);
  const allowed = scenario.allowedDistortions;
  const kind = allowed[Math.floor(rng() * allowed.length)] ?? "BLACKOUT";
  const meta = DISTORTION_META[kind];
  const privateDetailsByUser = {};
  let affectedCategory;
  let affectedInstanceId;
  if (kind === "FORGOTTEN_FACE") {
    const target = state.fragments.find((f) => f.detailTag === "identity" && !f.hiddenByDistortion) ?? state.fragments[0];
    if (target) {
      target.hiddenByDistortion = true;
      affectedInstanceId = target.instanceId;
      for (const ownerId of target.ownerIds) {
        privateDetailsByUser[ownerId] = `Your identity fragment "${target.title}" was erased from memory.`;
      }
    }
  } else if (kind === "FALSE_TIMELINE") {
    const target = state.fragments.find((f) => f.detailTag === "timeline" || f.detailTag === "sequence") ?? state.fragments[0];
    if (target) {
      target.originalTimestamp = target.timestamp;
      target.timestamp = shiftTimestamp(target.timestamp, 17);
      target.isShifted = true;
      affectedInstanceId = target.instanceId;
    }
  } else if (kind === "ECHO") {
    const source = state.fragments.find((f) => {
      const def = scenario.fragments.find((s) => s.id === f.fragmentId);
      return Boolean(def?.echoVariantContent || def?.echoVariantTimestamp);
    }) ?? state.fragments[0];
    if (source) {
      const def = scenario.fragments.find((s) => s.id === source.fragmentId);
      const echoOwner = state.players[Math.floor(rng() * state.players.length)]?.userId ?? source.ownerIds[0];
      const echoId = nextId(state, "echo");
      state.fragments.push({
        instanceId: echoId,
        fragmentId: source.fragmentId,
        key: `${source.key}-E`,
        type: source.type,
        title: `${source.title} (Echo)`,
        timestamp: def?.echoVariantTimestamp ?? shiftTimestamp(source.timestamp, 8),
        originalTimestamp: source.timestamp,
        content: def?.echoVariantContent ?? `${source.content} [Minor discrepancy detected in record sequence.]`,
        detailTag: source.detailTag,
        authenticity: "altered",
        ownerIds: [echoOwner],
        shared: true,
        sourceByUser: { [echoOwner]: "echo" },
        hiddenByDistortion: false,
        isEcho: true,
        isShifted: false,
        media: source.media ? {
          ...structuredClone(source.media),
          corruptedFrames: source.media.corruptedFrames ?? [2, 5, 7]
        } : void 0
      });
      affectedInstanceId = echoId;
      privateDetailsByUser[echoOwner] = `An echo copy of "${source.title}" materialized in your archive shard.`;
    }
  } else if (kind === "MEMORY_SWAP") {
    const eligible = shuffle(
      state.players.filter((p) => state.fragments.some((f) => f.ownerIds.includes(p.userId) && !f.hiddenByDistortion)),
      rng
    );
    if (eligible.length >= 2) {
      const pA = eligible[0];
      const pB = eligible[1];
      const fA = state.fragments.find((f) => f.ownerIds.includes(pA.userId) && !f.hiddenByDistortion);
      const fB = state.fragments.find((f) => f.ownerIds.includes(pB.userId) && !f.hiddenByDistortion && f.instanceId !== fA?.instanceId);
      if (fA && fB) {
        fA.ownerIds = fA.ownerIds.filter((id) => id !== pA.userId);
        if (!fA.ownerIds.includes(pB.userId)) fA.ownerIds.push(pB.userId);
        fA.sourceByUser[pB.userId] = "swapped";
        fB.ownerIds = fB.ownerIds.filter((id) => id !== pB.userId);
        if (!fB.ownerIds.includes(pA.userId)) fB.ownerIds.push(pA.userId);
        fB.sourceByUser[pA.userId] = "swapped";
        privateDetailsByUser[pA.userId] = `You swapped "${fA.title}" with ${pB.displayName} and received "${fB.title}".`;
        privateDetailsByUser[pB.userId] = `You swapped "${fB.title}" with ${pA.displayName} and received "${fA.title}".`;
      }
    }
  } else if (kind === "BLACKOUT") {
    const candidates = ["visual", "audio", "written"];
    affectedCategory = candidates[Math.floor(rng() * candidates.length)];
  }
  state.distortion = {
    kind,
    title: meta.title,
    description: kind === "BLACKOUT" && affectedCategory ? `${affectedCategory.toUpperCase()} fragments are locked offline until Reconstruction.` : meta.description,
    triggeredAt: now,
    affectedCategory,
    affectedInstanceId,
    privateDetailsByUser
  };
  pushLog(state, `Distortion triggered: ${meta.title}.`, now);
  pushSystemChat(state, `DISTORTION \u2014 ${meta.title}: ${state.distortion.description}`, now);
}
function leadingProposal(proposals) {
  if (proposals.length === 0) return { leadingOptionId: null, tied: false };
  const sorted = [...proposals].sort((a, b) => b.votes.length - a.votes.length);
  if (sorted[0].votes.length === 0) return { leadingOptionId: null, tied: false };
  if (sorted.length > 1 && sorted[0].votes.length === sorted[1].votes.length) {
    return { leadingOptionId: null, tied: true };
  }
  return { leadingOptionId: sorted[0].optionId, tied: false };
}
function scoreMatch(state, scenario) {
  const recon = state.reconstruction ?? createEmptyReconstruction();
  recon.locked = true;
  const breakdown = {};
  let teamScore = 0;
  for (const slot of RECONSTRUCTION_SLOTS) {
    const { leadingOptionId } = leadingProposal(recon.proposals[slot]);
    const submitted = leadingOptionId;
    const truth = scenario.truth[slot];
    const correct = submitted === truth;
    const points = correct ? SLOT_POINTS[slot] : 0;
    teamScore += points;
    breakdown[slot] = { submitted, truth, correct, points };
  }
  const corruptedIds = state.players.filter((p) => p.role === "corrupted").map((p) => p.userId);
  const requiredN = corruptedIds.length;
  const accusedCounts = {};
  for (const p of state.players) accusedCounts[p.userId] = 0;
  for (const targets of Object.values(recon.accusationsByUser)) {
    const unique = Array.from(new Set(targets)).slice(0, requiredN);
    for (const targetId of unique) {
      if (targetId in accusedCounts) accusedCounts[targetId] += 1;
    }
  }
  const ranked = [...state.players].sort((a, b) => accusedCounts[b.userId] - accusedCounts[a.userId]);
  let topAccusedIds = [];
  let accusationTie = false;
  let accusationSucceeded = false;
  if (requiredN > 0 && ranked.length >= requiredN) {
    const cutCount = accusedCounts[ranked[requiredN - 1].userId];
    if (cutCount === 0) {
      accusationSucceeded = false;
      topAccusedIds = [];
    } else if (ranked.length > requiredN && accusedCounts[ranked[requiredN].userId] === cutCount) {
      accusationTie = true;
      accusationSucceeded = false;
      topAccusedIds = ranked.filter((p) => accusedCounts[p.userId] >= cutCount).map((p) => p.userId);
    } else {
      topAccusedIds = ranked.slice(0, requiredN).map((p) => p.userId);
      accusationSucceeded = topAccusedIds.every((id) => corruptedIds.includes(id));
    }
  }
  const requiredScore = 70;
  const winner = teamScore >= requiredScore && accusationSucceeded ? "investigators" : "corrupted";
  const correctCorruptedFragId = scenario.truth.corruptedEvidence;
  const corruptedSlotCorrect = breakdown.corruptedEvidence.correct;
  const playerReveals = state.players.map((p) => {
    let bonus = 0;
    const bonusReasons = [];
    if (p.role === "archivist") {
      for (const [instId, verdict] of Object.entries(p.verifiedInstances)) {
        const inst = state.fragments.find((f) => f.instanceId === instId);
        if (!inst) continue;
        if (verdict === "ALTERED" && inst.fragmentId === correctCorruptedFragId && corruptedSlotCorrect) {
          bonus += 5;
          bonusReasons.push("Verified corrupted fragment used (+5)");
          break;
        }
      }
    }
    const sharedCorrect = state.fragments.some(
      (f) => f.shared && f.sourceByUser[p.userId] === "dealt" && f.authenticity === "authentic" && f.supportsSlot && breakdown[f.supportsSlot]?.correct
    );
    if (sharedCorrect) {
      bonus += 3;
      bonusReasons.push("Shared correct evidence (+3)");
    }
    if (p.role === "corrupted" && winner === "corrupted") {
      bonus += 10;
      bonusReasons.push("Corrupted objective achieved (+10)");
    } else if (p.role === "investigator" && winner === "investigators") {
      const acc = recon.accusationsByUser[p.userId] ?? [];
      if (corruptedIds.some((cid) => acc.includes(cid))) {
        bonus += 10;
        bonusReasons.push("Identified a Corrupted operative (+10)");
      }
    } else if (p.role === "archivist" && teamScore >= requiredScore) {
      bonus += 10;
      bonusReasons.push("Archive truth restored above 70 (+10)");
    }
    return {
      userId: p.userId,
      displayName: p.displayName,
      role: p.role ?? "investigator",
      accusation: recon.accusationsByUser[p.userId] ?? [],
      bonus,
      bonusReasons
    };
  });
  const fragmentReveals = state.fragments.map((f) => ({
    instanceId: f.instanceId,
    key: f.key,
    title: f.title,
    authenticity: f.authenticity,
    wasEcho: f.isEcho,
    wasShifted: f.isShifted,
    originalTimestamp: f.originalTimestamp
  }));
  return {
    winner,
    teamScore,
    requiredScore,
    breakdown,
    truthSummary: scenario.truth.summary,
    corruptedIds,
    accusedCounts,
    topAccusedIds,
    accusationSucceeded,
    accusationTie,
    playerReveals,
    fragmentReveals,
    distortion: state.distortion ? {
      kind: state.distortion.kind,
      title: state.distortion.title,
      description: state.distortion.description
    } : null,
    round: state.round,
    totalRounds: state.settings.rounds
  };
}
function moveToNextPhase(state, scenario, now, seed) {
  const nextMap = {
    roles: "exploration",
    exploration: "discussion",
    discussion: "distortion",
    distortion: "final_investigation",
    final_investigation: "reconstruction",
    reconstruction: "results"
  };
  const nextPhase = nextMap[state.phase];
  if (!nextPhase) return;
  state.phase = nextPhase;
  const dur = phaseDurationMs(nextPhase, state.settings.matchLength);
  state.phaseEndsAt = dur ? now + dur : null;
  if (nextPhase === "distortion") {
    triggerDistortion(state, scenario, now, seed);
  } else if (nextPhase === "reconstruction") {
    state.reconstruction = createEmptyReconstruction();
    pushSystemChat(state, "Reconstruction open. Propose answers, vote, confirm, and submit your secret accusation.", now);
  } else if (nextPhase === "results") {
    state.results = scoreMatch(state, scenario);
    pushSystemChat(
      state,
      `Match locked. Team score ${state.results.teamScore}/100. Winner: ${state.results.winner === "investigators" ? "Investigators" : "Corrupted"}.`,
      now
    );
  } else if (nextPhase === "discussion") {
    pushSystemChat(state, "Discussion open. Private messages and fragment trades are now enabled.", now);
  } else if (nextPhase === "final_investigation") {
    pushSystemChat(state, "Final Investigation open. Cross-check remaining records before Reconstruction.", now);
  } else if (nextPhase === "exploration") {
    pushSystemChat(state, "Exploration open. Inspect and share fragments with the team.", now);
  }
}
function cloneState(state) {
  return structuredClone(state);
}
function applyAction(inputState, action, now) {
  const state = cloneState(inputState);
  const effects = [];
  const actor = state.players.find((p) => p.userId === action.actorId);
  if (!actor) {
    return { state: inputState, ok: false, error: "NOT_IN_ROOM", effects };
  }
  const scenario = getScenarioBySlug(state.scenarioSlug ?? state.settings.scenarioSlug);
  switch (action.type) {
    case "START_MATCH": {
      if (state.phase !== "lobby") return { state: inputState, ok: false, error: "INVALID_PHASE", effects };
      if (actor.userId !== state.hostId) return { state: inputState, ok: false, error: "HOST_ONLY", effects };
      if (state.players.length < 4 || state.players.length > 10) {
        return { state: inputState, ok: false, error: "NEED_4_TO_10_PLAYERS", effects };
      }
      if (!state.players.every((p) => p.ready)) {
        return { state: inputState, ok: false, error: "PLAYERS_NOT_READY", effects };
      }
      state.round = 1;
      state.chat = [];
      state.activityLog = [];
      const chosenScenario = getScenarioBySlug(state.settings.scenarioSlug);
      setupRound(state, chosenScenario, now, action.seed ?? now);
      return { state, ok: true, effects };
    }
    case "ADVANCE_PHASE": {
      if (state.phase === "lobby" || state.phase === "results") {
        return { state: inputState, ok: false, error: "INVALID_PHASE", effects };
      }
      if (!action.force && actor.userId !== state.hostId) {
        return { state: inputState, ok: false, error: "HOST_ONLY", effects };
      }
      moveToNextPhase(state, scenario, now, now);
      return { state, ok: true, effects };
    }
    case "NEXT_ROUND": {
      if (state.phase !== "results") return { state: inputState, ok: false, error: "INVALID_PHASE", effects };
      if (actor.userId !== state.hostId) return { state: inputState, ok: false, error: "HOST_ONLY", effects };
      if (state.round >= state.settings.rounds) {
        return { state: inputState, ok: false, error: "MATCH_COMPLETE", effects };
      }
      state.round += 1;
      const slugPool = ["memory-zero", "the-missing-hour", "room-404"];
      const nextSlug = slugPool[(slugPool.indexOf(scenario.slug) + 1) % slugPool.length];
      setupRound(state, getScenarioBySlug(nextSlug), now, action.seed ?? now);
      return { state, ok: true, effects };
    }
    case "RETURN_TO_LOBBY": {
      if (actor.userId !== state.hostId) return { state: inputState, ok: false, error: "HOST_ONLY", effects };
      state.phase = "lobby";
      state.phaseEndsAt = null;
      state.fragments = [];
      state.tradeOffers = [];
      state.distortion = null;
      state.reconstruction = null;
      state.results = null;
      state.players.forEach((p) => {
        p.ready = false;
        p.role = null;
        p.verificationsLeft = 0;
        p.verifiedInstances = {};
      });
      pushSystemChat(state, "Returned to lobby. Ready up for a new match.", now);
      return { state, ok: true, effects };
    }
    case "SHARE_FRAGMENT": {
      if (!["exploration", "discussion", "final_investigation"].includes(state.phase)) {
        return { state: inputState, ok: false, error: "INVALID_PHASE", effects };
      }
      const frag = state.fragments.find((f) => f.instanceId === action.instanceId);
      if (!frag || !frag.ownerIds.includes(actor.userId)) {
        return { state: inputState, ok: false, error: "FRAGMENT_NOT_OWNED", effects };
      }
      if (frag.hiddenByDistortion) {
        return { state: inputState, ok: false, error: "FRAGMENT_HIDDEN", effects };
      }
      if (state.distortion?.kind === "BLACKOUT" && frag.type === state.distortion.affectedCategory) {
        return { state: inputState, ok: false, error: "CATEGORY_BLACKOUT", effects };
      }
      frag.shared = true;
      pushLog(state, `${actor.displayName} shared "${frag.title}" with the archive board.`, now);
      return { state, ok: true, effects };
    }
    case "OFFER_TRADE": {
      if (!["discussion", "final_investigation"].includes(state.phase)) {
        return { state: inputState, ok: false, error: "INVALID_PHASE", effects };
      }
      if (action.toUserId === actor.userId) {
        return { state: inputState, ok: false, error: "INVALID_TARGET", effects };
      }
      const targetPlayer = state.players.find((p) => p.userId === action.toUserId);
      const offered = state.fragments.find((f) => f.instanceId === action.offeredInstanceId);
      const requested = state.fragments.find((f) => f.instanceId === action.requestedInstanceId);
      if (!targetPlayer || !offered || !requested) {
        return { state: inputState, ok: false, error: "TRADE_INVALID", effects };
      }
      if (!offered.ownerIds.includes(actor.userId) || !requested.ownerIds.includes(targetPlayer.userId)) {
        return { state: inputState, ok: false, error: "TRADE_OWNERSHIP_INVALID", effects };
      }
      if (offered.hiddenByDistortion || requested.hiddenByDistortion) {
        return { state: inputState, ok: false, error: "FRAGMENT_HIDDEN", effects };
      }
      state.tradeOffers.push({
        id: nextId(state, "tr"),
        fromUserId: actor.userId,
        toUserId: targetPlayer.userId,
        offeredInstanceId: offered.instanceId,
        requestedInstanceId: requested.instanceId,
        status: "pending",
        createdAt: now
      });
      pushLog(state, `${actor.displayName} proposed a fragment trade to ${targetPlayer.displayName}.`, now);
      return { state, ok: true, effects };
    }
    case "REPLY_TRADE": {
      if (!["discussion", "final_investigation"].includes(state.phase)) {
        return { state: inputState, ok: false, error: "INVALID_PHASE", effects };
      }
      const offer = state.tradeOffers.find((t) => t.id === action.tradeId);
      if (!offer || offer.toUserId !== actor.userId || offer.status !== "pending") {
        return { state: inputState, ok: false, error: "TRADE_NOT_FOUND", effects };
      }
      if (!action.accept) {
        offer.status = "declined";
        return { state, ok: true, effects };
      }
      const fOffer = state.fragments.find((f) => f.instanceId === offer.offeredInstanceId);
      const fReq = state.fragments.find((f) => f.instanceId === offer.requestedInstanceId);
      if (!fOffer || !fReq || !fOffer.ownerIds.includes(offer.fromUserId) || !fReq.ownerIds.includes(offer.toUserId)) {
        offer.status = "declined";
        return { state: inputState, ok: false, error: "TRADE_EXPIRED", effects };
      }
      fOffer.ownerIds = fOffer.ownerIds.filter((id) => id !== offer.fromUserId);
      if (!fOffer.ownerIds.includes(offer.toUserId)) fOffer.ownerIds.push(offer.toUserId);
      fOffer.sourceByUser[offer.toUserId] = "traded";
      fReq.ownerIds = fReq.ownerIds.filter((id) => id !== offer.toUserId);
      if (!fReq.ownerIds.includes(offer.fromUserId)) fReq.ownerIds.push(offer.fromUserId);
      fReq.sourceByUser[offer.fromUserId] = "traded";
      offer.status = "accepted";
      const sender = state.players.find((p) => p.userId === offer.fromUserId);
      pushLog(state, `${sender?.displayName ?? "Player"} and ${actor.displayName} completed a fragment trade.`, now);
      return { state, ok: true, effects };
    }
    case "VERIFY_FRAGMENT": {
      if (!["exploration", "discussion", "final_investigation"].includes(state.phase)) {
        return { state: inputState, ok: false, error: "INVALID_PHASE", effects };
      }
      if (actor.role !== "archivist") {
        return { state: inputState, ok: false, error: "ARCHIVIST_ONLY", effects };
      }
      if (actor.verificationsLeft <= 0) {
        return { state: inputState, ok: false, error: "NO_VERIFICATIONS_LEFT", effects };
      }
      const frag = state.fragments.find((f) => f.instanceId === action.instanceId);
      if (!frag || !frag.shared && !frag.ownerIds.includes(actor.userId)) {
        return { state: inputState, ok: false, error: "FRAGMENT_NOT_VISIBLE", effects };
      }
      if (frag.hiddenByDistortion) {
        return { state: inputState, ok: false, error: "FRAGMENT_HIDDEN", effects };
      }
      if (state.distortion?.kind === "BLACKOUT" && frag.type === state.distortion.affectedCategory) {
        return { state: inputState, ok: false, error: "CATEGORY_BLACKOUT", effects };
      }
      if (actor.verifiedInstances[frag.instanceId]) {
        return { state: inputState, ok: false, error: "ALREADY_VERIFIED", effects };
      }
      const verdict = frag.isEcho ? "INCONCLUSIVE" : frag.authenticity === "authentic" ? "AUTHENTIC" : "ALTERED";
      actor.verificationsLeft -= 1;
      actor.verifiedInstances[frag.instanceId] = verdict;
      effects.push({ type: "VERIFICATION", userId: actor.userId, verdict, instanceId: frag.instanceId });
      return { state, ok: true, effects };
    }
    case "CHAT_PUBLIC": {
      if (state.phase === "roles") {
        return { state: inputState, ok: false, error: "INVALID_PHASE", effects };
      }
      const text = action.text.trim().slice(0, 400);
      if (!text) return { state: inputState, ok: false, error: "EMPTY_MESSAGE", effects };
      state.chat.push({
        id: nextId(state, "msg"),
        channel: "public",
        senderId: actor.userId,
        senderName: actor.displayName,
        text,
        createdAt: now
      });
      if (state.chat.length > 250) state.chat.shift();
      return { state, ok: true, effects };
    }
    case "CHAT_PRIVATE": {
      if (!["discussion", "final_investigation"].includes(state.phase)) {
        return { state: inputState, ok: false, error: "PRIVATE_CHAT_CLOSED", effects };
      }
      const text = action.text.trim().slice(0, 400);
      if (!text) return { state: inputState, ok: false, error: "EMPTY_MESSAGE", effects };
      if (action.channel === "corrupted") {
        if (actor.role !== "corrupted") {
          return { state: inputState, ok: false, error: "CORRUPTED_ONLY", effects };
        }
        state.chat.push({
          id: nextId(state, "msg"),
          channel: "corrupted",
          senderId: actor.userId,
          senderName: actor.displayName,
          text,
          createdAt: now
        });
      } else {
        if (!action.recipientId || action.recipientId === actor.userId) {
          return { state: inputState, ok: false, error: "INVALID_RECIPIENT", effects };
        }
        const exists = state.players.some((p) => p.userId === action.recipientId);
        if (!exists) return { state: inputState, ok: false, error: "RECIPIENT_NOT_FOUND", effects };
        state.chat.push({
          id: nextId(state, "msg"),
          channel: "private",
          senderId: actor.userId,
          senderName: actor.displayName,
          recipientId: action.recipientId,
          text,
          createdAt: now
        });
      }
      if (state.chat.length > 250) state.chat.shift();
      return { state, ok: true, effects };
    }
    case "RECON_PROPOSE": {
      if (state.phase !== "reconstruction" || !state.reconstruction || state.reconstruction.locked) {
        return { state: inputState, ok: false, error: "INVALID_PHASE", effects };
      }
      const valid = scenario.options[action.slot].some((o) => o.id === action.optionId);
      if (!valid) return { state: inputState, ok: false, error: "INVALID_OPTION", effects };
      const list = state.reconstruction.proposals[action.slot];
      let prop = list.find((p) => p.optionId === action.optionId);
      if (!prop) {
        prop = { optionId: action.optionId, proposedBy: actor.userId, votes: [] };
        list.push(prop);
      }
      for (const item of list) {
        item.votes = item.votes.filter((id) => id !== actor.userId);
      }
      prop.votes.push(actor.userId);
      return { state, ok: true, effects };
    }
    case "RECON_VOTE": {
      if (state.phase !== "reconstruction" || !state.reconstruction || state.reconstruction.locked) {
        return { state: inputState, ok: false, error: "INVALID_PHASE", effects };
      }
      const list = state.reconstruction.proposals[action.slot];
      const prop = list.find((p) => p.optionId === action.optionId);
      if (!prop) return { state: inputState, ok: false, error: "PROPOSAL_NOT_FOUND", effects };
      for (const item of list) {
        item.votes = item.votes.filter((id) => id !== actor.userId);
      }
      prop.votes.push(actor.userId);
      return { state, ok: true, effects };
    }
    case "RECON_CONFIRM": {
      if (state.phase !== "reconstruction" || !state.reconstruction || state.reconstruction.locked) {
        return { state: inputState, ok: false, error: "INVALID_PHASE", effects };
      }
      const list = state.reconstruction.confirmedBy.filter((id) => id !== actor.userId);
      if (action.confirmed) list.push(actor.userId);
      state.reconstruction.confirmedBy = list;
      if (list.length > state.players.length / 2) {
        moveToNextPhase(state, scenario, now, now);
      }
      return { state, ok: true, effects };
    }
    case "RECON_ACCUSE": {
      if (state.phase !== "reconstruction" || !state.reconstruction || state.reconstruction.locked) {
        return { state: inputState, ok: false, error: "INVALID_PHASE", effects };
      }
      const maxN = state.players.filter((p) => p.role === "corrupted").length;
      const cleaned = Array.from(
        new Set(
          action.targetIds.filter(
            (id) => id !== actor.userId && state.players.some((p) => p.userId === id)
          )
        )
      ).slice(0, maxN);
      state.reconstruction.accusationsByUser[actor.userId] = cleaned;
      return { state, ok: true, effects };
    }
  }
}
function viewFor(state, viewerUserId, serverNow) {
  const viewer = state.players.find((p) => p.userId === viewerUserId);
  const scenario = state.scenarioSlug ? getScenarioBySlug(state.scenarioSlug) : null;
  const blackoutCategory = state.distortion?.kind === "BLACKOUT" && state.phase !== "reconstruction" && state.phase !== "results" ? state.distortion.affectedCategory : void 0;
  const myRole = viewer?.role ?? null;
  const objective = scenario && myRole ? myRole === "corrupted" ? scenario.objectives.corrupted : myRole === "archivist" ? scenario.objectives.archivist : scenario.objectives.investigator : null;
  const fellowCorruptedIds = myRole === "corrupted" ? state.players.filter((p) => p.role === "corrupted" && p.userId !== viewerUserId).map((p) => p.userId) : [];
  const toFragmentView = (f) => {
    const obstructed = Boolean(blackoutCategory && f.type === blackoutCategory);
    const hidden = f.hiddenByDistortion && state.phase !== "results";
    return {
      instanceId: f.instanceId,
      key: f.key,
      type: f.type,
      title: hidden ? "Redacted Identity Record" : obstructed ? "Signal Offline" : f.title,
      timestamp: hidden || obstructed ? "--:--:--" : f.timestamp,
      content: hidden ? "This identity fragment was erased by a Forgotten Face distortion." : obstructed ? `${f.type.toUpperCase()} records are unavailable during Blackout until Reconstruction.` : f.content,
      detailTag: f.detailTag,
      source: f.sourceByUser[viewerUserId] ?? (f.shared ? "shared" : "dealt"),
      ownerIds: [...f.ownerIds],
      shared: f.shared,
      hiddenByDistortion: hidden,
      obstructedReason: obstructed ? "BLACKOUT" : hidden ? "FORGOTTEN_FACE" : void 0,
      verificationVerdict: viewer?.verifiedInstances[f.instanceId],
      media: hidden || obstructed ? void 0 : f.media
    };
  };
  const myFragments = state.fragments.filter((f) => f.ownerIds.includes(viewerUserId)).map(toFragmentView);
  const sharedFragments = state.fragments.filter((f) => f.shared).map(toFragmentView);
  const otherPlayerFragments = state.players.filter((p) => p.userId !== viewerUserId).map((p) => ({
    userId: p.userId,
    fragments: state.fragments.filter((f) => f.ownerIds.includes(p.userId)).map((f) => ({
      instanceId: f.instanceId,
      title: f.hiddenByDistortion ? "Redacted Fragment" : f.title,
      type: f.type,
      obscured: f.hiddenByDistortion || Boolean(blackoutCategory && f.type === blackoutCategory)
    }))
  }));
  const visibleChat = state.chat.filter((m) => {
    if (m.channel === "public" || m.channel === "system") return true;
    if (m.channel === "corrupted") return myRole === "corrupted" || state.phase === "results";
    if (m.channel === "private") {
      return m.senderId === viewerUserId || m.recipientId === viewerUserId;
    }
    return false;
  });
  const tradeOffers = state.tradeOffers.filter((t) => t.fromUserId === viewerUserId || t.toUserId === viewerUserId).map((t) => ({
    id: t.id,
    fromUserId: t.fromUserId,
    toUserId: t.toUserId,
    offeredInstanceId: t.offeredInstanceId,
    offeredTitle: state.fragments.find((f) => f.instanceId === t.offeredInstanceId)?.title ?? "Fragment",
    requestedInstanceId: t.requestedInstanceId,
    requestedTitle: state.fragments.find((f) => f.instanceId === t.requestedInstanceId)?.title ?? "Fragment",
    status: t.status,
    createdAt: t.createdAt
  }));
  const reconstructionView = state.reconstruction ? {
    slots: Object.fromEntries(
      RECONSTRUCTION_SLOTS.map((slot) => {
        const list = state.reconstruction.proposals[slot];
        const { leadingOptionId, tied } = leadingProposal(list);
        return [
          slot,
          {
            proposals: list.map((item) => ({
              optionId: item.optionId,
              proposedBy: item.proposedBy,
              votes: [...item.votes]
            })),
            leadingOptionId,
            tied
          }
        ];
      })
    ),
    confirmedBy: [...state.reconstruction.confirmedBy],
    locked: state.reconstruction.locked,
    myAccusation: [...state.reconstruction.accusationsByUser[viewerUserId] ?? []],
    accusationSubmittedCount: Object.values(state.reconstruction.accusationsByUser).filter(
      (arr) => arr.length > 0
    ).length,
    requiredAccusations: state.players.filter((p) => p.role === "corrupted").length
  } : null;
  return {
    roomCode: state.roomCode,
    phase: state.phase,
    round: state.round,
    totalRounds: state.settings.rounds,
    settings: { ...state.settings },
    hostId: state.hostId,
    serverNow,
    phaseEndsAt: state.phaseEndsAt,
    abortDeadlineAt: state.abortDeadlineAt,
    scenario: scenario ? {
      slug: scenario.slug,
      title: scenario.title,
      subtitle: scenario.subtitle,
      briefing: scenario.briefing,
      difficulty: scenario.difficulty,
      options: scenario.options,
      characters: scenario.characters ?? []
    } : null,
    players: state.players.map((p) => ({
      userId: p.userId,
      displayName: p.displayName,
      avatarColor: p.avatarColor,
      seatIndex: p.seatIndex,
      ready: p.ready,
      connected: p.connected,
      isHost: p.userId === state.hostId
    })),
    me: {
      userId: viewerUserId,
      role: myRole,
      objective,
      fellowCorruptedIds,
      verificationsLeft: viewer?.verificationsLeft ?? 0
    },
    myFragments,
    sharedFragments,
    otherPlayerFragments,
    tradeOffers,
    chat: visibleChat,
    distortion: state.distortion ? {
      kind: state.distortion.kind,
      title: state.distortion.title,
      description: state.distortion.description,
      triggeredAt: state.distortion.triggeredAt,
      affectedCategory: state.distortion.affectedCategory,
      privateDetail: state.distortion.privateDetailsByUser[viewerUserId]
    } : null,
    reconstruction: reconstructionView,
    results: state.phase === "results" ? state.results : null,
    activityLog: [...state.activityLog].slice(-25)
  };
}

// server.ts
import { AccessToken, RoomServiceClient } from "livekit-server-sdk";

// src/db/neon.ts
import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";
var envLocalPath = path.resolve(process.cwd(), ".env.local");
if (fs.existsSync(envLocalPath)) {
  dotenv.config({ path: envLocalPath, override: false });
}
dotenv.config({ override: false });
var pool = null;
var dbReady = false;
function isDatabaseEnabled() {
  return Boolean(process.env.DATABASE_URL);
}
function isDatabaseReady() {
  return dbReady;
}
function normalizeNeonUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    const mode = parsed.searchParams.get("sslmode");
    if (mode === "require" || mode === "prefer" || mode === "verify-ca") {
      parsed.searchParams.set("sslmode", "verify-full");
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}
function getPool() {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error("DATABASE_URL is not configured");
    }
    pool = new Pool({
      connectionString: normalizeNeonUrl(connectionString),
      max: 10,
      idleTimeoutMillis: 3e4,
      connectionTimeoutMillis: 1e4
    });
    pool.on("error", (err) => {
      console.error("[db] Unexpected pool error:", err.message);
    });
  }
  return pool;
}
function mapUserRow(row) {
  return {
    id: String(row.id),
    email: String(row.email),
    displayName: String(row.display_name),
    passwordHash: String(row.password_hash),
    avatarColor: String(row.avatar_color),
    verifiedAt: row.verified_at ? new Date(String(row.verified_at)).getTime() : null,
    stats: {
      played: Number(row.played ?? 0),
      wins: Number(row.wins ?? 0),
      winsByRole: {
        investigator: Number(row.wins_investigator ?? 0),
        archivist: Number(row.wins_archivist ?? 0),
        corrupted: Number(row.wins_corrupted ?? 0)
      }
    },
    createdAt: row.created_at ? new Date(String(row.created_at)).getTime() : Date.now()
  };
}
async function initDatabase() {
  if (!isDatabaseEnabled()) {
    dbReady = false;
    return false;
  }
  const p = getPool();
  await p.query(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      avatar_color TEXT NOT NULL,
      verified_at TIMESTAMPTZ,
      played INTEGER NOT NULL DEFAULT 0,
      wins INTEGER NOT NULL DEFAULT 0,
      wins_investigator INTEGER NOT NULL DEFAULT 0,
      wins_archivist INTEGER NOT NULL DEFAULT 0,
      wins_corrupted INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

    CREATE TABLE IF NOT EXISTS email_tokens (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      purpose TEXT NOT NULL CHECK (purpose IN ('verify', 'reset')),
      expires_at TIMESTAMPTZ NOT NULL,
      used_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS match_history (
      id TEXT PRIMARY KEY,
      room_code TEXT NOT NULL,
      scenario_slug TEXT NOT NULL,
      round INTEGER NOT NULL,
      winner TEXT NOT NULL CHECK (winner IN ('investigators', 'corrupted')),
      team_score INTEGER NOT NULL DEFAULT 0,
      required_score INTEGER NOT NULL DEFAULT 0,
      player_count INTEGER NOT NULL,
      players_json JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS match_participants (
      match_id TEXT NOT NULL REFERENCES match_history(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      won BOOLEAN NOT NULL,
      bonus INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (match_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_match_participants_user_id ON match_participants(user_id);
  `);
  await p.query(`DELETE FROM sessions WHERE expires_at < NOW()`);
  dbReady = true;
  return true;
}
async function dbCountUsers() {
  const { rows } = await getPool().query(`SELECT COUNT(*)::int AS count FROM users`);
  return Number(rows[0]?.count ?? 0);
}
async function dbFindUserById(id) {
  const { rows } = await getPool().query(`SELECT * FROM users WHERE id = $1 LIMIT 1`, [id]);
  return rows[0] ? mapUserRow(rows[0]) : null;
}
async function dbFindUserByEmail(email) {
  const { rows } = await getPool().query(`SELECT * FROM users WHERE email = $1 LIMIT 1`, [email.toLowerCase()]);
  return rows[0] ? mapUserRow(rows[0]) : null;
}
async function dbInsertUser(user) {
  const { rows } = await getPool().query(
    `INSERT INTO users (id, email, display_name, password_hash, avatar_color, verified_at, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, to_timestamp($7 / 1000.0))
     RETURNING *`,
    [
      user.id,
      user.email.toLowerCase(),
      user.displayName,
      user.passwordHash,
      user.avatarColor,
      user.verifiedAt ? new Date(user.verifiedAt) : null,
      user.createdAt
    ]
  );
  return mapUserRow(rows[0]);
}
async function dbUpdateUserProfile(id, updates) {
  const { rows } = await getPool().query(
    `UPDATE users
     SET display_name = COALESCE($2, display_name),
         avatar_color = COALESCE($3, avatar_color)
     WHERE id = $1
     RETURNING *`,
    [id, updates.displayName ?? null, updates.avatarColor ?? null]
  );
  return rows[0] ? mapUserRow(rows[0]) : null;
}
async function dbMarkUserVerified(id, verifiedAt) {
  await getPool().query(`UPDATE users SET verified_at = to_timestamp($2 / 1000.0) WHERE id = $1`, [id, verifiedAt]);
}
async function dbUpdateUserPassword(id, passwordHash) {
  await getPool().query(`UPDATE users SET password_hash = $2 WHERE id = $1`, [id, passwordHash]);
}
async function dbInsertSession(tokenHash, userId, expiresAt) {
  await getPool().query(
    `INSERT INTO sessions (token_hash, user_id, expires_at)
     VALUES ($1, $2, to_timestamp($3 / 1000.0))`,
    [tokenHash, userId, expiresAt]
  );
}
async function dbFindUserBySessionHash(tokenHash) {
  const { rows } = await getPool().query(
    `SELECT u.*, s.expires_at AS session_expires_at
     FROM sessions s
     INNER JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1
     LIMIT 1`,
    [tokenHash]
  );
  const row = rows[0];
  if (!row) return null;
  if (new Date(String(row.session_expires_at)).getTime() < Date.now()) {
    await getPool().query(`DELETE FROM sessions WHERE token_hash = $1`, [tokenHash]);
    return null;
  }
  return mapUserRow(row);
}
async function dbDeleteSession(tokenHash) {
  await getPool().query(`DELETE FROM sessions WHERE token_hash = $1`, [tokenHash]);
}
async function dbDeleteSessionsForUser(userId) {
  await getPool().query(`DELETE FROM sessions WHERE user_id = $1`, [userId]);
}
async function dbInsertEmailToken(tokenHash, userId, purpose, expiresAt) {
  await getPool().query(
    `INSERT INTO email_tokens (token_hash, user_id, purpose, expires_at)
     VALUES ($1, $2, $3, to_timestamp($4 / 1000.0))`,
    [tokenHash, userId, purpose, expiresAt]
  );
}
async function dbConsumeEmailToken(tokenHash, purpose) {
  const { rows } = await getPool().query(
    `UPDATE email_tokens
     SET used_at = NOW()
     WHERE token_hash = $1 AND purpose = $2 AND used_at IS NULL AND expires_at > NOW()
     RETURNING user_id`,
    [tokenHash, purpose]
  );
  return rows[0]?.user_id ? String(rows[0].user_id) : null;
}
async function dbRecordMatchResult(record) {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const inserted = await client.query(
      `INSERT INTO match_history (id, room_code, scenario_slug, round, winner, team_score, required_score, player_count, players_json, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, to_timestamp($10 / 1000.0))
       ON CONFLICT (id) DO NOTHING
       RETURNING id`,
      [
        record.id,
        record.roomCode,
        record.scenarioSlug,
        record.round,
        record.winner,
        record.teamScore,
        record.requiredScore,
        record.players.length,
        JSON.stringify(record.players),
        record.createdAt
      ]
    );
    if (inserted.rowCount === 0) {
      await client.query("COMMIT");
      return false;
    }
    for (const p of record.players) {
      await client.query(
        `INSERT INTO match_participants (match_id, user_id, role, won, bonus)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (match_id, user_id) DO NOTHING`,
        [record.id, p.userId, p.role, p.won, p.bonus]
      );
      await client.query(
        `UPDATE users
         SET played = played + 1,
             wins = wins + $2,
             wins_investigator = wins_investigator + $3,
             wins_archivist = wins_archivist + $4,
             wins_corrupted = wins_corrupted + $5
         WHERE id = $1`,
        [
          p.userId,
          p.won ? 1 : 0,
          p.won && p.role === "investigator" ? 1 : 0,
          p.won && p.role === "archivist" ? 1 : 0,
          p.won && p.role === "corrupted" ? 1 : 0
        ]
      );
    }
    await client.query("COMMIT");
    return true;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
async function dbGetMatchesForUser(userId, limit = 20) {
  const safeLimit = Math.max(1, Math.min(50, Math.floor(limit)));
  const { rows } = await getPool().query(
    `SELECT mh.id, mh.room_code, mh.scenario_slug, mh.round, mh.winner, mh.team_score, mh.required_score,
            mh.player_count, mh.created_at, mp.role, mp.won, mp.bonus
     FROM match_participants mp
     INNER JOIN match_history mh ON mh.id = mp.match_id
     WHERE mp.user_id = $1
     ORDER BY mh.created_at DESC
     LIMIT $2`,
    [userId, safeLimit]
  );
  return rows.map((r) => ({
    id: String(r.id),
    roomCode: String(r.room_code),
    scenarioSlug: String(r.scenario_slug),
    round: Number(r.round),
    winner: r.winner === "corrupted" ? "corrupted" : "investigators",
    teamScore: Number(r.team_score ?? 0),
    requiredScore: Number(r.required_score ?? 0),
    role: r.role,
    won: Boolean(r.won),
    bonus: Number(r.bonus ?? 0),
    playerCount: Number(r.player_count ?? 0),
    createdAt: new Date(String(r.created_at)).getTime()
  }));
}
async function closeDatabase() {
  if (pool) {
    await pool.end();
    pool = null;
    dbReady = false;
  }
}

// server.ts
var PORT = Number(process.env.PORT ?? 3e3);
var IS_PROD = process.env.NODE_ENV === "production";
var SESSION_COOKIE = "ml_session";
var SESSION_TTL_MS = 1e3 * 60 * 60 * 24 * 7;
var usersById = /* @__PURE__ */ new Map();
var usersByEmail = /* @__PURE__ */ new Map();
var sessionsByHash = /* @__PURE__ */ new Map();
var emailTokensByHash = /* @__PURE__ */ new Map();
var matchHistoryMemory = [];
var rooms = /* @__PURE__ */ new Map();
var userRoomMap = /* @__PURE__ */ new Map();
var statsRecordedForRound = /* @__PURE__ */ new Set();
var rateLimits = /* @__PURE__ */ new Map();
function hashToken(raw) {
  return crypto.createHash("sha256").update(raw).digest("hex");
}
function makeRoomCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += alphabet[crypto.randomInt(0, alphabet.length)];
  }
  return rooms.has(code) ? makeRoomCode() : code;
}
function checkRateLimit(key, maxRequests, windowMs) {
  const now = Date.now();
  const prev = rateLimits.get(key) ?? [];
  const kept = prev.filter((t) => now - t < windowMs);
  if (kept.length >= maxRequests) {
    rateLimits.set(key, kept);
    return false;
  }
  kept.push(now);
  rateLimits.set(key, kept);
  return true;
}
function isGuestId(userId) {
  return userId.startsWith("gst-");
}
function toPublicUser(user) {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    avatarColor: user.avatarColor,
    verifiedAt: user.verifiedAt,
    ..."isGuest" in user && user.isGuest || isGuestId(user.id) ? { isGuest: true } : {},
    stats: {
      played: user.stats.played,
      wins: user.stats.wins,
      winsByRole: { ...user.stats.winsByRole }
    }
  };
}
async function getUserById(id) {
  if (isGuestId(id)) return usersById.get(id) ?? null;
  if (isDatabaseReady()) return dbFindUserById(id);
  return usersById.get(id) ?? null;
}
async function getUserByEmail(email) {
  const norm = email.toLowerCase();
  if (isDatabaseReady()) return dbFindUserByEmail(norm);
  const id = usersByEmail.get(norm);
  return id ? usersById.get(id) ?? null : null;
}
async function createSession(userId) {
  const rawToken = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashToken(rawToken);
  const expiresAt = Date.now() + SESSION_TTL_MS;
  if (isDatabaseReady() && !isGuestId(userId)) {
    await dbInsertSession(tokenHash, userId, expiresAt);
  } else {
    sessionsByHash.set(tokenHash, { tokenHash, userId, expiresAt });
  }
  return { rawToken, expiresAt };
}
async function getUserFromToken(rawToken) {
  if (!rawToken) return null;
  const tokenHash = hashToken(rawToken);
  const memSess = sessionsByHash.get(tokenHash);
  if (memSess) {
    if (memSess.expiresAt < Date.now()) {
      sessionsByHash.delete(memSess.tokenHash);
      if (isGuestId(memSess.userId)) usersById.delete(memSess.userId);
      return null;
    }
    return usersById.get(memSess.userId) ?? null;
  }
  if (isDatabaseReady()) {
    return dbFindUserBySessionHash(tokenHash);
  }
  return null;
}
function extractRequestToken(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }
  const cookieToken = req.cookies?.[SESSION_COOKIE];
  if (typeof cookieToken === "string" && cookieToken.length > 0) {
    return cookieToken;
  }
  return null;
}
async function createEmailToken(userId, purpose) {
  const raw = crypto.randomBytes(24).toString("base64url");
  const tokenHash = hashToken(raw);
  const expiresAt = Date.now() + 1e3 * 60 * 30;
  if (isDatabaseReady()) {
    await dbInsertEmailToken(tokenHash, userId, purpose, expiresAt);
  } else {
    emailTokensByHash.set(tokenHash, {
      tokenHash,
      userId,
      purpose,
      expiresAt,
      usedAt: null
    });
  }
  return raw;
}
function listPublicRooms() {
  const list = [];
  for (const room of rooms.values()) {
    if (room.settings.visibility !== "public") continue;
    const host = room.players.find((p) => p.userId === room.hostId);
    const scen = getScenarioBySlug(room.scenarioSlug ?? room.settings.scenarioSlug);
    list.push({
      code: room.roomCode,
      hostName: host?.displayName ?? "Host",
      playerCount: room.players.length,
      maxPlayers: room.settings.maxPlayers,
      scenarioTitle: scen.title,
      phase: room.phase
    });
  }
  return list;
}
function sanitizeText(raw) {
  return raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
}
function isLiveKitConfigured() {
  return Boolean(
    process.env.LIVEKIT_URL?.trim() && process.env.LIVEKIT_API_KEY?.trim() && process.env.LIVEKIT_API_SECRET?.trim()
  );
}
function toLiveKitHttpUrl(rawUrl) {
  if (rawUrl.startsWith("wss://")) return `https://${rawUrl.slice(6)}`;
  if (rawUrl.startsWith("ws://")) return `http://${rawUrl.slice(5)}`;
  return rawUrl;
}
function getLiveKitRoomService() {
  if (!isLiveKitConfigured()) return null;
  const host = toLiveKitHttpUrl(process.env.LIVEKIT_URL.trim());
  return new RoomServiceClient(
    host,
    process.env.LIVEKIT_API_KEY.trim(),
    process.env.LIVEKIT_API_SECRET.trim()
  );
}
function removeParticipantFromLiveKit(roomCode, identity) {
  const client = getLiveKitRoomService();
  if (!client) return;
  const roomName = `ml-room-${roomCode}`;
  void client.removeParticipant(roomName, identity).catch(() => {
  });
}
async function issueLiveKitToken(user, roomCode) {
  const url = process.env.LIVEKIT_URL.trim();
  const apiKey = process.env.LIVEKIT_API_KEY.trim();
  const apiSecret = process.env.LIVEKIT_API_SECRET.trim();
  const roomName = `ml-room-${roomCode}`;
  const at = new AccessToken(apiKey, apiSecret, {
    identity: user.id,
    name: user.displayName,
    ttl: "1h"
  });
  at.addGrant({
    roomJoin: true,
    room: roomName,
    canPublish: true,
    canSubscribe: true,
    canPublishData: false
  });
  const token = await at.toJwt();
  return { url, token, roomName, roomCode, identity: user.id };
}
var app = express();
app.set("trust proxy", 1);
var ALLOWED_CORS_ORIGINS = new Set(
  [
    process.env.APP_ORIGIN?.trim(),
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:5173",
    "http://127.0.0.1:5173"
  ].filter(Boolean)
);
function isAllowedOrigin(origin) {
  if (ALLOWED_CORS_ORIGINS.has(origin)) return true;
  try {
    const parsed = new URL(origin);
    if (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") return true;
    if (parsed.hostname.endsWith(".run.app")) return true;
  } catch {
    return false;
  }
  return false;
}
function getSessionCookieOptions(req, expiresAt) {
  const forwardedProto = req.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  const isSecure = IS_PROD || req.secure || forwardedProto === "https";
  return {
    httpOnly: true,
    sameSite: isSecure ? "none" : "lax",
    secure: isSecure,
    partitioned: isSecure,
    ...expiresAt ? { expires: new Date(expiresAt) } : {}
  };
}
app.use((req, res, next) => {
  const origin = req.get("origin");
  if (origin && isAllowedOrigin(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization");
  }
  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }
  next();
});
app.use(express.json({ limit: "100kb" }));
app.use(cookieParser());
var FAVICON_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="#06090f"/><polygon points="16,4 27,16 16,28 5,16" fill="none" stroke="#22d3ee" stroke-width="2.2"/><circle cx="16" cy="16" r="3.5" fill="#22d3ee"/></svg>';
app.get("/favicon.ico", (_req, res) => {
  res.setHeader("Content-Type", "image/svg+xml");
  res.setHeader("Cache-Control", "public, max-age=86400");
  res.status(200).send(FAVICON_SVG);
});
var RegisterSchema = z2.object({
  email: z2.string().trim().email().max(120),
  displayName: z2.string().trim().min(2).max(28),
  password: z2.string().min(6).max(128),
  avatarColor: z2.string().regex(/^#[0-9a-fA-F]{6}$/).optional()
});
var LoginSchema = z2.object({
  email: z2.string().trim().email().max(120),
  password: z2.string().min(1).max(128)
});
var GuestSchema = z2.object({
  displayName: z2.string().trim().min(2).max(28).optional(),
  avatarColor: z2.string().regex(/^#[0-9a-fA-F]{6}$/).optional()
});
var ProfilePatchSchema = z2.object({
  displayName: z2.string().trim().min(2).max(28).optional(),
  avatarColor: z2.string().regex(/^#[0-9a-fA-F]{6}$/).optional()
});
var ForgotSchema = z2.object({
  email: z2.string().trim().email()
});
var ResetSchema = z2.object({
  token: z2.string().min(10),
  newPassword: z2.string().min(6).max(128)
});
app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    persistence: isDatabaseReady() ? "neon_postgres" : isDatabaseEnabled() ? "postgres_unavailable" : "in_memory",
    voiceConfigured: isLiveKitConfigured(),
    emailConfigured: Boolean(process.env.RESEND_API_KEY)
  });
});
app.get("/api/scenarios", (_req, res) => {
  res.json(
    SCENARIOS.map((s) => ({
      slug: s.slug,
      title: s.title,
      subtitle: s.subtitle,
      difficulty: s.difficulty,
      briefing: s.briefing,
      fragmentCount: s.fragments.length
    }))
  );
});
app.get("/api/rooms", (_req, res) => {
  res.json(listPublicRooms());
});
app.post("/api/auth/register", async (req, res) => {
  const ip = req.ip ?? "local";
  if (!checkRateLimit(`reg:${ip}`, 20, 6e4)) {
    return res.status(429).json({ error: "Too many registration attempts. Please wait." });
  }
  const parsed = RegisterSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid registration details." });
  }
  try {
    const email = parsed.data.email.toLowerCase();
    const existing = await getUserByEmail(email);
    if (existing) {
      return res.status(409).json({ error: "An account with that email already exists." });
    }
    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    const id = `usr-${crypto.randomUUID()}`;
    const userCount = isDatabaseReady() ? await dbCountUsers() : usersById.size;
    const color = parsed.data.avatarColor ?? AVATAR_COLORS[userCount % AVATAR_COLORS.length];
    const emailConfigured = Boolean(process.env.RESEND_API_KEY);
    const newUser = {
      id,
      email,
      displayName: sanitizeText(parsed.data.displayName),
      passwordHash,
      avatarColor: color,
      verifiedAt: emailConfigured ? null : Date.now(),
      stats: {
        played: 0,
        wins: 0,
        winsByRole: { investigator: 0, archivist: 0, corrupted: 0 }
      },
      createdAt: Date.now()
    };
    const user = isDatabaseReady() ? await dbInsertUser(newUser) : newUser;
    if (!isDatabaseReady()) {
      usersById.set(id, user);
      usersByEmail.set(email, id);
    }
    const verifyToken = await createEmailToken(id, "verify");
    const { rawToken, expiresAt } = await createSession(id);
    res.cookie(SESSION_COOKIE, rawToken, getSessionCookieOptions(req, expiresAt));
    return res.status(201).json({
      token: rawToken,
      user: toPublicUser(user),
      devVerifyToken: emailConfigured ? void 0 : verifyToken
    });
  } catch (err) {
    console.error("[auth/register] error:", err.message);
    return res.status(500).json({ error: "Unable to create account right now." });
  }
});
app.post("/api/auth/login", async (req, res) => {
  const ip = req.ip ?? "local";
  if (!checkRateLimit(`login:${ip}`, 30, 6e4)) {
    return res.status(429).json({ error: "Too many login attempts. Please wait." });
  }
  const parsed = LoginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Please enter a valid email and password." });
  }
  try {
    const email = parsed.data.email.toLowerCase();
    const user = await getUserByEmail(email);
    if (!user) {
      return res.status(401).json({ error: "Invalid email or password." });
    }
    const ok = await bcrypt.compare(parsed.data.password, user.passwordHash);
    if (!ok) {
      return res.status(401).json({ error: "Invalid email or password." });
    }
    const { rawToken, expiresAt } = await createSession(user.id);
    res.cookie(SESSION_COOKIE, rawToken, getSessionCookieOptions(req, expiresAt));
    return res.json({ token: rawToken, user: toPublicUser(user) });
  } catch (err) {
    console.error("[auth/login] error:", err.message);
    return res.status(500).json({ error: "Unable to sign in right now." });
  }
});
app.post("/api/auth/guest", async (req, res) => {
  const ip = req.ip ?? "local";
  if (!checkRateLimit(`guest:${ip}`, 30, 6e4)) {
    return res.status(429).json({ error: "Too many guest sessions created. Please wait." });
  }
  const parsed = GuestSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid guest nickname." });
  }
  try {
    const id = `gst-${crypto.randomUUID()}`;
    const suffix = crypto.randomInt(1e3, 9999);
    const cleanedName = parsed.data.displayName ? sanitizeText(parsed.data.displayName) : "";
    const displayName = cleanedName.length >= 2 ? cleanedName : `Guest ${suffix}`;
    const color = parsed.data.avatarColor ?? AVATAR_COLORS[crypto.randomInt(0, AVATAR_COLORS.length)];
    const guestUser = {
      id,
      email: `guest-${suffix}@temporary.local`,
      displayName,
      passwordHash: "",
      avatarColor: color,
      verifiedAt: Date.now(),
      isGuest: true,
      stats: {
        played: 0,
        wins: 0,
        winsByRole: { investigator: 0, archivist: 0, corrupted: 0 }
      },
      createdAt: Date.now()
    };
    usersById.set(id, guestUser);
    const { rawToken, expiresAt } = await createSession(id);
    res.cookie(SESSION_COOKIE, rawToken, getSessionCookieOptions(req, expiresAt));
    return res.status(201).json({
      token: rawToken,
      user: toPublicUser(guestUser)
    });
  } catch (err) {
    console.error("[auth/guest] error:", err.message);
    return res.status(500).json({ error: "Unable to start guest session right now." });
  }
});
app.post("/api/auth/logout", async (req, res) => {
  try {
    const raw = extractRequestToken(req);
    if (raw) {
      const tokenHash = hashToken(raw);
      const memSess = sessionsByHash.get(tokenHash);
      if (memSess) {
        sessionsByHash.delete(tokenHash);
        if (isGuestId(memSess.userId)) {
          const stillActive = Array.from(sessionsByHash.values()).some((s) => s.userId === memSess.userId);
          if (!stillActive) usersById.delete(memSess.userId);
        }
      } else if (isDatabaseReady()) {
        await dbDeleteSession(tokenHash);
      }
    }
  } catch (err) {
    console.error("[auth/logout] error:", err.message);
  }
  res.clearCookie(SESSION_COOKIE, getSessionCookieOptions(req));
  res.json({ ok: true });
});
app.get("/api/auth/me", async (req, res) => {
  try {
    const user = await getUserFromToken(extractRequestToken(req));
    if (!user) return res.json({ user: null });
    return res.json({ user: toPublicUser(user) });
  } catch (err) {
    console.error("[auth/me] error:", err.message);
    return res.status(500).json({ error: "Unable to verify session." });
  }
});
app.get("/api/matches", async (req, res) => {
  try {
    const user = await getUserFromToken(extractRequestToken(req));
    if (!user) return res.status(401).json({ error: "Not signed in." });
    if (isGuestId(user.id)) return res.json({ matches: [] });
    if (isDatabaseReady()) {
      const matches2 = await dbGetMatchesForUser(user.id, 20);
      return res.json({ matches: matches2 });
    }
    const matches = matchHistoryMemory.filter((m) => m.userId === user.id).sort((a, b) => b.createdAt - a.createdAt).slice(0, 20);
    return res.json({ matches });
  } catch (err) {
    console.error("[matches] error:", err.message);
    return res.status(500).json({ error: "Unable to load match history." });
  }
});
app.patch("/api/auth/profile", async (req, res) => {
  try {
    const user = await getUserFromToken(extractRequestToken(req));
    if (!user) return res.status(401).json({ error: "Not signed in." });
    const parsed = ProfilePatchSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid profile details." });
    }
    const nextName = parsed.data.displayName ? sanitizeText(parsed.data.displayName) : void 0;
    const nextColor = parsed.data.avatarColor;
    let updated = user;
    if (isDatabaseReady() && !isGuestId(user.id)) {
      updated = await dbUpdateUserProfile(user.id, { displayName: nextName, avatarColor: nextColor });
    } else {
      if (nextName) user.displayName = nextName;
      if (nextColor) user.avatarColor = nextColor;
    }
    if (!updated) return res.status(404).json({ error: "Account not found." });
    const roomCode = userRoomMap.get(updated.id);
    if (roomCode) {
      const room = rooms.get(roomCode);
      const p = room?.players.find((pl) => pl.userId === updated.id);
      if (p && room) {
        p.displayName = updated.displayName;
        p.avatarColor = updated.avatarColor;
        emitRoomViews(room);
      }
    }
    return res.json({ user: toPublicUser(updated) });
  } catch (err) {
    console.error("[auth/profile] error:", err.message);
    return res.status(500).json({ error: "Unable to update profile." });
  }
});
app.post("/api/auth/verify", async (req, res) => {
  try {
    const token = typeof req.body?.token === "string" ? req.body.token : "";
    const tokenHash = hashToken(token);
    if (isDatabaseReady()) {
      const userId = await dbConsumeEmailToken(tokenHash, "verify");
      if (!userId) return res.status(400).json({ error: "Verification link is invalid or expired." });
      await dbMarkUserVerified(userId, Date.now());
      return res.json({ ok: true });
    }
    const rec = emailTokensByHash.get(tokenHash);
    if (!rec || rec.purpose !== "verify" || rec.usedAt || rec.expiresAt < Date.now()) {
      return res.status(400).json({ error: "Verification link is invalid or expired." });
    }
    rec.usedAt = Date.now();
    const user = usersById.get(rec.userId);
    if (user) user.verifiedAt = Date.now();
    return res.json({ ok: true });
  } catch (err) {
    console.error("[auth/verify] error:", err.message);
    return res.status(500).json({ error: "Unable to verify email token." });
  }
});
app.post("/api/auth/forgot", async (req, res) => {
  const parsed = ForgotSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid email address." });
  try {
    const user = await getUserByEmail(parsed.data.email);
    const emailConfigured = Boolean(process.env.RESEND_API_KEY);
    const token = user ? await createEmailToken(user.id, "reset") : void 0;
    return res.json({
      ok: true,
      devResetToken: !emailConfigured ? token : void 0
    });
  } catch (err) {
    console.error("[auth/forgot] error:", err.message);
    return res.status(500).json({ error: "Unable to process password reset request." });
  }
});
app.post("/api/auth/reset", async (req, res) => {
  const parsed = ResetSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid reset request." });
  try {
    const tokenHash = hashToken(parsed.data.token);
    const passwordHash = await bcrypt.hash(parsed.data.newPassword, 10);
    if (isDatabaseReady()) {
      const userId = await dbConsumeEmailToken(tokenHash, "reset");
      if (!userId) return res.status(400).json({ error: "Reset token is invalid or expired." });
      await dbUpdateUserPassword(userId, passwordHash);
      await dbDeleteSessionsForUser(userId);
      return res.json({ ok: true });
    }
    const rec = emailTokensByHash.get(tokenHash);
    if (!rec || rec.purpose !== "reset" || rec.usedAt || rec.expiresAt < Date.now()) {
      return res.status(400).json({ error: "Reset token is invalid or expired." });
    }
    const user = usersById.get(rec.userId);
    if (!user) return res.status(404).json({ error: "Account not found." });
    user.passwordHash = passwordHash;
    rec.usedAt = Date.now();
    for (const [k, s] of sessionsByHash.entries()) {
      if (s.userId === rec.userId) sessionsByHash.delete(k);
    }
    return res.json({ ok: true });
  } catch (err) {
    console.error("[auth/reset] error:", err.message);
    return res.status(500).json({ error: "Unable to reset password." });
  }
});
app.post("/api/voice/token", async (req, res) => {
  try {
    const user = await getUserFromToken(extractRequestToken(req));
    if (!user) return res.status(401).json({ error: "Not signed in." });
    if (!user.verifiedAt) {
      return res.status(403).json({
        error: "EMAIL_NOT_VERIFIED",
        message: "Verify your account before joining voice chat."
      });
    }
    if (!isLiveKitConfigured()) {
      return res.status(501).json({
        error: "VOICE_NOT_CONFIGURED",
        message: "LiveKit credentials (LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET) are not set on the server."
      });
    }
    const roomCode = userRoomMap.get(user.id);
    if (!roomCode || !rooms.has(roomCode)) {
      return res.status(403).json({
        error: "NOT_IN_ROOM",
        message: "Join a game room before requesting a voice channel token."
      });
    }
    const requestedRoom = typeof req.body?.roomCode === "string" ? req.body.roomCode.trim().toUpperCase() : "";
    if (requestedRoom && requestedRoom !== roomCode) {
      return res.status(403).json({
        error: "ROOM_MISMATCH",
        message: "You are not authorized to join another room's voice channel."
      });
    }
    const payload = await issueLiveKitToken(user, roomCode);
    return res.json(payload);
  } catch (err) {
    console.error("[voice/token] error:", err.message);
    return res.status(500).json({ error: "Unable to issue voice token right now." });
  }
});
var server = http.createServer(app);
var io = new SocketIOServer(server, {
  cors: {
    origin: true,
    credentials: true
  }
});
var userSockets = /* @__PURE__ */ new Map();
function recordStatsIfResults(room) {
  if (room.phase !== "results" || !room.results) return;
  const roundKey = `${room.roomCode}:${room.round}:${room.distortion?.triggeredAt ?? 0}`;
  if (statsRecordedForRound.has(roundKey)) return;
  statsRecordedForRound.add(roundKey);
  const winnersTeam = room.results.winner;
  const createdAt = Date.now();
  const participants = room.players.filter((player) => Boolean(player.role)).map((player) => {
    const role = player.role;
    const won = winnersTeam === "corrupted" && role === "corrupted" || winnersTeam === "investigators" && role !== "corrupted";
    const reveal = room.results?.playerReveals.find((r) => r.userId === player.userId);
    return {
      userId: player.userId,
      displayName: player.displayName,
      avatarColor: player.avatarColor,
      role,
      won,
      bonus: reveal?.bonus ?? 0
    };
  });
  if (isDatabaseReady()) {
    const persistedPlayers = participants.filter((p) => !isGuestId(p.userId));
    for (const gp of participants.filter((p) => isGuestId(p.userId))) {
      const gu = usersById.get(gp.userId);
      if (gu) {
        gu.stats.played += 1;
        if (gp.won) {
          gu.stats.wins += 1;
          gu.stats.winsByRole[gp.role] += 1;
        }
      }
    }
    if (persistedPlayers.length > 0) {
      void dbRecordMatchResult({
        id: roundKey,
        roomCode: room.roomCode,
        scenarioSlug: room.scenarioSlug ?? room.settings.scenarioSlug,
        round: room.round,
        winner: winnersTeam,
        teamScore: room.results.teamScore,
        requiredScore: room.results.requiredScore,
        players: persistedPlayers,
        createdAt
      }).catch((err) => {
        console.error("[db] Failed to record match result:", err.message);
      });
    }
    return;
  }
  for (const p of participants) {
    const u = usersById.get(p.userId);
    if (u) {
      u.stats.played += 1;
      if (p.won) {
        u.stats.wins += 1;
        u.stats.winsByRole[p.role] += 1;
      }
    }
    matchHistoryMemory.push({
      id: roundKey,
      userId: p.userId,
      roomCode: room.roomCode,
      scenarioSlug: room.scenarioSlug ?? room.settings.scenarioSlug,
      round: room.round,
      winner: winnersTeam,
      teamScore: room.results.teamScore,
      requiredScore: room.results.requiredScore,
      role: p.role,
      won: p.won,
      bonus: p.bonus,
      playerCount: participants.length,
      createdAt
    });
  }
}
function emitRoomViews(room) {
  const now = Date.now();
  recordStatsIfResults(room);
  for (const player of room.players) {
    const sids = userSockets.get(player.userId);
    if (!sids) continue;
    const view = viewFor(room, player.userId, now);
    for (const sid of sids) {
      io.to(sid).emit("game:view", view);
    }
  }
}
function leaveRoomInternal(userId) {
  const code = userRoomMap.get(userId);
  if (!code) return;
  const room = rooms.get(code);
  userRoomMap.delete(userId);
  removeParticipantFromLiveKit(code, userId);
  if (!room) return;
  if (room.phase === "lobby") {
    room.players = room.players.filter((p) => p.userId !== userId);
    room.players.forEach((p, idx) => {
      p.seatIndex = idx;
    });
    if (room.players.length === 0) {
      rooms.delete(code);
      return;
    }
    if (room.hostId === userId) {
      room.hostId = room.players[0].userId;
    }
    emitRoomViews(room);
  } else {
    const p = room.players.find((pl) => pl.userId === userId);
    if (p) {
      p.connected = false;
      p.disconnectedAt = Date.now();
    }
    checkAbortDeadline(room);
    emitRoomViews(room);
  }
}
function checkAbortDeadline(room) {
  if (room.phase === "lobby" || room.phase === "results") {
    room.abortDeadlineAt = null;
    return;
  }
  const connectedCount = room.players.filter((p) => p.connected).length;
  if (connectedCount < 3) {
    if (!room.abortDeadlineAt) {
      room.abortDeadlineAt = Date.now() + 6e4;
    }
  } else {
    room.abortDeadlineAt = null;
  }
}
function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}
io.use(async (socket, next) => {
  try {
    const authToken = typeof socket.handshake.auth?.token === "string" ? socket.handshake.auth.token : null;
    const cookies = parseCookies(socket.handshake.headers.cookie);
    const user = await getUserFromToken(authToken ?? cookies[SESSION_COOKIE]);
    if (!user) {
      return next(new Error("UNAUTHORIZED"));
    }
    socket.data.userId = user.id;
    socket.data.user = user;
    return next();
  } catch (err) {
    console.error("[socket/auth] error:", err.message);
    return next(new Error("UNAUTHORIZED"));
  }
});
io.on("connection", (socket) => {
  const userId = socket.data.userId;
  const initialUser = socket.data.user;
  if (!initialUser) {
    socket.disconnect(true);
    return;
  }
  let sids = userSockets.get(userId);
  if (!sids) {
    sids = /* @__PURE__ */ new Set();
    userSockets.set(userId, sids);
  }
  sids.add(socket.id);
  const seenReqIds = /* @__PURE__ */ new Set();
  const reqOrder = [];
  const handle = (eventName, schema, fn) => {
    socket.on(eventName, async (raw, ack) => {
      const reply = (r) => {
        if (typeof ack === "function") ack(r);
      };
      if (!checkRateLimit(`sock:${userId}:${eventName}`, eventName.startsWith("chat:") ? 12 : 40, 1e4)) {
        return reply({ ok: false, error: "RATE_LIMITED" });
      }
      const parsed = schema.safeParse(raw);
      if (!parsed.success) {
        return reply({ ok: false, error: "INVALID_PAYLOAD" });
      }
      const reqId = parsed.data.requestId;
      if (seenReqIds.has(reqId)) {
        return reply({ ok: true, data: { duplicate: true } });
      }
      seenReqIds.add(reqId);
      reqOrder.push(reqId);
      if (reqOrder.length > 200) {
        const old = reqOrder.shift();
        if (old) seenReqIds.delete(old);
      }
      try {
        const res = await fn(parsed.data);
        reply(res);
      } catch (err) {
        console.error(`Socket error [${eventName}]:`, err);
        reply({ ok: false, error: "SERVER_ERROR" });
      }
    });
  };
  const existingRoomCode = userRoomMap.get(userId);
  if (existingRoomCode) {
    const room = rooms.get(existingRoomCode);
    const p = room?.players.find((pl) => pl.userId === userId);
    if (room && p) {
      p.connected = true;
      p.disconnectedAt = null;
      checkAbortDeadline(room);
      socket.join(room.roomCode);
      emitRoomViews(room);
    }
  }
  handle("room:create", RoomCreatePayload, async ({ settings }) => {
    leaveRoomInternal(userId);
    const currentUser = await getUserById(userId);
    if (!currentUser) return { ok: false, error: "UNAUTHORIZED" };
    if (!currentUser.verifiedAt) return { ok: false, error: "EMAIL_NOT_VERIFIED" };
    const code = makeRoomCode();
    const mergedSettings = RoomSettingsSchema.parse(settings ?? {});
    const room = createRoomState(
      code,
      { userId: currentUser.id, displayName: currentUser.displayName, avatarColor: currentUser.avatarColor },
      mergedSettings
    );
    rooms.set(code, room);
    userRoomMap.set(userId, code);
    socket.join(code);
    emitRoomViews(room);
    return { ok: true, data: { code } };
  });
  handle("room:join", RoomJoinPayload, async ({ code }) => {
    const currentUser = await getUserById(userId);
    if (!currentUser) return { ok: false, error: "UNAUTHORIZED" };
    if (!currentUser.verifiedAt) return { ok: false, error: "EMAIL_NOT_VERIFIED" };
    const upper = code.toUpperCase();
    const room = rooms.get(upper);
    if (!room) return { ok: false, error: "ROOM_NOT_FOUND" };
    const existing = room.players.find((p) => p.userId === userId);
    if (existing) {
      existing.connected = true;
      existing.disconnectedAt = null;
      userRoomMap.set(userId, upper);
      checkAbortDeadline(room);
      socket.join(upper);
      emitRoomViews(room);
      return { ok: true, data: { code: upper } };
    }
    if (room.phase !== "lobby") return { ok: false, error: "MATCH_IN_PROGRESS" };
    if (room.players.length >= room.settings.maxPlayers) return { ok: false, error: "ROOM_FULL" };
    leaveRoomInternal(userId);
    room.players.push({
      userId: currentUser.id,
      displayName: currentUser.displayName,
      avatarColor: currentUser.avatarColor,
      seatIndex: room.players.length,
      ready: false,
      connected: true,
      disconnectedAt: null,
      role: null,
      verificationsLeft: 0,
      verifiedInstances: {}
    });
    userRoomMap.set(userId, upper);
    socket.join(upper);
    emitRoomViews(room);
    return { ok: true, data: { code: upper } };
  });
  handle("room:leave", SocketAckBase, () => {
    const code = userRoomMap.get(userId);
    if (code) socket.leave(code);
    leaveRoomInternal(userId);
    return { ok: true };
  });
  handle("room:ready", RoomReadyPayload, ({ ready }) => {
    const code = userRoomMap.get(userId);
    const room = code ? rooms.get(code) : void 0;
    if (!room || room.phase !== "lobby") return { ok: false, error: "INVALID_PHASE" };
    const p = room.players.find((pl) => pl.userId === userId);
    if (!p) return { ok: false, error: "NOT_IN_ROOM" };
    p.ready = ready;
    emitRoomViews(room);
    return { ok: true };
  });
  handle("room:settings", RoomSettingsPayload, ({ settings }) => {
    const code = userRoomMap.get(userId);
    const room = code ? rooms.get(code) : void 0;
    if (!room || room.phase !== "lobby") return { ok: false, error: "INVALID_PHASE" };
    if (room.hostId !== userId) return { ok: false, error: "HOST_ONLY" };
    const next = RoomSettingsSchema.parse({ ...room.settings, ...settings });
    if (next.maxPlayers < room.players.length) {
      return { ok: false, error: "MAX_BELOW_CURRENT" };
    }
    room.settings = next;
    room.scenarioSlug = next.scenarioSlug;
    emitRoomViews(room);
    return { ok: true };
  });
  handle("room:kick", RoomKickPayload, ({ targetUserId }) => {
    const code = userRoomMap.get(userId);
    const room = code ? rooms.get(code) : void 0;
    if (!room || room.phase !== "lobby") return { ok: false, error: "INVALID_PHASE" };
    if (room.hostId !== userId) return { ok: false, error: "HOST_ONLY" };
    if (targetUserId === userId) return { ok: false, error: "CANNOT_KICK_SELF" };
    room.players = room.players.filter((p) => p.userId !== targetUserId);
    room.players.forEach((p, idx) => {
      p.seatIndex = idx;
    });
    userRoomMap.delete(targetUserId);
    removeParticipantFromLiveKit(room.roomCode, targetUserId);
    const targetSids = userSockets.get(targetUserId);
    if (targetSids) {
      for (const sid of targetSids) {
        io.to(sid).emit("room:kicked", { code });
      }
    }
    emitRoomViews(room);
    return { ok: true };
  });
  const dispatchAction = (build) => {
    const code = userRoomMap.get(userId);
    const room = code ? rooms.get(code) : void 0;
    if (!room) return { ok: false, error: "NOT_IN_ROOM" };
    const action = build();
    if (!action) return { ok: false, error: "INVALID_ACTION" };
    const result = applyAction(room, action, Date.now());
    if (!result.ok) return { ok: false, error: result.error };
    rooms.set(code, result.state);
    emitRoomViews(result.state);
    const eff = result.effects.find((e) => e.type === "VERIFICATION");
    return { ok: true, data: eff };
  };
  handle(
    "room:start",
    SocketAckBase,
    () => dispatchAction(() => ({ type: "START_MATCH", actorId: userId }))
  );
  handle(
    "game:advance",
    SocketAckBase,
    () => dispatchAction(() => ({ type: "ADVANCE_PHASE", actorId: userId }))
  );
  handle(
    "game:next_round",
    SocketAckBase,
    () => dispatchAction(() => ({ type: "NEXT_ROUND", actorId: userId }))
  );
  handle(
    "game:return_lobby",
    SocketAckBase,
    () => dispatchAction(() => ({ type: "RETURN_TO_LOBBY", actorId: userId }))
  );
  handle("game:resync", SocketAckBase, () => {
    const code = userRoomMap.get(userId);
    const room = code ? rooms.get(code) : void 0;
    if (!room) return { ok: true, data: null };
    socket.join(code);
    return { ok: true, data: viewFor(room, userId, Date.now()) };
  });
  handle(
    "memory:share",
    MemorySharePayload,
    ({ instanceId }) => dispatchAction(() => ({ type: "SHARE_FRAGMENT", actorId: userId, instanceId }))
  );
  handle(
    "memory:trade_offer",
    TradeOfferPayload,
    ({ toUserId, offeredInstanceId, requestedInstanceId }) => dispatchAction(() => ({
      type: "OFFER_TRADE",
      actorId: userId,
      toUserId,
      offeredInstanceId,
      requestedInstanceId
    }))
  );
  handle(
    "memory:trade_reply",
    TradeReplyPayload,
    ({ tradeId, accept }) => dispatchAction(() => ({ type: "REPLY_TRADE", actorId: userId, tradeId, accept }))
  );
  handle(
    "archive:verify",
    ArchiveVerifyPayload,
    ({ instanceId }) => dispatchAction(() => ({ type: "VERIFY_FRAGMENT", actorId: userId, instanceId }))
  );
  handle(
    "chat:send",
    ChatSendPayload,
    ({ text }) => dispatchAction(() => ({ type: "CHAT_PUBLIC", actorId: userId, text: sanitizeText(text) }))
  );
  handle(
    "chat:private",
    ChatPrivatePayload,
    ({ channel, recipientId, text }) => dispatchAction(() => ({
      type: "CHAT_PRIVATE",
      actorId: userId,
      channel,
      recipientId,
      text: sanitizeText(text)
    }))
  );
  handle(
    "reconstruction:propose",
    ReconstructionProposePayload,
    ({ slot, optionId }) => dispatchAction(() => ({ type: "RECON_PROPOSE", actorId: userId, slot, optionId }))
  );
  handle(
    "reconstruction:vote",
    ReconstructionVotePayload,
    ({ slot, optionId }) => dispatchAction(() => ({ type: "RECON_VOTE", actorId: userId, slot, optionId }))
  );
  handle(
    "reconstruction:confirm",
    ReconstructionConfirmPayload,
    ({ confirmed }) => dispatchAction(() => ({ type: "RECON_CONFIRM", actorId: userId, confirmed }))
  );
  handle(
    "reconstruction:accuse",
    ReconstructionAccusePayload,
    ({ targetIds }) => dispatchAction(() => ({ type: "RECON_ACCUSE", actorId: userId, targetIds }))
  );
  handle("voice:token_request", SocketAckBase, async () => {
    if (!isLiveKitConfigured()) {
      return {
        ok: false,
        error: "VOICE_NOT_CONFIGURED"
      };
    }
    const currentUser = await getUserById(userId);
    if (!currentUser) return { ok: false, error: "UNAUTHORIZED" };
    if (!currentUser.verifiedAt) return { ok: false, error: "EMAIL_NOT_VERIFIED" };
    const roomCode = userRoomMap.get(userId);
    if (!roomCode || !rooms.has(roomCode)) {
      return { ok: false, error: "NOT_IN_ROOM" };
    }
    try {
      const data = await issueLiveKitToken(currentUser, roomCode);
      return { ok: true, data };
    } catch (err) {
      console.error("[socket/voice] error:", err.message);
      return { ok: false, error: "VOICE_TOKEN_FAILED" };
    }
  });
  socket.on("disconnect", () => {
    const set = userSockets.get(userId);
    if (set) {
      set.delete(socket.id);
      if (set.size > 0) return;
      userSockets.delete(userId);
    }
    const code = userRoomMap.get(userId);
    if (!code) return;
    const room = rooms.get(code);
    if (!room) return;
    const p = room.players.find((pl) => pl.userId === userId);
    if (p) {
      p.connected = false;
      p.disconnectedAt = Date.now();
    }
    checkAbortDeadline(room);
    emitRoomViews(room);
  });
});
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    if (room.abortDeadlineAt && now >= room.abortDeadlineAt) {
      room.phase = "lobby";
      room.phaseEndsAt = null;
      room.abortDeadlineAt = null;
      room.fragments = [];
      room.distortion = null;
      room.reconstruction = null;
      room.results = null;
      room.players.forEach((p) => {
        p.ready = false;
        p.role = null;
      });
      room.chat.push({
        id: `sys-${now}`,
        channel: "system",
        senderId: "system",
        senderName: "Archive",
        text: "Match aborted because fewer than 3 players remained connected for 60 seconds.",
        createdAt: now
      });
      emitRoomViews(room);
      continue;
    }
    if (room.phase !== "lobby" && room.phase !== "results" && room.phaseEndsAt && now >= room.phaseEndsAt) {
      const result = applyAction(room, { type: "ADVANCE_PHASE", actorId: room.hostId, force: true }, now);
      if (result.ok) {
        rooms.set(code, result.state);
        emitRoomViews(result.state);
      }
    }
  }
}, 1e3);
async function startServer() {
  if (isDatabaseEnabled()) {
    try {
      await initDatabase();
      console.log("[db] Neon PostgreSQL connected and schema ready.");
    } catch (err) {
      console.error("[db] Failed to initialize Neon PostgreSQL:", err.message);
      console.error("[db] Falling back to in-memory storage until database is reachable.");
    }
  } else {
    console.log("[db] DATABASE_URL not set; running with in-memory storage.");
  }
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found." });
  });
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const candidateDirs = [
      path2.resolve(import.meta.dirname, "dist"),
      path2.resolve(import.meta.dirname, "..", "dist")
    ];
    const distDir = candidateDirs.find((dir) => fs2.existsSync(path2.join(dir, "index.html")));
    if (distDir) {
      app.use(express.static(distDir));
      app.get("/{*splat}", (_req, res) => {
        res.sendFile(path2.join(distDir, "index.html"));
      });
    } else {
      console.warn("[server] Built frontend directory (dist/index.html) not found.");
    }
  }
  server.listen(PORT, "0.0.0.0", () => {
    console.log(`MEMORY LEAK server listening on http://0.0.0.0:${PORT}`);
  });
}
var handleShutdown = () => {
  void closeDatabase().finally(() => process.exit(0));
};
process.on("SIGINT", handleShutdown);
process.on("SIGTERM", handleShutdown);
startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
