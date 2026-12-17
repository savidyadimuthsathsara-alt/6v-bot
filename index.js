"use strict";

const express = require("express");
const session = require("express-session");
const FileStoreFactory = require("session-file-store");
const cors = require("cors");
const pino = require("pino");
const QRCode = require("qrcode");
const fs = require("fs");
const fsp = require("fs/promises");
const path = require("path");
const https = require("https");
const crypto = require("crypto");
const axios = require("axios");
const FormData = require("form-data");
const { execFile } = require("child_process");
const { promisify } = require("util");
const execFileAsync = promisify(execFile);
const NodeCache = require("node-cache");
const { GoogleGenAI } = require("@google/genai");
const yts = require("yt-search");

let btch = null;
try {
  btch = require("btch-downloader");
} catch {}

let trs = null;
try {
  trs = require("trs-media-downloader");
} catch {}

const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  Browsers,
  downloadMediaMessage,
  downloadContentFromMessage,
  getContentType,
  normalizeMessageContent,
  fetchLatestWaWebVersion,
  jidNormalizedUser,
  proto,
  prepareWAMessageMedia
} = require("@whiskeysockets/baileys");

// ==========================================
// CONFIG
// ==========================================
const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = process.env.DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || path.join(__dirname, "data");
const SESSION_DIR = path.join(DATA_DIR, "sessions_new");
const WEB_SESSION_DIR = path.join(DATA_DIR, "web-sessions");
const MEDIA_DIR = path.join(DATA_DIR, "media");
const TOOLS_DIR = path.join(DATA_DIR, "tools");

const SETTINGS_FILE = path.join(DATA_DIR, "settings.json");
const STATS_FILE = path.join(DATA_DIR, "stats.json");
const ACCOUNTS_FILE = path.join(DATA_DIR, "accounts.json");
const BOT_OWNERS_FILE = path.join(DATA_DIR, "bot-owners.json");
const SESSION_SECRET_FILE = path.join(DATA_DIR, ".session_secret");

const LOG_LEVEL = process.env.LOG_LEVEL || "info";
const LOGO_URL = "https://files.catbox.moe/7sjtde.jfif"; // V6 logo (Dimuth, 2026-12-06)
const MENU_AUDIO_URL = "https://files.catbox.moe/vsl1wg.mp3";
const CREATOR_NAME = "Dimuth Sathsara";
const ADMIN_EMAIL = "dimuthsathsara13@gmail.com";
const ADMIN_PASSWORD = String(process.env.ADMIN_PASSWORD || "").trim();

const logger = pino({ level: LOG_LEVEL });

process.on("unhandledRejection", (err) => {
  logger.error("Unhandled Rejection: " + (err?.stack || err?.message || err));
});
process.on("uncaughtException", (err) => {
  logger.error("Uncaught Exception: " + (err?.stack || err?.message || err));
});

