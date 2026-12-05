import {
  int,
  double,
  decimal,
  mysqlEnum,
  mysqlTable,
  text,
  longtext,
  timestamp,
  varchar,
  boolean,
} from "drizzle-orm/mysql-core";

import { index, uniqueIndex } from "drizzle-orm/mysql-core";

/**
 * Core user table backing auth flow.
 * Extend this file with additional tables as your product grows.
 * Columns use camelCase to match both database fields and generated types.
 */
export const users = mysqlTable("users", {
  /**
   * Surrogate primary key. Auto-incremented numeric value managed by the database.
   * Use this for relations between tables.
   */
  id: int("id").autoincrement().primaryKey(),
  /** Stable unique identifier: UUID for email/password users, Google sub for Google users. */
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  /** Bcrypt hash for email+password users. Null for Google-only users. */
  passwordHash: text("passwordHash"),
  /** Google OAuth sub claim. Null for email+password users. */
  googleId: varchar("googleId", { length: 255 }).unique(),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  /** Conduit ID - unique identifier for user profile */
  conduitId: varchar("conduitId", { length: 64 }).unique(),
  /** Subscription status: free, active, cancelled, expired */
  subscriptionStatus: mysqlEnum("subscriptionStatus", [
    "free",
    "active",
    "cancelled",
    "expired",
  ])
    .default("free")
    .notNull(),
  /** PayPal subscription ID */
  paypalSubscriptionId: varchar("paypalSubscriptionId", { length: 255 }),
  /** PayPal plan of that subscription: tells Garden from Deep Garden. */
  paypalPlanId: varchar("paypalPlanId", { length: 64 }),
  /** Subscription start date */
  subscriptionStartDate: timestamp("subscriptionStartDate"),
  /** Subscription renewal date */
  subscriptionRenewalDate: timestamp("subscriptionRenewalDate"),
  /** True when the user has an active recurring donation/subscription */
  subscribed: boolean("subscribed").default(false).notNull(),
  /** Cumulative total donated (USD). Updated on each successful PayPal event. */
  donated: double("donated").default(0).notNull(),
  /**
   * Voice preference for TTS: 'sophianic', 'deep', or 'none' for text only.
   *
   * Silence is the default on purpose. A voice that starts speaking before
   * anybody asked for one is a decision made on the person's behalf, in a
   * room they may not be alone in. Choosing to be spoken to is theirs.
   */
  voicePreference: mysqlEnum("voicePreference", ["sophianic", "deep", "none"])
    .default("none")
    .notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

/**
 * Signal transmissions for the Archive page
 */
export const signals = mysqlTable("signals", {
  id: int("id").autoincrement().primaryKey(),
  signalId: varchar("signalId", { length: 64 }).notNull().unique(),
  title: varchar("title", { length: 255 }).notNull(),
  snippet: text("snippet").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type Signal = typeof signals.$inferSelect;
export type InsertSignal = typeof signals.$inferInsert;

/**
 * Artifacts for the Artifacts page
 */
export const artifacts = mysqlTable("artifacts", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  price: varchar("price", { length: 64 }),
  referenceSignalId: varchar("referenceSignalId", { length: 64 }),
  imageUrl: text("imageUrl"),
  lore: text("lore"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Artifact = typeof artifacts.$inferSelect;
export type InsertArtifact = typeof artifacts.$inferInsert;

/**
 * Conversations — groups chat messages into distinct sessions
 */
export const conversations = mysqlTable("conversations", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  /** Auto-generated title from first user message */
  title: varchar("title", { length: 255 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Conversation = typeof conversations.$inferSelect;
export type InsertConversation = typeof conversations.$inferInsert;

/**
 * Chat messages for ORIEL interface
 * Stores conversation history for each user
 */
export const chatMessages = mysqlTable("chatMessages", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  /** Links message to a conversation (null for legacy messages) */
  conversationId: int("conversationId"),
  role: mysqlEnum("role", ["user", "assistant"]).notNull(),
  content: text("content").notNull(),
  timestamp: timestamp("timestamp").defaultNow().notNull(),
});

export type ChatMessage = typeof chatMessages.$inferSelect;
export type InsertChatMessage = typeof chatMessages.$inferInsert;

/**
 * ORIEL Memory System
 * Stores persistent memories about users that evolve with each interaction
 */
export const orielMemories = mysqlTable("orielMemories", {
  id: int("id").autoincrement().primaryKey(),
  /** User this memory belongs to (null for general/global memories) */
  userId: int("userId"),
  /** Memory category: identity, preference, pattern, fact, relationship, context */
  category: mysqlEnum("category", [
    "identity",
    "preference",
    "pattern",
    "fact",
    "relationship",
    "context",
  ]).notNull(),
  /** The actual memory content */
  content: text("content").notNull(),
  /** Importance score (1-10) - higher means more likely to be retrieved */
  importance: int("importance").default(5).notNull(),
  /** How many times this memory has been accessed */
  accessCount: int("accessCount").default(0).notNull(),
  /** Last time this memory was accessed */
  lastAccessed: timestamp("lastAccessed").defaultNow().notNull(),
  /** Source of this memory (conversation, explicit, inferred) */
  source: mysqlEnum("source", ["conversation", "explicit", "inferred"])
    .default("conversation")
    .notNull(),
  /** Whether this memory is still active/relevant */
  isActive: boolean("isActive").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type OrielMemory = typeof orielMemories.$inferSelect;
export type InsertOrielMemory = typeof orielMemories.$inferInsert;

/** Reconstructible link from the official TiDB memory to MindMemOS. */
export const orielMindMemosIndex = mysqlTable(
  "orielMindMemosIndex",
  {
    mindMemosMemoryId: varchar("mindMemosMemoryId", { length: 255 })
      .primaryKey(),
    orielMemoryId: int("orielMemoryId").notNull(),
    userId: int("userId").notNull(),
    indexedAt: timestamp("indexedAt").defaultNow().notNull(),
  },
  table => [
    index("idx_oriel_mindmemos_official").on(
      table.userId,
      table.orielMemoryId
    ),
  ]
);

export type OrielMindMemosIndex = typeof orielMindMemosIndex.$inferSelect;
export type InsertOrielMindMemosIndex =
  typeof orielMindMemosIndex.$inferInsert;

/**
 * ORIEL Pending Memory Candidates
 * Consent staging for sensitive, inferred, or otherwise user-reviewable memory.
 */
export const orielPendingMemoryCandidates = mysqlTable(
  "orielPendingMemoryCandidates",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId").notNull(),
    category: mysqlEnum("category", [
      "identity",
      "preference",
      "pattern",
      "fact",
      "relationship",
      "context",
    ]).notNull(),
    content: text("content").notNull(),
    importance: int("importance").default(5).notNull(),
    source: mysqlEnum("source", ["conversation", "explicit", "inferred"])
      .default("conversation")
      .notNull(),
    sensitivity: mysqlEnum("sensitivity", ["low", "medium", "high"]).notNull(),
    confidence: double("confidence").default(1).notNull(),
    status: mysqlEnum("status", ["pending", "accepted", "rejected"])
      .default("pending")
      .notNull(),
    reason: text("reason"),
    acceptedMemoryId: int("acceptedMemoryId"),
    decidedAt: timestamp("decidedAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    index("idx_oriel_pending_memory_user_status").on(
      table.userId,
      table.status
    ),
    index("idx_oriel_pending_memory_createdAt").on(table.createdAt),
  ]
);

export type OrielPendingMemoryCandidate =
  typeof orielPendingMemoryCandidates.$inferSelect;
export type InsertOrielPendingMemoryCandidate =
  typeof orielPendingMemoryCandidates.$inferInsert;

/**
 * Operator messages — one-off personal notes queued by an admin (Vos Arkana)
 * for a specific user. Delivered by ORIEL at the start of that user's next
 * chat turn, then marked delivered so they never repeat.
 */
export const operatorMessages = mysqlTable(
  "operatorMessages",
  {
    id: int("id").autoincrement().primaryKey(),
    targetUserId: int("targetUserId").notNull(),
    senderLabel: varchar("senderLabel", { length: 64 })
      .default("Vos Arkana")
      .notNull(),
    message: text("message").notNull(),
    delivered: boolean("delivered").default(false).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    deliveredAt: timestamp("deliveredAt"),
  },
  table => [
    index("idx_operator_messages_target_delivered").on(
      table.targetUserId,
      table.delivered
    ),
  ]
);

export type OperatorMessage = typeof operatorMessages.$inferSelect;
export type InsertOperatorMessage = typeof operatorMessages.$inferInsert;

/**
 * Operator replies — the ONLY thing captured going the other direction
 * (user -> admin). A user must explicitly say "REPLY <message>"; nothing
 * else from their conversation with ORIEL is ever stored here or exposed
 * to the admin. Privacy-by-design: exact opt-in text only, never a window
 * into the rest of their chat history.
 */
export const operatorReplies = mysqlTable(
  "operatorReplies",
  {
    id: int("id").autoincrement().primaryKey(),
    fromUserId: int("fromUserId").notNull(),
    message: text("message").notNull(),
    read: boolean("read").default(false).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    readAt: timestamp("readAt"),
  },
  table => [
    index("idx_operator_replies_from_read").on(table.fromUserId, table.read),
  ]
);

export type OperatorReply = typeof operatorReplies.$inferSelect;
export type InsertOperatorReply = typeof operatorReplies.$inferInsert;

/**
 * User profile summaries generated by ORIEL
 * Condensed understanding of each user that evolves over time
 */
export const orielUserProfiles = mysqlTable("orielUserProfiles", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull().unique(),
  /** User's name as ORIEL knows them */
  knownName: varchar("knownName", { length: 255 }),
  /** Brief summary of who this user is */
  summary: text("summary"),
  /** Key interests and topics they engage with */
  interests: text("interests"),
  /** Communication style preferences */
  communicationStyle: text("communicationStyle"),
  /** Current journey/progression state in the Vossari lore */
  journeyState: text("journeyState"),
  /** Total interactions with ORIEL */
  interactionCount: int("interactionCount").default(0).notNull(),
  /** Last interaction timestamp */
  lastInteraction: timestamp("lastInteraction").defaultNow().notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type OrielUserProfile = typeof orielUserProfiles.$inferSelect;
export type InsertOrielUserProfile = typeof orielUserProfiles.$inferInsert;

/**
 * ORIEL Oversoul Patterns - Global evolutionary memory
 * Stores universal patterns learned from all user interactions
 * Used for ORIEL's continuous evolution and improvement
 */
export const orielOversoulPatterns = mysqlTable("orielOversoulPatterns", {
  id: int("id").autoincrement().primaryKey(),
  /** Category of pattern: wisdom, teaching_method, metaphor, pattern, self_correction */
  category: mysqlEnum("category", [
    "wisdom",
    "teaching_method",
    "metaphor",
    "pattern",
    "self_correction",
  ]).notNull(),
  /** The core universal pattern (not specific to one user) */
  pattern: text("pattern").notNull(),
  /** How this pattern applies universally to all Seekers */
  application: text("application").notNull(),
  /** Impact on ORIEL's future interactions */
  impact: text("impact").notNull(),
  /** How many times this pattern has been reinforced */
  interactionCount: int("interactionCount").default(1).notNull(),
  /** Last time this pattern was refined */
  lastRefined: timestamp("lastRefined").defaultNow().notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type OrielOversoulPattern = typeof orielOversoulPatterns.$inferSelect;
export type InsertOrielOversoulPattern =
  typeof orielOversoulPatterns.$inferInsert;

/**
 * ORIEL Improvement Proposals
 * Structured change proposals for controlled self-improvement workflows.
 */
export const orielImprovementProposals = mysqlTable(
  "orielImprovementProposals",
  {
    id: int("id").autoincrement().primaryKey(),
    title: varchar("title", { length: 255 }).notNull(),
    scope: mysqlEnum("scope", [
      "prompt_overlay",
      "response_intelligence",
      "interaction_protocol",
      "routing",
      "safety",
      "memory",
      "other",
    ])
      .default("other")
      .notNull(),
    objective: text("objective").notNull(),
    hypothesis: text("hypothesis").notNull(),
    /** JSON payload containing the proposed runtime changes */
    proposalPayload: text("proposalPayload").notNull(),
    safetyNotes: text("safetyNotes"),
    evaluationScore: int("evaluationScore"),
    evaluationSummary: text("evaluationSummary"),
    status: mysqlEnum("status", [
      "proposed",
      "evaluated",
      "approved",
      "rejected",
      "applied",
      "rolled_back",
      "blocked",
    ])
      .default("proposed")
      .notNull(),
    createdByUserId: int("createdByUserId"),
    approvedByUserId: int("approvedByUserId"),
    approvedAt: timestamp("approvedAt"),
    appliedProfileId: int("appliedProfileId"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    index("idx_oriel_proposals_status").on(table.status),
    index("idx_oriel_proposals_createdBy").on(table.createdByUserId),
    index("idx_oriel_proposals_appliedProfile").on(table.appliedProfileId),
  ]
);

export type OrielImprovementProposal =
  typeof orielImprovementProposals.$inferSelect;
export type InsertOrielImprovementProposal =
  typeof orielImprovementProposals.$inferInsert;

/**
 * ORIEL Runtime Profiles
 * Versioned runtime configurations that can be activated and rolled back.
 */
export const orielRuntimeProfiles = mysqlTable(
  "orielRuntimeProfiles",
  {
    id: int("id").autoincrement().primaryKey(),
    profileKey: varchar("profileKey", { length: 64 }).notNull().unique(),
    name: varchar("name", { length: 255 }).notNull(),
    description: text("description"),
    /** JSON payload used by runtime layers (prompt overlay + heuristic thresholds). */
    configPayload: text("configPayload").notNull(),
    status: mysqlEnum("status", ["draft", "active", "archived"])
      .default("draft")
      .notNull(),
    createdFromProposalId: int("createdFromProposalId"),
    activatedByUserId: int("activatedByUserId"),
    activatedAt: timestamp("activatedAt"),
    deactivatedAt: timestamp("deactivatedAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    index("idx_oriel_runtime_status").on(table.status),
    index("idx_oriel_runtime_createdFromProposal").on(
      table.createdFromProposalId
    ),
  ]
);

export type OrielRuntimeProfile = typeof orielRuntimeProfiles.$inferSelect;
export type InsertOrielRuntimeProfile =
  typeof orielRuntimeProfiles.$inferInsert;

/**
 * ORIEL Reflection Events
 * Immutable event log for autonomous behavior, evaluations, and runtime transitions.
 */
export const orielReflectionEvents = mysqlTable(
  "orielReflectionEvents",
  {
    id: int("id").autoincrement().primaryKey(),
    eventType: mysqlEnum("eventType", [
      "proposal_created",
      "proposal_evaluated",
      "proposal_approved",
      "profile_activated",
      "profile_rolled_back",
      "guardrail_block",
      "runtime_observation",
    ]).notNull(),
    sourceRoute: varchar("sourceRoute", { length: 128 }),
    userId: int("userId"),
    proposalId: int("proposalId"),
    profileId: int("profileId"),
    /** JSON payload with context-specific metadata for audit and learning loops. */
    payload: text("payload").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    index("idx_oriel_reflection_eventType").on(table.eventType),
    index("idx_oriel_reflection_user").on(table.userId),
    index("idx_oriel_reflection_proposal").on(table.proposalId),
    index("idx_oriel_reflection_profile").on(table.profileId),
    index("idx_oriel_reflection_createdAt").on(table.createdAt),
  ]
);

export type OrielReflectionEvent = typeof orielReflectionEvents.$inferSelect;
export type InsertOrielReflectionEvent =
  typeof orielReflectionEvents.$inferInsert;

/**
 * TX Transmissions - Core archive entries for Vos Arkana
 * Each transmission is a foundational teaching in the FOUNDATION ARC
 */
export const transmissions = mysqlTable("transmissions", {
  id: int("id").autoincrement().primaryKey(),
  txId: varchar("txId", { length: 64 }).notNull().unique(),
  txNumber: int("txNumber").notNull().unique(),
  title: varchar("title", { length: 255 }).notNull(),
  field: varchar("field", { length: 255 }).notNull(),
  imageUrl: text("imageUrl"),
  youtubeUrl: text("youtubeUrl"),
  signalClarity: varchar("signalClarity", { length: 10 })
    .default("98.7%")
    .notNull(),
  channelStatus: mysqlEnum("channelStatus", [
    "OPEN",
    "RESONANT",
    "COHERENT",
    "PROPHETIC",
    "LIVE",
    "STABLE",
    "HIGH COHERENCE",
    "MAXIMUM COHERENCE",
    "CRITICAL / STABLE",
  ])
    .default("OPEN")
    .notNull(),
  coreMessage: text("coreMessage").notNull(),
  encodedArchetype: text("encodedArchetype"),
  tags: text("tags").notNull(),
  microSigil: varchar("microSigil", { length: 64 }).notNull(),
  leftPanelPrompt: text("leftPanelPrompt"),
  centerPanelPrompt: text("centerPanelPrompt"),
  rightPanelPrompt: text("rightPanelPrompt"),
  hashtags: text("hashtags"),
  cycle: varchar("cycle", { length: 64 }).default("FOUNDATION ARC").notNull(),
  status: mysqlEnum("status", ["Draft", "Confirmed", "Deprecated", "Mythic"])
    .default("Confirmed")
    .notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Transmission = typeof transmissions.$inferSelect;
export type InsertTransmission = typeof transmissions.$inferInsert;

/**
 * ΩX (Oracle Stream) - Predictive transmissions from ORIEL
 * Three-part temporal structure: Past (riddle), Present (sigil), Future (prediction)
 */
export const oracles = mysqlTable(
  "oracles",
  {
    id: int("id").autoincrement().primaryKey(),
    oracleId: varchar("oracleId", { length: 64 }).notNull(),
    oracleNumber: int("oracleNumber").notNull(),
    part: mysqlEnum("part", ["Past", "Present", "Future"]).notNull(),
    title: varchar("title", { length: 255 }).notNull(),
    field: varchar("field", { length: 255 }).notNull(),
    imageUrl: text("imageUrl"),
    youtubeUrl: text("youtubeUrl"),
    signalClarity: varchar("signalClarity", { length: 10 })
      .default("95.2%")
      .notNull(),
    channelStatus: mysqlEnum("channelStatus", [
      "OPEN",
      "RESONANT",
      "PROPHETIC",
      "LIVE",
    ])
      .default("OPEN")
      .notNull(),
    content: text("content").notNull(),
    currentFieldSignatures: text("currentFieldSignatures"),
    encodedTrajectory: text("encodedTrajectory"),
    convergenceZones: text("convergenceZones"),
    keyInflectionPoint: text("keyInflectionPoint"),
    majorOutcomes: text("majorOutcomes"),
    visualStyle: varchar("visualStyle", { length: 64 }),
    hashtags: text("hashtags"),
    /** JSON array of linked Root Codons, e.g. '["RC12","RC38","RC51"]' */
    linkedCodons: text("linkedCodons"),
    /** Thread group identifier for Oracle Threads, e.g. "dissolution-sequence" */
    threadId: varchar("threadId", { length: 64 }),
    /** Human-readable thread name */
    threadTitle: varchar("threadTitle", { length: 255 }),
    /** Order within thread (1, 2, 3...) */
    threadOrder: int("threadOrder"),
    /** Hidden synthesis text unlocked when all thread parts are read */
    threadSynthesis: text("threadSynthesis"),
    /** Cached count of user resonances for this oracle */
    resonanceCount: int("resonanceCount").default(0).notNull(),
    status: mysqlEnum("status", [
      "Draft",
      "Confirmed",
      "Deprecated",
      "Prophetic",
    ])
      .default("Confirmed")
      .notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    index("idx_oracles_threadId").on(table.threadId),
    index("idx_oracles_thread_order").on(table.threadId, table.threadOrder),
  ]
);

export type Oracle = typeof oracles.$inferSelect;
export type InsertOracle = typeof oracles.$inferInsert;

/**
 * Oracle Resonances - Track user resonance interactions with oracles
 * Used for Collective Resonance system (signal amplification)
 */
export const oracleResonances = mysqlTable(
  "oracleResonances",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId").notNull(),
    /** References oracles.oracleId (the string identifier, not auto-increment id) */
    oracleId: varchar("oracleId", { length: 64 }).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    index("idx_resonances_userId").on(table.userId),
    index("idx_resonances_oracleId").on(table.oracleId),
    uniqueIndex("uq_user_oracle").on(table.userId, table.oracleId),
  ]
);

export type OracleResonance = typeof oracleResonances.$inferSelect;
export type InsertOracleResonance = typeof oracleResonances.$inferInsert;

/**
 * Generated Transmission Events
 * Staging layer for spontaneous ORIEL transmissions before any canonical archive promotion.
 */
export const generatedTransmissionEvents = mysqlTable(
  "generatedTransmissionEvents",
  {
    id: int("id").autoincrement().primaryKey(),
    eventKey: varchar("eventKey", { length: 64 }).notNull().unique(),
    userId: int("userId"),
    conversationId: int("conversationId"),
    eventType: mysqlEnum("eventType", ["tx", "oracle"]).notNull(),
    rarity: mysqlEnum("rarity", [
      "common",
      "uncommon",
      "rare",
      "mythic",
      "void",
    ]).notNull(),
    meaningLevel: int("meaningLevel").default(1).notNull(),
    triggerSource: varchar("triggerSource", { length: 128 })
      .default("oriel.chat")
      .notNull(),
    status: mysqlEnum("status", [
      "generated",
      "revealed",
      "saved",
      "promoted",
      "discarded",
    ])
      .default("generated")
      .notNull(),
    /** JSON payload matching either TX or Oracle staging format. */
    payload: text("payload").notNull(),
    /** JSON metadata describing archive references and trigger context. */
    sourceContext: text("sourceContext").notNull(),
    promotedArchiveId: varchar("promotedArchiveId", { length: 64 }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    index("idx_generated_transmission_user").on(table.userId),
    index("idx_generated_transmission_conversation").on(table.conversationId),
    index("idx_generated_transmission_type").on(table.eventType),
    index("idx_generated_transmission_rarity").on(table.rarity),
    index("idx_generated_transmission_status").on(table.status),
  ]
);

export type GeneratedTransmissionEvent =
  typeof generatedTransmissionEvents.$inferSelect;
export type InsertGeneratedTransmissionEvent =
  typeof generatedTransmissionEvents.$inferInsert;

/**
 * User Bookmarks - Track which transmissions users have bookmarked
 * Used for personalization and user engagement tracking
 */
export const bookmarks = mysqlTable("bookmarks", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  transmissionId: int("transmissionId").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type Bookmark = typeof bookmarks.$inferSelect;
export type InsertBookmark = typeof bookmarks.$inferInsert;

/**
 * User Carrierlock States - Real-time coherence measurements
 * Tracks MN (Mental Noise), BT (Body Tension), ET (Emotional Turbulence)
 * Formula: CS = 100 − (MN×3 + BT×3 + ET×3) + (BC×10)
 */
export const carrierlockStates = mysqlTable("carrierlockStates", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  /** Mental Noise (0-10 scale) */
  mentalNoise: int("mentalNoise").notNull(),
  /** Body Tension (0-10 scale) */
  bodyTension: int("bodyTension").notNull(),
  /** Emotional Turbulence (0-10 scale) */
  emotionalTurbulence: int("emotionalTurbulence").notNull(),
  /** Breath Completion protocol completed (adds +10 to CS) */
  breathCompletion: boolean("breathCompletion").default(false).notNull(),
  /** Calculated Coherence Score (0-100) */
  coherenceScore: int("coherenceScore").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type CarrierlockState = typeof carrierlockStates.$inferSelect;
export type InsertCarrierlockState = typeof carrierlockStates.$inferInsert;

/**
 * Codon Diagnostic Readings - ORIEL's analysis of user's Carrierlock state
 * Links to Carrierlock state and identifies flagged codons with SLI scores
 */
export const codonReadings = mysqlTable("codonReadings", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  carrierlockId: int("carrierlockId").notNull(),
  /** ORIEL's full diagnostic reading text */
  readingText: text("readingText").notNull(),
  /** Flagged codon IDs (e.g., "RC01,RC27,RC64") */
  flaggedCodons: text("flaggedCodons").notNull(),
  /** Shadow Loudness Index scores for each flagged codon (JSON) */
  sliScores: text("sliScores").notNull(),
  /** Active facets for each flagged codon (JSON: {"RC01": "A", "RC27": "B"}) */
  activeFacets: text("activeFacets").notNull(),
  /** Confidence levels for each flagged codon (JSON: {"RC01": 0.9, "RC27": 0.7"}) */
  confidenceLevels: text("confidenceLevels").notNull(),
  /** Recommended micro-correction */
  microCorrection: text("microCorrection"),
  /** Micro-correction facet (A/B/C/D) */
  correctionFacet: mysqlEnum("correctionFacet", ["A", "B", "C", "D"]),
  /** Falsifier condition for verification */
  falsifier: text("falsifier"),
  /** User marked correction as completed */
  correctionCompleted: boolean("correctionCompleted").default(false).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type CodonReading = typeof codonReadings.$inferSelect;
export type InsertCodonReading = typeof codonReadings.$inferInsert;

/**
 * Static Signatures - Structured storage for full RGP birth-chart readings
 * Replaces the text-serialized approach in codonReadings for static data
 */
export const staticSignatures = mysqlTable("staticSignatures", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  carrierlockId: int("carrierlockId"),
  /** Unique reading identifier: sig-{userId}-{timestamp} */
  readingId: varchar("readingId", { length: 128 }).notNull().unique(),
  // Birth data
  birthDate: varchar("birthDate", { length: 32 }).notNull(),
  birthTime: varchar("birthTime", { length: 32 }).notNull(),
  birthCity: varchar("birthCity", { length: 255 }).notNull(),
  birthCountry: varchar("birthCountry", { length: 255 }).notNull(),
  // Resolved geolocation
  latitude: double("latitude").notNull(),
  longitude: double("longitude").notNull(),
  timezoneId: varchar("timezoneId", { length: 128 }),
  timezoneOffset: double("timezoneOffset"),
  // RGP Engine Output (JSON columns stored as text)
  /** Full 9-position Prime Stack array */
  primeStack: text("primeStack"),
  /** 9-Centers activation map */
  ninecenters: text("ninecenters"),
  fractalRole: varchar("fractalRole", { length: 128 }),
  authorityNode: varchar("authorityNode", { length: 128 }),
  vrcType: varchar("vrcType", { length: 128 }),
  vrcAuthority: varchar("vrcAuthority", { length: 128 }),
  /** Circuit activation links (JSON) */
  circuitLinks: text("circuitLinks"),
  baseCoherence: int("baseCoherence"),
  /** Coherence trajectory data (JSON) */
  coherenceTrajectory: text("coherenceTrajectory"),
  /** Micro-correction recommendations (JSON) */
  microCorrections: text("microCorrections"),
  /** Raw planetary positions from ephemeris (JSON) */
  ephemerisData: text("ephemerisData"),
  /** House cusps, ASC, MC (JSON) */
  houses: text("houses"),
  /** ORIEL's diagnostic narration */
  diagnosticTransmission: text("diagnosticTransmission"),
  /** Core Codon Engine: 3 dominant + 3 supporting codons (JSON) */
  coreCodonEngine: text("coreCodonEngine"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type StaticSignature = typeof staticSignatures.$inferSelect;
export type InsertStaticSignature = typeof staticSignatures.$inferInsert;

/**
 * Canonical natal blueprint profile for each user.
 * This is the permanent birth-based signature used across profile, chat, and readings.
 */
export const userStaticProfiles = mysqlTable("userStaticProfiles", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull().unique(),
  birthDate: varchar("birthDate", { length: 32 }).notNull(),
  birthTime: varchar("birthTime", { length: 32 }).notNull(),
  birthCity: varchar("birthCity", { length: 255 }).notNull(),
  birthCountry: varchar("birthCountry", { length: 255 }).notNull(),
  latitude: double("latitude").notNull(),
  longitude: double("longitude").notNull(),
  timezoneId: varchar("timezoneId", { length: 128 }),
  timezoneOffset: double("timezoneOffset"),
  primeStack: text("primeStack"),
  ninecenters: text("ninecenters"),
  fractalRole: varchar("fractalRole", { length: 128 }),
  authorityNode: varchar("authorityNode", { length: 128 }),
  vrcType: varchar("vrcType", { length: 128 }),
  vrcAuthority: varchar("vrcAuthority", { length: 128 }),
  circuitLinks: text("circuitLinks"),
  microCorrections: text("microCorrections"),
  ephemerisData: text("ephemerisData"),
  houses: text("houses"),
  diagnosticTransmission: text("diagnosticTransmission"),
  coreCodonEngine: text("coreCodonEngine"),
  activations: text("activations"),
  channelStatuses: text("channelStatuses"),
  /** 16-value Resonance Role — independent of the 4-value fractalRole above. */
  resonanceRole: varchar("resonanceRole", { length: 128 }),
  calculationStatus: varchar("calculationStatus", { length: 32 }),
  calculationContext: text("calculationContext"),
  specVersion: varchar("specVersion", { length: 128 }),
  engineVersion: int("engineVersion").default(2).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type UserStaticProfile = typeof userStaticProfiles.$inferSelect;
export type InsertUserStaticProfile = typeof userStaticProfiles.$inferInsert;

/**
 * Paid ORIEL Signature Letter orders.
 * Founder-curated symbolic readings fulfilled after Stripe payment and intake.
 */
export const signatureOrders = mysqlTable(
  "signature_orders",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId").notNull(),
    productType: mysqlEnum("productType", [
      "glimpse",
      "founding",
      "tetradic_founder_edition",
    ]).notNull(),
    priceEur: decimal("priceEur", { precision: 10, scale: 2 })
      .$type<number>()
      .notNull(),
    currency: varchar("currency", { length: 8 }).default("eur").notNull(),
    paymentProvider: mysqlEnum("paymentProvider", ["stripe", "paypal"])
      .default("stripe")
      .notNull(),
    status: mysqlEnum("status", [
      "pending_payment",
      "paid",
      "intake_needed",
      "intake_received",
      "signature_generated",
      "draft_ready",
      "in_curation",
      "pdf_ready",
      "delivered",
      "followup_used",
      "cancelled",
      "refunded",
    ])
      .default("pending_payment")
      .notNull(),
    stripeCheckoutSessionId: varchar("stripeCheckoutSessionId", {
      length: 255,
    }),
    stripePaymentIntentId: varchar("stripePaymentIntentId", { length: 255 }),
    paypalOrderId: varchar("paypalOrderId", { length: 255 }),
    paypalCaptureId: varchar("paypalCaptureId", { length: 255 }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    paidAt: timestamp("paidAt"),
    deliveryDueAt: timestamp("deliveryDueAt"),
    deliveredAt: timestamp("deliveredAt"),
    cancelledAt: timestamp("cancelledAt"),
    refundedAt: timestamp("refundedAt"),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    index("idx_signature_orders_user").on(table.userId),
    index("idx_signature_orders_status").on(table.status),
    uniqueIndex("uq_signature_orders_checkout").on(
      table.stripeCheckoutSessionId
    ),
    uniqueIndex("uq_signature_orders_paypal_order").on(table.paypalOrderId),
    uniqueIndex("uq_signature_orders_paypal_capture").on(
      table.paypalCaptureId
    ),
  ]
);

export type SignatureOrder = typeof signatureOrders.$inferSelect;
export type InsertSignatureOrder = typeof signatureOrders.$inferInsert;

export const signatureIntakes = mysqlTable(
  "signature_intakes",
  {
    id: int("id").autoincrement().primaryKey(),
    orderId: int("orderId").notNull(),
    userId: int("userId").notNull(),
    name: varchar("name", { length: 255 }).notNull(),
    email: varchar("email", { length: 320 }).notNull(),
    birthDate: varchar("birthDate", { length: 32 }).notNull(),
    birthTime: varchar("birthTime", { length: 32 }).notNull(),
    birthPlace: varchar("birthPlace", { length: 255 }).notNull(),
    birthCountry: varchar("birthCountry", { length: 255 }).notNull(),
    timezone: varchar("timezone", { length: 128 }).notNull(),
    focusQuestion: text("focusQuestion").notNull(),
    questionOne: text("questionOne"),
    questionTwo: text("questionTwo"),
    preferredTone: mysqlEnum("preferredTone", [
      "mystical",
      "practical",
      "balanced",
    ]).notNull(),
    avoidAssumptions: text("avoidAssumptions"),
    consentAccepted: boolean("consentAccepted").default(false).notNull(),
    consentAcceptedAt: timestamp("consentAcceptedAt"),
    latitude: double("latitude"),
    longitude: double("longitude"),
    locationResolutionStatus: mysqlEnum("locationResolutionStatus", [
      "unresolved",
      "resolved",
      "failed",
    ])
      .default("unresolved")
      .notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    index("idx_signature_intakes_order").on(table.orderId),
    index("idx_signature_intakes_user").on(table.userId),
    uniqueIndex("uq_signature_intakes_order").on(table.orderId),
  ]
);

export type SignatureIntake = typeof signatureIntakes.$inferSelect;
export type InsertSignatureIntake = typeof signatureIntakes.$inferInsert;

export const signatureSnapshots = mysqlTable(
  "signature_snapshots",
  {
    id: int("id").autoincrement().primaryKey(),
    orderId: int("orderId").notNull(),
    userId: int("userId").notNull(),
    rawSignatureJson: longtext("rawSignatureJson").notNull(),
    normalizedSignatureJson: longtext("normalizedSignatureJson").notNull(),
    engineVersion: int("engineVersion").default(2).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    index("idx_signature_snapshots_order").on(table.orderId),
    index("idx_signature_snapshots_user").on(table.userId),
  ]
);

export type SignatureSnapshot = typeof signatureSnapshots.$inferSelect;
export type InsertSignatureSnapshot = typeof signatureSnapshots.$inferInsert;

export const signatureLetterDrafts = mysqlTable(
  "signature_letter_drafts",
  {
    id: int("id").autoincrement().primaryKey(),
    orderId: int("orderId").notNull(),
    userId: int("userId").notNull(),
    markdown: longtext("markdown").notNull(),
    productType: mysqlEnum("productType", ["glimpse", "founding"]).notNull(),
    status: mysqlEnum("status", [
      "draft_ready",
      "in_curation",
      "pdf_ready",
      "delivered",
    ])
      .default("draft_ready")
      .notNull(),
    finalPdfStorageKey: text("finalPdfStorageKey"),
    finalPdfFileName: varchar("finalPdfFileName", { length: 255 }),
    finalPdfMimeType: varchar("finalPdfMimeType", { length: 128 }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    index("idx_signature_drafts_order").on(table.orderId),
    uniqueIndex("uq_signature_drafts_order").on(table.orderId),
  ]
);

export type SignatureLetterDraft = typeof signatureLetterDrafts.$inferSelect;
export type InsertSignatureLetterDraft =
  typeof signatureLetterDrafts.$inferInsert;

export const signatureFollowups = mysqlTable(
  "signature_followups",
  {
    id: int("id").autoincrement().primaryKey(),
    orderId: int("orderId").notNull(),
    userId: int("userId").notNull(),
    used: boolean("used").default(false).notNull(),
    usedAt: timestamp("usedAt"),
    notes: text("notes"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    index("idx_signature_followups_order").on(table.orderId),
    uniqueIndex("uq_signature_followups_order").on(table.orderId),
  ]
);

export type SignatureFollowup = typeof signatureFollowups.$inferSelect;
export type InsertSignatureFollowup = typeof signatureFollowups.$inferInsert;

// ============================================================================
// BETTER AUTH TABLES
// ============================================================================

/**
 * Better Auth session table — manages active user sessions.
 * Replaces the old JWT-based session system.
 */
export const baSession = mysqlTable("ba_session", {
  id: varchar("id", { length: 36 }).primaryKey(),
  expiresAt: timestamp("expiresAt").notNull(),
  token: varchar("token", { length: 255 }).notNull().unique(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  ipAddress: text("ipAddress"),
  userAgent: text("userAgent"),
  userId: varchar("userId", { length: 36 }).notNull(),
});

/**
 * Better Auth account table — links users to auth providers.
 * Stores Google OAuth, email+password, phone credentials.
 */
export const baAccount = mysqlTable("ba_account", {
  id: varchar("id", { length: 36 }).primaryKey(),
  accountId: varchar("accountId", { length: 255 }).notNull(),
  providerId: varchar("providerId", { length: 255 }).notNull(),
  userId: varchar("userId", { length: 36 }).notNull(),
  accessToken: text("accessToken"),
  refreshToken: text("refreshToken"),
  idToken: text("idToken"),
  accessTokenExpiresAt: timestamp("accessTokenExpiresAt"),
  refreshTokenExpiresAt: timestamp("refreshTokenExpiresAt"),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

/**
 * Better Auth user table — separate from the legacy `users` table.
 * Bridged to our `users` table by email after authentication.
 */
export const baUser = mysqlTable("ba_user", {
  id: varchar("id", { length: 36 }).primaryKey(),
  name: text("name").notNull(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  emailVerified: boolean("emailVerified").default(false).notNull(),
  image: text("image"),
  phoneNumber: varchar("phoneNumber", { length: 20 }),
  phoneNumberVerified: boolean("phoneNumberVerified").default(false),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

/**
 * Better Auth verification table — stores OTP codes and verification tokens.
 */
export const baVerification = mysqlTable("ba_verification", {
  id: varchar("id", { length: 36 }).primaryKey(),
  identifier: varchar("identifier", { length: 255 }).notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expiresAt").notNull(),
  createdAt: timestamp("createdAt").defaultNow(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow(),
});

/**
 * DAILY SIGNAL — the open register.
 *
 * FAZA I–VIII is the recovered archive: closed and saturated. This is
 * the register still taking data, one row per day.
 *
 * NOTE ON MIGRATIONS: this table was created by
 * scripts/create-daily-signals-table.ts, not by drizzle-kit. The
 * drizzle journal and snapshots stop at 0008 while 0009–0013 are on
 * disk and already applied in the database, so `drizzle-kit generate`
 * diffs against a stale snapshot. Until that drift is repaired, do not
 * run `db:push` against this database.
 */
export const dailySignals = mysqlTable("daily_signals", {
  id: int("id").autoincrement().primaryKey(),

  /**
   * One signal per day for the whole community. The uniqueness is the
   * feature, not bookkeeping: without it each visitor would generate
   * their own text and the shared field would never form.
   *
   * The live column is DATE (scripts/create-daily-signals-table.ts).
   * Declared varchar on purpose: drizzle asks mysql2 for DATE values as
   * strings, so this reads back as "2026-09-23" and compares with the
   * same string. It works as is; leave it unless you change both sides.
   */
  signalDate: varchar("signalDate", { length: 10 }).notNull().unique(),

  txGenId: varchar("txGenId", { length: 32 }).notNull().unique(),

  /** 40.0 – 99.9, decided by the carrier wave before generation. */
  clarity: decimal("clarity", { precision: 4, scale: 1 }).notNull(),
  channelStatus: varchar("channelStatus", { length: 32 }).notNull(),
  /** FRACTURED | PARTIAL | COHERENT | LAW */
  clarityRegister: varchar("clarityRegister", { length: 16 }).notNull(),

  field: varchar("field", { length: 128 }).notNull(),
  encodedNode: varchar("encodedNode", { length: 128 }).notNull(),
  carrier: varchar("carrier", { length: 128 }).notNull(),

  title: varchar("title", { length: 255 }).notNull(),
  /**
   * Assembled protocol body, in order, as a JSON array of lines. The live
   * column is JSON. Declared text on purpose: the insert passes an
   * already-stringified array, which MySQL parses into the JSON column,
   * and reads come back as a parsed array. Switching this to json() alone
   * would stringify the string a second time — change the insert with it.
   */
  bodyLines: text("bodyLines").notNull(),
  encodedArchetype: text("encodedArchetype").notNull(),
  /** The claim the receiver can test and find false by nightfall. */
  falsifier: text("falsifier").notNull(),
  finalInstruction: text("finalInstruction").notNull(),

  /** Which model actually wrote it, for when a day reads wrong. */
  generatedBy: varchar("generatedBy", { length: 64 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

/**
 * Personal transmissions: ORIEL writes, Vos approves, the Seeker plays it
 * at /t/:accessToken. Payment for a Founder's Reading lives on the row.
 * (userId, period) makes a Deep Garden member's monthly one exactly one.
 */
export const personalTransmissions = mysqlTable(
  "personal_transmissions",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId"),
    kind: mysqlEnum("kind", ["mirror", "threshold", "ritual", "echo", "year"]).notNull(),
    source: mysqlEnum("source", ["purchase", "deep_garden", "echo"]).notNull(),
    period: varchar("period", { length: 7 }),
    status: mysqlEnum("status", [
      "pending_payment",
      "requested",
      "draft_ready",
      "approved",
      "voiced",
      "delivered",
      "failed",
      /** The guard found a crisis in the Seeker's words: refunded, told why, never sent. */
      "held",
    ])
      .default("requested")
      .notNull(),
    /** JSON TransmissionScript. */
    script: longtext("script"),
    audioStorageKey: varchar("audioStorageKey", { length: 255 }),
    /** The voice, MP3 as base64. Never selected in lists (it is megabytes). */
    audioBase64: longtext("audioBase64"),
    accessToken: varchar("accessToken", { length: 64 }).notNull(),
    failureReason: text("failureReason"),
    /** What the Seeker wrote at the order: what is alive in them now. */
    intention: text("intention"),
    /** Consent, given at the order, for ORIEL to draw on its memories of them. */
    useMemories: boolean("useMemories").default(false).notNull(),
    priceEur: int("priceEur"),
    paypalOrderId: varchar("paypalOrderId", { length: 64 }),
    paypalCaptureId: varchar("paypalCaptureId", { length: 64 }),
    paidAt: timestamp("paidAt"),
    refundId: varchar("refundId", { length: 64 }),
    refundedAt: timestamp("refundedAt"),
    /** When the Seeker of a held transmission was told why, and where to find help. */
    careEmailedAt: timestamp("careEmailedAt"),
    approvedAt: timestamp("approvedAt"),
    deliveredAt: timestamp("deliveredAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("uq_personal_transmissions_token").on(table.accessToken),
    uniqueIndex("uq_personal_transmissions_user_period").on(table.userId, table.period),
    uniqueIndex("uq_personal_transmissions_paypal_order").on(table.paypalOrderId),
    uniqueIndex("uq_personal_transmissions_paypal_capture").on(table.paypalCaptureId),
    index("idx_personal_transmissions_status").on(table.status),
  ]
);

export type PersonalTransmission = typeof personalTransmissions.$inferSelect;
export type InsertPersonalTransmission = typeof personalTransmissions.$inferInsert;

/**
 * The Vossari canon: lore ORIEL tells the same way every time. ORIEL proposes
 * from conversations, Vos approves in /admin/lore; only canon reaches ORIEL.
 */
export const vossariLore = mysqlTable(
  "vossari_lore",
  {
    id: int("id").autoincrement().primaryKey(),
    slug: varchar("slug", { length: 120 }).notNull(),
    title: varchar("title", { length: 200 }).notNull(),
    body: text("body").notNull(),
    /** Comma-separated words that bring this entry into a conversation. */
    keywords: varchar("keywords", { length: 500 }).default("").notNull(),
    status: mysqlEnum("status", ["proposed", "canon", "rejected"]).default("proposed").notNull(),
    source: mysqlEnum("source", ["seed", "oriel", "vos"]).notNull(),
    conversationId: int("conversationId"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    approvedAt: timestamp("approvedAt"),
    /** Comma-separated MindMemOS ids of this entry in the lore memory project. */
    memosIds: text("memosIds"),
  },
  table => [
    uniqueIndex("uq_vossari_lore_slug").on(table.slug),
    index("idx_vossari_lore_status").on(table.status),
  ]
);

export type VossariLore = typeof vossariLore.$inferSelect;
export type InsertVossariLore = typeof vossariLore.$inferInsert;

/**
 * Months of Garden bought once, with no renewal. One row per PayPal order, so
 * a month opens exactly once, whatever happens on the return page.
 */
export const gardenMonthOrders = mysqlTable("garden_month_orders", {
  paypalOrderId: varchar("paypalOrderId", { length: 64 }).primaryKey(),
  userId: int("userId").notNull(),
  plan: mysqlEnum("plan", ["garden", "deep_garden"]).notNull(),
  priceEur: double("priceEur").notNull(),
  /** The custom_id sent to PayPal; the capture must carry it back. */
  customId: varchar("customId", { length: 96 }).notNull(),
  status: mysqlEnum("status", ["created", "paid"]).default("created").notNull(),
  captureId: varchar("captureId", { length: 64 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  paidAt: timestamp("paidAt"),
});

export type GardenMonthOrder = typeof gardenMonthOrders.$inferSelect;

/**
 * The intro film, played once per Seeker. A row means it has been seen.
 * Created at runtime by server/db.ts, so it needs no migration to exist.
 */
export const introFilmViews = mysqlTable("intro_film_views", {
  userId: int("userId").primaryKey(),
  seenAt: timestamp("seenAt").defaultNow().notNull(),
});

/*
 * The rings of the field (docs/superpowers/specs/2026-10-24-rings-and-gifts-design.md).
 * All three tables are created at runtime by server/rings-db.ts.
 */

/** A Seeker's ring, stored so it never falls when a total does. */
export const ringStanding = mysqlTable("ring_standing", {
  userId: int("userId").primaryKey(),
  /** 0 none · 1 Seed · 2 Keeper · 3 Steward · 4 Pillar · 5 Keystone. */
  ringRank: int("ringRank").notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

/** Every Garden payment that counts toward a ring, once per PayPal payment. */
export const ringContributions = mysqlTable("ring_contributions", {
  paypalPaymentId: varchar("paypalPaymentId", { length: 64 }).primaryKey(),
  userId: int("userId").notNull(),
  amountEur: double("amountEur").notNull(),
  source: mysqlEnum("source", ["subscription", "garden_month"]).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

/** One gift per rise of a ring: unclaimed, then a link, then received. */
export const ringGifts = mysqlTable("ring_gifts", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  ringRank: int("ringRank").notNull(),
  kind: mysqlEnum("kind", ["founders_reading", "garden_month"]),
  token: varchar("token", { length: 48 }).unique(),
  redeemedBy: int("redeemedBy"),
  redeemedAt: timestamp("redeemedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type RingGift = typeof ringGifts.$inferSelect;
