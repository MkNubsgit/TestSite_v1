"use strict";

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");

const DEFAULT_USER = "mknubs";
const DEFAULT_PASSWORD = "admin126";

function paths(dataDir) {
  return {
    credentials: path.join(dataDir, "credentials.json"),
    sessionKey: path.join(dataDir, "session.key"),
  };
}

function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true });
}

function loadCredentials(dataDir) {
  const { credentials } = paths(dataDir);
  ensureDir(dataDir);
  if (!fs.existsSync(credentials)) {
    const defaults = {
      user: DEFAULT_USER,
      passHash: bcrypt.hashSync(DEFAULT_PASSWORD, 10),
      mustChange: true,
      updatedAt: new Date().toISOString(),
    };
    fs.writeFileSync(credentials, JSON.stringify(defaults, null, 2));
    return defaults;
  }
  return JSON.parse(fs.readFileSync(credentials, "utf8"));
}

function saveCredentials(dataDir, creds) {
  const { credentials } = paths(dataDir);
  ensureDir(dataDir);
  fs.writeFileSync(credentials, JSON.stringify(creds, null, 2));
}

function loadOrCreateSessionKey(dataDir) {
  const { sessionKey } = paths(dataDir);
  ensureDir(dataDir);
  if (fs.existsSync(sessionKey)) return fs.readFileSync(sessionKey, "utf8");
  const key = crypto.randomBytes(48).toString("hex");
  fs.writeFileSync(sessionKey, key);
  return key;
}

function requireAuth(req, res, next) {
  if (!req.session || !req.session.user) {
    return res.status(401).json({ error: "not signed in" });
  }
  next();
}

function requireNoPendingChange(req, res, next) {
  if (!req.session.user) return res.status(401).json({ error: "not signed in" });
  if (req.session.mustChange) {
    return res.status(403).json({ error: "password change required" });
  }
  next();
}

module.exports = {
  DEFAULT_USER,
  DEFAULT_PASSWORD,
  loadCredentials,
  saveCredentials,
  loadOrCreateSessionKey,
  requireAuth,
  requireNoPendingChange,
};
