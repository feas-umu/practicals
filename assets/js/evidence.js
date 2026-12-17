/* Evidence for a practical log, prepared on the phone or computer before upload:
   - fingerprints (SHA-256) of every original file and of what is uploaded;
   - the camera's own date and GPS from each photo (EXIF), read before the photo is resized;
   - photos resized to at most 1600 px, with a strip burnt into the bottom: course, session, class, when the
     photo was taken and where the phone was, so a photo can't be reused unnoticed for another practical;
   - a "similarity key" (8×8 average hash) so the register can flag near-identical photos;
   - the attendance list (photos and/or PDFs) combined into one A4 PDF with a footer on every page. */
(function () {
  "use strict";
  const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
  async function sha256(data) { return hex(await crypto.subtle.digest("SHA-256", data instanceof ArrayBuffer ? data : data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength))); }
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const nice = iso => { const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/); return m ? +m[3] + " " + MON[+m[2] - 1] + " " + m[1] + (m[4] ? " " + m[4] + ":" + m[5] : "") : ""; };

  /* ---------- EXIF: DateTimeOriginal and GPS ---------- */
  function exif(buf) {
    const out = { taken: "", gps: "" };
    try {
      const v = new DataView(buf);
      if (v.getUint16(0) !== 0xFFD8) return out;
      let p = 2;
      while (p + 4 < v.byteLength) {
        const marker = v.getUint16(p), len = v.getUint16(p + 2);
        if (marker === 0xFFE1 && v.getUint32(p + 4) === 0x45786966) return Object.assign(out, tiff(v, p + 10));
        if ((marker & 0xFF00) !== 0xFF00 || marker === 0xFFDA) break;
        p += 2 + len;
      }
    } catch (e) { /* no usable EXIF */ }
    return out;
  }
  function tiff(v, t) {
    const le = v.getUint16(t) === 0x4949, u16 = o => v.getUint16(t + o, le), u32 = o => v.getUint32(t + o, le);
    const ifd = o => { const n = u16(o), tags = {}; for (let i = 0; i < n; i++) { const e = o + 2 + i * 12; tags[u16(e)] = { type: u16(e + 2), count: u32(e + 4), at: e + 8 }; } return tags; };
    const ascii = e => { const off = e.count > 4 ? u32(e.at) : e.at; let s = ""; for (let i = 0; i < e.count - 1; i++) s += String.fromCharCode(v.getUint8(t + off + i)); return s; };
    const rats = e => { const off = u32(e.at), r = []; for (let i = 0; i < e.count; i++) r.push(u32(off + i * 8) / (u32(off + i * 8 + 4) || 1)); return r; };
    const res = {};
    const i0 = ifd(u32(4));
    let dt = "";
    if (i0[0x8769]) { const ex = ifd(u32(i0[0x8769].at)); if (ex[0x9003]) dt = ascii(ex[0x9003]); }
    if (!dt && i0[0x0132]) dt = ascii(i0[0x0132]);
    const m = dt.match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/);
    if (m && m[1] !== "0000") res.taken = m[1] + "-" + m[2] + "-" + m[3] + "T" + m[4] + ":" + m[5] + ":" + m[6];
    if (i0[0x8825]) {
      const g = ifd(u32(i0[0x8825].at));
      if (g[2] && g[4]) {
        const dms = a => a[0] + a[1] / 60 + a[2] / 3600;
        let lat = dms(rats(g[2])), lng = dms(rats(g[4]));
        if (g[1] && ascii(Object.assign({}, g[1], { count: 2 })) === "S") lat = -lat;
        if (g[3] && ascii(Object.assign({}, g[3], { count: 2 })) === "W") lng = -lng;
        if (isFinite(lat) && isFinite(lng) && (lat || lng)) res.gps = lat.toFixed(6) + "," + lng.toFixed(6);
      }
    }
    return res;
  }

  /* ---------- images ---------- */
  async function decode(file) {
    if (window.createImageBitmap) { try { return await createImageBitmap(file, { imageOrientation: "from-image" }); } catch (e) { /* fall back */ } }
    const url = URL.createObjectURL(file);
    try {
      const img = new Image(); img.src = url; await img.decode(); return img;
    } catch (e) { throw new Error("“" + file.name + "” is not a photo this browser can open. Use a JPEG or PNG photo."); }
    finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
  }
  const toBlob = (canvas, q) => new Promise(res => canvas.toBlob(res, "image/jpeg", q));
  function akey(img) {
    const c = document.createElement("canvas"); c.width = c.height = 8;
    const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(img, 0, 0, 8, 8);
    const d = x.getImageData(0, 0, 8, 8).data, g = [];
    for (let i = 0; i < 64; i++) g.push(d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114);
    const mean = g.reduce((a, b) => a + b, 0) / 64;
    let h = "";
    for (let i = 0; i < 64; i += 4) h += ((g[i] > mean) << 3 | (g[i + 1] > mean) << 2 | (g[i + 2] > mean) << 1 | (g[i + 3] > mean)).toString(16);
    return h;
  }

  // A photo of the work or of the students. stamp = { line1, gps, loggedAt }.
  async function photo(file, stamp) {
    if (!/^image\//.test(file.type) && !/\.(jpe?g|png|heic|webp)$/i.test(file.name)) throw new Error("“" + file.name + "” is not a photo.");
    const orig = await file.arrayBuffer();
    const meta = exif(orig);
    const img = await decode(file);
    const w0 = img.width, h0 = img.height, k = Math.min(1, 1600 / Math.max(w0, h0)), w = Math.round(w0 * k), h = Math.round(h0 * k);
    const band = Math.max(34, Math.round(Math.max(w, h) * 0.045));
    const c = document.createElement("canvas"); c.width = w; c.height = h + band;
    const x = c.getContext("2d");
    x.drawImage(img, 0, 0, w, h);
    x.fillStyle = "#13294b"; x.fillRect(0, h, w, band);
    x.fillStyle = "#f5c400"; x.fillRect(0, h, w, 2);
    const fs = Math.round(band * 0.34);
    x.font = "600 " + fs + "px Archivo, Arial, sans-serif"; x.fillStyle = "#ffffff"; x.textBaseline = "top";
    const l2 = "Photo taken: " + (meta.taken ? nice(meta.taken) : "no camera date") + "   ·   Phone at: " + stamp.gps + "   ·   Logged: " + stamp.loggedAt;
    const fit = (t, y) => { let s = t; while (s.length > 10 && x.measureText(s).width > w - 16) s = s.slice(0, -2); x.fillText(s === t ? t : s + "…", 8, y); };
    fit(stamp.line1, h + Math.round(band * 0.12));
    x.font = fs + "px Archivo, Arial, sans-serif";
    fit(l2, h + Math.round(band * 0.54));
    let blob = await toBlob(c, 0.8);
    if (blob.size > 2.8 * 1048576) blob = await toBlob(c, 0.6);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const key = akey(img);
    if (img.close) img.close();
    return { bytes, sha: await sha256(bytes), size: bytes.length, src: [await sha256(orig)], taken: meta.taken, gps: meta.gps, akey: key,
             thumb: URL.createObjectURL(blob), name: file.name };
  }

  // Attendance list: photos and/or PDFs → one A4 PDF. footer = text for the bottom of every page.
  async function attendance(files, footer) {
    const { PDFDocument, rgb, StandardFonts } = PDFLib;
    const pdf = await PDFDocument.create();
    const src = [];
    for (const f of files) {
      const buf = await f.arrayBuffer();
      src.push(await sha256(buf));
      if (f.type === "application/pdf" || /\.pdf$/i.test(f.name)) {
        let doc;
        try { doc = await PDFDocument.load(buf, { ignoreEncryption: false, updateMetadata: false }); }
        catch (e) { throw new Error("“" + f.name + "” can’t be opened (it may be password-protected). Scan or photograph the list instead."); }
        // each page is drawn flat onto an A4 page: any size is normalised and links, forms or scripts are left behind
        const emb = await pdf.embedPdf(doc, doc.getPageIndices());
        emb.forEach(ep => {
          const W = 595.32, H = 841.92, m = 24, sc = Math.min((W - 2 * m) / ep.width, (H - 2 * m - 18) / ep.height);
          pdf.addPage([W, H]).drawPage(ep, { x: (W - ep.width * sc) / 2, y: m + 18 + (H - 2 * m - 18 - ep.height * sc) / 2, width: ep.width * sc, height: ep.height * sc });
        });
      } else {
        const img = await decode(f);
        const k = Math.min(1, 2000 / Math.max(img.width, img.height)), c = document.createElement("canvas");
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        if (img.close) img.close();
        const jpg = await pdf.embedJpg(new Uint8Array(await (await toBlob(c, 0.75)).arrayBuffer()));
        const W = 595.32, H = 841.92, m = 24, s = Math.min((W - 2 * m) / jpg.width, (H - 2 * m - 18) / jpg.height);
        const page = pdf.addPage([W, H]);
        page.drawImage(jpg, { x: (W - jpg.width * s) / 2, y: m + 18 + (H - 2 * m - 18 - jpg.height * s) / 2, width: jpg.width * s, height: jpg.height * s });
      }
      if (pdf.getPageCount() > window.REQ_CONFIG.EVIDENCE.MAX_ATTENDANCE_PAGES) throw new Error("The attendance list can have at most " + window.REQ_CONFIG.EVIDENCE.MAX_ATTENDANCE_PAGES + " pages.");
    }
    const font = await pdf.embedFont(StandardFonts.Helvetica), n = pdf.getPageCount();
    pdf.getPages().forEach((p, i) => {
      const t = footer + "  ·  page " + (i + 1) + " of " + n, { width } = p.getSize();
      p.drawRectangle({ x: 0, y: 0, width, height: 16, color: rgb(1, 1, 1) });
      p.drawText(t.replace(/[^\x20-\x7E·–]/g, "").replace(/[·–]/g, "-"), { x: 24, y: 5, size: 7.5, font, color: rgb(0.3, 0.33, 0.4) });
    });
    pdf.setTitle("Attendance list"); pdf.setProducer("FEAS practicals register");
    const bytes = await pdf.save();
    return { bytes, sha: await sha256(bytes), size: bytes.length, pages: n, src };
  }

  window.EVID = { exif, sha256, photo, attendance, nice };
})();