for (const dir of [DATA_DIR, SESSION_DIR, WEB_SESSION_DIR, MEDIA_DIR, TOOLS_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

// ==========================================
// JSON DB HELPERS
// ==========================================
function readJson(file, fallback) {
  try {
    if (!fs.existsSync(file)) return fallback;
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

function writeJson(file, data) {
  try {
    const temp = `${file}.${crypto.randomBytes(4).toString("hex")}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(data, null, 2), "utf8");
    fs.renameSync(temp, file);
  } catch (e) {
    logger.error(`writeJson failed (${file}): ${e.message}`);
  }
}

function getOrCreateSessionSecret() {
  const envSecret = String(process.env.SESSION_SECRET || "").trim();
  if (envSecret) return envSecret;
  try {
    if (fs.existsSync(SESSION_SECRET_FILE)) {
      const saved = fs.readFileSync(SESSION_SECRET_FILE, "utf8").trim();
      if (saved.length >= 32) return saved;
    }
    const generated = crypto.randomBytes(48).toString("hex");
    fs.writeFileSync(SESSION_SECRET_FILE, generated, { mode: 0o600 });
    logger.warn("SESSION_SECRET env var not set — generated persistent secret in data/.session_secret");
    return generated;
  } catch {
    return crypto.randomBytes(48).toString("hex");
  }
}

const SESSION_SECRET = getOrCreateSessionSecret();
const accountDB = readJson(ACCOUNTS_FILE, {});
const botOwnersDB = readJson(BOT_OWNERS_FILE, {});
const settingsDB = readJson(SETTINGS_FILE, {});
const statsDB = readJson(STATS_FILE, {});

// ==========================================
// EXPRESS & SESSION SETUP (FIXED)
// ==========================================
const app = express();
app.set("trust proxy", true);
const allowedOrigins = String(process.env.CORS_ORIGIN || "")
  .split(",").map((o) => o.trim()).filter(Boolean);
if (allowedOrigins.length) {
  app.use(cors({ origin: allowedOrigins, credentials: true }));
}
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true }));

const FileStore = FileStoreFactory(session);
const cookieSecureOption =
  process.env.COOKIE_SECURE === "true"
    ? true
    : process.env.COOKIE_SECURE === "false"
    ? false
    : "auto";

app.use(
  session({
    name: "dimuwa.sid",
    store: new FileStore({
      path: WEB_SESSION_DIR,
      retries: 5,
      minTimeout: 50,
      maxTimeout: 200,
      ttl: 60 * 60 * 24 * 14,
      reapInterval: 3600,
      logFn: () => {}
    }),
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    proxy: true,
    cookie: {
      httpOnly: true,
      secure: cookieSecureOption,
      sameSite: "lax",
      maxAge: 14 * 24 * 60 * 60 * 1000
    }
  })
);

function hashPassword(password, salt) {
  return crypto.scryptSync(String(password), salt, 64).toString("hex");
}

function passwordMatches(password, account) {
  if (!account?.passwordHash || !account?.passwordSalt) return false;
  const actual = Buffer.from(hashPassword(password, account.passwordSalt), "hex");
  const expected = Buffer.from(account.passwordHash, "hex");
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

function safeUser(email) {
  const cleanEmail = String(email || "").toLowerCase();
  const account = accountDB[cleanEmail] || {};
  return {
    email: cleanEmail,
    name: account.name || cleanEmail.split("@")[0],
    photo: account.photo || "",
    createdAt: account.createdAt || null,
    lastLoginAt: account.lastLoginAt || null,
    isAdmin: cleanEmail === ADMIN_EMAIL
  };
}

function getSessionUserEmail(req) {
  const email = req.session?.userEmail ? String(req.session.userEmail).trim().toLowerCase() : null;
  if (!email) return null;
  const account = accountDB[email];
  if (!account || account.blocked) return null;
  return email;
}

function requireAuth(req, res, next) {
  const email = getSessionUserEmail(req);
  if (!email) {
    return res.status(401).json({ ok: false, error: "Please log in first.", loginRequired: true });
  }
  req.user = safeUser(email);
  next();
}

function requireAdmin(req, res, next) {
  if (!req.user || String(req.user.email).toLowerCase() !== ADMIN_EMAIL) {
    return res.status(403).json({ ok: false, error: "Admin access only." });
  }
  next();
}

function monthKey(ts = Date.now()) {
  const d = new Date(ts);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function botsForAccount(email) {
  return Object.entries(botOwnersDB)
    .filter(([, meta]) => meta.email === email)
    .map(([username, meta]) => ({
      username,
      createdAt: meta.createdAt,
      expiresAt: meta.expiresAt,
      expired: Date.now() >= meta.expiresAt,
      online: isConnected(bots.get(username))
    }));
}

function claimBotForUser(username, req) {
  const clean = cleanUsername(username);
  const email = String(req.user.email).toLowerCase();
  const existing = botOwnersDB[clean];
  if (existing && existing.email !== email && email !== ADMIN_EMAIL) {
    throw Object.assign(new Error("That bot username belongs to another account."), { status: 403 });
  }
  if (!existing) {
    const thisMonth = Object.values(botOwnersDB).filter(
      (b) => b.email === email && monthKey(b.createdAt) === monthKey()
    ).length;
    if (thisMonth >= 5 && email !== ADMIN_EMAIL) {
      throw Object.assign(new Error("Monthly bot limit reached (5 bots per month)."), { status: 429 });
    }
    botOwnersDB[clean] = {
      email,
      createdAt: Date.now(),
      expiresAt: Date.now() + 20 * 24 * 60 * 60 * 1000
    };
    writeJson(BOT_OWNERS_FILE, botOwnersDB);
  }
  const meta = botOwnersDB[clean];
  if (Date.now() >= meta.expiresAt) {
    throw Object.assign(new Error("This bot has expired. Its 20-day validity period has ended."), { status: 410 });
  }
  return clean;
}

// ==========================================
// AUTH ROUTES (FIXED WITH req.session.save)
// ==========================================
app.get("/auth/status", (req, res) => {
  const email = getSessionUserEmail(req);
  const user = email ? safeUser(email) : null;
  res.json({
    ok: true,
    configured: true,
    adminConfigured: !!ADMIN_PASSWORD,
    user
  });
});

app.post("/auth/register", (req, res, next) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    const name = String(req.body.name || email.split("@")[0]).trim().slice(0, 80);

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ ok: false, error: "Enter a valid email address." });
    }
    if (email === ADMIN_EMAIL) {
      return res.status(403).json({
        ok: false,
        error: "The administrator account is reserved. Please log in with the administrator password."
      });
    }
    if (password.length < 8 || password.length > 200) {
      return res.status(400).json({ ok: false, error: "Password must be at least 8 characters." });
    }
    if (accountDB[email]?.passwordHash) {
      return res.status(409).json({ ok: false, error: "An account with this email already exists. Please log in." });
    }
    if (accountDB[email]?.blocked) {
      return res.status(403).json({ ok: false, error: "This account is blocked. Contact the administrator." });
    }

    const oldAccount = accountDB[email] || {};
    const salt = crypto.randomBytes(16).toString("hex");
    accountDB[email] = {
      ...oldAccount,
      email,
      name: name || oldAccount.name || email.split("@")[0],
      photo: "",
      passwordSalt: salt,
      passwordHash: hashPassword(password, salt),
      createdAt: oldAccount.createdAt || Date.now(),
      lastLoginAt: Date.now(),
      blocked: false
    };
    writeJson(ACCOUNTS_FILE, accountDB);

    req.session.userEmail = email;
    req.session.save((err) => {
      if (err) return next(err);
      res.json({ ok: true, user: safeUser(email) });
    });
  } catch (e) {
    next(e);
  }
});

app.post("/auth/login", (req, res, next) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");

    if (!email || !password) {
      return res.status(400).json({ ok: false, error: "Enter both email and password." });
    }

    if (email === ADMIN_EMAIL) {
      if (!ADMIN_PASSWORD) {
        return res.status(503).json({
          ok: false,
          error: "ADMIN_PASSWORD is not set in hosting environment variables."
        });
      }
      const a = Buffer.from(password);
      const b = Buffer.from(ADMIN_PASSWORD);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return res.status(401).json({ ok: false, error: "Invalid email or password." });
      }
      const old = accountDB[email] || {};
      accountDB[email] = {
        ...old,
        email,
        name: old.name || "DIMUTH SATHSARA",
        photo: "",
        createdAt: old.createdAt || Date.now(),
        lastLoginAt: Date.now(),
        blocked: false
      };
      writeJson(ACCOUNTS_FILE, accountDB);
    } else {
      const account = accountDB[email];
      if (!account || !passwordMatches(password, account)) {
        return res.status(401).json({ ok: false, error: "Invalid email or password." });
      }
      if (account.blocked) {
        return res.status(403).json({ ok: false, error: "This account is blocked. Contact the administrator." });
      }
      account.lastLoginAt = Date.now();
      writeJson(ACCOUNTS_FILE, accountDB);
    }

    req.session.userEmail = email;
    req.session.save((err) => {
      if (err) return next(err);
      res.json({ ok: true, user: safeUser(email) });
    });
  } catch (e) {
    next(e);
  }
});

app.post("/auth/logout", (req, res) => {
  const isSecure = cookieSecureOption === true || (cookieSecureOption === "auto" && req.secure);
  req.session.destroy(() => {
    res.clearCookie("dimuwa.sid", {
      httpOnly: true,
      sameSite: "lax",
      secure: isSecure
    });
    res.json({ ok: true });
  });
});

app.get("/api/account", requireAuth, (req, res) => {
  const email = String(req.user.email).toLowerCase();
  const owned = botsForAccount(email);
  res.json({
    ok: true,
    user: req.user,
    bots: owned,
    monthlyCreated: Object.values(botOwnersDB).filter(
      (b) => b.email === email && monthKey(b.createdAt) === monthKey()
    ).length,
    monthlyLimit: email === ADMIN_EMAIL ? "Unlimited" : 5
  });
});

app.get("/api/admin/overview", requireAuth, requireAdmin, (req, res) => {
  const allBots = Object.entries(botOwnersDB).map(([username, meta]) => ({
    username,
    email: meta.email,
    createdAt: meta.createdAt,
    expiresAt: meta.expiresAt,
    expired: Date.now() >= meta.expiresAt,
    online: isConnected(bots.get(username))
  }));
  const accounts = Object.values(accountDB).map((a) => ({
    email: a.email,
    name: a.name || a.email,
    photo: a.photo || "",
    createdAt: a.createdAt,
    lastLoginAt: a.lastLoginAt,
    blocked: !!a.blocked,
    bots: allBots.filter((b) => b.email === a.email).length,
    online: allBots.filter((b) => b.email === a.email && b.online).length,
    offline: allBots.filter((b) => b.email === a.email && !b.online).length
  }));
  res.json({
    ok: true,
    accounts,
    bots: allBots,
    totalBots: allBots.length,
    onlineBots: allBots.filter((b) => b.online).length,
    offlineBots: allBots.filter((b) => !b.online).length
  });
});

app.post("/api/admin/accounts/:email/block", requireAuth, requireAdmin, (req, res) => {
  const email = String(req.params.email || "").toLowerCase();
  if (email === ADMIN_EMAIL) {
    return res.status(400).json({ ok: false, error: "The administrator account cannot be blocked here." });
  }
  if (!accountDB[email]) return res.status(404).json({ ok: false, error: "Account not found." });
  accountDB[email].blocked = true;
  writeJson(ACCOUNTS_FILE, accountDB);
  res.json({ ok: true });
});

app.post("/api/admin/accounts/:email/unblock", requireAuth, requireAdmin, (req, res) => {
  const email = String(req.params.email || "").toLowerCase();
  if (!accountDB[email]) return res.status(404).json({ ok: false, error: "Account not found." });
  accountDB[email].blocked = false;
  writeJson(ACCOUNTS_FILE, accountDB);
  res.json({ ok: true });
});

// ==========================================
// FRONTEND BOT API ROUTES (HTML එකට)
// ==========================================
function formatPairingCode(raw) {
  const clean = String(raw || "").replace(/[^A-Za-z0-9]/g, "");
  if (clean.length < 8) throw new Error("WhatsApp returned an invalid pairing code.");
  return clean.slice(0, 4) + "-" + clean.slice(4, 8);
}

async function requestPairingNow(sock, phone) {
  if (!sock || sock.__pairingBusy || sock.__pairingCodeResult) return;
  sock.__pairingBusy = true;
  sock.__pendingPairingPhone = null;
  try {
    logger.info(`[PAIR] ${sock.__d||""} requesting pairing code (identity=${sock.__identity||"?"}, mode=${sock.__mode||"?"})`);
    const raw = await sock.requestPairingCode(phone);
    sock.__pairingCodeResult = formatPairingCode(raw);
    logger.info(`[PAIR] ${sock.__d||""} pairing code ready (identity=${sock.__identity||"?"})`);
  } catch (e) {
    sock.__pairingError = e.message || "Pairing code failed.";
    logger.warn(`[PAIR] ${sock.__d||""} pairing code failed: ${sock.__pairingError}`);
    if(sock.__mode==="auto"&&sock.__identity==="android"&&!sock.authState?.creds?.registered){
      const id=noteAndroidFailure(sock.__d,"pairing-code: "+sock.__pairingError);
      if(id.fallback) setTimeout(()=>fallbackToWeb(sock.__d,sock),1500);
    }
  } finally {
    sock.__pairingBusy = false;
  }
}

app.get("/get-pairing-code", requireAuth, async (req, res) => {
  try {
    const username = req.query.username;
    const phone = normalizePhone(req.query.phone);
    if (!username || !phone) return res.status(400).json({ error: "Username and phone required" });
    if (!/^\d{10,15}$/.test(phone) || phone.startsWith("0")) {
      return res.status(400).json({ error: "Country code එකත් එක්ක number එක දාන්න (උදා: 9477xxxxxxx)" });
    }

    const clean = claimBotForUser(username, req);
    const sock = await startBot(clean);

    if (isConnected(sock)) {
      return res.json({ ok: true, code: "ALREADY_CONNECTED", connected: true, message: "Bot is already connected." });
    }

    sock.__pairingCodeResult = null;
    sock.__pairingError = null;
    // QR event එක දැනටමත් ඇවිත් නම් ඊළඟ QR එක (~20s) එනකම් ඉන්නේ නැතුව දැන්ම ඉල්ලනවා.
    // නැත්නම් original flow එකමයි: QR event එක ආවාම ඉල්ලනවා (pairing identity වෙනස් නෑ).
    if (sock.__qrReady && !sock.authState?.creds?.registered) {
      requestPairingNow(sock, phone).catch(() => {});
    } else {
      sock.__pendingPairingPhone = phone;
    }

    let attempts = 0;
    let done = false;
    const interval = setInterval(() => {
      if (done) return;
      attempts++;
      if (bots.get(clean) !== sock && !isConnected(sock)) {
        done = true; clearInterval(interval);
        sock.__pendingPairingPhone = null;
        return res.status(503).json({ error: "Connection closed while requesting pairing code. Please try again." });
      }
      if (sock.__pairingCodeResult) {
        done = true; clearInterval(interval);
        res.json({ ok: true, code: sock.__pairingCodeResult });
      } else if (sock.__pairingError) {
        done = true; clearInterval(interval);
        res.status(400).json({ error: sock.__pairingError });
      } else if (attempts >= 40) { // ඊළඟ QR event එකට ~20s යන නිසා 15s මදි
        done = true; clearInterval(interval);
        sock.__pendingPairingPhone = null;
        res.status(408).json({ error: "Timeout. Please try again." });
      }
    }, 1000);
    res.on("close", () => { done = true; clearInterval(interval); });
  } catch (e) { res.status(e.status || 500).json({ error: e.message }); }
});

app.get("/qr", requireAuth, async (req, res) => {
  try {
    const username = req.query.username;
    if (!username) return res.status(400).json({ error: "Username required" });

    const clean = claimBotForUser(username, req);
    const sock = await startBot(clean);

    if (isConnected(sock)) return res.json({ ok: true, connected: true });

    let attempts = 0;
    let done = false;
    const interval = setInterval(() => {
      if (done) return;
      attempts++;
      if (isConnected(sock)) {
        done = true; clearInterval(interval);
        return res.json({ ok: true, connected: true });
      }
      if (bots.get(clean) !== sock) {
        done = true; clearInterval(interval);
        return res.status(503).json({ error: "Connection closed. Please try again." });
      }
      const qr = qrStore.get(clean);
      if (qr) {
        done = true; clearInterval(interval);
        res.json({ ok: true, qr });
      } else if (attempts >= 30) {
        done = true; clearInterval(interval);
        res.status(408).json({ error: "QR Code generation timed out." });
      }
    }, 1000);
    res.on("close", () => { done = true; clearInterval(interval); });
  } catch (e) { res.status(e.status || 500).json({ error: e.message }); }
});

// Bot එක මේ account එකේද කියලා check කරනවා (admin ට ඕනම එකක්)
function requireBotOwner(req, res, next) {
  const u = cleanUsername(req.query.username);
  const meta = botOwnersDB[u];
  const email = String(req.user?.email || "").toLowerCase();
  if (email !== ADMIN_EMAIL && (!meta || meta.email !== email)) {
    return res.status(403).json({ ok: false, error: "This bot does not belong to your account." });
  }
  req.botUsername = u;
  next();
}

async function stopBot(username) {
  const clean = cleanUsername(username);
  qrStore.delete(clean);
  pairingStore.delete(clean);
  reconnectFails.delete(clean);
  const sock = bots.get(clean);
  if (!sock) return;
  sock.__manualStop = true;
  sock.__pendingPairingPhone = null;
  if (sock.__offlinePresenceTimer) {
    clearInterval(sock.__offlinePresenceTimer);
    sock.__offlinePresenceTimer = null;
  }
  await sock.logout().catch(() => {});
  try { sock.end?.(undefined); } catch {}
  bots.delete(clean);
}

app.get("/details", requireAuth, requireBotOwner, async (req, res) => {
  try {
    const username = req.botUsername;
    const sock = bots.get(username);
    if (!sock) { const mk=readIdentity(username); const app=waAppFor(username); return res.json({ ok: true, bot: { connected: false, username, mode: browserMode(), app: app||"not selected", identity: mk.pairedIdentity || mk.fallback || (app==="business"?"web (business, not paired yet)":"android (auto, not paired yet)") } }); }
    const isConn = isConnected(sock);
    res.json({ ok: true, bot: { connected: isConn, status: isConn ? "connected" : "offline", username, phone: jidNumber(getOwnerJid(sock)), pushName: sock.user?.name, jid: sock.user?.id, connectedAt: getStats(username).connectedAt, mode: sock.__mode || browserMode(), app: sock.__app || waAppFor(username) || "not selected", identity: sock.__identity || readIdentity(username).pairedIdentity || "-" } });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get("/stats", requireAuth, requireBotOwner, async (req, res) => {
  try {
    const stats = getStats(req.botUsername);
    const uptime = stats.connectedAt ? Math.floor((Date.now() - stats.connectedAt) / 1000) : 0;
    res.json({ ok: true, stats: { ...stats, uptime } });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get("/settings", requireAuth, requireBotOwner, async (req, res) => {
  try { res.json({ ok: true, settings: getSettings(req.botUsername) }); } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post("/logout", requireAuth, requireBotOwner, async (req, res) => {
  try {
    await stopBot(req.botUsername);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post("/unlink", requireAuth, requireBotOwner, async (req, res) => {
  try {
    await stopBot(req.botUsername);
    try { fs.rmSync(sessionPath(req.botUsername), { recursive: true, force: true }); } catch {}
    // Keep per-bot app choice (normal/business) across unlink + re-pair.
    const keepApp=readIdentity(req.botUsername).app;
    try { fs.rmSync(identityFile(req.botUsername), { force: true }); } catch {}
    if(["normal","business"].includes(keepApp)) writeIdentity(req.botUsername,{app:keepApp});
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post("/pair-web-fallback", requireAuth, requireBotOwner, async (req, res) => {
  try {
    const clean = cleanUsername(req.botUsername);
    const sock = bots.get(clean);
    if (sock?.authState?.creds?.registered || sock?.authState?.creds?.me?.id) {
      return res.status(400).json({ error: "Bot already paired. Unlink first if you want to change identity." });
    }
    const id = readIdentity(clean); id.fallback = "web"; id.androidFails = 2; id.lastFailReason = "manual web fallback (phone rejected android companion)"; writeIdentity(clean, id);
    logger.warn(`[PAIR] ${clean} manual web fallback requested from dashboard`);
    if (sock) await fallbackToWeb(clean, sock); else setTimeout(() => startBot(clean).catch(() => {}), 500);
    res.json({ ok: true, message: "Web identity එකට මාරු වුණා. තත්පර කීපයකින් අලුත් QR / pairing code එකක් ගන්න." });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Per-bot app type: normal (Android attempt, View Once) | business (web).
app.post("/pair-app-type", requireAuth, async (req, res) => {
  try {
    // claimBotForUser = owner check (throws 403 if another account's bot),
    // and claims a brand-new username so app choice works before first pair.
    const clean = claimBotForUser(req.query.username, req);
    const app = String(req.query.app || req.body?.app || "").toLowerCase();
    if (!["normal","business"].includes(app)) return res.status(400).json({ error: "app must be normal or business" });
    const sock = bots.get(clean);
    if (isRegisteredSession(clean, sock)) {
      return res.status(400).json({ error: "Bot already paired. Unlink first if you want to change app type." });
    }
    const id = readIdentity(clean);
    id.app = app; id.androidFails = 0; delete id.fallback; delete id.lastFailReason;
    writeIdentity(clean, id);
    logger.info(`[PAIR] ${clean} app type set to ${app} from dashboard`);
    // Restart with fresh unregistered session so new identity takes effect.
    if (sock) {
      sock.__manualStop = true; sock.__pendingPairingPhone = null;
      if (sock.__pairTimer) { clearTimeout(sock.__pairTimer); sock.__pairTimer = null; }
      try { sock.end?.(undefined); } catch {}
      if (bots.get(clean) === sock) bots.delete(clean);
    }
    qrStore.delete(clean); pairingStore.delete(clean);
    try { fs.rmSync(sessionPath(clean), { recursive: true, force: true }); } catch {}
    setTimeout(() => startBot(clean).catch(() => {}), 800);
    res.json({ ok: true, app, message: app === "business"
      ? "WhatsApp Business තේරුවා — Web identity එකෙන් pair වෙනවා. තත්පර කීපයකින් අලුත් QR / pairing code එකක් ගන්න."
      : "සාමාන්‍ය WhatsApp තේරුවා — Android identity එකෙන් pair වෙන්න උත්සාහ කරනවා (View Once). තත්පර කීපයකින් අලුත් QR / pairing code එකක් ගන්න." });
  } catch (e) { res.status(e.status || 500).json({ error: e.message }); }
});

// Serve ONLY index.html (NEVER expose __dirname / data / index.js)
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

// ==========================================
// PUBLIC CLOUD PAIRING (2026-12-17, ASITHA-style /pair page)
// Anyone can pair their number from /pair; the bot then runs here 24/7.
// Security: random token per attempt, per-IP + per-number rate limits,
// MAX_PUBLIC_BOTS cap, registered bots are NEVER reset from here, and
// status only ever returns the token owner's own bot state.
// ==========================================
const MAX_PUBLIC_BOTS = Math.max(1, Number(process.env.MAX_PUBLIC_BOTS || 20) || 20);
const PUBLIC_PAIR_TTL_MS = 10 * 60 * 1000; // token/code session lifetime
const publicPairTokens = new Map(); // token -> {username,number,app,password,createdAt,expiresAt}
const publicPairHits = new Map(); // ip:/num: key -> [timestamps]

function publicPairRateOk(key, limit) {
  const now = Date.now();
  const hits = (publicPairHits.get(key) || []).filter((t) => now - t < 60 * 60 * 1000);
  if (hits.length >= limit) { publicPairHits.set(key, hits); return false; }
  hits.push(now);
  publicPairHits.set(key, hits);
  return true;
}
function publicBotCount() {
  const now = Date.now();
  return Object.values(botOwnersDB).filter(
    (b) => String(b.email || "").endsWith("@dimuwa.local") && now < b.expiresAt
  ).length;
}

app.get("/pair", (req, res) => {
  res.sendFile(path.join(__dirname, "pair.html"));
});

app.post("/pair/start", async (req, res) => {
  try {
    let number = normalizePhone(req.body?.number);
    if (number.startsWith("0")) number = "94" + number.slice(1);
    const appType = String(req.body?.app || "").toLowerCase();
    if (!/^\d{10,15}$/.test(number)) {
      return res.status(400).json({ ok: false, error: "Country code එකත් එක්ක හරි number එකක් දාන්න (උදා: 9477xxxxxxx)." });
    }
    if (!["normal", "business"].includes(appType)) {
      return res.status(400).json({ ok: false, error: "App එක තෝරන්න: සාමාන්‍ය WhatsApp හෝ WhatsApp Business." });
    }
    const ip = String(req.ip || req.socket?.remoteAddress || "unknown");
    if (!publicPairRateOk("ip:" + ip, 5) || !publicPairRateOk("num:" + number, 3)) {
      return res.status(429).json({ ok: false, error: "උත්සාහ වැඩියි. පැයකින් ආයෙත් උත්සාහ කරන්න." });
    }

    const username = "u" + number;
    const email = username + "@dimuwa.local";
    const existingOwner = botOwnersDB[username];
    // Hijack guard: a username owned by a real dashboard account is off-limits.
    if (existingOwner && existingOwner.email !== email) {
      return res.status(403).json({ ok: false, error: "මේ number එකට දැනටමත් bot එකක් තියෙනවා. Dashboard එකෙන් login වෙන්න." });
    }
    const existingSock = bots.get(username);
    if (isRegisteredSession(username, existingSock)) {
      return res.status(409).json({ ok: false, error: "මේ number එක දැනටමත් connected. WhatsApp එකේ .menu කියලා යවලා බලන්න." });
    }
    if (!existingOwner && publicBotCount() >= MAX_PUBLIC_BOTS) {
      return res.status(503).json({ ok: false, error: "Cloud එක දැනට full. පස්සේ ආයෙත් උත්සාහ කරන්න." });
    }

    // One-time dashboard password, shown ONLY after successful pairing.
    // Regenerated on every attempt so an abandoned attempt leaks nothing.
    const password = crypto.randomBytes(9).toString("base64url");
    const salt = crypto.randomBytes(16).toString("hex");
    const oldAccount = accountDB[email] || {};
    if (oldAccount.blocked) {
      return res.status(403).json({ ok: false, error: "මේ account එක block කරලා තියෙනවා." });
    }
    accountDB[email] = {
      ...oldAccount, email, name: "DIMUWA " + number, photo: "",
      passwordSalt: salt, passwordHash: hashPassword(password, salt),
      createdAt: oldAccount.createdAt || Date.now(), lastLoginAt: null, blocked: false
    };
    writeJson(ACCOUNTS_FILE, accountDB);
    if (!existingOwner || Date.now() >= existingOwner.expiresAt) {
      botOwnersDB[username] = { email, createdAt: Date.now(), expiresAt: Date.now() + 20 * 24 * 60 * 60 * 1000 };
      writeJson(BOT_OWNERS_FILE, botOwnersDB);
    }

    // Per-bot app type (same as dashboard choice), fresh unregistered session.
    const id = readIdentity(username);
    id.app = appType; id.androidFails = 0; delete id.fallback; delete id.lastFailReason;
    writeIdentity(username, id);
    if (existingSock) {
      existingSock.__manualStop = true; existingSock.__pendingPairingPhone = null;
      if (existingSock.__pairTimer) { clearTimeout(existingSock.__pairTimer); existingSock.__pairTimer = null; }
      try { existingSock.end?.(undefined); } catch {}
      if (bots.get(username) === existingSock) bots.delete(username);
    }
    qrStore.delete(username); pairingStore.delete(username);
    try { fs.rmSync(sessionPath(username), { recursive: true, force: true }); } catch {}

    const token = crypto.randomBytes(32).toString("hex");
    publicPairTokens.set(token, {
      username, number, app: appType, password,
      createdAt: Date.now(), expiresAt: Date.now() + PUBLIC_PAIR_TTL_MS
    });
    logger.info(`[PAIR] public cloud pair started for ${username} app=${appType}`);

    const sock = await startBot(username);
    if (isConnected(sock)) {
      return res.status(409).json({ ok: false, error: "මේ number එක දැනටමත් connected." });
    }
    sock.__pairingCodeResult = null;
    sock.__pairingError = null;
    if (sock.__qrReady && !sock.authState?.creds?.registered) {
      requestPairingNow(sock, number).catch(() => {});
    } else {
      sock.__pendingPairingPhone = number;
    }
    res.json({ ok: true, token });
  } catch (e) {
    logger.warn("[PAIR] public start failed: " + e.message);
    res.status(500).json({ ok: false, error: "Pairing පටන් ගන්න බැරි වුණා. ආයෙත් උත්සාහ කරන්න." });
  }
});

app.get("/pair/status", async (req, res) => {
  try {
    const token = String(req.query.token || "");
    const entry = /^[a-f0-9]{64}$/.test(token) ? publicPairTokens.get(token) : null;
    if (!entry) return res.status(404).json({ ok: false, error: "Session එක හම්බවුණේ නැහැ. ආයෙත් code එකක් ගන්න." });
    const sock = bots.get(entry.username);
    // Connected check first: even if the token just expired, the user who
    // paired successfully must still get their one-time dashboard password.
    if (Date.now() > entry.expiresAt && !isConnected(sock)) {
      publicPairTokens.delete(token);
      return res.json({ ok: true, state: "expired", error: "Code එක expire වුණා. ආයෙත් අලුත් code එකක් ගන්න." });
    }
    if (isConnected(sock)) {
      if (jidNumber(getOwnerJid(sock)) !== entry.number) {
        return res.json({ ok: true, state: "failed", error: "Number එක ගැලපෙන්නේ නැහැ. ආයෙත් උත්සාහ කරන්න." });
      }
      publicPairTokens.delete(token); // password shown once, then token dies
      return res.json({
        ok: true, state: "connected",
        dashboard: { email: entry.username + "@dimuwa.local", password: entry.password, username: entry.username }
      });
    }
    if (sock?.__pairingCodeResult) {
      return res.json({ ok: true, state: "code", code: sock.__pairingCodeResult });
    }
    if (sock?.__pairingError && !sock.__qrReady) {
      return res.json({ ok: true, state: "failed", error: "Code එක ගන්න බැරි වුණා: " + sock.__pairingError });
    }
    // Socket may have been replaced (android -> macos fallback): re-request
    // the code on the new socket so the user still gets one.
    if (sock && !sock.authState?.creds?.registered && !sock.__pairingBusy && !sock.__pendingPairingPhone
        && Date.now() - (entry.lastCodeReqAt || 0) > 20000) {
      entry.lastCodeReqAt = Date.now();
      sock.__pairingError = null;
      if (sock.__qrReady) requestPairingNow(sock, entry.number).catch(() => {});
      else sock.__pendingPairingPhone = entry.number;
    } else if (!sock) {
      startBot(entry.username).then((s) => {
        if (s && !isConnected(s)) s.__pendingPairingPhone = entry.number;
      }).catch(() => {});
    }
    res.json({ ok: true, state: "waiting" });
  } catch (e) {
    res.status(500).json({ ok: false, error: "Status බලන්න බැරි වුණා." });
  }
});

const DEFAULT_SETTINGS = {
  alwaysOnline: "OFF",
  autoRead: "OFF",
  botMode: "PUBLIC",
  statusRead: "ON",
  statusReact: "GREEN",
  composing: "ON",
  antiDelete: "ON",
  antiDelTarget: "PRIVATE",
  vvTarget: "PRIVATE",
  saveTarget: "PRIVATE",
  dpTarget: "SAME",
  botPower: "ON",
  autoSaveViewOnce: "ON",
  autoReact: "OFF",
  antiSpam: "OFF",
  aiAssistant: "ON",
  codingHelper: "ON",
  songSearch: "ON",
  translator: "ON",
  contactCard: "ON",
  qrGenerator: "ON",
  calculator: "ON",
  aiImage: "ON",
  stickerMaker: "ON",
  textToVoice: "ON",
  reminder: "ON",
  rank: "ON",
  weather: "ON",
  qrReader: "ON",
  currencyConv: "ON",
  mediaInfo: "ON",
  dictionary: "ON",
  bassEffect: "ON",
  uptime: "ON",
  autoTyping: "OFF",
  autoVoice: "OFF",
  fullDp: "ON",
  groupLogo: "ON",
  audioSticker: "ON"
};

// ==========================================
// STORAGE & CACHE
// ==========================================
const bots = new Map();
const startingBots = new Map();
const qrStore = new Map();
const pairingStore = new Map();
const messageCache = new Map();
const msgRetryCounterCache = new NodeCache();
const userXP = new Map();
const processedStatusIds = new Map();
const spamTracker = new Map();
const reconnectFails = new Map();
const handledDeletes = new Map();

const statusReactList = [
  "❤️", "💚", "💙", "💛", "🤍", "🧡", "💜", "🩷",
  "🔥", "😂", "😍", "😮", "👍", "🥰", "😎", "🎉",
  "✨", "💯", "🙌", "🤩", "😘", "🤗", "🌟", "💫"
];

const MAX_MESSAGE_CACHE = 3000;
const CACHE_TTL = 2 * 60 * 60 * 1000;

// ==========================================
// VIEW-ONCE MEDIA CACHE & ERROR ALERTS (FIXED)
// ==========================================
// VIEWONCE-FIX-2026-12-09
// View Once media is stored on disk (DATA_DIR/media/viewonce), not in RAM.
// It survives restarts and is deleted after 24h.
const VO_DIR = path.join(MEDIA_DIR, "viewonce");
fs.mkdirSync(VO_DIR, { recursive: true });
const viewOnceMediaCache = new Map(); // id -> meta (buffer එක disk එකේ)
const viewOnceInFlight = new Map();
const VO_CACHE_TTL = 24 * 60 * 60 * 1000;
const errorCooldowns = new Map();

function voSafeId(id) {
  return String(id).replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 100);
}
function voPaths(id) {
  const base = path.join(VO_DIR, voSafeId(id));
  return { bin: base + ".bin", meta: base + ".json" };
}
function voMediaType(type) {
  if (type === "imageMessage") return "image";
  if (type === "videoMessage" || type === "ptvMessage") return "video";
  return "audio";
}
function getViewOnceMeta(id) {
  if (!id) return null;
  let meta = viewOnceMediaCache.get(id);
  if (!meta) {
    meta = readJson(voPaths(id).meta, null);
    if (meta) viewOnceMediaCache.set(id, meta);
  }
  if (!meta) return null;
  if (Date.now() - meta.cachedAt > VO_CACHE_TTL) {
    deleteViewOnceCache(id);
    return null;
  }
  return meta;
}
function hasViewOnceCache(id) {
  return !!getViewOnceMeta(id);
}
function getViewOnceCache(id) {
  const meta = getViewOnceMeta(id);
  if (!meta) return null;
  try {
    return { ...meta, buffer: fs.readFileSync(voPaths(id).bin) };
  } catch {
    deleteViewOnceCache(id);
    return null;
  }
}
async function setViewOnceCache(id, buffer, info) {
  if (!id || !buffer?.length) return;
  const k = info.key || {};
  const meta = {
    id,
    cachedAt: Date.now(),
    autoSent: false,
    mediaType: voMediaType(info.type),
    content: {
      caption: info.content?.caption || "",
      mimetype: info.content?.mimetype || "",
      ptt: !!info.content?.ptt
    },
    remoteJid: k.remoteJid || null,
    senderNum: jidNumber(k.participantAlt || k.participant || k.remoteJidAlt || k.remoteJid) || null,
    fromMe: !!k.fromMe
  };
  const p = voPaths(id);
  await fsp.writeFile(p.bin, buffer);
  writeJson(p.meta, meta);
  viewOnceMediaCache.set(id, meta);
}
function deleteViewOnceCache(id) {
  viewOnceMediaCache.delete(id);
  const p = voPaths(id);
  fs.unlink(p.bin, () => {});
  fs.unlink(p.meta, () => {});
}
function markViewOnceAutoSent(id) {
  const meta = getViewOnceMeta(id);
  if (!meta) return;
  meta.autoSent = true;
  writeJson(voPaths(id).meta, meta);
}
function findCachedMessageById(id, botName = null) {
  if (!id) return null;
  const b = botName ? cleanUsername(botName) : null;
  for (const v of messageCache.values()) {
    if (v?.message?.key?.id === id && (!b || !v.bot || v.bot === b)) return v.message;
  }
  return null;
}

setInterval(() => {
  const now = Date.now();
  for (const [id, meta] of viewOnceMediaCache) {
    if (now - meta.cachedAt > VO_CACHE_TTL) viewOnceMediaCache.delete(id);
  }
  fs.readdir(VO_DIR, (err, files) => {
    if (err) return;
    for (const f of files) {
      const fp = path.join(VO_DIR, f);
      fs.stat(fp, (e, st) => {
        if (!e && now - st.mtimeMs > VO_CACHE_TTL) fs.unlink(fp, () => {});
      });
    }
  });
}, 30 * 60 * 1000).unref();


const voNoKeyLogged = new Set();

function toByteBuffer(val) {
  if (!val) return null;
  if (Buffer.isBuffer(val)) return val.length ? val : null;
  if (val instanceof Uint8Array) return val.byteLength ? Buffer.from(val) : null;
  if (typeof val === "string") {
    try { const b = Buffer.from(val, "base64"); return b.length ? b : null; } catch { return null; }
  }
  if (Array.isArray(val)) return val.length ? Buffer.from(val) : null;
  if (typeof val === "object" && val.type === "Buffer" && Array.isArray(val.data)) {
    return val.data.length ? Buffer.from(val.data) : null;
  }
  if (typeof val === "object") {
    const keys = Object.keys(val).filter((k) => /^\d+$/.test(k)).sort((a, b) => Number(a) - Number(b));
    if (keys.length) return Buffer.from(keys.map((k) => Number(val[k])));
  }
  return null;
}

async function downloadBufferFromVo(sock, candMsg, vo) {
  const keyBuf = toByteBuffer(vo.content?.mediaKey);
  const hasLocation = !!(vo.content?.directPath || vo.content?.url);
  if (!keyBuf || !hasLocation) throw new Error("NO_MEDIA_KEY");
  // 1) Direct stream decryption (V2Lid/V3/deviceSentMessage wrappers වලටත් වැඩ කරයි)
  if (typeof downloadContentFromMessage === "function") {
    try {
      const mediaClone = { ...vo.content, mediaKey: keyBuf };
      const stream = await downloadContentFromMessage(mediaClone, voMediaType(vo.type));
      const chunks = [];
      for await (const chunk of stream) chunks.push(chunk);
      const buf = Buffer.concat(chunks);
      if (buf.length) return buf;
    } catch (e) {
      logger.warn(`[VIEWONCE] direct download failed (${candMsg?.key?.id}): ${e.message}`);
    }
  }
  // 2) Unwrapped message එකත් එක්ක downloadMediaMessage fallback
  const unwrappedMsg = { key: candMsg.key, message: vo.innerMessage };
  const ctx = { logger, reuploadRequest: sock.updateMediaMessage };
  try {
    const buf = await downloadMediaMessage(unwrappedMsg, "buffer", {}, ctx);
    if (buf?.length) return buf;
  } catch (firstErr) {
    const msgText = String(firstErr?.message || firstErr || "");
    if (!/404|410|empty media key|cannot derive|mediaKey|expired|not found/i.test(msgText)) throw firstErr;
    // 3) Explicit re-upload request + 1 retry
    const updated = await sock.updateMediaMessage(candMsg);
    await new Promise((r) => setTimeout(r, 1500));
    const retryTarget = updated?.message
      ? { key: candMsg.key, message: unwrapMessageContent(updated.message) || updated.message }
      : unwrappedMsg;
    const buf = await downloadMediaMessage(retryTarget, "buffer", {}, ctx);
    if (buf?.length) return buf;
    throw firstErr;
  }
  throw new Error("Empty View Once buffer");
}

async function cacheViewOnceMedia(sock, msg) {
  try {
    const vo = unwrapViewOnce(msg);
    if (!vo) return false;
    const id = msg?.key?.id;
    if (!id) return false;
    if (hasViewOnceCache(id)) return true;
    if (viewOnceInFlight.has(id)) return await viewOnceInFlight.get(id).catch(() => false);
    const keyBuf = toByteBuffer(vo.content?.mediaKey);
    const hasLocation = !!(vo.content?.directPath || vo.content?.url);
    if (!keyBuf || !hasLocation) {
      if (!voNoKeyLogged.has(id)) {
        voNoKeyLogged.add(id);
        if (voNoKeyLogged.size > 1000) voNoKeyLogged.delete(voNoKeyLogged.values().next().value);
        logger.warn(`[VIEWONCE] ${id}: missing mediaKey/path (hasKey=${!!keyBuf}, hasPath=${hasLocation}) - WhatsApp likely withheld media from this linked (web) device`);
      }
      return false;
    }
    const p = (async () => {
      try {
        const buffer = await downloadBufferFromVo(sock, msg, vo);
        if (!buffer?.length) return false;
        await setViewOnceCache(id, buffer, { type: vo.type, content: vo.content, key: msg.key });
        logger.info(`[VIEWONCE] cached ${id} (${buffer.length} bytes)`);
        return true;
      } catch (e) {
        logger.warn(`[VIEWONCE] cache failed (${id}): ${e.message}`);
        return false;
      }
    })();
    viewOnceInFlight.set(id, p);
    try { return await p; } finally { viewOnceInFlight.delete(id); }
  } catch (e) {
    logger.warn("cacheViewOnceMedia error: " + e.message);
    return false;
  }
}

async function sendOwnerAlert(sock, location, errorMsg) {
  try {
    const owner = getOwnerJid(sock);
    if (!owner) return;
    const now = Date.now();
    if (now - (errorCooldowns.get(location) || 0) < 60000) return;
    errorCooldowns.set(location, now);
    await sock.sendMessage(owner, {
      text: `🚨 *BOT ERROR ALERT* 🚨\n\n📍 *Location:* ${location}\n⚠️ *Error:* ${errorMsg}\n🕐 *Time:* ${new Date().toLocaleString()}\n\n_Note: මෙම Error එක අනෙක් අයට පෙනෙන්නට හැර නැත._`
    });
  } catch (e) {}
}

function cleanUsername(u) {
  return String(u || "default").trim().replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 60) || "default";
}
function sessionPath(u) {
  return path.join(SESSION_DIR, `session_${cleanUsername(u)}`);
}
// --- Identity (2026-12-17 new attempt) ---
// WA_BROWSER: auto (default) | android | web
// auto: registered session keeps its paired identity forever (never break
// a working pairing); unregistered tries Android first (View Once mediaKey
// is withheld from web devices), falls back to web after 2 failures.
function identityFile(u){return path.join(DATA_DIR,`identity_${cleanUsername(u)}.json`);}
function readIdentity(u){return readJson(identityFile(u),{})||{};}
function writeIdentity(u,obj){try{writeJson(identityFile(u),obj);}catch{}}
function browserMode(){const m=String(process.env.WA_BROWSER||"auto").toLowerCase();return ["android","web"].includes(m)?m:"auto";}
// WA_APP: normal | business (phone app type). Baileys rc14 Browsers.android()
// presents a NORMAL Android phone companion (UserAgent Platform.ANDROID,
// DeviceProps ANDROID_PHONE) - there is no SMB/Business identity in rc14.
// WhatsApp Business primary rejects normal-Android companion linking
// ("Use the same app on both devices"), so business -> skip android, use web.
function waAppEnv(){const m=String(process.env.WA_APP||"").toLowerCase();return ["normal","business"].includes(m)?m:"";}
// Per-bot app type (2026-12-17 both): Dimuth runs BOTH a normal WhatsApp
// number and a WhatsApp Business number, so WA_APP env alone cannot decide.
// Dashboard choice stored in identity marker app field wins; env is only
// the default when that bot has no choice yet.
function waAppFor(u){const a=String(readIdentity(u).app||"").toLowerCase();return ["normal","business"].includes(a)?a:waAppEnv();}
function isRegisteredSession(clean,sock){
  if(sock?.authState?.creds?.registered||sock?.authState?.creds?.me?.id) return true;
  const creds=readJson(path.join(sessionPath(clean),"creds.json"),null);
  return !!(creds?.registered||creds?.me?.id);
}
function browserFor(identity){
  if(identity==="android") return (typeof Browsers.android==="function"?Browsers.android("13"):["13","Android",""]);
  // ASITHA-MD method (public code): desktop identity is macOS/Firefox,
  // not Ubuntu/Chrome. Platform.WEB/ubuntu companions get rejected /
  // restricted more often; macOS desktop pairs on normal AND Business.
  if(identity==="macos") return (typeof Browsers.macOS==="function"?Browsers.macOS("Firefox"):["Mac OS","Firefox","14.4.1"]);
  return Browsers.ubuntu("Chrome"); // legacy "web": already-paired sessions only
}
function noteAndroidFailure(clean,reason){
  const id=readIdentity(clean);
  id.androidFails=(id.androidFails||0)+1; id.lastFailReason=String(reason||""); id.lastFailAt=Date.now();
  if(id.androidFails>=2 && !id.pairedIdentity) id.fallback="web";
  writeIdentity(clean,id);
  logger.warn(`[PAIR] ${clean} android failure ${id.androidFails}/2 (${reason})`+(id.fallback?" -> web fallback on next start":""));
  return id;
}

function getSettings(u) {
  const k = cleanUsername(u);
  if (!settingsDB[k]) {
    settingsDB[k] = { ...DEFAULT_SETTINGS };
    writeJson(SETTINGS_FILE, settingsDB);
  } else {
    settingsDB[k] = { ...DEFAULT_SETTINGS, ...settingsDB[k] };
  }
  settingsDB[k].alwaysOnline = "OFF";
  if (settingsDB[k].statusReact === "CUSTOM") settingsDB[k].statusReact = "GREEN"; // custom text react removed 2026-12-07: normal GREEN/RANDOM only
  delete settingsDB[k].customStatusReact;
  return settingsDB[k];
}

function saveSettings(u, s) {
  settingsDB[cleanUsername(u)] = { ...DEFAULT_SETTINGS, ...s, alwaysOnline: "OFF" };
  writeJson(SETTINGS_FILE, settingsDB);
}

function getStats(u) {
  const k = cleanUsername(u);
  if (!statsDB[k]) {
    statsDB[k] = { messages: 0, commands: 0, downloads: 0, startedAt: Date.now(), connectedAt: null, lastSeen: null };
    writeJson(STATS_FILE, statsDB);
  }
  return statsDB[k];
}
let statsSaveTimer = null;
function saveStats(immediate = false) {
  if (immediate) {
    if (statsSaveTimer) { clearTimeout(statsSaveTimer); statsSaveTimer = null; }
    writeJson(STATS_FILE, statsDB);
    return;
  }
  if (statsSaveTimer) return;
  statsSaveTimer = setTimeout(() => {
    statsSaveTimer = null;
    writeJson(STATS_FILE, statsDB);
  }, 5000);
  if (statsSaveTimer.unref) statsSaveTimer.unref();
}
function incrementStat(u, field, amount = 1) {
  const s = getStats(u);
  s[field] = Number(s[field] || 0) + amount;
  saveStats();
}

// ==========================================
// HELPERS & JID FIXES
// ==========================================
function isConnected(sock) {
  return !!(sock && sock.__isOpen && sock.user?.id);
}
function jidNumber(j) {
  return String(j || "").split("@")[0].split(":")[0].replace(/\D/g, "");
}
function normalizePhone(p) {
  return String(p || "").replace(/\D/g, "").replace(/^00/, "");
}
function isGroupJid(j) {
  return String(j || "").endsWith("@g.us");
}
function safeNormalizeJid(jid) {
  if (!jid) return null;
  try {
    return jidNormalizedUser(String(jid));
  } catch {
    return String(jid);
  }
}

function getOwnerJid(sock) {
  if (!sock) return null;
  if (sock.__realOwnerJid) return sock.__realOwnerJid;
  if (!sock.user || !sock.user.id) return null;
  return `${jidNumber(sock.user.id)}@s.whatsapp.net`;
}

function isOwner(sock, msg) {
  const o = getOwnerJid(sock);
  if (!o) return false;
  if (msg.key?.fromMe) return true;
  const senderPn = msg.key?.participantAlt || msg.key?.participantPn || msg.key?.participant || msg.key?.remoteJid;
  if (jidNumber(senderPn) && jidNumber(senderPn) === jidNumber(o)) return true;
  const botLidNum = sock.user?.lid ? jidNumber(sock.user.lid) : null;
  const rawSender = msg.key?.participant || msg.key?.remoteJid;
  if (botLidNum && rawSender && jidNumber(rawSender) === botLidNum) return true;
  return false;
}

function getMessageText(msg) {
  if (!msg?.message) return "";
  const m = unwrapMessageContent(normalizeMessageContent(msg.message) || msg.message) || msg.message;
  return (
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    m.documentMessage?.caption ||
    ""
  );
}

// ==========================================
// MESSAGE CACHE
// ==========================================
function cacheKey(k) {
  if (!k || !k.id) return null;
  return `${k.remoteJid}_${k.id}`;
}
function cacheMessage(msg, botName = null) {
  if (!msg || !msg.key || !msg.message) return;
  const k = cacheKey(msg.key);
  if (!k) return;
  messageCache.set(k, { message: msg, bot: botName ? cleanUsername(botName) : null, savedAt: Date.now() });
  if (messageCache.size > MAX_MESSAGE_CACHE) {
    const f = messageCache.keys().next().value;
    if (f) messageCache.delete(f);
  }
}
function getCachedMessage(k) {
  if (!k) return null;
  const ck = cacheKey(k);
  const item = messageCache.get(ck);
  if (item && Date.now() - item.savedAt <= CACHE_TTL) return item.message;
  return null;
}

setInterval(() => {
  const n = Date.now();
  for (const [k, v] of messageCache) {
    if (n - v.savedAt > CACHE_TTL) messageCache.delete(k);
  }
  for (const [k, ts] of processedStatusIds) {
    if (n - ts > 10 * 60 * 1000) processedStatusIds.delete(k);
  }
}, 5 * 60 * 1000).unref();

// ==========================================
// LID / PN RESOLUTION HELPERS (FIXED)
// ==========================================
async function resolveToLid(sock, pnJid) {
  if (!pnJid) return null;
  const str = safeNormalizeJid(pnJid);
  if (!str) return null;
  if (str.endsWith("@lid")) return str;
  if (str.endsWith("@s.whatsapp.net")) {
    try {
      const lidMapping = sock?.signalRepository?.lidMapping;
      if (lidMapping && typeof lidMapping.getLIDForPN === "function") {
        const lid = await lidMapping.getLIDForPN(str);
        if (lid && String(lid).endsWith("@lid")) {
          return safeNormalizeJid(lid);
        }
      }
    } catch (e) {
      logger.warn(`resolveToLid failed for ${str}: ${e.message}`);
    }
  }
  return null;
}

async function resolveToPn(sock, lidJid) {
  if (!lidJid) return null;
  const str = safeNormalizeJid(lidJid);
  if (!str) return null;
  if (str.endsWith("@s.whatsapp.net")) return str;
  if (str.endsWith("@lid")) {
    try {
      const lidMapping = sock?.signalRepository?.lidMapping;
      if (lidMapping && typeof lidMapping.getPNForLID === "function") {
        const pn = await lidMapping.getPNForLID(str);
        if (pn && String(pn).endsWith("@s.whatsapp.net")) {
          return safeNormalizeJid(pn);
        }
      }
    } catch (e) {
      logger.warn(`resolveToPn failed for ${str}: ${e.message}`);
    }
  }
  return null;
}

// ==========================================
// STATUS HANDLER (FIXED FOR BAILEYS V7 LID & PN)
// ==========================================
async function handleStatus(username, sock, msg) {
  try {
    const s = getSettings(username);
    if (s.botPower !== "ON") return;
    if (!msg?.key || !msg.message || msg.key.fromMe) return;

    const innerMsg = normalizeMessageContent(msg.message) || msg.message;
    const contentType = getContentType(innerMsg);
    if (
      !contentType ||
      contentType === "protocolMessage" ||
      contentType === "reactionMessage" ||
      contentType === "senderKeyDistributionMessage"
    ) {
      return;
    }

    const dedupeKey = `${cleanUsername(username)}_${msg.key.id}`;
    if (processedStatusIds.has(dedupeKey)) return;
    // FIX (2026-12-06): do NOT set the dedupe key yet. Setting it here
    // meant a first copy without a sender participant poisoned the
    // dedupe for 10 minutes, so a later copy WITH the sender was
    // skipped. The key is set below, only after the sender resolves.

    // FIX: in Baileys 7 the sender is often only in participantAlt /
    // participantPn (LID in participant, PN in alt, or vice versa).
    // Returning early when key.participant alone is missing killed
    // ALL status seen/react for those contacts.
    const rawParticipant = msg.key.participant || msg.participant || msg.key.participantAlt || msg.key.participantPn || null;
    const altParticipant = msg.key.participantAlt || msg.key.participantPn || msg.key.participant || null;
    if (!rawParticipant || rawParticipant === "status@broadcast") {
      logger.warn("[STATUS] No sender participant on status message - cannot seen/react");
      return;
    }

    const normRaw = safeNormalizeJid(rawParticipant);
    const normAlt = safeNormalizeJid(altParticipant);

    let pnParticipant = null;
    let lidParticipant = null;

    if (normRaw && normRaw.endsWith("@s.whatsapp.net")) {
      pnParticipant = normRaw;
      lidParticipant = normAlt && normAlt.endsWith("@lid") ? normAlt : await resolveToLid(sock, pnParticipant);
    } else if (normRaw && normRaw.endsWith("@lid")) {
      lidParticipant = normRaw;
      pnParticipant = normAlt && normAlt.endsWith("@s.whatsapp.net") ? normAlt : await resolveToPn(sock, lidParticipant);
    } else if (normAlt) {
      if (normAlt.endsWith("@s.whatsapp.net")) pnParticipant = normAlt;
      if (normAlt.endsWith("@lid")) lidParticipant = normAlt;
    }

    const botPn = sock.user?.id ? safeNormalizeJid(sock.user.id) : getOwnerJid(sock);
    const botLid = sock.user?.lid ? safeNormalizeJid(sock.user.lid) : null;

    if (pnParticipant && botPn && jidNumber(pnParticipant) === jidNumber(botPn)) return;
    if (lidParticipant && botLid && jidNumber(lidParticipant) === jidNumber(botLid)) return;

    // Sender is resolved now (PN and/or LID, or at least a normalized
    // raw participant) - only now mark this status as processed.
    if (!pnParticipant && !lidParticipant && !normRaw) {
      logger.warn("[STATUS] Sender could not be resolved - not marking as processed");
      return;
    }
    processedStatusIds.set(dedupeKey, Date.now());

    // Status එක ආපු identity එකම (LID හෝ PN) පාවිච්චි කරන්න
    const origParticipant = safeNormalizeJid(msg.key.participant) || normRaw;
    const statusKey = {
      remoteJid: "status@broadcast",
      id: msg.key.id,
      participant: origParticipant,
      fromMe: false
    };

    if (s.statusRead === "ON") {
      try {
        // ASITHA-MD method: readMessages with the key exactly as
        // received (no LID/PN rewriting). sendReceipt is the fallback.
        await sock.readMessages([msg.key]);
        logger.info(`[STATUS READ] Seen (readMessages) -> ${origParticipant}`);
      } catch (e) {
        logger.warn(`Status readMessages failed (${e.message}), trying sendReceipt`);
        try {
          await sock.sendReceipt("status@broadcast", origParticipant, [msg.key.id], "read");
          logger.info(`[STATUS READ] Seen -> ${origParticipant}`);
        } catch (err) {
          logger.warn(`Status read failed: ${err.message}`);
          await sendOwnerAlert(sock, "Status Read Fail", err.message);
        }
      }
    }

    if (s.statusReact !== "OFF") {
      await new Promise((r) => setTimeout(r, 1200));
      const reactText =
        s.statusReact === "RANDOM"
          ? statusReactList[Math.floor(Math.random() * statusReactList.length)]
          : "💚";

      // Status owner + bot එක, එකම addressing එකෙන් (LID නම් LID, PN නම් PN)
      const ownJid = origParticipant.endsWith("@lid") && botLid ? botLid : botPn;
      const statusJidList = [...new Set([origParticipant, ownJid].filter(Boolean))];
      try {
        const sent = await sock.sendMessage(
          "status@broadcast",
          { react: { text: reactText, key: statusKey } },
          { statusJidList }
        );
        if (sent) cacheMessage(sent, username); // retry request එකක් ආවොත් ආයේ යවන්න ඕන
        logger.info(`[STATUS REACT] "${reactText}" -> ${origParticipant}`);
      } catch (e) {
        // Fallback: plain react without statusJidList (older-bot method)
        try {
          const sent2 = await sock.sendMessage("status@broadcast", { react: { text: reactText, key: msg.key } });
          if (sent2) cacheMessage(sent2, username);
          logger.info(`[STATUS REACT] "${reactText}" (plain) -> ${origParticipant}`);
        } catch (e2) {
          logger.error("Status react failed: " + e2.message);
          await sendOwnerAlert(sock, "Status React Fail", e2.message);
        }
      }
    }
  } catch (err) {
    logger.error("handleStatus error: " + err.message);
    await sendOwnerAlert(sock, "Status Handler Crash", err.message);
  }
}

// ==========================================
// MEDIA HELPERS
// ==========================================
function unwrapMessageContent(message) {
  let current = message;
  for (let i = 0; i < 10 && current; i++) {
    const wrapper =
      current.deviceSentMessage?.message ||
      current.editedMessage?.message ||
      current.botInvokeMessage?.message ||
      current.documentWithCaptionMessage?.message ||
      current.ephemeralMessage?.message ||
      current.viewOnceMessageV2Extension?.message ||
      current.viewOnceMessageV2?.message ||
      current.viewOnceMessageV2Lid?.message ||
      current.viewOnceMessageV3?.message ||
      current.viewOnceMessage?.message;
    if (!wrapper) break;
    current = wrapper;
  }
  return current || null;
}

function unwrapViewOnce(msg) {
  if (!msg?.message) return null;
  const innerMessage = unwrapMessageContent(msg.message);
  if (!innerMessage) return null;

  const type = getContentType(innerMessage);
  const content = type ? innerMessage[type] : null;
  if (!["imageMessage", "videoMessage", "audioMessage", "ptvMessage"].includes(type) || !content) return null;

  // ephemeral / documentWithCaption ඇතුළේ තියෙන wrappers ඔක්කොම බලනවා (V2Lid ඇතුළුව)
  let wrapped = false;
  let cur = msg.message;
  for (let i = 0; i < 10 && cur; i++) {
    if (
      cur.viewOnceMessage ||
      cur.viewOnceMessageV2 ||
      cur.viewOnceMessageV2Extension ||
      cur.viewOnceMessageV2Lid ||
      cur.viewOnceMessageV3
    ) {
      wrapped = true;
      break;
    }
    cur =
      cur.deviceSentMessage?.message ||
      cur.editedMessage?.message ||
      cur.botInvokeMessage?.message ||
      cur.ephemeralMessage?.message ||
      cur.documentWithCaptionMessage?.message ||
      null;
  }
  if (content.viewOnce === true || wrapped) return { type, content, innerMessage };
  return null;
}
function isViewOnceMessage(msg) {
  return !!unwrapViewOnce(msg);
}
function getMediaInfo(message) {
  if (!message) return null;
  // FIX: normalizeMessageContent alone does not always unwrap
  // viewOnce/ephemeral/documentWithCaption wrappers. Use the same
  // unwrapper as unwrapViewOnce, otherwise .save/.sticker on a
  // wrapped message reports "Unsupported media."
  // Accept both a full WAMessage ({message: {...}}) and raw content.
  const raw = message.message || message;
  const m = unwrapMessageContent(normalizeMessageContent(raw) || raw) || normalizeMessageContent(raw) || raw;
  const t = getContentType(m);
  const map = {
    imageMessage: "image",
    videoMessage: "video",
    ptvMessage: "video",
    audioMessage: "audio",
    documentMessage: "document",
    stickerMessage: "sticker"
  };
  if (!map[t]) return null;
  return { type: t, mediaType: map[t], content: m[t] };
}
function getQuotedMessage(msg, sock = null) {
  if (!msg?.message) return null;
  const m = unwrapMessageContent(normalizeMessageContent(msg.message) || msg.message);
  const t = getContentType(m);
  const c = m?.[t]?.contextInfo;
  if (!c?.quotedMessage || !c?.stanzaId) return null;
  const rJid = c.remoteJid || msg.key.remoteJid;
  const p = c.participant || rJid;
  const ownerNum = sock ? jidNumber(getOwnerJid(sock)) : null;
  const botLidNum = sock?.user?.lid ? jidNumber(sock.user.lid) : null;
  const pNum = jidNumber(p);
  return {
    key: {
      remoteJid: rJid,
      fromMe: !!(pNum && (pNum === ownerNum || pNum === botLidNum)),
      id: c.stanzaId,
      participant: p
    },
    message: c.quotedMessage
  };
}
function buildDownloadMessage(message) {
  // FIX: downloadMediaMessage reads mediaKey/directPath/url from the
  // MESSAGE CONTENT, not from key. Copying them into key did nothing
  // useful and could confuse Baileys' re-upload / retry logic.
  // Pass the original message through unchanged.
  return { key: { ...(message.key || {}) }, message: message.message };
}
function resolveCachedOriginal(message, botName = null) {
  // A quoted copy of media often has its mediaKey stripped by WhatsApp.
  // If this bot already saw the original message, use that cached copy
  // instead - it still has the full mediaKey. This is the main fix for
  // ".save" failing in private chats on a reply.
  try {
    if (!message?.key?.id) return message;
    const cached = getCachedMessage(message.key) || findCachedMessageById(message.key.id, botName);
    if (!cached?.message) return message;
    const a = getMediaInfo(cached.message);
    const b = getMediaInfo(message.message);
    if (a && (!b || a.type === b.type)) return cached;
  } catch {}
  return message;
}
async function downloadWhatsAppMedia(sock, message, botName = null) {
  const original = resolveCachedOriginal(message, botName);
  const info = getMediaInfo(original.message);
  if (!info) throw new Error("Unsupported media.");
  const dlMsg = buildDownloadMessage(original);
  const ctx = { logger, reuploadRequest: sock.updateMediaMessage };
  try {
    const buffer = await downloadMediaMessage(dlMsg, "buffer", {}, ctx);
    if (!buffer?.length) throw new Error("Empty media buffer.");
    return { buffer, ...info };
  } catch (firstErr) {
    // FIX (Baileys 7.0.0-rc14): downloadMediaMessage's automatic
    // re-upload often never fires (it checks error.status, Boom puts
    // the code in error.output.statusCode). Explicitly ask the sender's
    // device to re-upload, then retry once. This only works if the
    // sender is online and the media is still on their device.
    const msg = String(firstErr?.message || firstErr || "");
    const isExpired = /404|410|empty media key|cannot derive|mediaKey|expired|not found/i.test(msg);
    if (!isExpired) throw firstErr;
    logger.warn(`Media download failed (${msg}) - requesting re-upload and retrying once`);
    try {
      const updated = await sock.updateMediaMessage(original);
      // updateMediaMessage may return updated content; rebuild if so.
      const retryMsg = updated?.message ? { key: original.key, message: updated.message } : original;
      // Give Baileys a moment to process the media-update event.
      await new Promise((r) => setTimeout(r, 1500));
      const buffer = await downloadMediaMessage(buildDownloadMessage(retryMsg), "buffer", {}, ctx);
      if (!buffer?.length) throw new Error("Empty media buffer after re-upload.");
      return { buffer, ...info };
    } catch (e) {
      throw new Error(
        "Media download failed: " + (e?.message || msg) +
        " - the original may have expired, or the sender needs to be online to re-upload it."
      );
    }
  }
}

// ==========================================
// DOWNLOAD VIEW ONCE (FIXED WITH CACHE)
// ==========================================
async function downloadViewOnceMedia(sock, quotedOrId, botName = null) {
  const id = typeof quotedOrId === "string" ? quotedOrId : quotedOrId?.key?.id;
  if (!id) return null;
  const hit = getViewOnceCache(id);
  if (hit) return hit;
  if (typeof quotedOrId === "string") return null;
  const candidates = [];
  const original = getCachedMessage(quotedOrId.key) || findCachedMessageById(id, botName);
  if (original) candidates.push({ label: "original", msg: original });
  candidates.push({ label: "quoted", msg: quotedOrId });
  for (const { label, msg: cand } of candidates) {
    const vo = unwrapViewOnce(cand);
    const info = vo
      ? vo
      : (() => {
          const mi = getMediaInfo(cand.message);
          return mi ? { type: mi.type, content: mi.content, innerMessage: unwrapMessageContent(cand.message) || cand.message } : null;
        })();
    if (!info || !["imageMessage", "videoMessage", "audioMessage", "ptvMessage"].includes(info.type)) continue;
    try {
      const buffer = await downloadBufferFromVo(sock, cand, info);
      if (!buffer?.length) continue;
      await setViewOnceCache(id, buffer, { type: info.type, content: info.content, key: cand.key });
      logger.info(`[VIEWONCE] ${id}: downloaded from ${label} copy`);
      return getViewOnceCache(id);
    } catch (e) {
      logger.warn(`[VIEWONCE] ${id}: ${label} download failed: ${e.message}`);
    }
  }
  return null;
}

function resolveViewOnceInfo(quoted, botName = null) {
  if (!quoted?.key?.id) return false;
  if (hasViewOnceCache(quoted.key.id)) return true;
  const original = getCachedMessage(quoted.key) || findCachedMessageById(quoted.key.id, botName);
  if (original && isViewOnceMessage(original)) return true;
  return isViewOnceMessage(quoted);
}

async function sendViewOnceTo(sock, jid, media) {
  const from = media.senderNum ? `+${media.senderNum}` : "unknown";
  const cap = media.content?.caption ? `\n\n${media.content.caption}` : "";
  const header = `🔓 *VIEW ONCE*\n👤 From: ${from}${cap}`;
  if (media.mediaType === "audio") {
    await sock.sendMessage(jid, { text: header });
    return sendWhatsAppMedia(sock, jid, media);
  }
  return sendWhatsAppMedia(sock, jid, { ...media, content: { ...(media.content || {}), caption: header } });
}

async function sendViewOnceFailNotice(sock) {
  const owner = getOwnerJid(sock);
  if (!owner) return;
  await sock.sendMessage(owner, {
    text:
      "⚠️ *View Once save කරන්න බැරි වුණා*\n\n" +
      "මේ View Once එක ආපු වෙලාවේ media එක bot එකට ලැබුණේ නෑ, නැත්නම් download වුණේ නෑ.\n\n" +
      "හේතු වෙන්න පුළුවන් දේවල්:\n" +
      "• Bot එක Web device එකක් විදියට link වෙලා තියෙන නිසා WhatsApp media එක යවන්නේ නෑ\n" +
      "• Message එක ආවේ bot එක offline වෙලා තියෙද්දි\n" +
      "• Message එක පැය 24කට වඩා පරණයි\n\n" +
      "Railway logs වල [VIEWONCE] lines බලන්න."
  }).catch(() => {});
}

async function sendWhatsAppMedia(sock, jid, media) {
  const { buffer, mediaType, content } = media;
  const caption = content?.caption || "";
  if (!Buffer.isBuffer(buffer) || !buffer.length) return;
  if (mediaType === "image") await sock.sendMessage(jid, { image: buffer, caption });
  else if (mediaType === "video") await sock.sendMessage(jid, { video: buffer, caption });
  else if (mediaType === "audio") {
    await sock.sendMessage(jid, {
      audio: buffer,
      mimetype: content?.mimetype || "audio/mp4",
      ptt: !!content?.ptt
    });
  } else if (mediaType === "sticker") await sock.sendMessage(jid, { sticker: buffer });
  else if (mediaType === "document") {
    await sock.sendMessage(jid, {
      document: buffer,
      mimetype: content?.mimetype || "application/octet-stream",
      fileName: content?.fileName || "DIMUWA_FILE"
    });
  }
}

function canProcessMessage(sock, username, msg) {
  const s = getSettings(username);
  if (s.botPower !== "ON") return false;
  const mode = String(s.botMode || "PUBLIC").toUpperCase();
  if (mode === "PUBLIC") return true;
  if (mode === "PRIVATE") return isOwner(sock, msg) || msg.key?.remoteJid === getOwnerJid(sock);
  if (mode === "INBOX") return !isGroupJid(msg.key?.remoteJid);
  return true;
}

async function handleAutoSaveViewOnce(username, sock, msg) {
  const s = getSettings(username);
  if (s.botPower !== "ON") return false;
  if (!isViewOnceMessage(msg)) return false;
  // Auto-save OFF වුණත් cache කරනවා, එතකොට "." / ".save" පස්සේ වැඩ කරනවා
  const ok = await cacheViewOnceMedia(sock, msg);
  if (!ok || s.autoSaveViewOnce !== "ON" || msg.key.fromMe) return ok;
  const entry = getViewOnceCache(msg.key.id);
  if (!entry || entry.autoSent) return true;
  try {
    const target = getOwnerJid(sock);
    if (!target) return true;
    await sendViewOnceTo(sock, target, entry);
    markViewOnceAutoSent(msg.key.id); // සාර්ථකව ගියාම විතරක් mark කරන්න
    logger.info(`[VIEWONCE AUTO-SAVE] -> ${target} (${msg.key.id})`);
  } catch (e) {
    logger.warn("ViewOnce auto-save send failed: " + e.message);
  }
  return true;
}

// ==========================================
// VIEW ONCE & SAVE COMMAND (ERRORS SENT TO OWNER ONLY)
// ==========================================
async function handleViewOnce(sock, username, msg) {
  const q = getQuotedMessage(msg, sock);
  if (!q || !resolveViewOnceInfo(q, username)) return false;
  if (!isOwner(sock, msg)) return true; // owner only
  const owner = getOwnerJid(sock);
  const target = getSettings(username).vvTarget === "SAME" ? msg.key.remoteJid : owner;
  const media = await downloadViewOnceMedia(sock, q, username);
  if (media && target) {
    try {
      await sendViewOnceTo(sock, target, media);
      return true;
    } catch (e) {
      logger.error("ViewOnce send failed: " + e.message);
    }
  }
  await sendViewOnceFailNotice(sock);
  return true;
}

async function handleSave(sock, username, msg) {
  const q = getQuotedMessage(msg, sock) || msg;
  const target = getSettings(username).saveTarget === "SAME" ? msg.key.remoteJid : getOwnerJid(sock);
  if (resolveViewOnceInfo(q, username)) {
    if (!isOwner(sock, msg)) return;
    const media = await downloadViewOnceMedia(sock, q, username);
    if (media && target) {
      try {
        await sendViewOnceTo(sock, target, media);
        return;
      } catch (e) {
        logger.error(`.save (viewonce) error: ${e.message}`);
      }
    }
    return await sendViewOnceFailNotice(sock);
  }
  try {
    const media = await downloadWhatsAppMedia(sock, q, username);
    if (!target) throw new Error("No target JID");
    await sendWhatsAppMedia(sock, target, media);
  } catch (e) {
    logger.error(`.save error: ${e.message}`);
    await sock.sendMessage(msg.key.remoteJid, { text: `❌ Save failed: ${e.message}` }, { quoted: msg }).catch(() => {});
    await sendOwnerAlert(sock, "Save Command Error", e.message);
  }
}

// ==========================================
// GEMINI AI (WITH AUTOMATIC FALLBACK)
// ==========================================
const GEMINI_API_KEY = String(process.env.GEMINI_API_KEY || "").trim();
let geminiClient = null;

function getGeminiClient() {
  if (!GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is not set in environment variables.");
  if (!geminiClient) geminiClient = new GoogleGenAI({ apiKey: GEMINI_API_KEY });
  return geminiClient;
}

async function aiChat(query, options = {}) {
  const { mode = "chat", forceModel = null } = options;
  const ai = getGeminiClient();

  const isPaidKey = String(process.env.GEMINI_PAID || "").trim().toLowerCase() === "true";

  const modelsToTry = forceModel
    ? [forceModel]
    : mode === "code"
    ? isPaidKey
      ? ["gemini-4-carbon", "gemini-4-hydrogen", "gemini-3.8-flash"]
      : ["gemini-4-hydrogen", "gemini-3.8-flash", "gemini-3.5-flash-lite"]
    : isPaidKey
    ? ["gemini-4-hydrogen", "gemini-4-neon", "gemini-3.8-flash"]
    : ["gemini-4-hydrogen", "gemini-3.8-flash", "gemini-3.5-flash-lite"];

  const config = {
    thinkingConfig: {
      thinkingLevel: mode === "code" ? "medium" : "low"
    },
    systemInstruction:
      mode === "code"
        ? "You are an expert coding assistant. Provide concise answers with working code examples. Always wrap code in triple backticks with the language name."
        : "You are DIMUWA MINI BOT, a friendly WhatsApp assistant. Answer helpfully in the language of the user (Sinhala, English, or Tamil). Keep answers concise unless asked for detail."
  };

  let lastErr = null;
  for (const model of modelsToTry) {
    try {
      const response = await ai.models.generateContent({ model, contents: query, config });
      const text = (response.text || "").trim();
      if (!text) throw new Error("Gemini returned empty response");
      return text.length > 3500 ? text.slice(0, 3400) + "\n\n... [truncated]" : text;
    } catch (e) {
      lastErr = e;
      logger.warn(`Gemini model ${model} failed: ${e.message}`);
    }
  }
  throw new Error("AI error: " + (lastErr?.message || "Unknown error"));
}

// ==========================================
// OTHER COMMAND HELPERS
// ==========================================
async function aiImage(prompt) {
  const seed = Math.floor(Math.random() * 1000000);
  const url = `https://gen.pollinations.ai/image/${encodeURIComponent(prompt)}?width=1024&height=1024&nologo=true&seed=${seed}`;
  try {
    const res = await axios.get(url, {
      responseType: "arraybuffer",
      timeout: 60000,
      headers: { "User-Agent": "Mozilla/5.0" }
    });
    return Buffer.from(res.data);
  } catch (e) {
    logger.error("Pollinations image failed: " + e.message);
    throw new Error("Image generation failed. Please try again.");
  }
}

async function translateText(text, targetLang = "si") {
  const rev = {
    sinhala: "si", english: "en", tamil: "ta", hindi: "hi", spanish: "es",
    french: "fr", german: "de", japanese: "ja", korean: "ko", chinese: "zh",
    arabic: "ar", russian: "ru", portuguese: "pt", italian: "it", dutch: "nl"
  };
  const tl = rev[targetLang.toLowerCase()] || targetLang.toLowerCase();
  try {
    const url = "https://translate.googleapis.com/translate_a/single";
    const r = await axios.get(url, {
      params: { client: "gtx", sl: "auto", tl, dt: "t", q: text },
      timeout: 20000
    });
    if (Array.isArray(r.data?.[0])) return r.data[0].map((x) => x[0]).filter(Boolean).join("");
    throw new Error("Bad translate response");
  } catch (e) {
    throw new Error("Translation failed: " + e.message);
  }
}

async function getWeather(city) {
  const r = await axios.get("https://wttr.in/" + encodeURIComponent(city) + "?format=j1", { timeout: 20000 });
  const d = r.data;
  const cur = d.current_condition?.[0];
  if (!cur) throw new Error("City not found");
  return {
    city: d.nearest_area?.[0]?.areaName?.[0]?.value || city,
    country: d.nearest_area?.[0]?.country?.[0]?.value || "",
    temp: cur.temp_C,
    feels: cur.FeelsLikeC,
    humidity: cur.humidity,
    desc: cur.weatherDesc?.[0]?.value || "",
    wind: cur.windspeedKmph
  };
}

async function defineWord(word) {
  const r = await axios.get(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`, { timeout: 20000 });
  const entry = r.data?.[0];
  if (!entry) throw new Error("Word not found");
  const meanings = (entry.meanings || [])
    .slice(0, 3)
    .map((m) => {
      const defs = (m.definitions || []).slice(0, 2).map((d) => "• " + d.definition).join("\n");
      return `_${m.partOfSpeech}_\n${defs}`;
    })
    .join("\n\n");
  return { word: entry.word, phonetic: entry.phonetic || "", meanings };
}

async function convertCurrency(amount, from, to) {
  const r = await axios.get(`https://api.exchangerate-api.com/v4/latest/${from.toUpperCase()}`, { timeout: 20000 });
  const rate = r.data?.rates?.[to.toUpperCase()];
  if (!rate) throw new Error("Currency not supported");
  return {
    amount,
    from: from.toUpperCase(),
    to: to.toUpperCase(),
    rate,
    result: (Number(amount) * rate).toFixed(2)
  };
}

async function generateQR(text) {
  return await QRCode.toBuffer(text, { margin: 2, width: 500 });
}

async function readQR(buffer) {
  const fd = new FormData();
  fd.append("file", buffer, { filename: "qr.png" });
  const r = await axios.post("https://api.qrserver.com/v1/read-qr-code/", fd, {
    headers: fd.getHeaders(),
    timeout: 30000
  });
  const data = r.data?.[0]?.symbol?.[0];
  if (!data?.data) throw new Error("QR not detected");
  return data.data;
}

async function makeSticker(sock, msg, mediaBuffer) {
  try {
    const { Sticker, StickerTypes } = require("wa-sticker-formatter");
    const sticker = new Sticker(mediaBuffer, {
      pack: "DIMUWA",
      author: "DIMUTH SATHSARA",
      type: StickerTypes.FULL,
      quality: 70
    });
    return await sticker.toBuffer();
  } catch (e) {
    throw new Error("Sticker failed: " + e.message);
  }
}

async function textToVoice(text) {
  const lang = /[\u0D80-\u0DFF]/.test(text) ? "si" : "en";
  const url = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(text.slice(0, 200))}&tl=${lang}&client=tw-ob`;
  const r = await axios.get(url, {
    responseType: "arraybuffer",
    timeout: 30000,
    headers: { "User-Agent": "Mozilla/5.0" }
  });

  const jobId = crypto.randomBytes(6).toString("hex");
  const inPath = path.join(MEDIA_DIR, `${jobId}_in.mp3`);
  const outPath = path.join(MEDIA_DIR, `${jobId}_out.ogg`);

  await fsp.writeFile(inPath, Buffer.from(r.data));
  try {
    await execFileAsync(
      "ffmpeg",
      ["-y", "-i", inPath, "-c:a", "libopus", "-b:a", "32k", "-vbr", "on", "-compression_level", "10", "-frame_duration", "60", "-application", "voip", outPath],
      { timeout: 60000 }
    );
    const outBuffer = await fsp.readFile(outPath);
    await fsp.unlink(inPath).catch(() => {});
    await fsp.unlink(outPath).catch(() => {});
    return { buffer: outBuffer, lang, mimetype: "audio/ogg; codecs=opus" };
  } catch (e) {
    await fsp.unlink(inPath).catch(() => {});
    throw new Error("Voice conversion failed: " + e.message);
  }
}

function safeCalc(expr) {
  const cleaned = expr.replace(/[^0-9+\-*/().%\s]/g, "");
  if (!cleaned.trim()) throw new Error("Invalid expression");
  const result = Function(`"use strict";return (${cleaned})`)();
  if (typeof result !== "number" || !isFinite(result)) throw new Error("Invalid result");
  return result;
}

function parseReminderTime(str) {
  const m = String(str || "").match(/^(\d+)\s*(s|m|h|d)?$/i);
  if (!m) return null;
  const n = Number(m[1]);
  const unit = (m[2] || "m").toLowerCase();
  const mult = { s: 1000, m: 60000, h: 3600000, d: 86400000 }[unit];
  return n * mult;
}

function getRankInfo(xp) {
  const ranks = [
    { name: "🥉 Bronze", min: 0 },
    { name: "🥈 Silver", min: 100 },
    { name: "🥇 Gold", min: 500 },
    { name: "💎 Platinum", min: 1500 },
    { name: "💠 Diamond", min: 5000 },
    { name: "👑 Legendary", min: 15000 }
  ];
  let cur = ranks[0], next = null;
  for (let i = 0; i < ranks.length; i++) {
    if (xp >= ranks[i].min) {
      cur = ranks[i];
      next = ranks[i + 1] || null;
    }
  }
  return {
    rank: cur.name,
    next: next ? `${next.name} (${next.min} XP)` : "MAX",
    progress: next ? `${xp - cur.min}/${next.min - cur.min}` : "MAX"
  };
}

async function applyBassEffect(buffer) {
  const jobId = crypto.randomBytes(6).toString("hex");
  const inPath = path.join(MEDIA_DIR, `${jobId}_in`);
  const outPath = path.join(MEDIA_DIR, `${jobId}_out.mp3`);
  await fsp.writeFile(inPath, buffer);
  try {
    await execFileAsync("ffmpeg", ["-y", "-i", inPath, "-af", "bass=g=15", "-b:a", "128k", outPath], { timeout: 120000 });
    const out = await fsp.readFile(outPath);
    await fsp.unlink(inPath).catch(() => {});
    await fsp.unlink(outPath).catch(() => {});
    return out;
  } catch {
    await fsp.unlink(inPath).catch(() => {});
    throw new Error("Bass effect needs ffmpeg installed");
  }
}

async function sendContact(sock, jid, name, phone, quoted) {
  const vcard = `BEGIN:VCARD\nVERSION:3.0\nFN:${name}\nTEL;type=CELL;type=VOICE;waid=${normalizePhone(phone)}:+${normalizePhone(phone)}\nEND:VCARD`;
  return await sock.sendMessage(jid, { contacts: { displayName: name, contacts: [{ vcard }] } }, { quoted });
}

// ==========================================
// V6: FULL DP / GROUP LOGO / AUDIO STICKER
// ==========================================
function getSenderNumber(msg) {
  return jidNumber(
    msg?.key?.participantAlt || msg?.key?.participantPn || msg?.key?.participant || msg?.key?.remoteJid
  );
}

async function cleanupTempFile(filePath) {
  try {
    await fsp.unlink(filePath);
  } catch (e) {
    logger.warn(`Temp file cleanup failed (${filePath}): ${e.message}`);
  }
}

async function makeFullSquareImage(mediaBuffer) {
  const jobId = crypto.randomBytes(6).toString("hex");
  const inPath = path.join(MEDIA_DIR, `${jobId}_fulldp_in`);
  const outPath = path.join(MEDIA_DIR, `${jobId}_fulldp_out.jpg`);
  await fsp.writeFile(inPath, mediaBuffer);
  try {
    await execFileAsync(
      "ffmpeg",
      [
        "-y", "-i", inPath,
        "-filter_complex",
        "[0:v]split=2[bg][fg];[bg]scale=1080:1080:force_original_aspect_ratio=increase,crop=1080:1080,gblur=sigma=40[bg2];[fg]scale=1080:1080:force_original_aspect_ratio=decrease[fg2];[bg2][fg2]overlay=(W-w)/2:(H-h)/2,format=yuvj420p",
        "-frames:v", "1", "-q:v", "3", outPath
      ],
      { timeout: 120000 }
    );
    return await fsp.readFile(outPath);
  } catch (e) {
    throw new Error("Full DP image processing failed (ffmpeg): " + e.message);
  } finally {
    await cleanupTempFile(inPath);
    await cleanupTempFile(outPath);
  }
}

async function isGroupAdminUser(sock, groupJid, userNumber) {
  const metadata = await sock.groupMetadata(groupJid);
  const participants = metadata?.participants || [];
  const found = participants.find((p) => {
    const ids = [p.id, p.lid, p.phoneNumber].filter(Boolean);
    return ids.some((id) => jidNumber(id) === userNumber);
  });
  return !!(found && (found.admin === "admin" || found.admin === "superadmin"));
}

async function handleFullDp(sock, username, msg) {
  const jid = msg.key.remoteJid;
  const s = getSettings(username);
  if (s.fullDp !== "ON") return;
  try {
    const q = getQuotedMessage(msg, sock) || msg;
    const media = await downloadWhatsAppMedia(sock, q);
    if (media.mediaType !== "image") throw new Error("Reply to an image with .fulldp");
    const fullBuf = await makeFullSquareImage(media.buffer);
    if (isOwner(sock, msg) && !isGroupJid(jid)) {
      const ownerJid = getOwnerJid(sock);
      await sock.updateProfilePicture(ownerJid, fullBuf);
      await sock.sendMessage(jid, { image: fullBuf, caption: "✅ Full DP set successfully! / Full DP එක සාර්ථකව දැම්මා!" }, { quoted: msg });
    } else if (isGroupJid(jid)) {
      await sock.sendMessage(jid, { image: fullBuf, caption: "🖼️ Full square image ready (no crop). Group photo එකක් විදිහට දාන්න නම් .grouplogo පාවිච්චි කරන්න. / Use .grouplogo to set this as the group photo." }, { quoted: msg });
    } else {
      await sock.sendMessage(jid, { image: fullBuf, caption: "🖼️ Full square image ready (no crop). මේ photo එක save කරලා ඔයාගේ profile picture එක විදිහට දාන්න. / Save this image and set it as your profile picture." }, { quoted: msg });
    }
  } catch (e) {
    await sock.sendMessage(jid, { text: `❌ ${e.message}` }, { quoted: msg });
  }
}

// .grouplogo applies ONLY to the group chat where the command is given
// (target = msg.key.remoteJid, that one group). It must NEVER loop over
// or update all groups where the bot is admin.
async function handleGroupLogo(sock, username, msg) {
  const jid = msg.key.remoteJid; // <-- the one and only target group
  const s = getSettings(username);
  if (s.groupLogo !== "ON") return;
  try {
    if (!isGroupJid(jid)) throw new Error(".grouplogo works in group chats only / .grouplogo වැඩ කරන්නේ group වල විතරයි");
    const botNumbers = [jidNumber(sock.user?.id), jidNumber(sock.user?.lid)].filter(Boolean);
    let botIsAdmin = false;
    for (const num of botNumbers) {
      if (await isGroupAdminUser(sock, jid, num)) { botIsAdmin = true; break; }
    }
    if (!botIsAdmin) throw new Error("Bot is not a group admin. Make the bot an admin first / Bot එක group admin කෙනෙක් කරන්න මුලින්");
    const senderNum = getSenderNumber(msg);
    const senderIsAdmin = isOwner(sock, msg) || (await isGroupAdminUser(sock, jid, senderNum));
    if (!senderIsAdmin) throw new Error("Only group admins can use .grouplogo / Group admin ලාට විතරයි .grouplogo පාවිච්චි කරන්න පුළුවන්");
    const q = getQuotedMessage(msg, sock) || msg;
    const media = await downloadWhatsAppMedia(sock, q);
    if (media.mediaType !== "image") throw new Error("Reply to an image with .grouplogo");
    const fullBuf = await makeFullSquareImage(media.buffer);
    // Update ONLY this group (jid = the chat the command was typed in).
    await sock.updateProfilePicture(jid, fullBuf);
    let groupSubject = jid;
    try {
      const metadata = await sock.groupMetadata(jid);
      if (metadata?.subject) groupSubject = metadata.subject;
    } catch (e) {
      logger.warn("[GROUPLOGO] Could not read group subject: " + e.message);
    }
    await sock.sendMessage(jid, { image: fullBuf, caption: `✅ Group logo updated for: ${groupSubject} (full, no crop)! / Group logo එක සාර්ථකව දැම්මා: ${groupSubject}` }, { quoted: msg });
  } catch (e) {
    await sock.sendMessage(jid, { text: `❌ ${e.message}` }, { quoted: msg });
  }
}

const AUDIO_STICKER_MAX_SECONDS = 25;
const AUDIO_STICKER_SESSION_SECONDS = 60;
const audioStickerSessions = new Map();

function patchAudioStickerProto() {
  try {
    const M = proto && proto.Message;
    if (!M || M.__audioStickerPatchedV6) return;
    if (M.StickerMessage) {
      const prevStickerEncode = M.StickerMessage.encode;
      M.StickerMessage.encode = function (message, writer) {
        const audio = message?.audioMessage;
        if (audio && Object.prototype.hasOwnProperty.call(message, "audioMessage")) {
          delete message.audioMessage;
        }
        const w = prevStickerEncode.call(this, message, writer);
        if (audio && M.AudioMessage) {
          message.audioMessage = audio;
          M.AudioMessage.encode(audio, w.uint32(210).fork()).ldelim();
        }
        return w;
      };
      if (typeof M.StickerMessage.fromObject === "function") {
        const prevStickerFromObj = M.StickerMessage.fromObject;
        M.StickerMessage.fromObject = function (object) {
          const msg = prevStickerFromObj.call(this, object);
          if (object?.audioMessage) {
            msg.audioMessage = M.AudioMessage?.fromObject
              ? M.AudioMessage.fromObject(object.audioMessage)
              : object.audioMessage;
          }
          return msg;
        };
      }
    }
    const prevMsgEncode = M.encode;
    M.encode = function (message, writer) {
      const asm = message?.audioStickerMessage;
      if (asm) {
        if (Object.prototype.hasOwnProperty.call(message, "stickerMessage")) delete message.stickerMessage;
        if (Object.prototype.hasOwnProperty.call(message, "audioStickerMessage")) delete message.audioStickerMessage;
      }
      const w = prevMsgEncode.call(this, message, writer);
      if (asm && M.FutureProofMessage) {
        message.audioStickerMessage = asm;
        M.FutureProofMessage.encode(asm, w.uint32(1074).fork()).ldelim();
      }
      return w;
    };
    if (typeof M.fromObject === "function") {
      const prevMsgFromObj = M.fromObject;
      M.fromObject = function (object) {
        const msg = prevMsgFromObj.call(this, object);
        if (object?.audioStickerMessage) {
          const inner = object.audioStickerMessage.message || object.audioStickerMessage;
          if (inner?.stickerMessage && object.audioStickerMessage.message?.stickerMessage?.audioMessage) {
            inner.stickerMessage.audioMessage = object.audioStickerMessage.message.stickerMessage.audioMessage;
          }
          msg.audioStickerMessage = { message: inner };
          delete msg.stickerMessage;
          if (inner) Object.setPrototypeOf(msg, inner);
        }
        return msg;
      };
    }
    M.__audioStickerPatchedV6 = true;
    logger.info("[AUDIOSTICKER] Proto patch applied");
  } catch (e) {
    logger.warn("[AUDIOSTICKER] Proto patch failed (audio sticker may not work): " + e.message);
  }
}
patchAudioStickerProto();

function getAudioStickerSessionKey(msg) {
  return `${msg.key.remoteJid}:${getSenderNumber(msg)}`;
}

function clearAudioStickerSession(key) {
  const existing = audioStickerSessions.get(key);
  if (existing?.timer) clearTimeout(existing.timer);
  audioStickerSessions.delete(key);
}

function generateStickerWaveform(seedBuf, length = 64) {
  const wf = Buffer.alloc(length);
  for (let i = 0; i < length; i++) {
    const b = seedBuf && seedBuf.length ? seedBuf[(i * 19 + 7) % seedBuf.length] : i * 11;
    wf[i] = 18 + (b % 76);
  }
  return wf;
}

async function convertAudioToOggOpus(buffer, ext = "mp3") {
  const jobId = crypto.randomBytes(6).toString("hex");
  const inPath = path.join(MEDIA_DIR, `${jobId}_as_in.${ext}`);
  const outPath = path.join(MEDIA_DIR, `${jobId}_as_out.ogg`);
  await fsp.writeFile(inPath, buffer);
  try {
    await execFileAsync(
      "ffmpeg",
      ["-y", "-i", inPath, "-vn", "-map", "0:a:0", "-t", String(AUDIO_STICKER_MAX_SECONDS), "-af", "aresample=48000:async=1:first_pts=0", "-c:a", "libopus", "-b:a", "48k", "-vbr", "on", "-compression_level", "10", "-ac", "1", "-ar", "48000", "-application", "audio", "-avoid_negative_ts", "make_zero", "-f", "ogg", outPath],
      { timeout: 120000 }
    );
    const oggBuffer = await fsp.readFile(outPath);
    if (!oggBuffer || oggBuffer.length < 200) throw new Error("Audio is empty or too short / Audio එක හිස් හෝ කෙටියි");
    return oggBuffer;
  } catch (e) {
    throw new Error("Audio conversion failed (ffmpeg): " + e.message);
  } finally {
    await cleanupTempFile(inPath);
    await cleanupTempFile(outPath);
  }
}

async function buildStickerAudioMessage(sock, audioBuffer, ext, fallbackSeconds = 0) {
  const oggBuffer = await convertAudioToOggOpus(audioBuffer, ext);
  const prepared = await prepareWAMessageMedia(
    { audio: oggBuffer, mimetype: "audio/ogg; codecs=opus", ptt: true },
    { upload: sock.waUploadToServer }
  );
  const audioMessage = prepared.audioMessage;
  if (!audioMessage) throw new Error("Failed to prepare audio message");
  const chosenSec = fallbackSeconds > 0 ? fallbackSeconds : 5;
  audioMessage.seconds = Math.max(1, Math.min(AUDIO_STICKER_MAX_SECONDS, Math.round(chosenSec)));
  audioMessage.ptt = true;
  audioMessage.mimetype = "audio/ogg; codecs=opus";
  if (!audioMessage.waveform || !audioMessage.waveform.length) {
    audioMessage.waveform = generateStickerWaveform(oggBuffer);
  }
  return audioMessage;
}

async function videoToAnimatedWebp(buffer) {
  const jobId = crypto.randomBytes(6).toString("hex");
  const inPath = path.join(MEDIA_DIR, `${jobId}_as_vid.mp4`);
  const outPath = path.join(MEDIA_DIR, `${jobId}_as_out.webp`);
  await fsp.writeFile(inPath, buffer);
  try {
    const profiles = [[10, 50], [8, 36], [6, 24], [5, 16]];
    let webp = null;
    for (const [fps, qv] of profiles) {
      await execFileAsync(
        "ffmpeg",
        ["-y", "-i", inPath, "-t", String(AUDIO_STICKER_MAX_SECONDS), "-vf", `fps=${fps},scale=512:512:force_original_aspect_ratio=decrease,format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=#00000000,setsar=1`, "-c:v", "libwebp", "-lossless", "0", "-compression_level", "6", "-q:v", String(qv), "-loop", "0", "-preset", "picture", "-an", "-vsync", "0", outPath],
        { timeout: 180000 }
      );
      webp = await fsp.readFile(outPath);
      if (webp.length <= 880 * 1024) break;
    }
    return webp;
  } catch (e) {
    throw new Error("Video sticker conversion failed (ffmpeg): " + e.message);
  } finally {
    await cleanupTempFile(inPath);
    await cleanupTempFile(outPath);
  }
}

async function sendCombinedAudioSticker(sock, jid, stickerBuffer, isAnimated, audioMsg) {
  patchAudioStickerProto();
  const prepared = await prepareWAMessageMedia(
    { sticker: stickerBuffer, isAnimated },
    { upload: sock.waUploadToServer }
  );
  prepared.stickerMessage.isAnimated = Boolean(isAnimated);
  prepared.stickerMessage.audioMessage = audioMsg;
  const payload = {
    __proto__: prepared,
    audioStickerMessage: { message: prepared },
    messageContextInfo: { messageSecret: crypto.randomBytes(32) }
  };
  await sock.relayMessage(jid, payload, {});
}

async function startAudioStickerSession(sock, msg, stickerBuffer, isAnimated) {
  const key = getAudioStickerSessionKey(msg);
  clearAudioStickerSession(key);
  const timer = setTimeout(async () => {
    if (audioStickerSessions.has(key)) {
      audioStickerSessions.delete(key);
      try {
        await sock.sendMessage(msg.key.remoteJid, { text: `⏰ Audio sticker session expired (${AUDIO_STICKER_SESSION_SECONDS}s). Send the photo again with .audiosticker. / Session එක ඉවරයි, photo එක ආයේ .audiosticker එක්ක එවන්න.` }, { quoted: msg });
      } catch (e) {
        logger.warn("[AUDIOSTICKER] Expiry message failed: " + e.message);
      }
    }
  }, AUDIO_STICKER_SESSION_SECONDS * 1000);
  if (timer.unref) timer.unref();
  audioStickerSessions.set(key, {
    stickerBuffer,
    isAnimated,
    expiresAt: Date.now() + AUDIO_STICKER_SESSION_SECONDS * 1000,
    processing: false,
    timer
  });
  await sock.sendMessage(
    msg.key.remoteJid,
    { text: `🔊 *Audio Sticker* ready!\nදැන් තත්පර ${AUDIO_STICKER_SESSION_SECONDS}ක් ඇතුළත voice note / audio එකක් එවන්න (උපරිම තත්පර ${AUDIO_STICKER_MAX_SECONDS}).\nSend a voice note / audio now (max ${AUDIO_STICKER_MAX_SECONDS}s).\nCancel: .audiosticker cancel` },
    { quoted: msg }
  );
}

async function consumeAudioStickerSession(sock, msg, session, audioMessageObj) {
  const key = getAudioStickerSessionKey(msg);
  session.processing = true;
  try {
    const media = await downloadWhatsAppMedia(sock, audioMessageObj);
    if (!["audio", "video"].includes(media.mediaType)) throw new Error("Send a voice note / audio / Voice note එකක් එවන්න");
    const mime = String(media.content?.mimetype || "").toLowerCase();
    const ext = media.mediaType === "video" ? "mp4" : /ogg|opus/i.test(mime) ? "ogg" : /mp4|m4a|aac/i.test(mime) ? "m4a" : "mp3";
    const seconds = Number(media.content?.seconds || 0);
    if (seconds > AUDIO_STICKER_MAX_SECONDS) throw new Error(`Audio must be max ${AUDIO_STICKER_MAX_SECONDS} seconds / Audio එක උපරිම තත්පර ${AUDIO_STICKER_MAX_SECONDS}ක් වෙන්න ඕන`);
    const audioMsg = await buildStickerAudioMessage(sock, media.buffer, ext, seconds);
    await sendCombinedAudioSticker(sock, msg.key.remoteJid, session.stickerBuffer, session.isAnimated, audioMsg);
    clearAudioStickerSession(key);
  } catch (e) {
    session.processing = false;
    logger.warn("[AUDIOSTICKER] Session consume failed: " + e.message);
    await sock.sendMessage(msg.key.remoteJid, { text: `❌ ${e.message}` }, { quoted: msg });
  }
}

async function tryConsumeAudioStickerSession(sock, username, msg) {
  try {
    const s = getSettings(username);
    if (s.audioSticker !== "ON") return false;
    const key = getAudioStickerSessionKey(msg);
    const session = audioStickerSessions.get(key);
    if (!session || session.processing) return false;
    if (Date.now() > session.expiresAt) {
      clearAudioStickerSession(key);
      return false;
    }
    const text = getMessageText(msg).trim();
    if (/^\.?(audiosticker|asticker)\b/i.test(text)) return false;
    const ownInfo = getMediaInfo(msg.message);
    if (ownInfo?.mediaType === "audio") {
      await consumeAudioStickerSession(sock, msg, session, msg);
      return true;
    }
    if (!text) {
      const quoted = getQuotedMessage(msg, sock);
      const quotedInfo = quoted ? getMediaInfo(quoted.message) : null;
      if (quotedInfo?.mediaType === "audio") {
        await consumeAudioStickerSession(sock, msg, session, quoted);
        return true;
      }
    }
    return false;
  } catch (e) {
    logger.warn("[AUDIOSTICKER] Session check failed: " + e.message);
    return false;
  }
}

async function handleAudioStickerCommand(sock, username, msg, argText) {
  const jid = msg.key.remoteJid;
  const key = getAudioStickerSessionKey(msg);
  if (/^(cancel|batal|stop)$/i.test(String(argText || "").trim())) {
    if (!audioStickerSessions.has(key)) {
      await sock.sendMessage(jid, { text: "⚠️ No active audio sticker session / Active session එකක් නැහැ" }, { quoted: msg });
      return true;
    }
    clearAudioStickerSession(key);
    await sock.sendMessage(jid, { text: "✅ Audio sticker session cancelled / Session එක cancel කළා" }, { quoted: msg });
    return true;
  }
  try {
    const quoted = getQuotedMessage(msg, sock);
    const ownInfo = getMediaInfo(msg.message);
    const quotedInfo = quoted ? getMediaInfo(quoted.message) : null;
    const ownVisual = ownInfo && ["image", "sticker", "video"].includes(ownInfo.mediaType);
    const quotedVisual = quotedInfo && ["image", "sticker", "video"].includes(quotedInfo.mediaType);
    const ownAudio = ownInfo?.mediaType === "audio";
    const quotedAudio = quotedInfo?.mediaType === "audio";
    if (!ownVisual && !quotedVisual) {
      if (ownAudio || quotedAudio) throw new Error("Send/reply a photo or video first with .audiosticker / මුලින් photo/video එකක් .audiosticker එක්ක එවන්න");
      const active = audioStickerSessions.get(key);
      if (active) {
        const remSec = Math.max(1, Math.ceil((active.expiresAt - Date.now()) / 1000));
        await sock.sendMessage(jid, { text: `⏳ Session active (${remSec}s left). Send a voice note / audio now. Cancel: .audiosticker cancel` }, { quoted: msg });
        return true;
      }
      await sock.sendMessage(jid, { text: `🔊 *Audio Sticker*\n1. Photo එකක් .audiosticker එක්ක එවන්න / reply කරන්න\n2. ඊට පස්සේ voice note එකක් එවන්න (තත්පර ${AUDIO_STICKER_MAX_SECONDS}ට අඩු)\nVideo එකක් එව්වොත් ඒකේ සද්දෙත් එක්කම sticker එක හැදෙනවා.` }, { quoted: msg });
      return true;
    }
    const visualMsg = ownVisual ? msg : quoted;
    const visualMedia = await downloadWhatsAppMedia(sock, visualMsg);
    let stickerBuffer;
    let isAnimated = false;
    if (visualMedia.mediaType === "video") {
      const vSeconds = Number(visualMedia.content?.seconds || 0);
      if (vSeconds > AUDIO_STICKER_MAX_SECONDS) throw new Error(`Video must be max ${AUDIO_STICKER_MAX_SECONDS} seconds / Video එක උපරිම තත්පර ${AUDIO_STICKER_MAX_SECONDS}ක් වෙන්න ඕන`);
      stickerBuffer = await videoToAnimatedWebp(visualMedia.buffer);
      isAnimated = true;
      try {
        const audioMsg = await buildStickerAudioMessage(sock, visualMedia.buffer, "mp4", vSeconds);
        await sendCombinedAudioSticker(sock, jid, stickerBuffer, true, audioMsg);
        clearAudioStickerSession(key);
        return true;
      } catch (e) {
        logger.warn("[AUDIOSTICKER] Video audio extract failed, starting session: " + e.message);
        await startAudioStickerSession(sock, msg, stickerBuffer, true);
        return true;
      }
    }
    if (!["image", "sticker"].includes(visualMedia.mediaType)) throw new Error("Reply to an image, sticker or video");
    stickerBuffer = await makeSticker(sock, msg, visualMedia.buffer);
    if (quotedAudio && quoted && visualMsg !== quoted) {
      const audioMedia = await downloadWhatsAppMedia(sock, quoted);
      const mime = String(audioMedia.content?.mimetype || "").toLowerCase();
      const ext = /ogg|opus/i.test(mime) ? "ogg" : /mp4|m4a|aac/i.test(mime) ? "m4a" : "mp3";
      const audioMsg = await buildStickerAudioMessage(sock, audioMedia.buffer, ext, Number(audioMedia.content?.seconds || 0));
      await sendCombinedAudioSticker(sock, jid, stickerBuffer, isAnimated, audioMsg);
      clearAudioStickerSession(key);
      return true;
    }
    await startAudioStickerSession(sock, msg, stickerBuffer, isAnimated);
    return true;
  } catch (e) {
    await sock.sendMessage(jid, { text: `❌ ${e.message}` }, { quoted: msg });
    return true;
  }
}

// ==========================================
// SETTINGS & MENUS (FULL RESTORED)
// ==========================================
function settingsMenu(u) {
  const s = getSettings(u);
  const reactDisplay =
    s.statusReact === "RANDOM"
      ? "RND 🎲"
      : s.statusReact === "GREEN"
      ? "GRN 💚"
      : "OFF";

  return `╔════════════════════════════════════════╗
║        ⚙️ 𝗕𝗢𝗧 𝗦𝗘𝗧𝗧𝗜𝗡𝗚𝗦 𝗣𝗔𝗡𝗘𝗟 ⚙️         ║
╠════════════════════════════════════════╣
║ ⚠️ 𝗢𝘄𝗻𝗲𝗿 𝗢𝗻𝗹𝘆 | 𝗥𝗲𝗽𝗹𝘆 𝘄𝗶𝘁𝗵 𝗮 𝗰𝗼𝗱𝗲     ║
╠════════════════════════════════════════╣
║ 🌐 𝗣𝗥𝗘𝗦𝗘𝗡𝗖𝗘 & 𝗦𝗖𝗢𝗣𝗘                   ║
║ » Always Online [ OFF ] ➪ Disabled in V6
║ » Auto Read [ ${s.autoRead} ]    ➪ 2.1 ON / 2.2 OFF
║ » Bot Mode [ ${s.botMode} ]  ➪ 3.1 PUB / 3.2 PRI / 3.3 INB
╠════════════════════════════════════════╣
║ ⚡ 𝗦𝗧𝗔𝗧𝗨𝗦 & 𝗔𝗨𝗧𝗢𝗠𝗔𝗧𝗜𝗢𝗡𝗦               ║
║ » Status Read [ ${s.statusRead} ]   ➪ 4.1 ON / 4.2 OFF
║ » Status React [ ${reactDisplay} ]
║   ➪ 5.1 GRN / 5.2 RND / 5.3 OFF
║ » Composing [ ${s.composing} ]     ➪ 7.1 ON / 7.2 OFF
║ » Auto React [ ${s.autoReact} ]   ➪ 39.1 ON / 39.2 OFF
║ » Anti-Spam [ ${s.antiSpam} ]    ➪ 40.1 ON / 40.2 OFF
║ » Auto Typing [ ${s.autoTyping} ] ➪ 41.1 ON / 41.2 OFF
║ » Auto Voice [ ${s.autoVoice} ]  ➪ 42.1 ON / 42.2 OFF
╠════════════════════════════════════════╣
║ 🛡️ 𝗦𝗘𝗖𝗨𝗥𝗜𝗧𝗬                          ║
║ » Anti-Delete [ ${s.antiDelete} ]   ➪ 9.1 ON / 9.2 OFF
║ » Anti-Del Target [ ${s.antiDelTarget === "SAME" ? "CHAT" : "PM"} ]➪ 10.1 CHAT / 10.2 INBOX
║ » . Target [ ${s.vvTarget === "SAME" ? "CHAT" : "PM"} ]    ➪ 11.1 CHAT / 11.2 INBOX
║ » .save Target [ ${s.saveTarget === "SAME" ? "CHAT" : "PM"} ]  ➪ 12.1 CHAT / 12.2 INBOX
║ » Bot Power [ ${s.botPower} ]     ➪ 13.1 ON / 13.2 OFF
║ » Auto-Save VV [ ${s.autoSaveViewOnce} ]  ➪ 14.1 ON / 14.2 OFF
╠════════════════════════════════════════╣
║ ✨ 𝗡𝗘𝗪 𝗖𝗢𝗠𝗠𝗔𝗡𝗗𝗦 ( 𝗢𝗡 / 𝗢𝗙𝗙 )          ║
║ » AI Assistant [ ${s.aiAssistant} ]   ➪ 20.1 ON / 20.2 OFF
║ » Coding Helper [ ${s.codingHelper} ]  ➪ 21.1 ON / 21.2 OFF
║ » Song Search [ ${s.songSearch} ]    ➪ 22.1 ON / 22.2 OFF
║ » Translator [ ${s.translator} ]     ➪ 23.1 ON / 23.2 OFF
║ » Contact Card [ ${s.contactCard} ]   ➪ 24.1 ON / 24.2 OFF
║ » QR Generator [ ${s.qrGenerator} ]   ➪ 25.1 ON / 25.2 OFF
║ » Calculator [ ${s.calculator} ]     ➪ 26.1 ON / 26.2 OFF
║ » AI Image [ ${s.aiImage} ]       ➪ 27.1 ON / 27.2 OFF
║ » Sticker Maker [ ${s.stickerMaker} ]  ➪ 28.1 ON / 28.2 OFF
║ » Text to Voice [ ${s.textToVoice} ]  ➪ 29.1 ON / 29.2 OFF
║ » Reminder [ ${s.reminder} ]       ➪ 30.1 ON / 30.2 OFF
║ » Rank [ ${s.rank} ]           ➪ 31.1 ON / 31.2 OFF
║ » Weather [ ${s.weather} ]        ➪ 32.1 ON / 32.2 OFF
║ » QR Reader [ ${s.qrReader} ]      ➪ 33.1 ON / 33.2 OFF
║ » Currency Conv. [ ${s.currencyConv} ] ➪ 34.1 ON / 34.2 OFF
║ » Media Info [ ${s.mediaInfo} ]     ➪ 35.1 ON / 35.2 OFF
║ » Dictionary [ ${s.dictionary} ]     ➪ 36.1 ON / 36.2 OFF
║ » Bass Effect [ ${s.bassEffect} ]    ➪ 37.1 ON / 37.2 OFF
║ » Uptime [ ${s.uptime} ]         ➪ 38.1 ON / 38.2 OFF
║ » Full DP [ ${s.fullDp} ]         ➪ 43.1 ON / 43.2 OFF
║ » Group Logo [ ${s.groupLogo} ]   ➪ 44.1 ON / 44.2 OFF
║ » Audio Sticker [ ${s.audioSticker} ] ➪ 45.1 ON / 45.2 OFF
╚════════════════════════════════════════╝
© 𝗗𝗜𝗠𝗨𝗧𝗛 𝗦𝗔𝗧𝗛𝗦𝗔𝗥𝗔`;
}

async function processSettingsCode(sock, u, msg, code) {
  if (!isOwner(sock, msg)) return true;
  const s = getSettings(u);
  let changed = true;
  const set = (k, v) => {
    s[k] = v;
  };

  switch (code) {
    case "1.1": case "1.2": set("alwaysOnline", "OFF"); break;
    case "2.1": set("autoRead", "ON"); break; case "2.2": set("autoRead", "OFF"); break;
    case "3.1": set("botMode", "PUBLIC"); break; case "3.2": set("botMode", "PRIVATE"); break; case "3.3": set("botMode", "INBOX"); break;
    case "4.1": set("statusRead", "ON"); break; case "4.2": set("statusRead", "OFF"); break;
    case "5.1": set("statusReact", "GREEN"); break; case "5.2": set("statusReact", "RANDOM"); break; case "5.3": set("statusReact", "OFF"); break;
    case "7.1": set("composing", "ON"); break; case "7.2": set("composing", "OFF"); break;
    case "9.1": set("antiDelete", "ON"); break; case "9.2": set("antiDelete", "OFF"); break;
    case "10.1": set("antiDelTarget", "SAME"); break; case "10.2": set("antiDelTarget", "PRIVATE"); break;
    case "11.1": set("vvTarget", "SAME"); break; case "11.2": set("vvTarget", "PRIVATE"); break;
    case "12.1": set("saveTarget", "SAME"); break; case "12.2": set("saveTarget", "PRIVATE"); break;
    case "13.1": set("botPower", "ON"); break; case "13.2": set("botPower", "OFF"); break;
    case "14.1": set("autoSaveViewOnce", "ON"); break; case "14.2": set("autoSaveViewOnce", "OFF"); break;
    case "15.1": set("dpTarget", "SAME"); break; case "15.2": set("dpTarget", "PRIVATE"); break;
    case "20.1": set("aiAssistant", "ON"); break; case "20.2": set("aiAssistant", "OFF"); break;
    case "21.1": set("codingHelper", "ON"); break; case "21.2": set("codingHelper", "OFF"); break;
    case "22.1": set("songSearch", "ON"); break; case "22.2": set("songSearch", "OFF"); break;
    case "23.1": set("translator", "ON"); break; case "23.2": set("translator", "OFF"); break;
    case "24.1": set("contactCard", "ON"); break; case "24.2": set("contactCard", "OFF"); break;
    case "25.1": set("qrGenerator", "ON"); break; case "25.2": set("qrGenerator", "OFF"); break;
    case "26.1": set("calculator", "ON"); break; case "26.2": set("calculator", "OFF"); break;
    case "27.1": set("aiImage", "ON"); break; case "27.2": set("aiImage", "OFF"); break;
    case "28.1": set("stickerMaker", "ON"); break; case "28.2": set("stickerMaker", "OFF"); break;
    case "29.1": set("textToVoice", "ON"); break; case "29.2": set("textToVoice", "OFF"); break;
    case "30.1": set("reminder", "ON"); break; case "30.2": set("reminder", "OFF"); break;
    case "31.1": set("rank", "ON"); break; case "31.2": set("rank", "OFF"); break;
    case "32.1": set("weather", "ON"); break; case "32.2": set("weather", "OFF"); break;
    case "33.1": set("qrReader", "ON"); break; case "33.2": set("qrReader", "OFF"); break;
    case "34.1": set("currencyConv", "ON"); break; case "34.2": set("currencyConv", "OFF"); break;
    case "35.1": set("mediaInfo", "ON"); break; case "35.2": set("mediaInfo", "OFF"); break;
    case "36.1": set("dictionary", "ON"); break; case "36.2": set("dictionary", "OFF"); break;
    case "37.1": set("bassEffect", "ON"); break; case "37.2": set("bassEffect", "OFF"); break;
    case "38.1": set("uptime", "ON"); break; case "38.2": set("uptime", "OFF"); break;
    case "39.1": set("autoReact", "ON"); break; case "39.2": set("autoReact", "OFF"); break;
    case "40.1": set("antiSpam", "ON"); break; case "40.2": set("antiSpam", "OFF"); break;
    case "41.1": set("autoTyping", "ON"); break; case "41.2": set("autoTyping", "OFF"); break;
    case "42.1": set("autoVoice", "ON"); break; case "42.2": set("autoVoice", "OFF"); break;
    case "43.1": set("fullDp", "ON"); break; case "43.2": set("fullDp", "OFF"); break;
    case "44.1": set("groupLogo", "ON"); break; case "44.2": set("groupLogo", "OFF"); break;
    case "45.1": set("audioSticker", "ON"); break; case "45.2": set("audioSticker", "OFF"); break;
    default: changed = false;
  }
  if (changed) {
    saveSettings(u, s);
    await sock.sendMessage(msg.key.remoteJid, { text: `✅ SETTING UPDATED: *${code}*` });
    return true;
  }
  return false;
}

function menuText(u) {
  const s = getSettings(u);
  return `👋 𝗗𝗜𝗠𝗨𝗪𝗔 𝗠𝗜𝗡𝗜 𝗕𝗢𝗧 𝗩𝟲 🤖 👑

╭─── « 👨‍💻 𝗖𝗥𝗘𝗔𝗧𝗢𝗥 𝗜𝗡𝗙𝗢 » ───⬣
│ 👨‍💻 𝗖𝗿𝗲𝗮𝘁𝗼𝗿 : Dimuth Sathsara
│ ⚙️ 𝗣𝗿𝗲𝗳𝗶𝘅  : [ . ]
╰───────────────────────────⬣

╭─── « 🤖 𝗕𝗢𝗧 𝗦𝗧𝗔𝗧𝗨𝗦 » ─────⬣
│ 🟢 𝗦𝘁𝗮𝘁𝘂𝘀 : Online
│ ⚙️ 𝗠𝗼𝗱𝗲   : ${s.botMode}
│ 🔓 𝗔𝘂𝘁𝗼 𝗩𝗩 : ${s.autoSaveViewOnce}
╰───────────────────────────⬣

╭─── « 📁 𝗠𝗔𝗜𝗡 𝗠𝗘𝗡𝗨 » ──────⬣
│ 1️⃣ 📥 DOWNLOAD MEDIA
│ 2️⃣ ⚙️ SETTINGS MENU
│ 3️⃣ 👑 OWNER COMMANDS
│ 4️⃣ 🛠️ UTILITY COMMANDS
│ 5️⃣ 🎮 FUN COMMANDS
│ 6️⃣ 👥 GROUP COMMANDS
│ 7️⃣ 👤 NORMAL USER CMDS
│ 8️⃣ ✨ NEW COMMANDS
│ 9️⃣ 📚 ALL COMMANDS HELP
╰───────────────────────────⬣
💡 𝘛𝘺𝘱𝘦 𝘰𝘳 𝘳𝘦𝘱𝘭𝘺 𝘢 𝘯𝘶𝘮𝘣𝘦𝘳 (1-9)!`;
}

async function sendMenu(sock, u, jid, msg) {
  try {
    await sock.sendMessage(jid, { image: { url: LOGO_URL }, caption: menuText(u) }, { quoted: msg });
  } catch {
    await sock.sendMessage(jid, { text: menuText(u) }, { quoted: msg });
  }
  try {
    await sock.sendMessage(jid, { audio: { url: MENU_AUDIO_URL }, mimetype: "audio/mpeg", ptt: false });
  } catch {}
}

async function sendAlive(sock, username, jid, msg) {
  const s = getSettings(username);
  const st = getStats(username);
  const upSec = st.connectedAt ? Math.floor((Date.now() - st.connectedAt) / 1000) : 0;
  const d = Math.floor(upSec / 86400);
  const h = Math.floor((upSec % 86400) / 3600);
  const m = Math.floor((upSec % 3600) / 60);
  const sec = upSec % 60;
  const ramMB = (process.memoryUsage().rss / 1024 / 1024).toFixed(1);
  const phone = jidNumber(getOwnerJid(sock));

  const caption = `👋 𝗗𝗜𝗠𝗨𝗪𝗔 𝗠𝗜𝗡𝗜 𝗕𝗢𝗧 𝗩𝟲 🤖 👑

╭─── « 🟢 𝗕𝗢𝗧 𝗔𝗟𝗜𝗩𝗘 » ───⬣
│ 🟢 𝗦𝘁𝗮𝘁𝘂𝘀   : Online ✅
│ ⚙️ 𝗠𝗼𝗱𝗲     : ${s.botMode}
│ 🔓 𝗔𝘂𝘁𝗼 𝗩𝗩  : ${s.autoSaveViewOnce}
│ 🛡️ 𝗔𝗻𝘁𝗶-𝗗𝗲𝗹 : ${s.antiDelete}
╰───────────────────────────⬣

╭─── « 📊 𝗦𝗬𝗦𝗧𝗘𝗠 » ───⬣
│ ⏱️ 𝗨𝗽𝘁𝗶𝗺𝗲  : ${d}d ${h}h ${m}m ${sec}s
│ 💾 𝗥𝗔𝗠     : ${ramMB} MB
│ 📨 𝗠𝘀𝗴𝘀    : ${st.messages}
│ ⚙️ 𝗖𝗺𝗱𝘀    : ${st.commands}
│ 📥 𝗗𝗼𝘄𝗻𝗹𝗱𝘀 : ${st.downloads}
╰───────────────────────────⬣

╭─── « 👨‍💻 𝗖𝗥𝗘𝗔𝗧𝗢𝗥 » ───⬣
│ 👨‍💻 𝗡𝗮𝗺𝗲   : Dimuth Sathsara
│ ⚙️ 𝗣𝗿𝗲𝗳𝗶𝘅 : [ . ]
│ 📱 𝗢𝘄𝗻𝗲𝗿  : wa.me/${phone}
╰───────────────────────────⬣

💡 Type .menu to see all options
© 𝗗𝗜𝗠𝗨𝗧𝗛 𝗦𝗔𝗧𝗛𝗦𝗔𝗥𝗔`;

  try {
    await sock.sendMessage(jid, { image: { url: LOGO_URL }, caption }, { quoted: msg });
  } catch {
    await sock.sendMessage(jid, { text: caption }, { quoted: msg });
  }

  try {
    const audioRes = await axios.get(MENU_AUDIO_URL, { responseType: "arraybuffer", timeout: 20000 });
    await sock.sendMessage(jid, {
      audio: Buffer.from(audioRes.data),
      mimetype: "audio/mpeg",
      ptt: false
    });
  } catch (e) {
    logger.warn("Alive audio failed: " + e.message);
  }
}

async function handleMenuNumber(sock, username, jid, num, msg) {
  if (num === "1") {
    await sock.sendMessage(jid, {
      text: `╭─── « 📥 𝗗𝗢𝗪𝗡𝗟𝗢𝗔𝗗 𝗠𝗘𝗡𝗨 » ───⬣
│ ❖ 🎵 𝗧𝗶𝗸𝗧𝗼𝗸
│ ❖ 📘 𝗙𝗮𝗰𝗲𝗯𝗼𝗼𝗸
│ ❖ 🎬 𝗬𝗼𝘂𝗧𝘂𝗯𝗲
╰───────────────────────────⬣
💡 𝘚𝘪𝘮𝘱𝘭𝘺 𝘴𝘦𝘯𝘥 𝘢𝘯𝘺 𝘛𝘪𝘬𝘛𝘰𝘬, 𝘍𝘢𝘤𝘦𝗯𝗼𝗼𝗸,
𝘰𝘳 𝘠𝘰𝘶𝗧𝘶𝘣𝘦 𝘜𝘙𝘓 𝘵𝘰 𝘥𝘰𝘸𝘯𝘭𝘰𝘢𝘥 𝘝𝘪𝘥𝘦𝘰,
𝘈𝘶𝘥𝘪𝘰, 𝘰𝘳 𝘐𝘮𝘢𝘨𝘦𝘴! 🚀`
    }, { quoted: msg });
    return true;
  }
  if (num === "2") {
    await sock.sendMessage(jid, { text: settingsMenu(username) }, { quoted: msg });
    return true;
  }
  if (num === "3") {
    if (!isOwner(sock, msg)) {
      await sock.sendMessage(jid, { text: "❌ Owner only." }, { quoted: msg });
      return true;
    }
    await sock.sendMessage(jid, {
      text: `👑 *𝗢𝗪𝗡𝗘𝗥 𝗖𝗢𝗠𝗠𝗔𝗡𝗗𝗦* 👑
━━━━━━━━━━━━━━━━━━━━
» 👤 .dp ➪ Get a profile picture
» 🖼️ .fulldp ➪ Set full profile picture (reply to image)
» ⚙️ .settings ➪ Change bot settings`
    }, { quoted: msg });
    return true;
  }
  if (num === "4") {
    await sock.sendMessage(jid, {
      text: `┌──「 🛠️ UTILITY COMMANDS 」──┐
│ 🔓 . (reply to View Once) ➪ Save or resend VV
│ 💾 .save ➪ Save replied media
│ ℹ️ .media ➪ Show media details
└───────────────────────────┘`
    }, { quoted: msg });
    return true;
  }
  if (num === "5") {
    await sock.sendMessage(jid, {
      text: `╭─── « 🎮 𝗙𝗨𝗡 𝗖𝗢𝗠𝗠𝗔𝗡𝗗𝗦 » ───⬣
│ 🎲 .dice ➪ Roll dice
│ 🎯 .random <max> ➪ Random number
│ 💕 .love <name1> <name2> ➪ Love percentage
╰──────────────────────────⬣`
    }, { quoted: msg });
    return true;
  }
  if (num === "6") {
    await sock.sendMessage(jid, {
      text: `╭─── « 👥 𝗚𝗥𝗢𝗨𝗣 𝗖𝗢𝗠𝗠𝗔𝗡𝗗𝗦 » ───⬣
│ ✦ 🛡️ .antispam <on/off> ➪ Warn spam
│ ✦ 🏆 .rank ➪ Show group XP & rank
│ ✦ 🖼️ .grouplogo ➪ Set full group logo (reply to image, bot must be admin)
╰──────────────────────────────⬣`
    }, { quoted: msg });
    return true;
  }
  if (num === "7") {
    await sock.sendMessage(jid, {
      text: `👤 *NORMAL USER COMMANDS*
.ping, .alive, .menu, ., .save, .media
.dice, .random, .love
.ai, .code, .song, .translate, .contact
.qr, .calc, .imagine, .voice, .remind
.rank, .weather, .readqr, .convert
.define, .bass, .uptime`
    }, { quoted: msg });
    return true;
  }
  if (num === "8") {
    await sock.sendMessage(jid, {
      text: `✨ *𝗡𝗘𝗪 𝗖𝗢𝗠𝗠𝗔𝗡𝗗𝗦* ✨
━━━━━━━━━━━━━━━━━
» 🤖 .ai <query> ➪ AI assistant
» 💻 .code <query> ➪ Coding help
» 🎵 .song <name> ➪ Search songs
» 🌍 .translate <lang> <txt> ➪ Translate
» 📇 .contact <name,num> ➪ Contact card
» ⚡ .autoreact <on/off> ➪ Auto react
» 🔳 .qr <text> ➪ Create QR code
» 🧮 .calc <math> ➪ Calculator
» 🎨 .imagine <prompt> ➪ AI image gen.
» 🧩 .stickerpack ➪ Create sticker
» 🗣️ .voice <text> ➪ Text to voice
» ⏰ .remind <time> <txt> ➪ Set reminder
» 🏆 .rank ➪ Show rank & XP
» 🌤️ .weather <city> ➪ Show weather
» 📷 .readqr ➪ Read QR from image
» 💱 .convert <amt> <fr> <to> ➪ Currency
» ℹ️ .media ➪ Show media details
» 🛡️ .antispam <on/off> ➪ Anti-spam
» 📖 .define <word> ➪ Dictionary
» 🔊 .bass ➪ Bass effect media
» ⏱️ .uptime ➪ Runtime & memory
» 🔊 .audiosticker ➪ Sticker with voice (photo/video + audio)
» 🖼️ .fulldp ➪ Full profile picture (reply to image)
» 👥 .grouplogo ➪ Full group logo (reply to image, group admin)`
    }, { quoted: msg });
    return true;
  }
  if (num === "9") {
    await sock.sendMessage(jid, {
      text: `╔════════════════════════════════════════╗
║          📚 𝗔𝗟𝗟 𝗖𝗢𝗠𝗠𝗔𝗡𝗗𝗦 𝗟𝗜𝗦𝗧 📚       ║
╠════════════════════════════════════════╣
║ 📌 𝗚𝗘𝗡𝗘𝗥𝗔𝗟 𝗖𝗢𝗠𝗠𝗔𝗡𝗗𝗦                    ║
║ » .ping, .menu, .help, .settings         ║
║ » .alive, ., .save, .dp                  ║
║ » .dice, .random, .love                  ║
║ » TikTok / Facebook / YouTube URLs       ║
╠════════════════════════════════════════╣
║ ✨ 𝗡𝗘𝗪 𝗖𝗢𝗠𝗠𝗔𝗡𝗗𝗦                        ║
║ » .ai, .code, .song, .translate          ║
║ » .contact, .autoreact, .qr, .calc       ║
║ » .imagine, .stickerpack, .voice         ║
║ » .remind, .rank, .weather, .readqr      ║
║ » .convert, .media, .antispam, .define   ║
║ » .bass, .uptime                         ║
║ » .audiosticker, .fulldp, .grouplogo     ║
╚════════════════════════════════════════╝
💡 Use .settings to toggle each command ON/OFF.
© 𝗗𝗜𝗠𝗨𝗧𝗛 𝗦𝗔𝗧𝗛𝗦𝗔𝗥𝗔`
    }, { quoted: msg });
    return true;
  }
  return false;
}

// ==========================================
// DOWNLOADER
// ==========================================
function isSupportedUrl(url) {
  return /tiktok|youtube|youtu\.be|facebook|fb\./i.test(url);
}

async function fetchMediaBuffer(mediaUrl, extraHeaders = {}) {
  if (!mediaUrl || typeof mediaUrl !== "string" || !mediaUrl.startsWith("http")) {
    throw new Error("Invalid media URL");
  }
  const res = await axios.get(mediaUrl, {
    responseType: "arraybuffer",
    timeout: 120000,
    maxRedirects: 8,
    maxContentLength: 150 * 1024 * 1024,
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      Accept: "*/*",
      ...extraHeaders
    }
  });
  const buf = Buffer.from(res.data || []);
  if (buf.length < 1024) throw new Error("Downloaded buffer too small");
  const head = buf.slice(0, 64).toString("utf8").trim().toLowerCase();
  if (head.startsWith("<!doctype html") || head.startsWith("<html")) {
    throw new Error("URL returned HTML instead of media");
  }
  return buf;
}

function findMediaUrlInObject(obj, type) {
  if (!obj) return null;
  if (typeof obj === "string") {
    if (/^https?:\/\//i.test(obj) && !/\.(jpg|jpeg|png|webp|gif)(\?|$)/i.test(obj)) return obj;
    return null;
  }
  if (Array.isArray(obj)) {
    for (const item of obj) {
      const u = findMediaUrlInObject(item, type);
      if (u) return u;
    }
    return null;
  }
  if (typeof obj === "object") {
    const priorityKeys =
      type === "audio"
        ? ["mp3", "audio", "music", "download_url", "downloadUrl", "dl", "link", "url", "hd", "sd"]
        : ["hd", "HD", "mp4", "video", "Normal_video", "sd", "SD", "download_url", "downloadUrl", "dl", "link", "url"];
    for (const k of priorityKeys) {
      if (obj[k]) {
        const u = findMediaUrlInObject(obj[k], type);
        if (u) return u;
      }
    }
    for (const k of Object.keys(obj)) {
      if (["thumbnail", "thumb", "cover", "image", "avatar", "author"].includes(k.toLowerCase())) continue;
      const u = findMediaUrlInObject(obj[k], type);
      if (u) return u;
    }
  }
  return null;
}

async function downloadFacebook(url, type) {
  if (trs && typeof trs.rebelaldwn === "function") {
    try {
      const data = await trs.rebelaldwn(url);
      let mediaUrl = type === "audio" ? data.audio : data.video?.hd || data.video?.sd || data.video;
      if (mediaUrl && mediaUrl.startsWith("http")) {
        return { buffer: await fetchMediaBuffer(mediaUrl), ext: type === "audio" ? ".mp3" : ".mp4" };
      }
    } catch (e) {
      logger.warn("trs-media-downloader FB error: " + e.message);
    }
  }

  if (btch?.fbdown) {
    try {
      const res = await btch.fbdown(url);
      const mediaUrl = findMediaUrlInObject(res, type);
      if (mediaUrl) return { buffer: await fetchMediaBuffer(mediaUrl), ext: ".mp4" };
    } catch (e) {
      logger.warn("btch fbdown error: " + e.message);
    }
  }

  const scrapedUrl = await scrapeFacebookDirect(url);
  if (scrapedUrl) {
    try {
      return { buffer: await fetchMediaBuffer(scrapedUrl), ext: ".mp4" };
    } catch (e) {
      logger.warn("FB scraped URL download error: " + e.message);
    }
  }
  return null;
}

async function scrapeFacebookDirect(fbUrl) {
  try {
    let resolvedUrl = fbUrl;
    try {
      const r0 = await axios.get(fbUrl, {
        maxRedirects: 10,
        timeout: 15000,
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
        }
      });
      resolvedUrl = r0.request?.res?.responseUrl || fbUrl;
    } catch {}

    const urlsToTry = [
      resolvedUrl,
      fbUrl,
      resolvedUrl.replace("www.facebook.com", "m.facebook.com"),
      resolvedUrl.replace("www.facebook.com", "mbasic.facebook.com")
    ];

    for (const targetUrl of urlsToTry) {
      try {
        const res = await axios.get(targetUrl, {
          timeout: 20000,
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
            Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
            "Sec-Fetch-Mode": "navigate"
          }
        });
        const html = String(res.data || "");
        const patterns = [
          /"browser_native_hd_url":"([^"]+)"/,
          /"browser_native_sd_url":"([^"]+)"/,
          /"playable_url_quality_hd":"([^"]+)"/,
          /"playable_url":"([^"]+)"/,
          /"hd_src_no_ratelimit":"([^"]+)"/,
          /"hd_src":"([^"]+)"/,
          /"sd_src_no_ratelimit":"([^"]+)"/,
          /"sd_src":"([^"]+)"/,
          /property="og:video:url"\s+content="([^"]+)"/,
          /property="og:video"\s+content="([^"]+)"/,
          /content="([^"]+)"\s+property="og:video"/
        ];
        for (const reg of patterns) {
          const m = html.match(reg);
          if (m && m[1]) {
            const cleanUrl = m[1]
              .replace(/\\u0025/g, "%")
              .replace(/\\u0026/g, "&")
              .replace(/\\\//g, "/")
              .replace(/&amp;/g, "&");
            if (cleanUrl.startsWith("http")) return cleanUrl;
          }
        }
      } catch {}
    }
  } catch (e) {
    logger.warn("Direct FB scrape failed: " + e.message);
  }
  return null;
}

