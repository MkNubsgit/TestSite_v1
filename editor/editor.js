"use strict";

const api = async (path, opts = {}) => {
  const res = await fetch(path, {
    credentials: "same-origin",
    headers: opts.body && !(opts.body instanceof FormData) ? { "Content-Type": "application/json" } : undefined,
    ...opts,
    body: opts.body && !(opts.body instanceof FormData) ? JSON.stringify(opts.body) : opts.body,
  });
  const text = await res.text();
  let data = null;
  if (text) {
    try { data = JSON.parse(text); } catch { data = { error: text }; }
  }
  if (!res.ok) throw new Error((data && data.error) || `${res.status} ${res.statusText}`);
  return data;
};

const $ = (id) => document.getElementById(id);

const views = {
  login: $("view-login"),
  change: $("view-change"),
  editor: $("view-editor"),
};

function show(name) {
  Object.keys(views).forEach((k) => (views[k].hidden = k !== name));
}

function setError(el, msg) {
  if (!el) return;
  if (msg) {
    el.textContent = msg;
    el.hidden = false;
  } else {
    el.hidden = true;
    el.textContent = "";
  }
}

let posts = [];
let editingGuid = null; // null = new post

async function refreshState() {
  const me = await api("/api/me");
  if (!me.signedIn) return show("login");
  if (me.mustChangePassword) {
    show("change");
    return;
  }
  $("who").textContent = `signed in as ${me.user}`;
  $("who").hidden = false;
  $("signout").hidden = false;
  show("editor");
  await loadPosts();
}

async function loadPosts() {
  const list = $("post-list");
  list.innerHTML = '<li class="muted">Loading…</li>';
  try {
    const data = await api("/api/posts");
    posts = (data.posts || []).slice();
    posts.sort((a, b) => {
      const av = Date.parse(a.pubDate) || 0;
      const bv = Date.parse(b.pubDate) || 0;
      return bv - av;
    });
    renderPosts();
  } catch (err) {
    list.innerHTML = `<li class="err">Couldn't load posts: ${err.message}</li>`;
  }
}

function renderPosts() {
  const list = $("post-list");
  list.innerHTML = "";
  if (!posts.length) {
    list.innerHTML = '<li class="muted">No posts yet. Click "+ New post" to start.</li>';
    return;
  }
  posts.forEach((p) => {
    const li = document.createElement("li");
    li.className = "post-item";
    const title = document.createElement("button");
    title.type = "button";
    title.className = "post-title";
    title.textContent = p.title;
    title.addEventListener("click", () => openEdit(p.guid));
    const date = document.createElement("span");
    date.className = "post-date muted";
    date.textContent = p.pubDate || "";
    li.appendChild(title);
    li.appendChild(date);
    list.appendChild(li);
  });
}

function openEdit(guid) {
  editingGuid = guid;
  const p = posts.find((x) => x.guid === guid);
  if (!p) return;
  $("edit-heading").textContent = `Edit — ${p.title}`;
  $("edit-title").value = p.title;
  $("edit-guid").value = p.guid;
  $("edit-date").value = p.pubDate;
  $("edit-body").value = p.body;
  $("delete-btn").hidden = false;
  setError($("edit-error"), "");
  $("edit-ok").hidden = true;
  $("edit-panel").hidden = false;
  $("edit-panel").scrollIntoView({ behavior: "smooth", block: "start" });
}

function openNew() {
  editingGuid = null;
  const now = new Date();
  const rfc = now.toUTCString().replace(/GMT$/, "+0000");
  $("edit-heading").textContent = "New post";
  $("edit-title").value = "";
  $("edit-guid").value = "";
  $("edit-date").value = rfc;
  $("edit-body").value = "<p>Write your post here.</p>\n";
  $("delete-btn").hidden = true;
  setError($("edit-error"), "");
  $("edit-ok").hidden = true;
  $("edit-panel").hidden = false;
  $("edit-panel").scrollIntoView({ behavior: "smooth", block: "start" });
}

