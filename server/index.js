"use strict";

const fs = require("fs");
const path = require("path");
const express = require("express");
const session = require("express-session");
const bcrypt = require("bcryptjs");
const multer = require("multer");

const auth = require("./auth");
const rss = require("./rss");
const git = require("./git");

const REPO_ROOT = path.resolve(__dirname, "..");
const DATA_DIR = process.env.EDITOR_DATA_DIR || path.join(__dirname, "data");
const MEDIA_DIR = path.join(REPO_ROOT, "media");
const RSS_PATH = path.join(REPO_ROOT, "rss.xml");
const PORT = parseInt(process.env.PORT || "8080", 10);
const BIND = process.env.BIND || "127.0.0.1";
const DISABLE_GIT = process.env.EDITOR_NO_GIT === "1";
const COOKIE_SECURE = process.env.NODE_ENV !== "development";

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(MEDIA_DIR, { recursive: true });

const sessionKey = auth.loadOrCreateSessionKey(DATA_DIR);
auth.loadCredentials(DATA_DIR); // initialize with defaults if missing

const app = express();
app.set("trust proxy", 1); // behind Caddy
app.use(express.json({ limit: "5mb" }));
app.use(
  session({
    name: "editor.sid",
    secret: sessionKey,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: COOKIE_SECURE,
      maxAge: 1000 * 60 * 60 * 12, // 12h
    },
  })
);

function slugify(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
}

function nowRFC822() {
  const d = new Date();
  const days = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
  const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  const pad = (n) => String(n).padStart(2, "0");
  return `${days[d.getUTCDay()]}, ${pad(d.getUTCDate())} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())} +0000`;
}

// Async git push helper -- never blocks the response
function pushAsync(reason) {
  if (DISABLE_GIT) return;
  git.commitAndPush(REPO_ROOT, `Editor: ${reason}`).then((r) => {
    if (!r.ok) {
      console.error("[git] push failed:", reason);
      r.steps.forEach((s) => {
        if (s.code !== 0) console.error(`  ${s.step} (code ${s.code}): ${s.stderr || s.stdout}`);
      });
    } else if (r.nothingToCommit) {
      console.log("[git] nothing to commit for:", reason);
    } else {
      console.log("[git] pushed:", reason);
    }
  }).catch((err) => console.error("[git] exception:", err));
}

// --- Auth ---

app.get("/api/me", (req, res) => {
  const signedIn = !!(req.session && req.session.user);
  res.json({ signedIn, mustChangePassword: !!req.session.mustChange, user: signedIn ? req.session.user : null });
});

app.post("/api/login", async (req, res) => {
  const { username, password } = req.body || {};
  if (typeof username !== "string" || typeof password !== "string") {
    return res.status(400).json({ error: "username and password required" });
  }
  const creds = auth.loadCredentials(DATA_DIR);
  if (username !== creds.user) {
    return res.status(401).json({ error: "invalid credentials" });
  }
  const ok = await bcrypt.compare(password, creds.passHash);
  if (!ok) return res.status(401).json({ error: "invalid credentials" });

  req.session.user = creds.user;
  req.session.mustChange = !!creds.mustChange;
  res.json({ signedIn: true, mustChangePassword: req.session.mustChange, user: creds.user });
});

app.post("/api/logout", (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

app.post("/api/change-password", auth.requireAuth, async (req, res) => {
  const { newPassword, currentPassword } = req.body || {};
  if (typeof newPassword !== "string" || newPassword.length < 8) {
    return res.status(400).json({ error: "new password must be at least 8 characters" });
  }
  const creds = auth.loadCredentials(DATA_DIR);
  // Require current password unless this is the first-time forced change.
  if (!req.session.mustChange) {
    if (typeof currentPassword !== "string") {
      return res.status(400).json({ error: "current password required" });
    }
    const ok = await bcrypt.compare(currentPassword, creds.passHash);
    if (!ok) return res.status(401).json({ error: "current password is incorrect" });
  }
  const passHash = await bcrypt.hash(newPassword, 10);
  auth.saveCredentials(DATA_DIR, {
    user: creds.user,
    passHash,
    mustChange: false,
    updatedAt: new Date().toISOString(),
  });
  req.session.mustChange = false;
  res.json({ ok: true });
});

// --- Posts ---

app.get("/api/posts", auth.requireNoPendingChange, (req, res) => {
  try {
    const posts = rss.listPosts(RSS_PATH);
    res.json({ posts });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "failed to read rss.xml" });
  }
});