async function downloadYouTubeSavetube(url, type) {
  const format = type === "audio" ? "mp3" : "720";
  const cdnList = [54, 51, 52, 53, 55, 56, 57, 58, 59, 60, 61];
  for (const cdn of cdnList.slice(0, 3)) {
    try {
      const infoRes = await axios.post(
        `https://cdn${cdn}.savetube.su/info`,
        { url },
        {
          headers: {
            "Content-Type": "application/json",
            Origin: "https://yt.savetube.me",
            Referer: "https://yt.savetube.me/",
            "User-Agent": "Mozilla/5.0"
          },
          timeout: 20000
        }
      );
      const key = infoRes.data?.data?.key;
      if (!key) continue;

      const dlRes = await axios.post(
        `https://cdn${cdn}.savetube.su/download`,
        { downloadType: type === "audio" ? "audio" : "video", quality: format, key },
        {
          headers: {
            "Content-Type": "application/json",
            Origin: "https://yt.savetube.me",
            Referer: "https://yt.savetube.me/",
            "User-Agent": "Mozilla/5.0"
          },
          timeout: 30000
        }
      );
      const dlUrl = dlRes.data?.data?.downloadUrl;
      if (dlUrl && dlUrl.startsWith("http")) return await fetchMediaBuffer(dlUrl);
    } catch {}
  }
  return null;
}

