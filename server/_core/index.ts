import "dotenv/config";
import express from "express";
import { createServer } from "http";
import net from "net";
import * as path from "node:path";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { toNodeHandler } from "better-auth/node";
import { auth } from "./auth";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { serveStatic, setupVite } from "./vite";
import { runMigrations } from "../db";
import { logResolvedProviderChain } from "./llm";
import { logResolvedMemoryConfig } from "../oriel-memory-retrieval";
import { logResolvedVoiceChain } from "../oriel-tts-chain";
import { setupRealtimeWebSocket } from "../inworld-realtime";
import { setupTranscribeWebSocket } from "../mistral-transcribe-ws";
import { registerSignatureStripeWebhookRoute } from "../signature-letter-webhook-route";
import { registerTetradicSignaturePayPalWebhookRoute } from "../tetradic-signature-paypal-webhook-route";
import { getOrCreateTodaysSignal } from "../daily-signal-service";
import { startOracleMonth } from "../oracle-monthly";
import { registerDailySignalFeedRoute } from "../daily-signal-feed";
import { registerTransmissionAudioRoute } from "../transmission-audio-route";
import {
  maybeGenerateOracleDraft,
  releaseDueOracleParts,
} from "../oracle-stream-service";

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const server = net.createServer();
    server.listen(port, () => {
      server.close(() => resolve(true));
    });
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort: number = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

const DAILY_SIGNAL_CHECK_INTERVAL_MS = 5 * 60 * 1000;
const DAILY_SIGNAL_MAX_FAILURES_PER_DAY = 6;

// ponytail: no cron dependency exists in this project, so this polls
// instead of firing once at 00:05 UTC. Once today's row exists, every
// tick is a cheap SELECT (getOrCreateTodaysSignal short-circuits), and
// polling self-heals if the process was down at midnight. A real
// scheduler is the upgrade path if that ever matters.
//
// Tracked separately: consecutive FAILURES for the current day. A
// success (or an already-existing row) never counts against this, so
// it only engages when generation is genuinely broken (bad output or
// a dead provider) — otherwise a live outage could poll the LLM every
// 5 minutes all day. Once the cap is hit, today gives up rather than
// hammering a dead provider — matches the "final once written"
// decision: a day that fails to generate just stays missing.
let failureDate: string | null = null;
let consecutiveFailures = 0;

function scheduleDailySignalGeneration() {
  const tick = async () => {
    const today = new Date().toISOString().slice(0, 10);
    if (today !== failureDate) {
      failureDate = today;
      consecutiveFailures = 0;
    }
    if (consecutiveFailures >= DAILY_SIGNAL_MAX_FAILURES_PER_DAY) return;

    const row = await getOrCreateTodaysSignal().catch(error => {
      console.error("[daily-signal] scheduled generation failed:", error);
      return null;
    });

    if (row) {
      consecutiveFailures = 0;
    } else {
      consecutiveFailures++;
      if (consecutiveFailures >= DAILY_SIGNAL_MAX_FAILURES_PER_DAY) {
        console.error(
          `[daily-signal] ${consecutiveFailures} failed attempts today — giving up until tomorrow`
        );
      }
    }
  };
  tick();
  setInterval(tick, DAILY_SIGNAL_CHECK_INTERVAL_MS);
}

// Each generation attempt is up to three model calls. A provider outage on
// an oracle day must not turn every 5-minute tick into three more.
const ORACLE_MAX_ATTEMPTS_PER_DAY = 3;
let oracleAttemptDate: string | null = null;
let oracleAttempts = 0;

function scheduleOracleStream() {
  const tick = async () => {
    try {
      const released = await releaseDueOracleParts();
      if (released.length) {
        console.log(`[oracle-stream] released ${released.join(", ")}`);
      }

      const today = new Date().toISOString().slice(0, 10);
      if (today !== oracleAttemptDate) {
        oracleAttemptDate = today;
        oracleAttempts = 0;
      }
      if (oracleAttempts >= ORACLE_MAX_ATTEMPTS_PER_DAY) return;
      if ((await maybeGenerateOracleDraft()) === "failed") oracleAttempts++;
    } catch (error) {
      console.error("[oracle-stream] scheduled step failed:", error);
    }
  };
  tick();
  setInterval(tick, DAILY_SIGNAL_CHECK_INTERVAL_MS);
}

// Oracle's monthly transmission: hourly is plenty, since a member is owed
// one a month and the (userId, period) index makes a second tick a no-op.
const ORACLE_MONTH_INTERVAL_MS = 60 * 60 * 1000;
let oracleMonthRunning = false;

function scheduleOracleMonth() {
  const tick = async () => {
    if (oracleMonthRunning) return;
    oracleMonthRunning = true;
    try {
      const started = await startOracleMonth();
      if (started.length) console.log(`[oracle-monthly] started ${started.join(", ")}`);
    } catch (error) {
      console.error("[oracle-monthly] scheduled step failed:", error);
    } finally {
      oracleMonthRunning = false;
    }
  };
  tick();
  setInterval(tick, ORACLE_MONTH_INTERVAL_MS);
}

async function startServer() {
  // Print the resolved LLM chain first: env vars live outside the repo, so
  // this is the only place a deployment reveals which models it will call.
  logResolvedProviderChain();
  logResolvedMemoryConfig();
  logResolvedVoiceChain();

  // Ensure DB schema is up to date before accepting requests
  await runMigrations();
  scheduleDailySignalGeneration();
  scheduleOracleStream();
  scheduleOracleMonth();

  const app = express();
  const server = createServer(app);
  // Better Auth handles its own body parsing — mount BEFORE express.json()
  const baHandler = toNodeHandler(auth);
  app.all("/api/auth/*", (req, res) => baHandler(req, res));

  registerSignatureStripeWebhookRoute(app);
  registerTetradicSignaturePayPalWebhookRoute(app);
  registerDailySignalFeedRoute(app);
  registerTransmissionAudioRoute(app);

  // Configure body parser with larger size limit for file uploads
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));
  app.use(
    "/generated/oriel-chat-images",
    express.static(
      path.resolve(process.cwd(), "uploads/generated/oriel-chat-images")
    )
  );

  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );
  // Inworld Realtime WebSocket proxy (must be before Vite, which also handles upgrades)
  setupRealtimeWebSocket(server);
  setupTranscribeWebSocket(server);

  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const preferredPort = parseInt(process.env.PORT || "3000");
  const port = await findAvailablePort(preferredPort);

  if (port !== preferredPort) {
    console.log(`Port ${preferredPort} is busy, using port ${port} instead`);
  }

  server.listen(port, () => {
    console.log(`Server running on http://localhost:${port}/`);
  });
}

startServer().catch(console.error);