app.post("/api/posts", auth.requireNoPendingChange, (req, res) => {
  const { title, body, pubDate, guid } = req.body || {};
  if (typeof title !== "string" || !title.trim()) {
    return res.status(400).json({ error: "title required" });
  }
  const posts = rss.listPosts(RSS_PATH);
  const slug = guid && String(guid).trim() ? slugify(guid) : slugify(title);
  if (posts.find((p) => p.guid === slug)) {
    return res.status(409).json({ error: "a post with that guid already exists" });
  }
  const post = {
    title: title.trim(),
    guid: slug,
    pubDate: pubDate || nowRFC822(),
    body: body || "",
    link: `https://mishaevans.com/#${slug}`,
  };
  posts.unshift(post);
  rss.savePosts(RSS_PATH, posts);
  pushAsync(`new post "${post.title}"`);
  res.json({ post });
});

app.put("/api/posts/:guid", auth.requireNoPendingChange, (req, res) => {
  const { guid } = req.params;
  const posts = rss.listPosts(RSS_PATH);
  const i = posts.findIndex((p) => p.guid === guid);
  if (i < 0) return res.status(404).json({ error: "not found" });

  const incoming = req.body || {};
  const newGuid = incoming.guid && incoming.guid !== guid ? slugify(incoming.guid) : guid;
  if (newGuid !== guid && posts.find((p) => p.guid === newGuid)) {
    return res.status(409).json({ error: "another post already uses that guid" });
  }

  const updated = {
    ...posts[i],
    title: typeof incoming.title === "string" ? incoming.title : posts[i].title,
    body: typeof incoming.body === "string" ? incoming.body : posts[i].body,
    pubDate: typeof incoming.pubDate === "string" && incoming.pubDate ? incoming.pubDate : posts[i].pubDate,
    guid: newGuid,
    link: `https://mishaevans.com/#${newGuid}`,
  };
  posts[i] = updated;
  rss.savePosts(RSS_PATH, posts);
  pushAsync(`update post "${updated.title}"`);
  res.json({ post: updated });
});

app.delete("/api/posts/:guid", auth.requireNoPendingChange, (req, res) => {
  const { guid } = req.params;
  const posts = rss.listPosts(RSS_PATH);
  const i = posts.findIndex((p) => p.guid === guid);
  if (i < 0) return res.status(404).json({ error: "not found" });
  const [removed] = posts.splice(i, 1);
  rss.savePosts(RSS_PATH, posts);
  pushAsync(`delete post "${removed.title}"`);
  res.json({ ok: true });
});

// --- Media uploads ---

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, MEDIA_DIR),
  filename: (req, file, cb) => {
    const safe = file.originalname.replace(/[^a-zA-Z0-9._-]+/g, "_");
    const stamp = Date.now();
    cb(null, `${stamp}-${safe}`);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50 MB
  fileFilter: (req, file, cb) => {
    const ok = /^(image|video|audio)\//.test(file.mimetype);
    cb(ok ? null : new Error("only image, video, or audio uploads are allowed"), ok);
  },
});

app.post("/api/media", auth.requireNoPendingChange, upload.single("file"), (req, res) => {
  if (!req.file) return res.status(400).json({ error: "no file uploaded" });
  const url = `/media/${req.file.filename}`;
  pushAsync(`upload media ${req.file.filename}`);
  res.json({ url, filename: req.file.filename });
});

// --- Start ---

app.listen(PORT, BIND, () => {
  console.log(`Editor API listening on http://${BIND}:${PORT}`);
  console.log(`Repo root: ${REPO_ROOT}`);
  console.log(`Data dir:  ${DATA_DIR}`);
  if (DISABLE_GIT) console.log("Git push disabled (EDITOR_NO_GIT=1)");
});