async function downloadYouTubeOceanSaver(url, type) {
  try {
    const format = type === "audio" ? "mp3" : "720";
    const initRes = await axios.get(
      `https://p.oceansaver.in/ajax/download.php?format=${format}&url=${encodeURIComponent(url)}&api=dfcb6d76f2f6a9894gjkege8a4ab232222`,
      { headers: { "User-Agent": "Mozilla/5.0" }, timeout: 20000 }
    );
    const id = initRes.data?.id;
    if (!id) return null;

    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      const prog = await axios.get(
        `https://p.oceansaver.in/ajax/progress.php?id=${encodeURIComponent(id)}`,
        { headers: { "User-Agent": "Mozilla/5.0" }, timeout: 15000 }
      );
      if (prog.data?.success === 1 && prog.data?.download_url) {
        return await fetchMediaBuffer(prog.data.download_url);
      }
      if (prog.data?.error) break;
    }
  } catch (e) {
    logger.warn("OceanSaver YT fallback error: " + e.message);
  }
  return null;
}

async function downloadViaDirectAPIs(url, type) {
  if (/tiktok\.com/i.test(url)) {
    try {
      const r = await axios.post(
        "https://www.tikwm.com/api/",
        new URLSearchParams({ url, hd: "1" }).toString(),
        {
          headers: {
            "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
            "User-Agent": "Mozilla/5.0"
          },
          timeout: 25000
        }
      );
      const d = r.data?.data;
      if (d) {
        if (type === "audio" && (d.music || d.music_info?.play)) {
          return { buffer: await fetchMediaBuffer(d.music || d.music_info.play), ext: ".mp3" };
        }
        if (type === "image" && Array.isArray(d.images) && d.images.length) {
          return { buffer: await fetchMediaBuffer(d.images[0]), ext: ".jpg" };
        }
        const videoUrl = d.hdplay || d.play || d.wmplay;
        if (videoUrl) return { buffer: await fetchMediaBuffer(videoUrl), ext: ".mp4" };
      }
    } catch (e) {
      logger.warn("TikWM API error: " + e.message);
    }

    if (btch?.ttdl) {
      try {
        const res = await btch.ttdl(url);
        const mediaUrl = findMediaUrlInObject(res, type);
        if (mediaUrl) {
          return { buffer: await fetchMediaBuffer(mediaUrl), ext: type === "audio" ? ".mp3" : ".mp4" };
        }
      } catch (e) {
        logger.warn("btch ttdl error: " + e.message);
      }
    }
  }

  if (/facebook\.com|fb\.watch|fb\.com/i.test(url)) {
    return await downloadFacebook(url, type);
  }

  if (/youtube\.com|youtu\.be/i.test(url)) {
    const stBuf = await downloadYouTubeSavetube(url, type);
    if (stBuf) return { buffer: stBuf, ext: type === "audio" ? ".mp3" : ".mp4" };

    const osBuf = await downloadYouTubeOceanSaver(url, type);
    if (osBuf) return { buffer: osBuf, ext: type === "audio" ? ".mp3" : ".mp4" };

    if (btch?.youtube) {
      try {
        const res = await btch.youtube(url);
        const mediaUrl = findMediaUrlInObject(res, type);
        if (mediaUrl) {
          return { buffer: await fetchMediaBuffer(mediaUrl), ext: type === "audio" ? ".mp3" : ".mp4" };
        }
      } catch (e) {
        logger.warn("btch youtube error: " + e.message);
      }
    }

    const ytApis =
      type === "audio"
        ? [
            `https://api.ryzendesu.vip/api/downloader/ytmp3?url=${encodeURIComponent(url)}`,
            `https://api.siputzx.my.id/api/d/ytmp3?url=${encodeURIComponent(url)}`,
            `https://api.vreden.my.id/api/ytmp3?url=${encodeURIComponent(url)}`,
            `https://api.agatz.xyz/api/ytmp3?url=${encodeURIComponent(url)}`
          ]
        : [
            `https://api.ryzendesu.vip/api/downloader/ytmp4?url=${encodeURIComponent(url)}`,
            `https://api.siputzx.my.id/api/d/ytmp4?url=${encodeURIComponent(url)}`,
            `https://api.vreden.my.id/api/ytmp4?url=${encodeURIComponent(url)}`,
            `https://api.agatz.xyz/api/ytmp4?url=${encodeURIComponent(url)}`
          ];

    for (const apiUrl of ytApis) {
      try {
        const r = await axios.get(apiUrl, { timeout: 30000 });
        const dlUrl = findMediaUrlInObject(r.data?.data || r.data?.result || r.data, type);
        if (dlUrl) {
          return { buffer: await fetchMediaBuffer(dlUrl), ext: type === "audio" ? ".mp3" : ".mp4" };
        }
      } catch (e) {
        logger.warn(`YouTube API fallback error (${apiUrl}): ` + e.message);
      }
    }
  }

  return null;
}

