// Theme toggle
(function () {
  var btn = document.getElementById("theme-toggle");
  if (!btn) return;
  function current() {
    var set = document.documentElement.getAttribute("data-theme");
    if (set === "light" || set === "dark") return set;
    return "dark";
  }
  function render() {
    btn.textContent = current() === "dark" ? "light" : "dark";
  }
  function set(t) {
    document.documentElement.setAttribute("data-theme", t);
    localStorage.setItem("theme", t);
    render();
  }
  btn.addEventListener("click", function () {
    set(current() === "dark" ? "light" : "dark");
  });
  render();
})();

// Copy buttons
document.querySelectorAll(".copy").forEach((btn) => {
  btn.addEventListener("click", async () => {
    const text = btn.dataset.copy;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const r = document.createRange();
      r.selectNodeContents(btn);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(r);
      try { document.execCommand("copy"); } catch {}
      sel.removeAllRanges();
    }
    btn.classList.add("copied");
    setTimeout(() => btn.classList.remove("copied"), 1500);
  });
});

// RSS blog
(function () {
  const list = document.getElementById("post-list");
  const content = document.getElementById("post-content");
  if (!list || !content) return;

  function fmtDate(d) {
    if (!d || isNaN(d)) return "";
    const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
    const dd = String(d.getUTCDate()).padStart(2, "0");
    return `[${dd} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()}]`;
  }

  function slugify(s) {
    return (s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  }

  fetch("rss.xml", { cache: "no-store" })
    .then((r) => {
      if (!r.ok) throw new Error("rss fetch failed");
      return r.text();
    })
    .then((xml) => {
      const doc = new DOMParser().parseFromString(xml, "application/xml");
      if (doc.querySelector("parsererror")) throw new Error("rss parse error");
      const items = Array.from(doc.querySelectorAll("item"));
      const tbody = list.querySelector("tbody");
      tbody.innerHTML = "";
      if (!items.length) {
        tbody.innerHTML = '<tr><td colspan="2" class="muted">No posts yet.</td></tr>';
        return;
      }
      const posts = items.map((item) => {
        const title = item.querySelector("title")?.textContent?.trim() || "(untitled)";
        const pub = item.querySelector("pubDate")?.textContent?.trim();
        const date = pub ? new Date(pub) : null;
        const guid = item.querySelector("guid")?.textContent?.trim() || slugify(title);
        const desc = item.querySelector("description")?.textContent || "";
        return { title, date, guid, desc };
      });

      // Newest first; items without a valid pubDate fall to the end, keeping their XML order.
      posts.sort((a, b) => {
        const av = a.date && !isNaN(a.date) ? a.date.getTime() : -Infinity;
        const bv = b.date && !isNaN(b.date) ? b.date.getTime() : -Infinity;
        return bv - av;
      });

      posts.forEach((p, i) => {
        const tr = document.createElement("tr");
        const tdTitle = document.createElement("td");
        const a = document.createElement("a");
        a.href = "#" + p.guid;
        a.textContent = p.title;
        a.addEventListener("click", (e) => {
          e.preventDefault();
          showPost(i);
          history.replaceState(null, "", "#" + p.guid);
        });
        tdTitle.appendChild(a);
        const tdDate = document.createElement("td");
        tdDate.textContent = fmtDate(p.date);
        tr.appendChild(tdTitle);
        tr.appendChild(tdDate);
        tbody.appendChild(tr);
      });

      function showPost(i) {
        const p = posts[i];
        content.innerHTML = "";
        const head = document.createElement("div");
        head.className = "post-head";
        const h3 = document.createElement("h3");
        h3.textContent = p.title;
        head.appendChild(h3);
        if (p.date && !isNaN(p.date)) {
          const span = document.createElement("span");
          span.className = "date";
          span.textContent = fmtDate(p.date);
          head.appendChild(span);
        }
        const body = document.createElement("div");
        body.className = "post-body";
        body.innerHTML = p.desc;
        const back = document.createElement("a");
        back.href = "#";
        back.className = "back";
        back.textContent = "← back to posts";
        back.addEventListener("click", (e) => {
          e.preventDefault();
          content.hidden = true;
          history.replaceState(null, "", location.pathname);
          document.getElementById("post-list").scrollIntoView({ behavior: "smooth", block: "start" });
        });
        content.appendChild(head);
        content.appendChild(body);
        content.appendChild(back);
        content.hidden = false;
        content.scrollIntoView({ behavior: "smooth", block: "start" });
      }

      const hash = decodeURIComponent((location.hash || "").slice(1));
      if (hash) {
        const i = posts.findIndex((p) => p.guid === hash);
        if (i >= 0) showPost(i);
      }
    })
    .catch((err) => {
      const tbody = list.querySelector("tbody");
      tbody.innerHTML = '<tr><td colspan="2" class="muted">Couldn\u2019t load posts.</td></tr>';
      console.error(err);
    });
})();
