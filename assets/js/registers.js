/* Registers: practical sessions planned and completed by class and course unit, and the weekly report. */
(function () {
  "use strict";
  const { CFG, LIVE, $, readMe, saveMe, emailOk, post, fillSelect, showStatus, friendly, loadScripts } = window.REQ;
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const nice = s => { const m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? +m[3] + " " + MON[+m[2] - 1] + " " + m[1] : ""; };
  const pad = n => String(n).padStart(2, "0"), local = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  const CHIP = { "Completed": "ok", "Completed (extra)": "ok", "Not logged": "back", "Not yet due": "off" };
  const findForm = $("#findForm"), findStatus = $("#findStatus"), regStatus = $("#regStatus");
  let email = "", data = null, week = null;

  $("#email").value = readMe().email || "";
  fillSelect($("#dept"), CFG.DEPARTMENTS, "All departments"); $("#dept").options[0].disabled = false; $("#dept").options[0].value = "";
  fillSelect($("#wdept"), CFG.DEPARTMENTS, "All departments"); $("#wdept").options[0].disabled = false; $("#wdept").options[0].value = "";
  CFG.SEMESTERS.forEach(s => $("#sem").insertAdjacentHTML("beforeend", '<option value="' + esc(s) + '">' + esc(s) + "</option>"));
  $("#weekDay").value = local(new Date());

  findForm.addEventListener("submit", async e => {
    e.preventDefault();
    email = $("#email").value.trim().toLowerCase();
    $("#email").setCustomValidity(emailOk(email) ? "" : "Use your university email address.");
    if (!findForm.reportValidity()) return;
    if (!LIVE) { showStatus(findStatus, "This site is not connected to the register yet.", "error"); return; }
    saveMe({ email });
    $("#findBtn").disabled = true;
    showStatus(findStatus, "Opening the registers…");
    try { await loadClass(); showStatus(findStatus, ""); findForm.hidden = true; $("#regs").hidden = false; }
    catch (err) { showStatus(findStatus, friendly(err), "error"); }
    finally { $("#findBtn").disabled = false; }
  });

  /* ---------- by class and course unit ---------- */
  async function loadClass(ay) {
    data = await post({ action: "registers", email, academicYear: ay || "" }, findStatus);
    const sel = $("#ay");
    sel.innerHTML = (data.academicYears.length ? data.academicYears : [data.academicYear]).map(y => '<option' + (y === data.academicYear ? " selected" : "") + ">" + esc(y) + "</option>").join("");
    const classes = data.rows.map(x => x.cls).filter((v, i, a) => a.indexOf(v) === i);
    const was = $("#cls").value;
    $("#cls").innerHTML = '<option value="">All classes</option>' + classes.map(c => "<option>" + esc(c) + "</option>").join("");
    if (classes.includes(was)) $("#cls").value = was;
    renderClass();
  }
  $("#ay").addEventListener("change", async () => { showStatus(regStatus, "Loading…"); try { await loadClass($("#ay").value); showStatus(regStatus, ""); } catch (err) { showStatus(regStatus, friendly(err), "error"); } });
  ["#sem", "#dept", "#cls"].forEach(s => $(s).addEventListener("change", renderClass));

  const filtered = () => data.rows.filter(x => (!$("#sem").value || x.semester === $("#sem").value) && (!$("#dept").value || x.department === $("#dept").value) &&
                                               (!$("#cls").value || x.cls === $("#cls").value));
  function groups(rows) {
    const g = {};
    rows.forEach(x => { const c = g[x.cls] = g[x.cls] || {}; (c[x.practicalRef] = c[x.practicalRef] || []).push(x); });
    return g;
  }
  const stat = (n, t, bad) => '<div class="stat' + (bad && n ? " bad" : "") + '"><strong>' + n + "</strong><span>" + t + "</span></div>";
  function renderClass() {
    const rows = filtered(), planned = rows.filter(x => x.session), done = planned.filter(x => x.status === "Completed");
    const g = groups(rows), units = Object.keys(g).reduce((a, c) => a + Object.keys(g[c]).length, 0);
    $("#classStats").innerHTML = stat(Object.keys(g).length, "classes") + stat(units, "course units") + stat(planned.length, "sessions planned") +
      stat(done.length, "completed") + stat(planned.filter(x => x.status === "Not logged").length, "past their date, not logged", true) +
      stat(planned.length ? Math.round(100 * done.length / planned.length) + "%" : "—", "of planned sessions completed");
    $("#classList").innerHTML = Object.keys(g).length ? Object.keys(g).map(c => '<section class="cls"><h2>' + esc(c) + "</h2>" + Object.keys(g[c]).map(ref => {
      const list = g[c][ref], u = list[0], pl = list.filter(x => x.session), dn = pl.filter(x => x.status === "Completed").length, nl = pl.filter(x => x.status === "Not logged").length;
      return '<article class="unit"><header><div><h3>' + esc(u.courseCode) + " – " + esc(u.courseTitle) + '</h3><p class="meta">' + esc(u.name) + " · " + esc(u.semester) + " · " + esc(u.department) +
        '</p></div><div class="unit-count"><strong>' + dn + " / " + pl.length + "</strong> completed" + (nl ? '<br><span class="warn-text">' + nl + " not logged</span>" : "") + "</div></header>" +
        '<div class="tbl"><table><thead><tr><th>Session</th><th>Planned</th><th>Status</th><th>Held</th><th>Present</th><th>Record</th></tr></thead><tbody>' +
        list.map(x => "<tr><td>" + (x.session ? x.session : "Extra") + "</td><td>" + esc(x.plannedTitle) + (x.plannedDate ? '<br><span class="muted small">Week ' + esc(x.plannedWeek) + " · " + nice(x.plannedDate) + "</span>" : "") + "</td>" +
          '<td><span class="badge ' + (CHIP[x.status] || "off") + '">' + esc(x.status) + "</span>" + (x.review ? '<br><span class="muted small">' + esc(x.review) + "</span>" : "") + "</td>" +
          "<td>" + (x.dateHeld ? nice(x.dateHeld) + (x.hours ? '<br><span class="muted small">' + x.hours + " h</span>" : "") : "—") + "</td><td>" + (x.present !== "" ? esc(x.present) + (x.registered !== "" ? "/" + esc(x.registered) : "") : "—") + "</td>" +
          "<td>" + (x.logRef ? '<span class="small">' + esc(x.logRef) + "</span>" + (x.flags ? '<br><span class="flag" title="' + esc(x.flags) + '">⚑ ' + esc(x.flags.split("\n").length) + " flag(s)</span>" : "") : "") + "</td></tr>").join("") +
        "</tbody></table></div></article>";
    }).join("") + "</section>").join("") : '<p class="none">No practicals registered for this selection.</p>';
  }

  /* ---------- weekly report ---------- */
  $("#tabClass").addEventListener("click", () => tab(false));
  $("#tabWeek").addEventListener("click", () => tab(true));
  function tab(w) {
    $("#tabClass").setAttribute("aria-selected", String(!w)); $("#tabWeek").setAttribute("aria-selected", String(w));
    $("#classView").hidden = w; $("#weekView").hidden = !w;
    if (w && !week) loadWeek();
  }
  async function loadWeek() {
    showStatus(regStatus, "Loading the week…");
    try { week = (await post({ action: "weekly", email, week: $("#weekDay").value }, regStatus)).week; showStatus(regStatus, ""); renderWeek(); }
    catch (err) { showStatus(regStatus, friendly(err), "error"); }
  }
  const shift = n => { const d = new Date($("#weekDay").value + "T12:00:00"); d.setDate(d.getDate() + n); $("#weekDay").value = local(d); loadWeek(); };
  $("#prevWeek").addEventListener("click", () => shift(-7));
  $("#nextWeek").addEventListener("click", () => shift(7));
  $("#weekDay").addEventListener("change", loadWeek);
  $("#wdept").addEventListener("change", renderWeek);
  const weekClasses = () => week.classes.map(c => ({ cls: c.cls, units: c.units.filter(u => !$("#wdept").value || u.department === $("#wdept").value) })).filter(c => c.units.length);
  function renderWeek() {
    const cl = weekClasses(), all = cl.flatMap(c => c.units);
    $("#weekTitle").textContent = week.label + (week.partial ? " (so far)" : "");
    $("#weekStats").innerHTML = stat(all.reduce((a, u) => a + u.done.length, 0), "sessions completed") + stat(all.reduce((a, u) => a + u.planned, 0), "planned this week") +
      stat(all.reduce((a, u) => a + u.notLogged.length, 0), "planned, not logged", true) + stat(all.reduce((a, u) => a + u.overdue, 0), "overdue to date", true);
    $("#weekList").innerHTML = cl.length ? cl.map(c => '<section class="cls"><h2>' + esc(c.cls) + '</h2><div class="tbl"><table><thead><tr><th>Course unit</th><th>Lecturer</th><th>Completed this week</th>' +
      "<th>Planned, not logged</th><th>Overdue</th><th>Completed / planned</th></tr></thead><tbody>" + c.units.map(u => "<tr><td><strong>" + esc(u.courseCode) + "</strong><br>" + esc(u.courseTitle) + "</td><td>" + esc(u.name) + "</td><td>" +
        (u.done.length ? u.done.map(x => (x.session ? "S" + x.session : "Extra") + " " + esc(x.title) + '<br><span class="muted small">' + nice(x.dateHeld) + " · " + esc(x.present) + " present · " + esc(x.review) + "</span>" +
          (x.flags ? '<br><span class="flag">⚑ ' + esc(x.flags.replace(/\n/g, "; ")) + "</span>" : "")).join("<br>") : "—") + "</td><td>" +
        (u.notLogged.length ? '<span class="warn-text">' + u.notLogged.map(x => "S" + x.session + " " + esc(x.title) + " (" + nice(x.plannedDate) + ")").join("<br>") + "</span>" : "—") + "</td>" +
        '<td class="num">' + (u.overdue ? '<strong class="warn-text">' + u.overdue + "</strong>" : "0") + '</td><td class="num">' + u.doneToDate + " / " + u.plannedTotal + "</td></tr>").join("") +
      "</tbody></table></div></section>").join("") : '<p class="none">No practical sessions were planned or logged in this week.</p>';
  }

  /* ---------- Excel ---------- */
  async function excel(build, name, b) {
    b.disabled = true;
    try {
      await loadScripts(["assets/vendor/exceljs.min.js"]);
      const wb = new ExcelJS.Workbook(); wb.creator = "FEAS practicals register"; wb.created = new Date();
      build(wb);
      const buf = await wb.xlsx.writeBuffer();
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      a.download = name; document.body.appendChild(a); a.click(); a.remove();
    } catch (err) { showStatus(regStatus, friendly(err), "error"); }
    finally { b.disabled = false; }
  }
  function sheet(wb, title, cols, rows, head) {
    const ws = wb.addWorksheet(title.replace(/[\\\/?*\[\]:]/g, "-").slice(0, 31), { views: [{ state: "frozen", ySplit: head ? 3 : 1 }] });
    if (head) { ws.addRow([head]).font = { bold: true, size: 13, color: { argb: "FF13294B" } }; ws.addRow([]); }
    const h = ws.addRow(cols.map(c => c[0]));
    h.font = { bold: true, color: { argb: "FFFFFFFF" } }; h.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF13294B" } };
    h.alignment = { vertical: "middle", wrapText: true };
    rows.forEach(r => { const row = ws.addRow(r); row.alignment = { vertical: "top", wrapText: true }; });
    cols.forEach((c, i) => ws.getColumn(i + 1).width = c[1]);
    return ws;
  }
  $("#xlsClass").addEventListener("click", e => excel(wb => {
    const rows = filtered(), g = groups(rows);
    sheet(wb, "Summary", [["Class", 13], ["Course unit", 12], ["Title", 32], ["Lecturer", 22], ["Semester", 12], ["Planned", 9], ["Completed", 10], ["Not logged", 10], ["Completed %", 8]],
      Object.keys(g).flatMap(c => Object.keys(g[c]).map(ref => { const l = g[c][ref], u = l[0], pl = l.filter(x => x.session), dn = pl.filter(x => x.status === "Completed").length;
        return [c, u.courseCode, u.courseTitle, u.name, u.semester, pl.length, dn, pl.filter(x => x.status === "Not logged").length, pl.length ? Math.round(100 * dn / pl.length) : ""]; })),
      "Practicals planned and completed · " + data.academicYear);
    Object.keys(g).forEach(c => sheet(wb, c, [["Course unit", 12], ["Title", 28], ["Lecturer", 20], ["Session", 8], ["Week", 6], ["Planned activity", 30], ["Planned date", 12], ["Status", 12],
      ["Date held", 12], ["Hours", 7], ["Present", 8], ["Registered", 10], ["Record", 26], ["HOD review", 13], ["Flags", 40]],
      Object.keys(g[c]).flatMap(ref => g[c][ref]).map(x => [x.courseCode, x.courseTitle, x.name, x.session || "Extra", x.plannedWeek, x.plannedTitle, nice(x.plannedDate), x.status,
        nice(x.dateHeld), x.hours, x.present, x.registered, x.logRef, x.review, x.flags]), c + " · " + data.academicYear));
  }, "Practicals register " + data.academicYear.replace("/", "-") + ($("#cls").value ? " " + $("#cls").value : "") + ".xlsx", e.target));
  $("#xlsWeek").addEventListener("click", e => excel(wb => {
    sheet(wb, "Weekly report", [["Class", 13], ["Course unit", 12], ["Title", 28], ["Lecturer", 20], ["Planned this week", 10], ["Completed this week", 10], ["Sessions completed", 46],
      ["Planned, not logged", 34], ["Overdue to date", 10], ["Completed / planned", 10], ["Flags", 40]],
      weekClasses().flatMap(c => c.units.map(u => [c.cls, u.courseCode, u.courseTitle, u.name, u.planned, u.done.length,
        u.done.map(x => (x.session ? "S" + x.session : "Extra") + " " + x.title + " – " + nice(x.dateHeld) + ", " + x.present + " present (" + x.logRef + ", " + x.review + ")").join("\n"),
        u.notLogged.map(x => "S" + x.session + " " + x.title + " (" + nice(x.plannedDate) + ")").join("\n"), u.overdue, u.doneToDate + " / " + u.plannedTotal, u.flags.join("\n")])),
      "Completed practicals · " + week.label + (week.partial ? " (so far)" : ""));
  }, "Practicals weekly report " + week.start + ".xlsx", e.target));

  if ($("#email").value && LIVE) findForm.requestSubmit ? findForm.requestSubmit() : findForm.dispatchEvent(new Event("submit"));
})();