async function ensureYtDlp() {
  try {
    await execFileAsync("ffmpeg", ["-version"], { timeout: 10000 });
  } catch {
    logger.warn("⚠️ ffmpeg not found — audio extract & video+audio merge will fail!");
  }

  const binary = path.join(TOOLS_DIR, "yt-dlp");
  if (fs.existsSync(binary)) {
    const age = (Date.now() - fs.statSync(binary).mtimeMs) / (1000 * 60 * 60);
    if (age < 24) {
      try {
        await execFileAsync(binary, ["--version"], { timeout: 10000 });
        return binary;
      } catch {
        try { fs.unlinkSync(binary); } catch {}
      }
    }
  }
  const arch = process.arch === "arm64" ? "_aarch64" : "";
  const url = `https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux${arch}`;
  await new Promise((resolve, reject) => {
    const dl = (u, depth = 0) => {
      if (depth > 5) return reject(new Error("Too many redirects"));
      https
        .get(u, { headers: { "User-Agent": "DIMUWA" } }, (res) => {
          const c = res.statusCode || 0;
          if ([301, 302, 303, 307, 308].includes(c) && res.headers.location) {
            res.resume();
            return dl(res.headers.location, depth + 1);
          }
          if (c !== 200) {
            res.resume();
            return reject(new Error(`HTTP ${c}`));
          }
          const f = fs.createWriteStream(binary);
          res.pipe(f);
          f.on("finish", () => f.close(() => resolve()));
          f.on("error", reject);
        })
        .on("error", reject);
    };
    dl(url);
  });
  await fsp.chmod(binary, 0o755);
  return binary;
}

