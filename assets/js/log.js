/* Log a completed practical: choose the practical and session, then the details, location (GPS), attendance list and photos. */
(function () {
  "use strict";
  const { CFG, LIVE, $, readMe, saveMe, emailOk, post, send, fillSelect, showStatus, friendly, toBase64, savePdf } = window.REQ;
  const E = CFG.EVIDENCE, EV = window.EVID;
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const nice = EV.nice;
  const findForm = $("#findForm"), findStatus = $("#findStatus"), form = $("#logForm"), status = $("#status"), btn = $("#submitBtn");
  const pad = n => String(n).padStart(2, "0");
  const local = (d = new Date()) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  const today = local(), minDay = local(new Date(Date.now() - E.MAX_LOG_AGE_DAYS * 864e5));
  const DONE = ["Submitted", "Confirmed", "Queried"];
  let email = "", practicals = [], prac = null, sessionNo = null, gps = null, watch = null;
  const files = { att: [], work: [], stud: [] };

  $(".minWork").textContent = E.MIN_WORK_PHOTOS;
  $(".minStud").textContent = E.MIN_STUDENT_PHOTOS;
  fillSelect($("#locationType"), CFG.LOCATIONS, "Choose");
  $("#email").value = readMe().email || "";
  const q = new URLSearchParams(location.search);

  /* ---------- 1. find the lecturer's practicals ---------- */
  findForm.addEventListener("submit", async e => {
    e.preventDefault();
    email = $("#email").value.trim().toLowerCase();
    $("#email").setCustomValidity(emailOk(email) ? "" : "Use your university email address (" + CFG.EMAIL_DOMAINS.map(x => "…@" + x).join(" or ") + ").");
    if (!findForm.reportValidity()) return;
    saveMe({ email });
    if (!LIVE) { demo(); return; }
    $("#findBtn").disabled = true;
    showStatus(findStatus, "Looking up your practicals…");
    try {
      const r = await post({ action: "mine", email }, findStatus);
      showStatus(findStatus, "");
      practicals = r.practicals;
      if (!practicals.length) { showStatus(findStatus, "You have no registered practicals. Register the practical first (Register a practical).", "error"); return; }
      showPick();
    } catch (err) { showStatus(findStatus, friendly(err), "error"); }
    finally { $("#findBtn").disabled = false; }
  });

  function demo() {                      // preview mode: a sample practical so the page can be tried
    practicals = [{ ref: "PREVIEW", courseCode: "BCE 3101", courseTitle: "Structural Analysis I", academicYear: "2026/2027", semester: "Semester I", department: "Civil Engineering",
      classes: ["BCE Year 3"], students: 40, name: "Preview lecturer", logs: [],
      sessions: [{ week: 9, title: "Beam deflection test", date: today, location: "Laboratory", technician: "Y" }, { week: 10, title: "Truss member forces", date: today, location: "Laboratory", technician: "N" }] }];
    showPick();
  }

  const label = p => p.courseCode + " – " + p.courseTitle + " · " + p.academicYear + ", " + p.semester + ((p.classes || []).length ? " · " + p.classes.join(", ") : "");
  function showPick() {
    const sel = $("#practical");
    sel.innerHTML = '<option value="" disabled selected>Choose the course unit</option>' + practicals.map((p, i) => '<option value="' + i + '">' + esc(label(p)) + "</option>").join("");
    $("#pick").hidden = false;
    const want = q.get("practical"), i = practicals.findIndex(p => p.ref === want);
    if (i >= 0) { sel.value = String(i); choosePractical(); }
    else if (practicals.length === 1) { sel.value = "0"; choosePractical(); }
    $("#pick").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  $("#practical").addEventListener("change", choosePractical);

  function choosePractical() {
    prac = practicals[Number($("#practical").value)];
    sessionNo = null; form.hidden = true;
    const cl = $("#classLine");
    cl.hidden = false;
    cl.innerHTML = (prac.classes || []).length ? "Class: <strong>" + esc(prac.classes.join(", ")) + "</strong> · " + esc(prac.department) + " · " + esc(prac.ref)
                                               : "Class: <em>not recorded yet</em> (you’ll choose it below)";
    const logs = prac.logs || [];
    const box = $("#sessions");
    box.innerHTML = prac.sessions.map((s, k) => {
      const done = logs.filter(x => x.session === k + 1 && DONE.includes(x.status)).pop();
      return '<label class="radio sess' + (done ? " is-done" : "") + '"><input type="radio" name="session" value="' + (k + 1) + '"' + (done ? " disabled" : "") + "> <span><strong>Session " + (k + 1) +
        ": " + esc(s.title) + '</strong><br><span class="muted small">Week ' + esc(s.week) + " · planned " + esc(nice(s.date)) + " · " + esc(s.location) + "</span>" +
        (done ? '<br><span class="badge ok">Completed ' + esc(nice(done.dateHeld)) + " · " + esc(done.status === "Submitted" ? "awaiting HOD" : done.status) + " · " + esc(done.ref) + "</span>" : "") + "</span></label>";
    }).join("") + '<label class="radio sess"><input type="radio" name="session" value="0"> <span><strong>An extra session</strong> not in the registered plan<br>' +
      '<span class="muted small">e.g. a make-up or additional session. It is marked for your HOD.</span></span></label>';
    box.querySelectorAll("input").forEach(x => x.addEventListener("change", chooseSession));
    $("#blankSheet").hidden = true;
    const ws = q.get("session");
    if (ws && prac.ref === q.get("practical")) { const r = box.querySelector('input[value="' + ws + '"]:not([disabled])'); if (r) { r.checked = true; chooseSession(); } }
  }

  function chooseSession() {
    sessionNo = Number(document.querySelector('input[name="session"]:checked').value);
    const s = sessionNo ? prac.sessions[sessionNo - 1] : null;
    form.hidden = false;
    $("#blankSheet").hidden = false;
    $("#extraBox").hidden = !!s;
    $("#extraTitle").required = !s;
    const d = $("#dateHeld");
    d.max = today; d.min = minDay;
    d.value = s && s.date && s.date <= today && s.date >= minDay ? s.date : today;
    if (s) $("#locationType").value = s.location;
    $("#activity").placeholder = s ? "e.g. " + s.title + ": students set up …, took readings of …, and compared them with …" : "";
    $("#registered").textContent = prac.students ? prac.students + " students" : "Not given when the practical was registered";
    const needClass = !(prac.classes || []).length;
    $("#classSet").hidden = !needClass;
    if (needClass && !$("#programmes").children.length) {
      $("#programmes").innerHTML = CFG.PROGRAMMES.map(p => '<label class="check"><input type="checkbox" value="' + p.code + '"> <strong>' + p.code + "</strong>&nbsp;" + esc(p.name) + "</label>").join("");
      fillSelect($("#yearOfStudy"), ["1", "2", "3", "4"], "Choose");
    }
    if (!gps && !watch) startGps();
    form.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /* ---------- the blank attendance sheet ---------- */
  $("#blankSheet").addEventListener("click", async () => {
    const b = $("#blankSheet"); b.disabled = true;
    try {
      const s = sessionNo ? prac.sessions[sessionNo - 1] : null;
      const bytes = await window.LOG_PDF.blankSheet({ courseCode: prac.courseCode, courseTitle: prac.courseTitle, classes: (prac.classes || []).join(", "),
        session: sessionNo ? "Session " + sessionNo : "Extra session", title: s ? s.title : "", name: prac.name, students: Number(prac.students) || 0, practicalRef: prac.ref });
      const a = document.createElement("a"); a.href = savePdf(bytes); a.download = "Attendance sheet " + prac.courseCode.replace(/\s+/g, "") + (sessionNo ? " S" + sessionNo : "") + ".pdf";
      document.body.appendChild(a); a.click(); a.remove();
    } catch (err) { showStatus(status, friendly(err), "error"); }
    finally { b.disabled = false; }
  });

  /* ---------- location ---------- */
  function startGps() {
    const t = $("#gpsText"), box = $("#gps");
    if (!navigator.geolocation) { gpsFailed("This browser can’t give a location."); return; }
    box.className = "gps busy"; t.textContent = "Finding your location… allow it when the browser asks.";
    let best = null;
    const stop = () => { if (watch !== null) navigator.geolocation.clearWatch(watch); watch = null; };
    watch = navigator.geolocation.watchPosition(p => {
      const c = p.coords;
      if (!best || c.accuracy < best.acc) best = { lat: c.latitude, lng: c.longitude, acc: Math.round(c.accuracy), at: p.timestamp || Date.now() };
      gps = best; showGps();
      if (best.acc <= 25) stop();
    }, err => { stop(); if (!gps) gpsFailed(err.code === 1 ? "Location permission was refused. Allow location for this site in the browser settings, then press “Take my location again”."
                                                           : "The location could not be found (" + (err.message || "timeout") + ")."); },
    { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
    setTimeout(stop, 30000);
  }
  function showGps() {
    $("#gps").className = "gps " + (gps.acc > 100 ? "warn" : "ok");
    $("#gpsText").innerHTML = "<strong>" + gps.lat.toFixed(6) + ", " + gps.lng.toFixed(6) + "</strong> · accurate to about " + gps.acc + " m · taken " +
      new Date(gps.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) + (gps.acc > 100 ? "<br>Not very accurate: go outside or near a window and press “Take my location again”." : "");
    const m = $("#gpsMap"); m.hidden = false; m.href = "https://maps.google.com/?q=" + gps.lat + "," + gps.lng;
    $("#noGpsBox").hidden = true;
  }
  function gpsFailed(msg) { $("#gps").className = "gps bad"; $("#gpsText").textContent = msg; $("#noGpsBox").hidden = false; }
  $("#gpsAgain").addEventListener("click", () => { if (watch !== null) navigator.geolocation.clearWatch(watch); watch = null; startGps(); });

  /* ---------- files ---------- */
  function addFiles(kind, list, input) {
    const max = kind === "att" ? E.MAX_ATTENDANCE_PAGES : E.MAX_PHOTOS_EACH;
    [...list].forEach(f => {
      if (files[kind].length >= max) return;
      if (files[kind].some(x => x.file.name === f.name && x.file.size === f.size && x.file.lastModified === f.lastModified)) return;
      const item = { file: f, url: /^image\//.test(f.type) ? URL.createObjectURL(f) : "", taken: null };
      files[kind].push(item);
      if (kind !== "att") f.slice(0, 256 * 1024).arrayBuffer().then(b => { item.taken = EV.exif(b).taken || ""; render(kind); });
    });
    input.value = "";
    if (status.classList.contains("error")) showStatus(status, "");
    render(kind);
  }
  function render(kind) {
    if (kind === "att") {
      $("#attList").innerHTML = files.att.map((x, i) => "<li>" + (x.url ? '<img src="' + x.url + '" alt="">' : '<span class="pdf-ico">PDF</span>') + "<span>" + esc(x.file.name) +
        '</span><button type="button" class="linkish" data-i="' + i + '">Remove</button></li>').join("");
      $("#attList").querySelectorAll("button").forEach(b => b.addEventListener("click", () => { files.att.splice(+b.dataset.i, 1); render("att"); }));
      return;
    }
    const grid = $(kind === "work" ? "#workGrid" : "#studGrid"), held = $("#dateHeld").value;
    grid.innerHTML = files[kind].map((x, i) => {
      const t = x.taken === null ? "" : !x.taken ? '<span class="tag warn">No camera date</span>' : x.taken.slice(0, 10) !== held ? '<span class="tag warn">Taken ' + esc(nice(x.taken)) + "</span>"
              : '<span class="tag ok">Taken ' + esc(x.taken.slice(11, 16)) + "</span>";
      return '<figure><img src="' + x.url + '" alt="Photo ' + (i + 1) + '"><figcaption>' + (i + 1) + " " + t + '<button type="button" class="linkish" data-i="' + i + '">Remove</button></figcaption></figure>';
    }).join("");
    grid.querySelectorAll("button").forEach(b => b.addEventListener("click", () => { URL.revokeObjectURL(files[kind][+b.dataset.i].url); files[kind].splice(+b.dataset.i, 1); render(kind); }));
  }
  [["att", "#attCam"], ["att", "#attPick"], ["work", "#workCam"], ["work", "#workPick"], ["stud", "#studCam"], ["stud", "#studPick"]]
    .forEach(([k, s]) => $(s).addEventListener("change", e => addFiles(k, e.target.files, e.target)));
  $("#dateHeld").addEventListener("change", () => { render("work"); render("stud"); });

  /* ---------- submit ---------- */
  const progress = (frac, text) => { const p = $("#progress"); p.hidden = false; p.querySelector("span").style.width = Math.round(frac * 100) + "%"; p.querySelector("p").textContent = text; };

  form.addEventListener("submit", async e => {
    e.preventDefault();
    const v = id => $(id).value.trim();
    const problem = (el, msg) => { showStatus(status, msg, "error"); el.scrollIntoView({ behavior: "smooth", block: "center" }); return true; };
    $("#present").setCustomValidity(/^\d{1,4}$/.test(v("#present")) && +v("#present") > 0 ? "" : "Enter the number of students present.");
    $("#end").setCustomValidity(v("#start") && v("#end") && v("#end") <= v("#start") ? "The end time must be after the start time." : "");
    $("#activity").setCustomValidity(v("#activity").length >= 10 ? "" : "Describe briefly what the students did.");
    if (!form.reportValidity()) return;
    let programmes, yearOfStudy;
    if (!$("#classSet").hidden) {
      programmes = [...$("#programmes").querySelectorAll("input:checked")].map(x => x.value); yearOfStudy = Number($("#yearOfStudy").value);
      if (!programmes.length || !yearOfStudy) return problem($("#classSet"), "Choose the class: the programme(s) and the year of study.");
    }
    if (!gps && v("#noGps").length < 10) return problem($("#gps"), "Your location is needed. Allow location and press “Take my location again”, or say why it can’t be taken.");
    if (!files.att.length) return problem($("#attList"), "Attach the signed attendance list.");
    if (files.work.length < E.MIN_WORK_PHOTOS) return problem($("#workGrid"), "Add at least " + E.MIN_WORK_PHOTOS + " photos of the work done.");
    if (files.stud.length < E.MIN_STUDENT_PHOTOS) return problem($("#studGrid"), "Add at least " + E.MIN_STUDENT_PHOTOS + " photo(s) of the students taking part.");

    btn.disabled = true; showStatus(status, "");
    const sName = sessionNo ? "Session " + sessionNo : "Extra session";
    const classes = (prac.classes || []).length ? prac.classes.join(", ") : programmes.map(p => p + " Year " + yearOfStudy).join(", ");
    const held = v("#dateHeld");
    const stamp = { line1: prac.courseCode + " · " + sName + " · " + classes + " · held " + nice(held) + ", " + v("#start") + "–" + v("#end"),
                    gps: gps ? gps.lat.toFixed(5) + ", " + gps.lng.toFixed(5) + " ±" + gps.acc + " m" : "not available",
                    loggedAt: nice(local()) + " " + new Date().toTimeString().slice(0, 5) };
    try {
      // prepare the evidence
      const photos = [], all = files.work.map(x => ["work", x]).concat(files.stud.map(x => ["students", x]));
      for (let i = 0; i < all.length; i++) {
        progress(0.05 + 0.25 * i / all.length, "Preparing photo " + (i + 1) + " of " + all.length + "…");
        const [kind, x] = all[i], n = all.slice(0, i + 1).filter(y => y[0] === kind).length;
        const p = await EV.photo(x.file, stamp);
        photos.push(Object.assign(p, { kind, n, label: (kind === "work" ? "Work done " : "Students ") + n + (p.taken ? " · photo taken " + nice(p.taken) : " · no camera date") }));
      }
      progress(0.32, "Preparing the attendance list…");
      const att = await EV.attendance(files.att.map(x => x.file), "Attendance list · " + prac.courseCode + " · " + sName + " · held " + held);
      const list = [{ kind: "attendance", n: 1, sha: att.sha, size: att.size, pages: att.pages, src: att.src }]
        .concat(photos.map(p => ({ kind: p.kind, n: p.n, sha: p.sha, size: p.size, src: p.src, taken: p.taken, gps: p.gps, akey: p.akey })));
      const d = { action: "logStart", email, practicalRef: prac.ref, session: sessionNo, extraTitle: v("#extraTitle"), dateHeld: held, start: v("#start"), end: v("#end"),
        locationType: $("#locationType").value, venue: v("#venue"), activity: v("#activity"), technicians: v("#technicians"), otherStaff: v("#otherStaff"),
        present: Number(v("#present")), remarks: v("#remarks"), gps: gps, noGpsReason: v("#noGps"), programmes, yearOfStudy, files: list };
      const blobOf = { attendance1: att.bytes };
      photos.forEach(p => blobOf[p.kind + p.n] = p.bytes);
      const ev = { attendance: att.bytes, photos: photos.map(p => ({ bytes: p.bytes, sha: p.sha, label: p.label })) };

      if (!LIVE) {
        progress(0.9, "Making a preview record…");
        const rec = Object.assign({}, d, { ref: "PREVIEW", code: "", status: "Submitted", academicYear: prac.academicYear, semester: prac.semester, department: prac.department,
          classes: classes.split(", "), courseCode: prac.courseCode, courseTitle: prac.courseTitle, name: prac.name, email, practicalRef: prac.ref, registered: prac.students || "",
          planned: sessionNo ? prac.sessions[sessionNo - 1] : null, hours: 0, flags: ["PREVIEW: nothing was recorded"], hash: "", prevHash: "", loggedAt: new Date().toISOString(),
          files: list, noGps: d.noGpsReason });
        return done(rec, await window.LOG_PDF.record(rec, ev), "Preview only: this site is not connected to the register, so nothing was recorded.");
      }

      progress(0.36, "Checking with the register…");
      const r = await post(d, status);
      const up = async (t, i, n) => {
        progress(0.4 + 0.45 * i / n, "Uploading " + (t.kind === "attendance" ? "the attendance list" : (t.kind === "work" ? "work photo " : "student photo ") + t.n) + " (" + (i + 1) + " of " + n + ")…");
        for (let a = 0; ; a++) {
          try { const x = await send({ action: "logFile", ticket: t.ticket, data: toBase64(blobOf[t.kind + t.n]) }); if (!x.ok) throw Object.assign(new Error(x.error), { fromServer: true }); return; }
          catch (err) { if (a >= 2 || err.fromServer) throw err; await new Promise(res => setTimeout(res, 1500 * (a + 1))); }
        }
      };
      for (let i = 0; i < r.tickets.length; i++) await up(r.tickets[i], i, r.tickets.length);
      progress(0.88, "Sealing the record…");
      let fin;
      try { fin = await post({ action: "logFinish", email, ref: r.ref }, status); }
      catch (err) {
        if (!/not arrived/.test(err.message)) throw err;
        for (let i = 0; i < r.tickets.length; i++) await up(r.tickets[i], i, r.tickets.length);
        fin = await post({ action: "logFinish", email, ref: r.ref }, status);
      }
      progress(0.93, "Making the practical record PDF…");
      const pdf = await window.LOG_PDF.record(fin.record, ev);
      if (fin.upload) { progress(0.97, "Filing the record and sending it to your Head of Department…"); try { await send({ action: "logFile", ticket: fin.upload.ticket, data: toBase64(pdf) }); } catch (err) { /* the HOD is emailed within 10 minutes anyway */ } }
      done(fin.record, pdf, "Filed under " + fin.record.classes.join(" and ") + " → " + fin.record.courseCode + ", and sent to " + fin.record.reviewer + " to confirm. We’ve emailed you a receipt.");
    } catch (err) {
      $("#progress").hidden = true;
      showStatus(status, friendly(err), "error");
    } finally { btn.disabled = false; }
  });

  function done(rec, pdf, text) {
    $("#progress").hidden = true;
    form.hidden = true; $("#pick").hidden = true; findForm.hidden = true;
    const panel = $("#result"); panel.hidden = false;
    panel.querySelector(".result-text").textContent = text;
    $("#facts").innerHTML = [["Record", rec.ref], ["Verification code", rec.code || "—"], ["Course unit", rec.courseCode + " – " + rec.courseTitle], ["Class", rec.classes.join(", ")],
      ["Session", (rec.session ? "Session " + rec.session : "Extra session") + ", held " + nice(rec.dateHeld)], ["Students present", String(rec.present)],
      ["For your HOD’s attention", (rec.flags || []).join("; ") || "Nothing"], ["Record hash", rec.hash || "—"]]
      .map(x => "<dt>" + esc(x[0]) + "</dt><dd" + (x[0] === "Record hash" ? ' class="hash"' : "") + ">" + esc(x[1]) + "</dd>").join("");
    const a = $("#recordLink"); a.hidden = false; a.href = savePdf(pdf); a.download = "Practical record " + rec.ref.replace(/\//g, "-") + ".pdf";
    panel.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  if ($("#email").value && (q.get("practical") || LIVE)) findForm.requestSubmit ? findForm.requestSubmit() : findForm.dispatchEvent(new Event("submit"));
})();
