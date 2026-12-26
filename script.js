(function () {
  var btn = document.getElementById("theme-toggle");
  if (!btn) return;
  function current() {
    var set = document.documentElement.getAttribute("data-theme");
    if (set === "light" || set === "dark") return set;
    return "dark";
  }
  function render() {
    btn.textContent = current() === "dark" ? "☀" : "☾";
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

(function () {
  const tablists = document.querySelectorAll('[role="tablist"]');
  tablists.forEach((list) => {
    const tabs = Array.from(list.querySelectorAll('[role="tab"]'));
    if (!tabs.length) return;
    const panels = tabs.map((t) => document.getElementById(t.getAttribute("aria-controls")));

    function activate(idx, focus) {
      tabs.forEach((t, i) => {
        const on = i === idx;
        t.setAttribute("aria-selected", on ? "true" : "false");
        t.setAttribute("tabindex", on ? "0" : "-1");
        t.classList.toggle("active", on);
        if (panels[i]) {
          panels[i].hidden = !on;
          panels[i].classList.toggle("active", on);
        }
      });
      if (focus) tabs[idx].focus();
    }

    tabs.forEach((tab, i) => {
      tab.addEventListener("click", () => activate(i, false));
      tab.addEventListener("keydown", (e) => {
        let next = -1;
        if (e.key === "ArrowRight") next = (i + 1) % tabs.length;
        else if (e.key === "ArrowLeft") next = (i - 1 + tabs.length) % tabs.length;
        else if (e.key === "Home") next = 0;
        else if (e.key === "End") next = tabs.length - 1;
        if (next >= 0) {
          e.preventDefault();
          activate(next, true);
        }
      });
    });
  });
})();