async function downloadSocialMedia(username, url, type) {
  let ytDlp = await ensureYtDlp();
  const jobId = crypto.randomBytes(8).toString("hex");
  const outputTemplate = path.join(MEDIA_DIR, `${jobId}.%(ext)s`);

  const formatArgs = type === "audio" ? ["-f", "bestaudio/best"] : ["-f", "best[ext=mp4]/best"];
  // FIX: YouTube now blocks yt-dlp's default web player client
  // ("Sign in to confirm you're not a bot"). Android/iOS clients
  // are far less likely to be blocked.
  // FIX (2026-12-06): try player clients ONE BY ONE in order
  // (android -> ios -> tv -> web) instead of a single combined
  // attempt. On a bot-detection failure, refresh yt-dlp once
  // (delete the cached binary so ensureYtDlp re-downloads the
  // latest) and continue with the next client. Owner-disabled
  // playback will fail on every client, so stop early with a
  // distinct message instead of retrying.
  const playerClients = ["android", "ios", "tv", "web"];
  let result = null;
  let lastErrorMessage = "";
  let refreshedYtDlp = false;

  for (const client of playerClients) {
    const args = [
      "--ignore-config",
      "--no-warnings",
      "--no-playlist",
      "--restrict-filenames",
      "--socket-timeout", "30",
      "--retries", "3",
      "--fragment-retries", "3",
      "--extractor-retries", "3",
      "--max-filesize", "100M",
      "--user-agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      "--extractor-args", `youtube:player_client=${client}`,
      ...formatArgs,
      "-o", outputTemplate,
      "--print", "after_move:filepath",
      url
    ];

    try {
      result = await execFileAsync(ytDlp, args, {
        timeout: 300000,
        maxBuffer: 10 * 1024 * 1024
      });
      break;
    } catch (error) {
      const details = String(error.stderr || error.message || "Unknown downloader error");
      logger.error(`yt-dlp failed (client=${client}): ` + details);
      const errorLine = details.split(/\r?\n/).find((line) => line.includes("ERROR:"));
      const message = errorLine ? errorLine.replace(/^.*ERROR:\s*/, "").trim() : details.trim().slice(-500);
      lastErrorMessage = message;

      if (/playback on other websites has been disabled|embedding.*disabled|disabled.*external playback/i.test(message)) {
        throw new Error(
          "This video's owner has disabled playback outside YouTube, so the bot cannot download it. Try another publicly playable video."
        );
      }

      if (/sign in to confirm|not a bot|cookies/i.test(message)) {
        if (!refreshedYtDlp) {
          refreshedYtDlp = true;
          try {
            await fsp.unlink(ytDlp).catch(() => {});
            ytDlp = await ensureYtDlp();
            logger.info("[DOWNLOAD] yt-dlp refreshed after bot-detection failure");
          } catch (refreshErr) {
            logger.warn("[DOWNLOAD] yt-dlp refresh failed: " + refreshErr.message);
          }
        }
        continue;
      }

      // Any other error: try the next player client before giving up.
      continue;
    }
  }

  if (!result) {
    if (/sign in to confirm|not a bot|cookies/i.test(lastErrorMessage)) {
      throw new Error(
        "YouTube blocked this download (bot check) on every player client, even after refreshing yt-dlp. Try again later or try another publicly playable video."
      );
    }
    throw new Error(lastErrorMessage || "Download failed on every player client");
  }

  const printedPaths = String(result.stdout || "")
    .split(/\r?\n/)
    .map((value) => value.trim())
    .filter(Boolean);

  for (const candidate of printedPaths.reverse()) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  }

  const matches = (await fsp.readdir(MEDIA_DIR))
    .filter((name) => name.startsWith(jobId))
    .map((name) => path.join(MEDIA_DIR, name));

  for (const candidate of matches) {
    try {
      if ((await fsp.stat(candidate)).isFile()) return candidate;
    } catch {}
  }

  throw new Error("Downloaded file was not found on the server");
}

