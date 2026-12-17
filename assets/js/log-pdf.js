/* PDFs for completed practicals (A4, built in the browser with pdf-lib):
   - record(rec, ev): the PRACTICAL RECORD — what was done, when, where (GPS), by whom, for which class; flags;
     every evidence file with its SHA-256 fingerprint; the record hash and a QR code to verify it; then the signed
     attendance list and every photo. One file that a Head of Department, auditor or NCHE can read on its own.
   - blankSheet(info): an attendance sheet to print before the practical, filled in with the course and session. */
(function () {
  "use strict";
  const { PDFDocument, rgb } = PDFLib;
  const P = window.REQ_CONFIG.PRINT;
  const W = 595.32, H = 841.92, ML = 44, MR = W - 44, TW = MR - ML, TOP = 38, BOTTOM = 52;
  const BLACK = rgb(0, 0, 0), GREY = rgb(0.4, 0.43, 0.5), LINE = rgb(0.75, 0.77, 0.8), NAVY = rgb(0.075, 0.161, 0.294);
  const GOLD = rgb(0.96, 0.77, 0), GREEN = rgb(0.07, 0.5, 0.36), GREEN_BG = rgb(0.92, 0.97, 0.94), AMBER = rgb(0.55, 0.38, 0), AMBER_BG = rgb(1, 0.965, 0.84);
  const RED = rgb(0.66, 0.14, 0.1);
  const nice = window.EVID.nice;
  const cache = {};
  async function bytes(url) {
    if (!cache[url]) cache[url] = fetch(url).then(r => { if (!r.ok) throw new Error("Could not load " + url); return r.arrayBuffer(); });
    return new Uint8Array(await cache[url]);
  }

  async function start(title) {
    const pdf = await PDFDocument.create();
    pdf.registerFontkit(window.fontkit);
    const [r, b, c] = await Promise.all([bytes("assets/fonts/Carlito-Regular.ttf"), bytes("assets/fonts/Carlito-Bold.ttf"), bytes("assets/img/crest.png")]);
    const fR = await pdf.embedFont(r, { subset: true }), fB = await pdf.embedFont(b, { subset: true }), crest = await pdf.embedPng(c);
    pdf.setTitle(title); pdf.setAuthor(P.faculty + ", " + P.university); pdf.setProducer("FEAS practicals register");
    const k = { pdf, fR, fB, crest, page: null, y: 0, pages: [] };
    k.width = (t, o = {}) => (o.bold ? fB : fR).widthOfTextAtSize(String(t), o.size || 10);
    k.text = (t, x, top, o = {}) => { k.page.drawText(String(t), { x, y: H - top - (o.size || 10) * 0.75, size: o.size || 10, font: o.bold ? fB : fR, color: o.color || BLACK }); };
    k.wrap = (t, w, o = {}) => {
      const out = [];
      String(t == null ? "" : t).split(/\n/).forEach(para => {
        let line = "";
        para.split(/\s+/).filter(Boolean).forEach(word => {
          while (k.width(word, o) > w) { let i = word.length; while (i > 1 && k.width(word.slice(0, i), o) > w) i--; out.push((line ? line + " " : "") + word.slice(0, i)); line = ""; word = word.slice(i); }
          const tryL = line ? line + " " + word : word;
          if (k.width(tryL, o) > w && line) { out.push(line); line = word; } else line = tryL;
        });
        out.push(line);
      });
      return out;
    };
    k.newPage = () => { k.page = pdf.addPage([W, H]); k.pages.push(k.page); k.y = TOP; return k.page; };
    k.need = h => { if (k.y + h > H - BOTTOM) k.newPage(); };
    k.header = (sub, ruleEnd) => {
      const cw = 46, ch = cw * k.crest.height / k.crest.width;
      k.page.drawImage(k.crest, { x: ML, y: H - k.y - ch, width: cw, height: ch });
      k.text(P.university, ML + cw + 10, k.y + 2, { size: 13, bold: true, color: NAVY });
      k.text(P.faculty + (P.campus ? ", " + P.campus : ""), ML + cw + 10, k.y + 19, { size: 10, color: GREY });
      k.text(sub, ML + cw + 10, k.y + 33, { size: 14, bold: true });
      k.y += Math.max(ch, 52) + 8;
      k.page.drawRectangle({ x: ML, y: H - k.y, width: (ruleEnd || MR) - ML, height: 2, color: GOLD });
      k.y += 10;
    };
    k.footer = (left) => k.pages.forEach((p, i) => {
      const t = "Page " + (i + 1) + " of " + k.pages.length;
      p.drawLine({ start: { x: ML, y: 36 }, end: { x: MR, y: 36 }, thickness: 0.5, color: LINE });
      p.drawText(left, { x: ML, y: 24, size: 8, font: fR, color: GREY });
      p.drawText(t, { x: MR - fR.widthOfTextAtSize(t, 8), y: 24, size: 8, font: fR, color: GREY });
    });
    k.qr = (url, code, x, top, size) => {
      const qr = qrcode(0, "M"); qr.addData(url); qr.make();
      const n = qr.getModuleCount(), m = size / (n + 2);
      k.page.drawRectangle({ x, y: H - top - size, width: size, height: size, color: rgb(1, 1, 1) });
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c))
        k.page.drawRectangle({ x: x + m * (c + 1), y: H - top - m * (r + 2), width: m + 0.05, height: m + 0.05, color: BLACK });
      k.text("Scan to verify", x + (size - k.width("Scan to verify", { size: 7 })) / 2, top + size + 1, { size: 7, color: GREY });
      k.text(code, x + (size - k.width(code, { size: 9, bold: true })) / 2, top + size + 10, { size: 9, bold: true });
    };
    return k;
  }

  // Two-column facts table.
  function facts(k, rows) {
    const lw = 118, vw = TW - lw - 12;
    rows.forEach(([label, value, o]) => {
      const lines = k.wrap(value, vw, o || {}), h = Math.max(lines.length, 1) * 12.5 + 6;
      k.need(h);
      k.page.drawLine({ start: { x: ML, y: H - k.y }, end: { x: MR, y: H - k.y }, thickness: 0.4, color: LINE });
      k.text(label, ML, k.y + 4, { size: 9, bold: true, color: GREY });
      lines.forEach((l, i) => k.text(l, ML + lw + 12, k.y + 4 + i * 12.5, Object.assign({ size: 10 }, o || {})));
      k.y += h;
    });
    k.page.drawLine({ start: { x: ML, y: H - k.y }, end: { x: MR, y: H - k.y }, thickness: 0.4, color: LINE });
    k.y += 10;
  }
  function heading(k, t) { k.need(40); k.text(t, ML, k.y, { size: 12, bold: true, color: NAVY }); k.y += 18; }

  async function record(rec, ev) {
    const k = await start("Practical record " + rec.ref);
    k.newPage();
    k.header("RECORD OF A COMPLETED PRACTICAL", rec.code ? MR - 84 : MR);
    const url = (() => { const u = new URL("verify.html", location.href); u.searchParams.set("c", rec.code || ""); return u.toString(); })();
    if (rec.code) { k.qr(url, rec.code, MR - 70, TOP - 4, 70); k.y = Math.max(k.y, TOP - 4 + 70 + 24); }
    const confirmed = rec.status === "Confirmed";
    const band = confirmed ? ["CONFIRMED BY THE HEAD OF DEPARTMENT" + (rec.decidedBy ? " (" + rec.decidedBy + ")" : ""), GREEN, GREEN_BG]
      : rec.status === "Queried" ? ["QUERIED BY THE HEAD OF DEPARTMENT", RED, AMBER_BG]
      : rec.status === "Withdrawn" || rec.status === "Void" ? [rec.status.toUpperCase() + ": NOT A VALID RECORD", RED, AMBER_BG]
      : ["SUBMITTED: AWAITING THE HEAD OF DEPARTMENT’S CONFIRMATION", AMBER, AMBER_BG];
    k.page.drawRectangle({ x: ML, y: H - k.y - 22, width: TW, height: 22, color: band[2] });
    k.text(band[0], ML + 10, k.y + 6, { size: 10, bold: true, color: band[1] });
    k.y += 32;
    const session = rec.session ? "Session " + rec.session + (rec.planned ? " (planned week " + rec.planned.week + ", " + nice(rec.planned.date) + ")" : "") : "Extra session (not in the registered plan)";
    facts(k, [
      ["Log reference", rec.ref + "   ·   verification code " + (rec.code || "—"), { bold: true }],
      ["Course unit", rec.courseCode + " – " + rec.courseTitle],
      ["Class", rec.classes.join(", ")],
      ["Term", rec.academicYear + ", " + rec.semester + "   ·   " + rec.department + "   ·   practical " + rec.practicalRef],
      ["Session", session],
      ["Practical", rec.planned ? rec.planned.title : rec.extraTitle],
      ["Held", nice(rec.dateHeld) + ", " + rec.start + " to " + rec.end + " (" + rec.hours + " h)"],
      ["Venue", rec.venue + " (" + rec.locationType + ")"],
      ["Location (GPS)", rec.gps ? rec.gps.lat + ", " + rec.gps.lng + "  (±" + rec.gps.acc + " m, taken " + new Date(rec.gps.at).toLocaleString("en-GB") + ")" + (rec.nearestSite ? "  ·  nearest site: " + rec.nearestSite : "")
                                  : "Not taken: " + rec.noGps],
      ["Work carried out", rec.activity],
      ["Lecturer", rec.name + " (" + rec.email + ")"],
      ["Technician(s)", rec.technicians || "—"],
      ["Other staff", rec.otherStaff || "—"],
      ["Students", rec.present + " present" + (rec.registered !== "" ? " of " + rec.registered + " registered" : "")],
      ["Remarks", rec.remarks || "—"],
      ["Logged", new Date(rec.loggedAt).toLocaleString("en-GB")]
    ]);
    if (rec.flags && rec.flags.length) {
      const lines = rec.flags.map(f => k.wrap("•  " + f, TW - 24, { size: 9.5 })).flat(), h = 22 + lines.length * 12;
      k.need(h + 6);
      k.page.drawRectangle({ x: ML, y: H - k.y - h, width: TW, height: h, color: AMBER_BG });
      k.text("For the Head of Department’s attention", ML + 10, k.y + 6, { size: 10, bold: true, color: AMBER });
      lines.forEach((l, i) => k.text(l, ML + 12, k.y + 21 + i * 12, { size: 9.5 }));
      k.y += h + 12;
    }
    if (rec.comment) facts(k, [["HOD comment", rec.comment]]);
    heading(k, "Evidence and fingerprints");
    const files = (rec.files || []).map(f => [f.kind === "attendance" ? "Attendance list" : (f.kind === "work" ? "Work done " : "Students ") + f.n,
      (f.kind === "attendance" ? f.pages + " page(s)" : f.taken ? "photo taken " + nice(f.taken) : "no camera date") + "   ·   SHA-256 " + f.sha, { size: 8.5 }]);
    facts(k, files.concat([["Record hash", rec.hash || "—", { size: 8.5, bold: true }], ["Previous record", rec.prevHash || "—", { size: 8.5 }]]));
    k.need(40);
    k.wrap("The record hash is the SHA-256 fingerprint of everything submitted, including each file’s fingerprint, chained to the record before it. " +
           "Scan the QR code, or enter the verification code at " + url.split("?")[0] + ", to check this record against the Faculty register.", TW, { size: 8.5 })
      .forEach(l => { k.text(l, ML, k.y, { size: 8.5, color: GREY }); k.y += 11; });

    // attendance pages
    if (ev && ev.attendance) {
      const att = await PDFDocument.load(ev.attendance);
      const pages = await k.pdf.copyPages(att, att.getPageIndices());
      pages.forEach(p => { k.pdf.addPage(p); k.pages.push(p); });
    }
    // photos, two to a page
    const photos = ev ? ev.photos : [];
    for (let i = 0; i < photos.length; i++) {
      if (i % 2 === 0) { k.newPage(); k.text("Photos: " + rec.courseCode + ", " + (rec.session ? "session " + rec.session : "extra session") + ", " + nice(rec.dateHeld), ML, k.y, { size: 11, bold: true, color: NAVY }); k.y += 22; }
      const ph = photos[i], img = await k.pdf.embedJpg(ph.bytes);
      const boxH = (H - TOP - BOTTOM - 22 - 2 * 26) / 2, s = Math.min(TW / img.width, boxH / img.height);
      k.page.drawImage(img, { x: ML + (TW - img.width * s) / 2, y: H - k.y - img.height * s, width: img.width * s, height: img.height * s });
      k.y += img.height * s + 4;
      k.text(ph.label + "   ·   SHA-256 " + ph.sha, ML, k.y, { size: 7.5, color: GREY });
      k.y += boxH - img.height * s + 22;
    }
    k.footer(rec.ref + " · " + rec.courseCode + " · " + nice(rec.dateHeld));
    return k.pdf.save();
  }

  // A sheet to print before the practical.
  async function blankSheet(info) {
    const k = await start("Attendance sheet " + info.courseCode);
    const rows = Math.max(info.students || 0, 10) + 5, perPage = 26;
    for (let p = 0; p * perPage < rows; p++) {
      k.newPage();
      k.header("PRACTICAL ATTENDANCE SHEET");
      facts(k, [["Course unit", info.courseCode + " – " + info.courseTitle], ["Class", info.classes || "—"],
                ["Session", info.session + (info.title ? ": " + info.title : "")], ["Lecturer", info.name], ["Date / time", "_____ / _____ / 20____        from ______ to ______"],
                ["Venue", "__________________________________________"]]);
      const cols = [[ML, 26, "No."], [ML + 26, 190, "Student name"], [ML + 216, 120, "Registration no."], [ML + 336, TW - 336, "Signature"]], rh = 19.5;
      k.page.drawRectangle({ x: ML, y: H - k.y - rh, width: TW, height: rh, color: rgb(0.93, 0.94, 0.96) });
      cols.forEach(c => k.text(c[2], c[0] + 4, k.y + 5, { size: 9, bold: true }));
      k.y += rh;
      for (let r = p * perPage; r < Math.min(rows, (p + 1) * perPage); r++) {
        k.page.drawLine({ start: { x: ML, y: H - k.y - rh }, end: { x: MR, y: H - k.y - rh }, thickness: 0.5, color: LINE });
        cols.forEach(c => k.page.drawLine({ start: { x: c[0], y: H - k.y }, end: { x: c[0], y: H - k.y - rh }, thickness: 0.5, color: LINE }));
        k.page.drawLine({ start: { x: MR, y: H - k.y }, end: { x: MR, y: H - k.y - rh }, thickness: 0.5, color: LINE });
        k.text(String(r + 1), ML + 5, k.y + 5, { size: 9, color: GREY });
        k.y += rh;
      }
    }
    k.y += 12; k.need(60);
    k.text("Students present: ________      Lecturer’s signature: ______________________      Technician’s signature: ______________________", ML, k.y, { size: 9 });
    k.y += 18;
    k.text("After the practical, photograph every page and attach it when you log the practical as completed (" + new URL("log.html", location.href).toString().split("?")[0] + ").", ML, k.y, { size: 8.5, color: GREY });
    k.footer(info.practicalRef + " · " + info.courseCode + " · attendance sheet");
    return k.pdf.save();
  }

  window.LOG_PDF = { record, blankSheet };
})();
