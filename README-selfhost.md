# Self-hosting mishaevans.com on Windows 10

This guide walks you through hosting the site + RSS editor from your Windows 10 PC
behind your TorGuard static IP. You will install four things, clone the repo, run
two services, and flip DNS.

Everything in this file is a one-time setup. After it's done, the site runs on its
own and edits made through the editor are pushed back to this GitHub repo.

---

## 1. Prerequisites

Install these four apps on the Windows server, each as Administrator when prompted:

1. **Git for Windows** — https://git-scm.com/download/win
   - During install, accept defaults. The included Git Credential Manager will
     let you sign in to GitHub once; the editor will reuse that credential to
     push commits.
2. **Node.js LTS** — https://nodejs.org/
   - Pick the LTS installer (20 or newer). Check "Automatically install the
     necessary tools" if prompted; the editor has no native deps so it's
     optional, but handy.
3. **Caddy** — https://caddyserver.com/download
   - Download the Windows AMD64 build. Put `caddy.exe` in `C:\caddy\caddy.exe`.
4. **NSSM** — https://nssm.cc/download
   - Extract and put `nssm.exe` in `C:\nssm\nssm.exe`. (Lets us install Caddy
     and Node as Windows services so they start on boot.)

---

## 2. Clone the repo

Open **PowerShell** (as Administrator so you can write to `C:\sites`):

```powershell
mkdir C:\sites
cd C:\sites
git clone https://github.com/MkNubsgit/TestSite_v1.git mishaevans
cd mishaevans
```

The first `git push` from the editor will prompt the Credential Manager to sign
you in to GitHub. Do it once now by making any small commit and pushing:

```powershell
git config user.name "Misha Evans"
git config user.email "mishaevans253@gmail.com"
```

If you've never signed into GitHub from this machine, run `git push` once from
PowerShell on a trivial branch to trigger the sign-in popup. After that the
editor's auto-commits will work without prompting.

---

## 3. Install the editor backend

From the repo root (`C:\sites\mishaevans`):

```powershell
cd server
npm install
cd ..
```

Test that it starts:

```powershell
node server\index.js
```

You should see:

```
Editor API listening on http://127.0.0.1:8080
Repo root: C:\sites\mishaevans
Data dir:  C:\sites\mishaevans\server\data
```

Stop it with Ctrl+C.

---

## 4. Register the backend as a Windows service

So it survives reboots:

```powershell
C:\nssm\nssm.exe install MishaEditor "C:\Program Files\nodejs\node.exe" "C:\sites\mishaevans\server\index.js"
C:\nssm\nssm.exe set MishaEditor AppDirectory "C:\sites\mishaevans"
C:\nssm\nssm.exe set MishaEditor AppStdout "C:\sites\mishaevans\editor.out.log"
C:\nssm\nssm.exe set MishaEditor AppStderr "C:\sites\mishaevans\editor.err.log"
C:\nssm\nssm.exe start MishaEditor
```

To stop / restart later:

```powershell
C:\nssm\nssm.exe stop MishaEditor
C:\nssm\nssm.exe start MishaEditor
```

---

## 5. Register Caddy as a Windows service

```powershell
C:\nssm\nssm.exe install MishaCaddy "C:\caddy\caddy.exe" "run --config C:\sites\mishaevans\Caddyfile"
C:\nssm\nssm.exe set MishaCaddy AppDirectory "C:\sites\mishaevans"
C:\nssm\nssm.exe set MishaCaddy AppStdout "C:\sites\mishaevans\caddy.out.log"
C:\nssm\nssm.exe set MishaCaddy AppStderr "C:\sites\mishaevans\caddy.err.log"
C:\nssm\nssm.exe start MishaCaddy
```

Caddy will try to grab a Let's Encrypt cert on first run. If DNS hasn't been
switched yet (see step 7), the ACME challenge will fail; that's fine — once
DNS points here, Caddy will retry automatically.

---

## 6. Open ports 80 and 443 in Windows Firewall

```powershell
New-NetFirewallRule -DisplayName "HTTP (Caddy)"  -Direction Inbound -Protocol TCP -LocalPort 80  -Action Allow
New-NetFirewallRule -DisplayName "HTTPS (Caddy)" -Direction Inbound -Protocol TCP -LocalPort 443 -Action Allow
```

Also confirm your TorGuard dashboard has 80 and 443 forwarded to this machine.

---

## 7. Flip DNS from GitHub Pages to your IP

In Namecheap → Domain List → Manage mishaevans.com → **Advanced DNS**:

1. Delete the four existing `A @ 185.199.*` records that point at GitHub Pages.
2. Add **one** new record:
   - Type: `A Record`
   - Host: `@`
   - Value: *your TorGuard static IP*
   - TTL: `Automatic`
3. Keep (or update) `CNAME www` → `mishaevans.com` so `www.mishaevans.com`
   redirects to the apex. (Caddy's `www.mishaevans.com` block handles the
   redirect once it hits here.)
4. Save.

DNS usually propagates in 5–30 minutes. Check with:

```powershell
nslookup mishaevans.com
```

Once the result matches your TorGuard IP, open `https://mishaevans.com` in a
browser. Caddy should serve the site over HTTPS.

---

## 8. Disable GitHub Pages

In the repo on github.com → **Settings → Pages** → set **Source** to `None`.
This avoids any ambiguity about which deployment is live.

---

## 9. Pulling fresh commits automatically

When you push changes from another machine (or when someone else does), the
server won't know until you `git pull`. Set up a scheduled task that pulls every
minute:

```powershell
$action = New-ScheduledTaskAction -Execute "cmd.exe" -Argument "/c cd /d C:\sites\mishaevans && git pull --rebase --autostash origin main >> pull.log 2>&1"
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 1)
Register-ScheduledTask -TaskName "MishaSitePull" -Action $action -Trigger $trigger -RunLevel Highest -User "SYSTEM"
```

---

## Using the editor

- Go to `https://mishaevans.com/editor/`
- Sign in with username `mknubs`, password `admin126`.
- You'll be forced to set a new password immediately.
- Create / edit / delete posts. "Attach image / video / audio" uploads files
  to `media/` and inserts the appropriate tag into the post body.
- Every save writes `rss.xml`, then commits and pushes to GitHub in the
  background.

**Security reminder:** The sign-in guards *write access*. The HTML of the editor
page itself is still public (anyone can see the login form). That's fine — the
backend enforces the real check.

**Password reset if you forget it:** stop the service, delete
`C:\sites\mishaevans\server\data\credentials.json`, start the service. Defaults
(`mknubs` / `admin126`, change-on-first-login) are restored.

---

## Troubleshooting

- **`editor.err.log` fills with git push errors** — run `git push origin main`
  manually from `C:\sites\mishaevans` once to get past any credential prompts.
- **Caddy says cert challenge failed** — DNS probably hasn't propagated yet.
  Give it 10 min and check `caddy.err.log`.
- **Port 443 already in use** — check for IIS running (`iisreset /stop`) or
  other local web servers.
- **Editor won't load at all** — confirm `nssm status MishaEditor` is RUNNING
  and that `netstat -ano | findstr :8080` shows the port listening.
- **Need to run just the editor without git pushing** — set an env var before
  starting the service: `nssm.exe set MishaEditor AppEnvironmentExtra EDITOR_NO_GIT=1`.