async function executeDownload(sock, username, msg, url, type) {
  const jid = msg.key.remoteJid;
  try {
    await sock.sendMessage(jid, { text: `⏳ Downloading ${type.toUpperCase()}...\nPlease wait.` }, { quoted: msg });
    const dlType = type === "audio" ? "audio" : type === "image" ? "image" : "video";

    let buffer = null;
    let ext = dlType === "audio" ? ".mp3" : dlType === "image" ? ".jpg" : ".mp4";
    let tempFile = null;

    const apiResult = await downloadViaDirectAPIs(url, dlType);
    if (apiResult && apiResult.buffer) {
      buffer = apiResult.buffer;
      ext = apiResult.ext || ext;
    } else {
      tempFile = await downloadSocialMedia(username, url, dlType === "audio" ? "audio" : "video");
      ext = path.extname(tempFile).toLowerCase();
      buffer = await fsp.readFile(tempFile);
    }

    const isAudioExt =
      [".mp3", ".m4a", ".aac", ".opus", ".ogg"].includes(ext) ||
      (ext === ".webm" && dlType === "audio");
    if (type === "audio" || isAudioExt) {
      const audioMimeTypes = {
        ".mp3": "audio/mpeg",
        ".m4a": "audio/mp4",
        ".mp4": "audio/mp4",
        ".aac": "audio/aac",
        ".webm": "audio/webm; codecs=opus",
        ".opus": "audio/ogg; codecs=opus",
        ".ogg": "audio/ogg"
      };
      const mimetype = audioMimeTypes[ext] || "audio/mpeg";
      await sock.sendMessage(jid, { audio: buffer, mimetype, ptt: false }, { quoted: msg });
    } else if (type === "image" || [".jpg", ".jpeg", ".png", ".webp"].includes(ext)) {
      try {
        await sock.sendMessage(jid, { image: buffer, caption: "✅ DIMUWA IMAGE" }, { quoted: msg });
      } catch {
        await sock.sendMessage(jid, { video: buffer, caption: "✅ DIMUWA MEDIA" }, { quoted: msg });
      }
    } else {
      const videoMimeType = ext === ".webm" ? "video/webm" : ext === ".mkv" ? "video/x-matroska" : "video/mp4";
      await sock.sendMessage(jid, { video: buffer, mimetype: videoMimeType, caption: "✅ DIMUWA VIDEO" }, { quoted: msg });
    }

    if (tempFile) await fsp.unlink(tempFile).catch(() => {});
    incrementStat(username, "downloads");
  } catch (e) {
    logger.error("Download failed: " + e.message);
    await sock.sendMessage(jid, { text: `❌ Download failed: ${e.message}` }, { quoted: msg });
  }
}

// ==========================================
// ANTI-DELETE
// ==========================================
async function handleDeletedMessages(username, sock, deletedKeys) {
  const s = getSettings(username);
  if (s.antiDelete !== "ON" || !Array.isArray(deletedKeys)) return;

  // එකම delete එක upsert + update දෙකෙන්ම එන නිසා එක පාරයි report කරන්නේ.
  // Status deletes report කරන්නේ නෑ.
  const u = cleanUsername(username);
  const now = Date.now();
  deletedKeys = deletedKeys.filter((k) => {
    if (!k || !k.id || k.remoteJid === "status@broadcast") return false;
    const dk = `${u}_${k.id}`;
    if (handledDeletes.has(dk)) return false;
    if (!getCachedMessage(k) && !findCachedMessageById(k.id, u) && !hasViewOnceCache(k.id)) return false;
    handledDeletes.set(dk, now);
    return true;
  });
  if (handledDeletes.size > 5000) {
    let n = 0;
    for (const k of handledDeletes.keys()) {
      handledDeletes.delete(k);
      if (++n >= 1000) break;
    }
  }

  for (const key of deletedKeys) {
    try {
      const target = s.antiDelTarget === "SAME" ? key.remoteJid : getOwnerJid(sock);
      if (!target) continue;

      const voEntry = getViewOnceCache(key.id);
      if (voEntry) {
        await sendViewOnceTo(sock, target, voEntry);
        continue;
      }
      const cached = getCachedMessage(key) || findCachedMessageById(key.id, u);
      if (!cached) continue;

      const t = getMessageText(cached);
      const media = getMediaInfo(cached.message);
      const sender = jidNumber(key.participantAlt || key.participant || key.remoteJid);

      if (media) {
        try {
          const dm = await downloadWhatsAppMedia(sock, cached, u);
          await sendWhatsAppMedia(sock, target, {
            ...dm,
            content: {
              ...dm.content,
              caption: `🗑️ *DELETED MEDIA*\n👤 From: ${sender}\n\n${dm.content?.caption || ""}`
            }
          });
        } catch {
          await sock.sendMessage(target, { text: `🗑️ *DELETED MEDIA*\n👤 From: ${sender}` });
        }
      } else if (t) {
        await sock.sendMessage(target, { text: `🗑️ *DELETED MSG*\n👤 From: ${sender}\n\n${t}` });
      } else {
        try {
          await sock.sendMessage(target, { forward: cached });
        } catch {}
      }
    } catch (e) {
      logger.error("AntiDelete error: " + e.message);
    }
  }
}

// ==========================================
// NEW & FUN COMMANDS HANDLERS
// ==========================================
async function handleNewCommands(sock, username, msg, cmd, args, text) {
  const s = getSettings(username);
  const jid = msg.key.remoteJid;
  const argText = text.slice(cmd.length).trim();

  if (cmd === ".dice") {
    const roll = Math.floor(Math.random() * 6) + 1;
    await sock.sendMessage(jid, { text: `🎲 *Dice Rolled:* ${roll}` }, { quoted: msg });
    return true;
  }

  if (cmd === ".random") {
    const max = Math.max(2, Math.min(1000000, Number(args[1]) || 100));
    const num = Math.floor(Math.random() * max) + 1;
    await sock.sendMessage(jid, { text: `🎯 *Random Number (1-${max}):* ${num}` }, { quoted: msg });
    return true;
  }

  if (cmd === ".love") {
    if (!argText) {
      await sock.sendMessage(jid, { text: "❌ Usage: .love <name1> <name2>" }, { quoted: msg });
      return true;
    }
    const pct = Math.floor(Math.random() * 101);
    const bar = "❤️".repeat(Math.round(pct / 20)) + "🤍".repeat(5 - Math.round(pct / 20));
    await sock.sendMessage(jid, { text: `💕 *LOVE METER*\n\n${argText}\n${bar} *${pct}%*` }, { quoted: msg });
    return true;
  }

  if (cmd === ".ai") {
    if (s.aiAssistant !== "ON") return false;
    if (!argText) {
      await sock.sendMessage(jid, { text: "❌ Usage: .ai <question>" }, { quoted: msg });
      return true;
    }
    await sock.sendMessage(jid, { text: "🤖 Thinking..." }, { quoted: msg });
    try {
      const r = await aiChat(argText, { mode: "chat" });
      await sock.sendMessage(jid, { text: `🤖 *AI Answer:*\n\n${r}` }, { quoted: msg });
    } catch (e) {
      await sock.sendMessage(jid, { text: `❌ ${e.message}` }, { quoted: msg });
    }
    return true;
  }

  if (cmd === ".code") {
    if (s.codingHelper !== "ON") return false;
    if (!argText) {
      await sock.sendMessage(jid, { text: "❌ Usage: .code <question>" }, { quoted: msg });
      return true;
    }
    await sock.sendMessage(jid, { text: "💻 Thinking..." }, { quoted: msg });
    try {
      const r = await aiChat(argText, { mode: "code" });
      await sock.sendMessage(jid, { text: `💻 *Code Help:*\n\n${r}` }, { quoted: msg });
    } catch (e) {
      await sock.sendMessage(jid, { text: `❌ ${e.message}` }, { quoted: msg });
    }
    return true;
  }

  if (cmd === ".song") {
    if (s.songSearch !== "ON") return false;
    if (!argText) {
      await sock.sendMessage(jid, { text: "❌ Usage: .song <name>" }, { quoted: msg });
      return true;
    }
    await sock.sendMessage(jid, { text: "🔍 Searching..." }, { quoted: msg });
    try {
      const search = await yts(argText);
      const video = search.videos[0];
      if (!video) throw new Error("No results found.");

      const caption = `🎵 *DIMUWA SONG SEARCH* 🎵\n\n📌 *Title:* ${video.title}\n👤 *Channel:* ${video.author.name}\n⏱ *Duration:* ${video.timestamp}\n👀 *Views:* ${video.views}\n\n🔗 URL: ${video.url}\n\n*Reply with a number:*\n\n1️⃣ Audio (MP3)\n2️⃣ Video (MP4)\n\n🤖 DIMUWA MINI BOT V6`;

      await sock.sendMessage(jid, { image: { url: video.thumbnail }, caption }, { quoted: msg });
    } catch (e) {
      await sock.sendMessage(jid, { text: `❌ Search failed: ${e.message}` }, { quoted: msg });
    }
    return true;
  }

  if (cmd === ".translate") {
    if (s.translator !== "ON") return false;
    const lang = args[1];
    if (!lang) {
      await sock.sendMessage(jid, {
        text: "❌ Usage:\n.translate <lang> <text>\nහෝ\nMessage එකකට reply කරලා .translate <lang> දාන්න"
      }, { quoted: msg });
      return true;
    }

    let body = text.replace(/^\.translate\s+\S+\s*/i, "").trim();
    const quoted = getQuotedMessage(msg, sock);
    if (!body && quoted) body = getMessageText(quoted).trim();

    if (!body) {
      await sock.sendMessage(jid, { text: "❌ පරිවර්තනය කරන්න text එකක් නෑ." }, { quoted: msg });
      return true;
    }

    await sock.sendMessage(jid, { text: "🌍 Translating..." }, { quoted: msg });
    try {
      const r = await translateText(body, lang);
      await sock.sendMessage(jid, { text: `🌍 *Translation (${lang})*\n\n${r}` }, { quoted: msg });
    } catch (e) {
      await sock.sendMessage(jid, { text: `❌ ${e.message}` }, { quoted: msg });
    }
    return true;
  }

  if (cmd === ".contact") {
    if (s.contactCard !== "ON") return false;
    const parts = argText.split(",");
    if (parts.length < 2) {
      await sock.sendMessage(jid, { text: "❌ Usage: .contact <name>,<number>" }, { quoted: msg });
      return true;
    }
    try {
      await sendContact(sock, jid, parts[0].trim(), parts[1].trim(), msg);
    } catch (e) {
      await sock.sendMessage(jid, { text: `❌ ${e.message}` }, { quoted: msg });
    }
    return true;
  }

  if (cmd === ".autoreact") {
    if (!isOwner(sock, msg)) {
      await sock.sendMessage(jid, { text: "❌ Owner only." }, { quoted: msg });
      return true;
    }
    const arg = args[1]?.toLowerCase();
    if (!["on", "off"].includes(arg)) {
      await sock.sendMessage(jid, { text: "❌ Usage: .autoreact <on/off>" }, { quoted: msg });
      return true;
    }
    s.autoReact = arg === "on" ? "ON" : "OFF";
    saveSettings(username, s);
    await sock.sendMessage(jid, { text: `✅ Auto-React: *${s.autoReact}*` }, { quoted: msg });
    return true;
  }

  if (cmd === ".qr") {
    if (s.qrGenerator !== "ON") return false;
    if (!argText) {
      await sock.sendMessage(jid, { text: "❌ Usage: .qr <text>" }, { quoted: msg });
      return true;
    }
    try {
      const buf = await generateQR(argText);
      await sock.sendMessage(jid, { image: buf, caption: "🔳 QR Generated" }, { quoted: msg });
    } catch (e) {
      await sock.sendMessage(jid, { text: `❌ ${e.message}` }, { quoted: msg });
    }
    return true;
  }

  if (cmd === ".calc") {
    if (s.calculator !== "ON") return false;
    if (!argText) {
      await sock.sendMessage(jid, { text: "❌ Usage: .calc <math>" }, { quoted: msg });
      return true;
    }
    try {
      const r = safeCalc(argText);
      await sock.sendMessage(jid, { text: `🧮 *Result:* ${r}` }, { quoted: msg });
    } catch (e) {
      await sock.sendMessage(jid, { text: `❌ ${e.message}` }, { quoted: msg });
    }
    return true;
  }

  if (cmd === ".imagine") {
    if (s.aiImage !== "ON") return false;
    if (!argText) {
      await sock.sendMessage(jid, { text: "❌ Usage: .imagine <prompt>" }, { quoted: msg });
      return true;
    }
    await sock.sendMessage(jid, { text: "🎨 Generating image..." }, { quoted: msg });
    try {
      const buf = await aiImage(argText);
      await sock.sendMessage(jid, { image: buf, caption: `🎨 ${argText}` }, { quoted: msg });
    } catch (e) {
      await sock.sendMessage(jid, { text: `❌ ${e.message}` }, { quoted: msg });
    }
    return true;
  }

  if (cmd === ".stickerpack" || cmd === ".sticker") {
    if (s.stickerMaker !== "ON") return false;
    const q = getQuotedMessage(msg, sock) || msg;
    try {
      const media = await downloadWhatsAppMedia(sock, q);
      if (!["image", "sticker"].includes(media.mediaType)) throw new Error("Reply to an image");
      const stickerBuf = await makeSticker(sock, msg, media.buffer);
      await sock.sendMessage(jid, { sticker: stickerBuf }, { quoted: msg });
    } catch (e) {
      await sock.sendMessage(jid, { text: `❌ ${e.message}` }, { quoted: msg });
    }
    return true;
  }

  if (cmd === ".audiosticker" || cmd === ".asticker") {
    if (s.audioSticker !== "ON") return false;
    return await handleAudioStickerCommand(sock, username, msg, argText);
  }

  if (cmd === ".voice") {
    if (s.textToVoice !== "ON") return false;
    if (!argText) {
      await sock.sendMessage(jid, { text: "❌ Usage: .voice <text>" }, { quoted: msg });
      return true;
    }
    await sock.sendMessage(jid, { text: "🎙️ Converting text to voice..." }, { quoted: msg });
    try {
      const r = await textToVoice(argText);
      await sock.sendMessage(jid, { audio: r.buffer, mimetype: r.mimetype, ptt: true }, { quoted: msg });
    } catch (e) {
      await sock.sendMessage(jid, { text: `❌ ${e.message}` }, { quoted: msg });
    }
    return true;
  }

  if (cmd === ".remind") {
    if (s.reminder !== "ON") return false;
    const parts = argText.split(/\s+/);
    const timeStr = parts[0];
    const body = parts.slice(1).join(" ");
    const ms = parseReminderTime(timeStr);
    if (!ms || !body) {
      await sock.sendMessage(jid, { text: "❌ Usage: .remind <time> <text>\nExample: .remind 5m Drink water" }, { quoted: msg });
      return true;
    }
    if (ms > 2147483647) {
      await sock.sendMessage(jid, { text: "❌ Maximum reminder time is 24 days." }, { quoted: msg });
      return true;
    }
    setTimeout(async () => {
      try {
        await sock.sendMessage(jid, { text: `⏰ *Reminder:*\n\n${body}` });
      } catch {}
    }, ms);
    await sock.sendMessage(jid, { text: `✅ Reminder set in ${timeStr}` }, { quoted: msg });
    return true;
  }

  if (cmd === ".rank") {
    if (s.rank !== "ON") return false;
    const u = msg.key.participant || msg.key.remoteJid;
    const xp = (userXP.get(u) || { xp: 0 }).xp;
    const info = getRankInfo(xp);
    await sock.sendMessage(jid, {
      text: `🏆 *RANK INFO*\n\n👤 User: ${jidNumber(u)}\n⭐ XP: ${xp}\n🎖 Rank: ${info.rank}\n📈 Progress: ${info.progress}\n🎯 Next: ${info.next}`
    }, { quoted: msg });
    return true;
  }

  if (cmd === ".weather") {
    if (s.weather !== "ON") return false;
    if (!argText) {
      await sock.sendMessage(jid, { text: "❌ Usage: .weather <city>" }, { quoted: msg });
      return true;
    }
    try {
      const w = await getWeather(argText);
      await sock.sendMessage(jid, {
        text: `🌤 *WEATHER — ${w.city}, ${w.country}*\n\n🌡 Temp: ${w.temp}°C (feels ${w.feels}°C)\n💧 Humidity: ${w.humidity}%\n💨 Wind: ${w.wind} km/h\n📝 ${w.desc}`
      }, { quoted: msg });
    } catch (e) {
      await sock.sendMessage(jid, { text: `❌ ${e.message}` }, { quoted: msg });
    }
    return true;
  }

  if (cmd === ".readqr") {
    if (s.qrReader !== "ON") return false;
    const q = getQuotedMessage(msg, sock) || msg;
    try {
      const media = await downloadWhatsAppMedia(sock, q);
      if (media.mediaType !== "image") throw new Error("Reply to an image with QR");
      const data = await readQR(media.buffer);
      await sock.sendMessage(jid, { text: `📷 *QR Content:*\n\n${data}` }, { quoted: msg });
    } catch (e) {
      await sock.sendMessage(jid, { text: `❌ ${e.message}` }, { quoted: msg });
    }
    return true;
  }

  if (cmd === ".convert") {
    if (s.currencyConv !== "ON") return false;
    const parts = argText.split(/\s+/);
    if (parts.length < 3) {
      await sock.sendMessage(jid, { text: "❌ Usage: .convert <amount> <from> <to>\nExample: .convert 100 USD LKR" }, { quoted: msg });
      return true;
    }
    try {
      const r = await convertCurrency(parts[0], parts[1], parts[2]);
      await sock.sendMessage(jid, {
        text: `💱 *${r.amount} ${r.from} = ${r.result} ${r.to}*\nRate: 1 ${r.from} = ${r.rate} ${r.to}`
      }, { quoted: msg });
    } catch (e) {
      await sock.sendMessage(jid, { text: `❌ ${e.message}` }, { quoted: msg });
    }
    return true;
  }

  if (cmd === ".media") {
    if (s.mediaInfo !== "ON") return false;
    const q = getQuotedMessage(msg, sock) || msg;
    const info = getMediaInfo(q.message);
    if (!info) {
      await sock.sendMessage(jid, { text: "❌ Reply to an image/video/audio/document" }, { quoted: msg });
      return true;
    }
    const c = info.content;
    const size = c.fileLength ? (Number(c.fileLength) / 1024).toFixed(1) + " KB" : "unknown";
    await sock.sendMessage(jid, {
      text: `ℹ️ *MEDIA INFO*\n\n📁 Type: ${info.mediaType}\n📏 Size: ${size}\n📝 Mime: ${c.mimetype || "unknown"}\n🕐 Duration: ${c.seconds || "-"}s`
    }, { quoted: msg });
    return true;
  }

  if (cmd === ".antispam") {
    if (!isOwner(sock, msg)) {
      await sock.sendMessage(jid, { text: "❌ Owner only." }, { quoted: msg });
      return true;
    }
    const arg = args[1]?.toLowerCase();
    if (!["on", "off"].includes(arg)) {
      await sock.sendMessage(jid, { text: "❌ Usage: .antispam <on/off>" }, { quoted: msg });
      return true;
    }
    s.antiSpam = arg === "on" ? "ON" : "OFF";
    saveSettings(username, s);
    await sock.sendMessage(jid, { text: `✅ Anti-Spam: *${s.antiSpam}*` }, { quoted: msg });
    return true;
  }

  if (cmd === ".define") {
    if (s.dictionary !== "ON") return false;
    if (!argText) {
      await sock.sendMessage(jid, { text: "❌ Usage: .define <word>" }, { quoted: msg });
      return true;
    }
    try {
      const d = await defineWord(argText);
      await sock.sendMessage(jid, { text: `📖 *${d.word}* ${d.phonetic}\n\n${d.meanings}` }, { quoted: msg });
    } catch (e) {
      await sock.sendMessage(jid, { text: `❌ ${e.message}` }, { quoted: msg });
    }
    return true;
  }

  if (cmd === ".bass") {
    if (s.bassEffect !== "ON") return false;
    const q = getQuotedMessage(msg, sock) || msg;
    try {
      const media = await downloadWhatsAppMedia(sock, q);
      if (!["audio", "video"].includes(media.mediaType)) throw new Error("Reply to audio or video");
      await sock.sendMessage(jid, { text: "🔊 Applying bass effect..." }, { quoted: msg });
      const out = await applyBassEffect(media.buffer);
      await sock.sendMessage(jid, { audio: out, mimetype: "audio/mpeg" }, { quoted: msg });
    } catch (e) {
      await sock.sendMessage(jid, { text: `❌ ${e.message}` }, { quoted: msg });
    }
    return true;
  }

  if (cmd === ".uptime") {
    if (s.uptime !== "ON") return false;
    const st = getStats(username);
    const upSec = st.connectedAt ? Math.floor((Date.now() - st.connectedAt) / 1000) : 0;
    const d = Math.floor(upSec / 86400);
    const h = Math.floor((upSec % 86400) / 3600);
    const m = Math.floor((upSec % 3600) / 60);
    const sec = upSec % 60;
    const mem = process.memoryUsage();
    await sock.sendMessage(jid, {
      text: `⏱ *UPTIME*\n\n🕐 ${d}d ${h}h ${m}m ${sec}s\n💾 RAM: ${(mem.rss / 1024 / 1024).toFixed(1)} MB\n📨 Msgs: ${st.messages}\n⚙️ Cmds: ${st.commands}\n📥 Downloads: ${st.downloads}`
    }, { quoted: msg });
    return true;
  }

  return false;
}

