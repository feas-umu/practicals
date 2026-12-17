/* Workshop and laboratory equipment: loads data/equipment.json, suggests equipment for a practical,
   and draws the "Equipment you can use" panel on the register and requisition pages. */
(function () {
  "use strict";
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  let cache = null;

  /* The site's own copy (data/equipment.json) gives the course units and a fallback list. When the register
     has an "All Equipment" tab, its items replace the copy's, so edits in the Google Sheet show here. */
  function load() {
    if (cache) return cache;
    const CFG = window.REQ_CONFIG || {}, live = !!CFG.API_URL && !/^PASTE/.test(CFG.API_URL);
    const sheet = live ? fetch(CFG.API_URL + "?action=equipment").then(r => r.json()).catch(() => null) : Promise.resolve(null);
    cache = Promise.all([fetch("data/equipment.json", { cache: "no-cache" }).then(r => { if (!r.ok) throw new Error("equipment list " + r.status); return r.json(); }), sheet])
      .then(([d, fromSheet]) => {
        d.courseById = {}; d.courses.forEach(c => { c.rx = new RegExp(c.titles, "i"); d.courseById[c.id] = c; });
        d.items.forEach(i => { i.dept = d.departments[i.d]; i.cat = d.categories[i.k]; i.u = i.u || []; i.x = i.x || []; });
        if (fromSheet && fromSheet.ok && fromSheet.items && fromSheet.items.length) {
          const old = {}; d.items.forEach(i => { if (i.id) old[i.id] = i; });
          const idx = (list, v) => { let k = list.indexOf(v); if (k < 0) { list.push(v); k = list.length - 1; } return k; };
          d.items = fromSheet.items.map(i => {
            const o = old[i.id], u = i.u.filter(x => d.courseById[x]);
            return { id: i.id, c: i.c, d: idx(d.departments, i.dept), dept: i.dept, w: i.w, n: i.n, k: idx(d.categories, i.cat), cat: i.cat, q: i.q, s: i.s, u: u,
                     x: o && o.u.join() === u.join() ? o.x : [], m: i.m || undefined, r: i.r || undefined };
          });
          const seen = {}; d.workshops = [];
          d.items.forEach(i => { const k = i.c + "|" + i.dept + "|" + i.w; if (!seen[k]) d.workshops.push(seen[k] = { campus: i.c, department: i.dept, name: i.w, count: 0 }); seen[k].count++; });
          d.generated = String(fromSheet.updated || "").slice(0, 10) || d.generated;
          d.source = "sheet";
        }
        d.items.forEach(i => { i.words = stems(i.n); });
        return d;
      });
    return cache;
  }

  /* ---------- matching ---------- */
  const STOP = new Set("test tests testing practical practicals session sessions introduction intro basic basics using with from into field workshop workshops laboratory lab labs study studies determination determine measurement measuring experiment experiments apparatus equipment machine machines principle principles demonstration part unit units course engineering engineer general simple other their about under over week".split(" "));
  function stem(w) { return w.replace(/(ies)$/, "y").replace(/(ings|ing|ed|es|s)$/, "").replace(/(.)\1$/, "$1").replace(/e$/, ""); }
  function stems(text) {
    return Array.from(new Set(String(text || "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter(w => w.length >= 4 && !STOP.has(w)).map(stem).filter(w => w.length >= 3)));
  }
  /* ctx: { department, courseTitle, sessions: [titles] } → { courses: [{id, name, score}], items: [{item, score}] } */
  function suggest(d, ctx) {
    const title = String(ctx.courseTitle || ""), sessions = (ctx.sessions || []).filter(Boolean);
    const scores = {};
    d.courses.forEach(c => {
      let s = 0;
      if (title && c.rx.test(title)) s += 3;
      sessions.forEach(t => { if (c.rx.test(t)) s += 2; });
      if (s && ctx.department && c.depts.indexOf(ctx.department) >= 0) s += 0.5;
      if (s) scores[c.id] = s;
    });
    const words = stems(sessions.join(" ") + " " + title);
    const items = [];
    d.items.forEach(i => {
      let s = 0;
      i.u.forEach(u => { s += (scores[u] || 0) * (i.x && i.x.indexOf(u) >= 0 ? 0.35 : 1); });   // x: course units given only because of the item's workshop
      const hits = words.filter(w => i.words.indexOf(w) >= 0).length;
      // the item's own name matches words in the practical; one word alone counts only for course-related or same-department items
      if (hits && (s || hits > 1 || i.dept === ctx.department)) s += hits * 4;
      if (!s) return;
      if (ctx.department && i.dept === ctx.department) s += 0.5;
      if (i.s && /^Not working|^Moved/.test(i.s)) s -= 2;
      if (s >= 1) items.push({ item: i, score: s });
    });
    items.sort((a, b) => b.score - a.score || a.item.n.localeCompare(b.item.n));
    const courses = Object.keys(scores).map(id => ({ id, name: d.courseById[id].name, score: scores[id] })).sort((a, b) => b.score - a.score);
    return { courses, items };
  }
  function search(d, q, campus) {
    const words = String(q || "").toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return d.items.filter(i => (!campus || i.c === campus) && words.every(w => (i.n + " " + i.w + " " + i.cat + " " + (i.m || "") + " " + i.u.map(u => d.courseById[u].name).join(" ")).toLowerCase().indexOf(w) >= 0));
  }

  /* ---------- labels ---------- */
  const shortWorkshop = w => /^Donated/.test(w) ? "donated equipment" : w.replace(/Laboratory/, "Lab").replace(/ \(BCP\) Workshop$/, " Workshop");
  const campusName = c => c === "UTC" ? "UTC Kichwamba" : "UMU Fort Portal";
  const label = i => i.n + " (" + shortWorkshop(i.w) + ", " + (i.c === "UTC" ? "Kichwamba" : "UMU") + ")";
  const condBadge = s => !s || s === "Working" || s === "Not stated" ? "" : '<span class="eq-flag">' + esc(s) + "</span>";

  /* ---------- panel ----------
     opts: { context: () => ctx, sessions: () => [{n, title}] | null, onAdd: (sessionIndex, text) => "ok" | "dup" | "full" | null } */
  function panel(box, opts) {
    const canAdd = typeof opts.onAdd === "function";
    box.classList.add("eq-panel");
    box.innerHTML = '<div class="eq-head"><h3>' + esc(opts.heading || "Equipment you can use") + "</h3>" +
      '<p class="hint">' + esc(opts.intro || "Suggested from the course title and session titles. UMU and UTC Kichwamba (MOU) equipment are shown separately.") + ' <a href="equipment.html" target="_blank" rel="noopener">See all equipment</a></p></div>' +
      '<div class="eq-courses" hidden></div>' +
      '<div class="eq-tools"><div class="eq-seg" role="group" aria-label="Campus">' +
        '<button type="button" data-c="" aria-pressed="true">Both</button><button type="button" data-c="UMU" aria-pressed="false">UMU</button><button type="button" data-c="UTC" aria-pressed="false">Kichwamba</button></div>' +
        '<input type="search" class="eq-q" placeholder="Search all equipment, e.g. theodolite" aria-label="Search all equipment" maxlength="60"></div>' +
      (canAdd ? '<label class="eq-target">Add to <select class="eq-sel"></select></label>' : "") +
      '<div class="eq-list" aria-live="polite"><p class="eq-empty">Loading the equipment list…</p></div><p class="eq-msg" role="status" hidden></p>';
    const list = box.querySelector(".eq-list"), chips = box.querySelector(".eq-courses"), q = box.querySelector(".eq-q"), sel = box.querySelector(".eq-sel"), msg = box.querySelector(".eq-msg");
    let data = null, campus = "", limit = 12, shown = [];

    box.querySelectorAll(".eq-seg button").forEach(b => b.addEventListener("click", () => {
      campus = b.dataset.c; box.querySelectorAll(".eq-seg button").forEach(x => x.setAttribute("aria-pressed", String(x === b))); limit = 12; draw();
    }));
    let t; q.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { limit = 12; draw(); }, 200); });

    function syncTargets() {
      if (!sel) return;
      const ss = opts.sessions() || [], was = sel.value;
      sel.innerHTML = ss.map((s, k) => '<option value="' + k + '">Session ' + (k + 1) + (s.title ? ": " + esc(s.title.slice(0, 40)) : "") + "</option>").join("");
      if (was && Number(was) < ss.length) sel.value = was; else if (ss.length) sel.value = String(ss.length - 1);
    }

    function draw() {
      if (!data) return;
      syncTargets();
      const ctx = opts.context(), term = q.value.trim();
      let rows, note = "";
      if (term) {
        rows = search(data, term, campus).map(i => ({ item: i }));
        chips.hidden = true;
        note = rows.length ? rows.length + " found for “" + esc(term) + "”." : "Nothing found for “" + esc(term) + "”.";
      } else {
        const s = suggest(data, ctx);
        rows = s.items.filter(r => !campus || r.item.c === campus);
        chips.hidden = !s.courses.length;
        chips.innerHTML = '<span class="hint inline">Matched course units:</span> ' + s.courses.slice(0, 5).map(c => '<span class="eq-chip" title="' + esc(c.id) + '">' + esc(c.name) + "</span>").join(" ");
        if (!rows.length) note = (ctx.courseTitle || (ctx.sessions || []).some(Boolean))
          ? "No equipment matched yet. Try the search box, or add more detail to the session titles."
          : "Enter the course title and session titles above to see equipment suggestions.";
      }
      shown = rows.slice(0, limit);
      const groups = [];
      shown.forEach(r => {
        const key = r.item.c + "|" + r.item.w;
        let g = groups.find(x => x.key === key);
        if (!g) groups.push(g = { key, c: r.item.c, w: r.item.w, own: r.item.dept === ctx.department, best: r.score || 0, rows: [] });
        g.rows.push(r);
      });
      // UMU first, then the lecturer's own department's workshops, then the best matches
      groups.sort((a, b) => (a.c === b.c ? 0 : a.c === "UMU" ? -1 : 1) || (b.own - a.own) || (b.best - a.best));
      let last = "";
      list.innerHTML = (note ? '<p class="eq-empty">' + note + "</p>" : "") + groups.map(g => {
        const head = g.c !== last ? '<h4 class="eq-campus ' + g.c.toLowerCase() + '">' + esc(campusName(g.c)) + (g.c === "UTC" ? ' <span class="hint inline">· MOU partner, book with the college</span>' : "") + "</h4>" : "";
        last = g.c;
        return head + '<div class="eq-group"><div class="eq-wk">' + esc(g.w) + "</div><ul>" + g.rows.map(r => {
          const i = r.item, idx = data.items.indexOf(i);
          return '<li><span class="eq-name">' + esc(i.n) + (i.q != null ? ' <span class="eq-qty">× ' + esc(i.q) + "</span>" : "") + condBadge(i.s) + "</span>" +
            (canAdd ? '<button type="button" class="eq-add" data-i="' + idx + '" aria-label="Add ' + esc(i.n) + '">Add</button>' : "") + "</li>";
        }).join("") + "</ul></div>";
      }).join("") + (rows.length > limit ? '<button type="button" class="secondary eq-more">Show more (' + (rows.length - limit) + ")</button>" : "");
      const more = list.querySelector(".eq-more");
      if (more) more.addEventListener("click", () => { limit += 24; draw(); });
      list.querySelectorAll(".eq-add").forEach(b => b.addEventListener("click", () => {
        const i = data.items[Number(b.dataset.i)], k = Number(sel.value || 0);
        const r = opts.onAdd(k, label(i));
        msg.hidden = false;
        msg.textContent = r === "dup" ? "Already listed for session " + (k + 1) + "." : r === "full" ? "Session " + (k + 1) + "’s equipment list is full. Shorten it first." : "Added to session " + (k + 1) + ": " + i.n + ".";
        msg.className = "eq-msg" + (r === "ok" ? "" : " bad");
        if (r === "ok") { b.textContent = "Added"; b.classList.add("done"); }
      }));
    }

    load().then(d => { data = d; draw(); }).catch(() => { list.innerHTML = '<p class="eq-empty">The equipment list could not be loaded. You can still type the equipment in each session.</p>'; });
    let u; return { update() { clearTimeout(u); u = setTimeout(draw, 250); } };
  }

  window.EQUIP = { load, suggest, search, panel, label, shortWorkshop, campusName, condBadge, esc };
})();