function cancelEdit() {
  $("edit-panel").hidden = true;
  editingGuid = null;
}

async function saveEdit(ev) {
  ev.preventDefault();
  const title = $("edit-title").value.trim();
  const guid = $("edit-guid").value.trim();
  const pubDate = $("edit-date").value.trim();
  const body = $("edit-body").value;
  setError($("edit-error"), "");
  $("edit-ok").hidden = true;
  try {
    if (editingGuid == null) {
      await api("/api/posts", { method: "POST", body: { title, guid, pubDate, body } });
    } else {
      await api(`/api/posts/${encodeURIComponent(editingGuid)}`, {
        method: "PUT",
        body: { title, guid, pubDate, body },
      });
    }
    $("edit-ok").textContent = "Saved. Committing to GitHub in the background.";
    $("edit-ok").hidden = false;
    editingGuid = guid;
    await loadPosts();
  } catch (err) {
    setError($("edit-error"), err.message);
  }
}

async function deleteEdit() {
  if (editingGuid == null) return;
  if (!confirm("Delete this post? This cannot be undone.")) return;
  try {
    await api(`/api/posts/${encodeURIComponent(editingGuid)}`, { method: "DELETE" });
    cancelEdit();
    await loadPosts();
  } catch (err) {
    setError($("edit-error"), err.message);
  }
}

async function uploadFile(ev) {
  const file = ev.target.files && ev.target.files[0];
  if (!file) return;
  const status = $("upload-status");
  status.textContent = `Uploading ${file.name}…`;
  try {
    const fd = new FormData();
    fd.append("file", file);
    const res = await api("/api/media", { method: "POST", body: fd });
    const url = res.url;
    const kind = file.type.split("/")[0];
    let tag;
    if (kind === "image") tag = `<img src="${url}" alt="${file.name}" />`;
    else if (kind === "video") tag = `<video src="${url}" controls></video>`;
    else if (kind === "audio") tag = `<audio src="${url}" controls></audio>`;
    else tag = `<a href="${url}">${file.name}</a>`;
    const body = $("edit-body");
    const insertAt = body.selectionStart ?? body.value.length;
    body.value = body.value.slice(0, insertAt) + "\n" + tag + "\n" + body.value.slice(insertAt);
    status.textContent = `Inserted ${file.name}.`;
    ev.target.value = "";
  } catch (err) {
    status.textContent = `Upload failed: ${err.message}`;
  }
}

// --- wire up ---

$("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  setError($("login-error"), "");
  try {
    const u = $("login-user").value.trim();
    const p = $("login-pass").value;
    const res = await api("/api/login", { method: "POST", body: { username: u, password: p } });
    if (res.mustChangePassword) show("change");
    else await refreshState();
  } catch (err) {
    setError($("login-error"), err.message);
  }
});

$("change-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  setError($("change-error"), "");
  const cur = $("change-current").value;
  const np = $("change-new").value;
  const cp = $("change-confirm").value;
  if (np !== cp) {
    setError($("change-error"), "passwords don't match");
    return;
  }
  try {
    await api("/api/change-password", { method: "POST", body: { currentPassword: cur, newPassword: np } });
    $("change-current").value = "";
    $("change-new").value = "";
    $("change-confirm").value = "";
    await refreshState();
  } catch (err) {
    setError($("change-error"), err.message);
  }
});

$("signout").addEventListener("click", async () => {
  await api("/api/logout", { method: "POST" });
  $("who").hidden = true;
  $("signout").hidden = true;
  show("login");
});

$("new-post").addEventListener("click", openNew);
$("reload").addEventListener("click", loadPosts);
$("edit-form").addEventListener("submit", saveEdit);
$("delete-btn").addEventListener("click", deleteEdit);
$("cancel-btn").addEventListener("click", cancelEdit);
$("upload").addEventListener("change", uploadFile);
$("change-password-btn").addEventListener("click", () => show("change"));

refreshState().catch((err) => console.error(err));