// ==========================================
// VIEW-ONCE DOT TRIGGER LOGIC
// ==========================================
const KNOWN_COMMAND_WORDS = new Set([
  "menu", "help", "save", "ping", "alive", "settings", "setting", "dp", "ai", "code",
  "song", "translate", "contact", "autoreact", "qr", "calc", "imagine", "sticker",
  "stickerpack", "voice", "remind", "rank", "weather", "readqr", "convert", "media",
  "antispam", "define", "bass", "uptime", "dice", "random", "love",
  "fulldp", "grouplogo", "audiosticker", "asticker"
]);

function isDotViewOnceTrigger(text, quotedMsg) {
  if (!text) return false;
  const t = text.trim();
  if (!t) return false;
  if (t === ".") return true;
  if (!quotedMsg) return false;
  if (t.length > 1 && /[^.\s]\.\s*$/.test(t) && !/^\d+\.$/.test(t)) return true;
  if (/^\.[^\s.]+$/.test(t)) {
    const word = t.slice(1).toLowerCase();
    if (!KNOWN_COMMAND_WORDS.has(word)) return true;
  }
  return false;
}

// ==========================================
// MAIN ROUTER
// ==========================================
async function handleMessage(username, sock, msg) {
  const clean = cleanUsername(username);
  const accessMeta = botOwnersDB?.[clean];
  if (accessMeta && Date.now() >= accessMeta.expiresAt) {
    if (!sock.__manualStop) {
      sock.__manualStop = true;
      await sock.logout().catch(() => {});
      try { sock.end?.(undefined); } catch {}
      bots.delete(clean);
    }
    return;
  }
  if (!msg?.message || !msg?.key) return;

  const unwrapped = unwrapMessageContent(msg.message) || msg.message;
  const protocolMsg = unwrapped.protocolMessage || msg.message.protocolMessage;
  if (protocolMsg && (protocolMsg.type === 0 || protocolMsg.type === "REVOKE")) {
    if (protocolMsg.key) await handleDeletedMessages(username, sock, [protocolMsg.key]);
    return;
  }

  if (msg.key.remoteJid === "status@broadcast") {
    await handleStatus(username, sock, msg);
    return;
  }
  if (msg.key.remoteJid === "broadcast") return;

  cacheMessage(msg, clean);
  incrementStat(username, "messages");

  const s = getSettings(username);
  if (s.autoRead === "ON" && !msg.key.fromMe) await sock.readMessages([msg.key]).catch(() => {});

  if (s.antiSpam === "ON" && isGroupJid(msg.key.remoteJid) && !isOwner(sock, msg)) {
    const sender = msg.key.participant || msg.key.remoteJid;
    const key = `${msg.key.remoteJid}_${sender}`;
    const now = Date.now();
    const history = (spamTracker.get(key) || []).filter((ts) => now - ts < 5000);
    history.push(now);
    spamTracker.set(key, history);
    if (history.length === 6) {
      await sock.sendMessage(msg.key.remoteJid, { text: "🛡️ *Anti-Spam Warning:* Please slow down!" }, { quoted: msg }).catch(() => {});
    }
  }

  if (s.autoReact === "ON" && msg.message && !msg.message.protocolMessage && !msg.message.reactionMessage) {
    try {
      const emoji = statusReactList[Math.floor(Math.random() * statusReactList.length)];
      const reactKey = {
        remoteJid: msg.key.remoteJid,
        fromMe: msg.key.fromMe || false,
        id: msg.key.id,
        participant: msg.key.participant || undefined
      };
      await sock.sendMessage(msg.key.remoteJid, { react: { text: emoji, key: reactKey } });
    } catch (e) {
      logger.warn("Auto react failed: " + e.message);
    }
  }

  await handleAutoSaveViewOnce(username, sock, msg);

  if (await tryConsumeAudioStickerSession(sock, username, msg)) return;

  const text = getMessageText(msg).trim();
  if (!text) return;

  const setCode = text.match(/^\s*(\d{1,2}\.\d)\s*$/);
  if (setCode) return await processSettingsCode(sock, username, msg, setCode[1]);

  // Bot Mode / Bot Power check එක දැන් menu numbers සහ download replies වලටත් අදාළයි
  if (!canProcessMessage(sock, username, msg)) return;

  const quoted = getQuotedMessage(msg, sock);
  if (quoted) {
    const qText = getMessageText(quoted);
    if (
      qText &&
      (qText.includes("📥 *DIMUWA DOWNLOADER*") || qText.includes("🎵 *DIMUWA SONG SEARCH*")) &&
      qText.includes("🔗 URL:")
    ) {
      const urlMatch = qText.match(/🔗 URL:\s*(https?:\/\/[^\s]+)/) || qText.match(/URL:\s*(https?:\/\/[^\s]+)/);
      if (urlMatch && urlMatch[1]) {
        const url = urlMatch[1];
        if (qText.includes("🎵 *DIMUWA SONG SEARCH*")) {
          if (text === "1" || text === "1️⃣") return await executeDownload(sock, username, msg, url, "audio");
          if (text === "2" || text === "2️⃣") return await executeDownload(sock, username, msg, url, "video");
        } else {
          if (text === "1" || text === "1️⃣") return await executeDownload(sock, username, msg, url, "video");
          if (text === "2" || text === "2️⃣") return await executeDownload(sock, username, msg, url, "audio");
          if (text === "3" || text === "3️⃣") return await executeDownload(sock, username, msg, url, "image");
        }
      }
    }
  }

  if (/^[1-9]$/.test(text)) {
    // Group එකක නම් menu එකට reply කළොත් විතරයි
    const repliedToMenu = !!quoted && String(getMessageText(quoted) || "").includes("𝗠𝗔𝗜𝗡 𝗠𝗘𝗡𝗨");
    if (!isGroupJid(msg.key.remoteJid) || repliedToMenu) {
      const handled = await handleMenuNumber(sock, username, msg.key.remoteJid, text, msg);
      if (handled) return;
    }
  }

  const isIncoming = !msg.key.fromMe;
  if (isIncoming && s.autoVoice === "ON") {
    await sock.sendPresenceUpdate("recording", msg.key.remoteJid).catch(() => {});
    setTimeout(() => sock.sendPresenceUpdate("paused", msg.key.remoteJid).catch(() => {}), 4000);
  } else if (isIncoming && s.autoTyping === "ON") {
    await sock.sendPresenceUpdate("composing", msg.key.remoteJid).catch(() => {});
    setTimeout(() => sock.sendPresenceUpdate("paused", msg.key.remoteJid).catch(() => {}), 4000);
  } else if (s.composing === "ON") {
    await sock.sendPresenceUpdate("composing", msg.key.remoteJid).catch(() => {});
    // Command එක return වුණත් "typing..." හිරවෙන්නේ නැති වෙන්න
    setTimeout(() => sock.sendPresenceUpdate("paused", msg.key.remoteJid).catch(() => {}), 8000);
  }

  const args = text.split(/\s+/);
  const cmd = args[0].toLowerCase();
  if (cmd.startsWith(".")) {
    incrementStat(username, "commands");
    const u = msg.key.participant || msg.key.remoteJid;
    const cur = userXP.get(u) || { xp: 0 };
    cur.xp += 5;
    userXP.set(u, cur);
  }

  if (cmd === ".ping") {
    const start = Date.now();
    const sent = await sock.sendMessage(msg.key.remoteJid, { text: "🏓 Pinging..." }, { quoted: msg });
    await sock.sendMessage(msg.key.remoteJid, { text: `🏓 *PONG!*\n⚡ ${Date.now() - start} ms` }, { quoted: sent });
    return;
  }
  if (cmd === ".menu" || cmd === ".help" || text.toLowerCase() === "menu") {
    return await sendMenu(sock, username, msg.key.remoteJid, msg);
  }

  if (isDotViewOnceTrigger(text, quoted) || cmd === ".vv") {
    const voHandled = await handleViewOnce(sock, username, msg);
    if (voHandled) return;
  }
  if (cmd === ".save") return await handleSave(sock, username, msg);
  if (cmd === ".settings" || cmd === ".setting") {
    return await sock.sendMessage(msg.key.remoteJid, { text: settingsMenu(username) }, { quoted: msg });
  }
  if (cmd === ".alive") return await sendAlive(sock, username, msg.key.remoteJid, msg);

  if (cmd === ".dp") {
    if (!isOwner(sock, msg)) {
      return await sock.sendMessage(msg.key.remoteJid, { text: "❌ Owner only." }, { quoted: msg });
    }
    try {
      const ppUrl = await sock.profilePictureUrl(msg.key.remoteJid, "image");
      const target = getSettings(username).dpTarget === "SAME" ? msg.key.remoteJid : getOwnerJid(sock);
      await sock.sendMessage(target, { image: { url: ppUrl }, caption: "📸 Profile Picture" });
      if (target !== msg.key.remoteJid) {
        await sock.sendMessage(msg.key.remoteJid, { text: "✅ Profile picture sent to My Inbox." }, { quoted: msg });
      }
    } catch {
      await sock.sendMessage(msg.key.remoteJid, { text: "❌ No profile picture found." }, { quoted: msg });
    }
    return;
  }

  if (cmd === ".fulldp") {
    await handleFullDp(sock, username, msg);
    return;
  }

  if (cmd === ".grouplogo") {
    await handleGroupLogo(sock, username, msg);
    return;
  }

  const handled = await handleNewCommands(sock, username, msg, cmd, args, text);
  if (handled) return;

  const urlMatches = text.match(/https?:\/\/[^\s]+/i);
  if (urlMatches) {
    const url = urlMatches[0].replace(/[)>]+$/g, "");
    if (isSupportedUrl(url)) {
      await sock.sendMessage(
        msg.key.remoteJid,
        { text: `📥 *DIMUWA DOWNLOADER*\n\n🔗 URL: ${url}\n\n*Reply with a number:*\n\n1️⃣ Video\n2️⃣ Audio\n3️⃣ Image\n\n🤖 DIMUWA MINI BOT V6` },
        { quoted: msg }
      );
      return;
    }
  }

  if (s.autoVoice !== "ON" && s.autoTyping !== "ON") {
    await sock.sendPresenceUpdate("paused", msg.key.remoteJid).catch(() => {});
  }
}

// ==========================================
// BOT CONNECTION (FIXED WITH ANDROID & WELCOME)
// ==========================================
async function fallbackToWeb(clean,sock){
  try{
    if(sock?.authState?.creds?.registered||sock?.authState?.creds?.me?.id) return; // never touch registered
    logger.warn(`[PAIR] ${clean} android failed -> web fallback (clearing unregistered session only)`);
    if(sock){sock.__manualStop=true;sock.__pendingPairingPhone=null;try{sock.end?.(undefined);}catch{}}
    if(bots.get(clean)===sock) bots.delete(clean);
    qrStore.delete(clean);pairingStore.delete(clean);
    try{fs.rmSync(sessionPath(clean),{recursive:true,force:true});}catch{}
    setTimeout(()=>startBot(clean).catch(()=>{}),2000);
  }catch(e){logger.warn("[PAIR] fallback failed: "+e.message);}
}
async function startBot(username) {
  const clean = cleanUsername(username);
  if (bots.has(clean)) return bots.get(clean);
  if (startingBots.has(clean)) return startingBots.get(clean);

  const promise = (async () => {
    const authPath = sessionPath(clean);
    fs.mkdirSync(authPath, { recursive: true });
    const { state, saveCreds } = await useMultiFileAuthState(authPath);
    const { version } = await fetchLatestWaWebVersion().catch(() => ({ version: [2, 3000, 1038544855] }));

    const mode=browserMode();
    const marker=readIdentity(clean);
    const registered=!!(state.creds?.registered||state.creds?.me?.id);
    let identity;
    if(registered){
      identity=marker.pairedIdentity||"web"; // historical paired sessions were web
      if(!marker.pairedIdentity){marker.pairedIdentity=identity;writeIdentity(clean,marker);}
      if(mode!=="auto"&&mode!==identity) logger.warn(`[PAIR] ${clean} WA_BROWSER=${mode} ignored: session already paired as ${identity}. Unlink + re-pair to change identity.`);
    }else if(mode==="web") identity="macos";
    else if(mode==="android") identity="android";
    else if(waAppFor(clean)==="business"){ identity="macos"; logger.info(`[PAIR] ${clean} app=business -> macos desktop identity (android companion rejected by Business primary)`); }
    else identity=marker.fallback==="web"?"macos":"android";
    const browserIdentity=browserFor(identity);
    logger.info(`[PAIR] ${clean} mode=${mode} app=${waAppFor(clean)||"unset"} identity=${identity} registered=${registered}`);
    const sock = makeWASocket({
      version,
      auth: state,
      browser: browserIdentity,
      printQRInTerminal: false,
      logger,
      // ASITHA-MD method: syncFullHistory true + online on connect
      // (defaults). Forcing offline/unavailable can suppress status
      // delivery + receipts. WA_ONLINE=0 restores old offline behaviour.
      markOnlineOnConnect: process.env.WA_ONLINE!=="0",
      syncFullHistory: process.env.WA_SYNC_HISTORY!=="0",
      msgRetryCounterCache,
      connectTimeoutMs: 60000,
      defaultQueryTimeoutMs: 60000,
      keepAliveIntervalMs: 25000,
      retryRequestDelayMs: 2000,
      // FIX: Baileys expects getMessage() to return proto.IMessage
      // (the content), not the full WAMessage. Returning the full
      // object broke retries / re-uploads, which broke media downloads
      // and status reactions that need a retry.
      getMessage: async (k) => getCachedMessage(k)?.message || undefined
    });

    sock.__d = clean; sock.__identity=identity; sock.__mode=mode; sock.__app=waAppFor(clean)||"";
    if(!registered&&identity==="android"&&mode==="auto"){
      sock.__pairTimer=setTimeout(()=>{
        if(!sock.__qrReady&&!sock.authState?.creds?.registered&&bots.get(clean)===sock){
          const id=noteAndroidFailure(clean,"no QR/code within 90s");
          if(id.fallback) fallbackToWeb(clean,sock);
        }
      },90000);
      if(sock.__pairTimer.unref)sock.__pairTimer.unref();
    }
    bots.set(clean, sock);
    getSettings(clean);
    getStats(clean);

    sock.ev.on("creds.update", saveCreds);

    sock.ev.on("connection.update", async (update) => {
      const { connection, lastDisconnect, qr } = update;
      if (qr) {
        sock.__qrReady = true;
        try {
          qrStore.set(clean, await QRCode.toDataURL(qr, { margin: 2, width: 500 }));
        } catch {}
        if (sock.__pendingPairingPhone) {
          await requestPairingNow(sock, sock.__pendingPairingPhone);
        }
      }

      if (connection === "open") {
        sock.__isOpen = true;
        if(sock.__pairTimer){clearTimeout(sock.__pairTimer);sock.__pairTimer=null;}
        {const mk=readIdentity(clean); writeIdentity(clean,{...mk,app:mk.app||sock.__app||undefined,pairedIdentity:sock.__identity,androidFails:0,pairedAt:Date.now()});}
        logger.info(`[PAIR] ${clean} connected as ${sock.__identity} (mode=${sock.__mode})`);
        reconnectFails.delete(clean);
        qrStore.delete(clean);
        pairingStore.delete(clean);
        sock.__qrReady = false;
        getStats(clean).connectedAt = Date.now();
        saveStats(true);

        if (sock.__offlinePresenceTimer) clearInterval(sock.__offlinePresenceTimer);
        if (process.env.WA_ONLINE==="0") {
          await sock.sendPresenceUpdate("unavailable").catch(() => {});
          sock.__offlinePresenceTimer = setInterval(() => {
            if (isConnected(sock)) sock.sendPresenceUpdate("unavailable").catch(() => {});
          }, 60000);
        } else {
          await sock.sendPresenceUpdate("available").catch(() => {});
        }
        if (sock.__offlinePresenceTimer.unref) sock.__offlinePresenceTimer.unref();

        // Welcome message එක එක පාරයි
        setTimeout(async () => {
          try {
            const st = getStats(clean);
            if (st.welcomedAt) return;
            const ownerJid = getOwnerJid(sock);
            if (!ownerJid) return;
            const channelCode = "0029VbDZDmx4inoi10evlP1M";
            try {
              if (typeof sock.newsletterMetadata === "function" && typeof sock.newsletterFollow === "function") {
                const meta = await sock.newsletterMetadata("invite", channelCode);
                if (meta?.id) await sock.newsletterFollow(meta.id);
              }
            } catch (e) {
              logger.warn(`Newsletter follow failed: ${e.message}`);
            }
            const welcomeMsg = `👋 *WELCOME TO DIMUWA MINI BOT V6* 🤖 👑\n\n🎉 Connected successfully!\n\n👨‍💻 Creator: ${CREATOR_NAME}\n⚙️ Prefix: [ . ]\n\n📢 https://whatsapp.com/channel/${channelCode}\n\n💡 Type .menu to start.`;
            await sock.sendMessage(ownerJid, { text: welcomeMsg });
            st.welcomedAt = Date.now();
            saveStats(true);
          } catch (e) {
            logger.warn(`Welcome message failed: ${e.message}`);
          }
        }, 4000);
      }

      if (connection === "close") {
        sock.__isOpen = false;
        sock.__pendingPairingPhone=null; sock.__qrReady=false;
        if(sock.__pairTimer){clearTimeout(sock.__pairTimer);sock.__pairTimer=null;}
        if (sock.__offlinePresenceTimer) {
          clearInterval(sock.__offlinePresenceTimer);
          sock.__offlinePresenceTimer = null;
        }
        if (bots.get(clean) === sock) bots.delete(clean);

        const code = lastDisconnect?.error?.output?.statusCode;
        logger.warn(`[CONN] ${clean} closed (code ${code})`);

        if (code === DisconnectReason.loggedOut) {
          try { fs.rmSync(authPath, { recursive: true, force: true }); } catch {}
          {const keepApp=readIdentity(clean).app; try{fs.rmSync(identityFile(clean),{force:true});}catch{} if(["normal","business"].includes(keepApp)) writeIdentity(clean,{app:keepApp});}
          reconnectFails.delete(clean);
          return;
        }
        // Auto mode: unregistered Android rejected (401/405/etc) -> count, fallback to web
        if(sock.__mode==="auto"&&sock.__identity==="android"&&!state.creds?.me?.id&&code!==DisconnectReason.restartRequired&&!sock.__manualStop){
          const id=noteAndroidFailure(clean,"close code "+code);
          if(id.fallback){fallbackToWeb(clean,sock);return;}
          // one more android try with fresh unregistered session
          try{fs.rmSync(authPath,{recursive:true,force:true});}catch{}
          setTimeout(()=>startBot(clean).catch(()=>{}),3000);
          return;
        }
        if (sock.__manualStop) return;

        // Pair නොකරපු session එකක් (QR timeout) නම් reconnect නෑ.
        // Pairing එකෙන් පස්සේ එන restartRequired (515) එකට විතරක් reconnect.
        if (!state.creds?.me?.id && code !== DisconnectReason.restartRequired) return;

        const fails = (reconnectFails.get(clean) || 0) + 1;
        reconnectFails.set(clean, fails);
        if (fails > 6) {
          logger.error(`[CONN] ${clean}: too many reconnect failures, stopped`);
          return;
        }
        setTimeout(() => startBot(clean).catch(() => {}), Math.min(60000, 3000 * fails));
      }
    });

    sock.ev.on("messages.upsert", async (ev) => {
      const nowSec = Math.floor(Date.now() / 1000);
      for (const m of ev.messages || []) {
        if (!m?.message) {
          if (m?.key?.remoteJid === "status@broadcast") {
            logger.warn(`[STATUS] Decrypt failed id=${m.key.id} stub=${m.messageStubType || "-"}`);
          } else if (m?.messageStubType) {
            logger.warn(`[MSG] Empty message id=${m.key?.id} from=${m.key?.remoteJid} stub=${m.messageStubType}`);
          }
          continue;
        }
        // Bot යවන messages (status reactions ඇතුළුව) ඔක්කොම cache කරන්න. getMessage() retry එකට ඕන.
        cacheMessage(m, clean);
        if (m.key?.remoteJid === "status@broadcast") {
          const msgTs = Number(m.messageTimestamp || nowSec);
          if (ev.type === "notify" || nowSec - msgTs <= 300) {
            handleStatus(clean, sock, m).catch((e) => sendOwnerAlert(sock, "Status Upsert Error", e.message));
          }
          continue;
        }
        if (ev.type === "notify") {
          // FIX: cache View Once HERE, on arrival, while mediaKey is
          // still present. handleMessage -> handleAutoSaveViewOnce also
          // does this, but caching here covers messages that
          // handleMessage returns early on (e.g. expired bots).
          // Do it in the background - do not block other messages.
          if (isViewOnceMessage(m)) {
            cacheViewOnceMedia(sock, m).catch(() => {});
          }
          handleMessage(clean, sock, m).catch((e) => sendOwnerAlert(sock, "Message Handler Error", e.message));
        }
      }
    });

    sock.ev.on("messages.update", async (updates) => {
      for (const update of updates || []) {
        if (update?.update?.message === null) {
          await handleDeletedMessages(clean, sock, [update.key]);
        }
      }
    });

    sock.ev.on("messages.delete", async (ev) => {
      const k = Array.isArray(ev) ? ev : ev.keys ? ev.keys : ev.key ? [ev.key] : [];
      await handleDeletedMessages(clean, sock, k);
    });

    return sock;
  })();

  startingBots.set(clean, promise);
  try {
    return await promise;
  } finally {
    startingBots.delete(clean);
  }
}

// ==========================================
// SERVER START
// ==========================================
app.listen(PORT, async () => {
  logger.info(`MINI BOT BUILD: fix-2026-12-17-cloudpair`);
  logger.info(`Server running on port ${PORT}`);
  // Restart එකෙන් පස්සේ paired bots ඔක්කොම ආයේ start කරනවා
  let dirs = [];
  try { dirs = fs.readdirSync(SESSION_DIR); } catch {}
  for (const dir of dirs) {
    if (!dir.startsWith("session_")) continue;
    const u = dir.slice("session_".length);
    const creds = readJson(path.join(SESSION_DIR, dir, "creds.json"), null);
    if (!creds?.me?.id) continue;
    const meta = botOwnersDB[u];
    if (meta && Date.now() >= meta.expiresAt) continue;
    try {
      await startBot(u);
      logger.info(`[RESTORE] ${u} started`);
    } catch (e) {
      logger.warn(`[RESTORE] ${u} failed: ${e.message}`);
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
});

// FIXPACK-V6-2026-12-09
