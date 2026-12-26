"use strict";

const { spawn } = require("child_process");

function run(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { cwd: opts.cwd, shell: false, windowsHide: true });
    let stdout = "";
    let stderr = "";
    p.stdout.on("data", (d) => (stdout += d.toString()));
    p.stderr.on("data", (d) => (stderr += d.toString()));
    p.on("error", (err) => resolve({ code: -1, stdout, stderr: String(err) }));
    p.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

async function commitAndPush(repoDir, message) {
  // Pull first to minimize conflicts, then stage/commit/push.
  const steps = [];
  const pull = await run("git", ["pull", "--rebase", "--autostash", "origin", "main"], { cwd: repoDir });
  steps.push({ step: "pull", ...pull });
  if (pull.code !== 0 && !/up to date|up-to-date/i.test(pull.stdout + pull.stderr)) {
    return { ok: false, steps };
  }
  const add = await run("git", ["add", "rss.xml", "media"], { cwd: repoDir });
  steps.push({ step: "add", ...add });

  const status = await run("git", ["status", "--porcelain"], { cwd: repoDir });
  steps.push({ step: "status", ...status });
  if (!status.stdout.trim()) {
    return { ok: true, nothingToCommit: true, steps };
  }
  const commit = await run("git", ["commit", "-m", message], { cwd: repoDir });
  steps.push({ step: "commit", ...commit });
  if (commit.code !== 0) return { ok: false, steps };

  const push = await run("git", ["push", "origin", "main"], { cwd: repoDir });
  steps.push({ step: "push", ...push });
  if (push.code !== 0) return { ok: false, steps };

  return { ok: true, steps };
}

module.exports = { commitAndPush };
