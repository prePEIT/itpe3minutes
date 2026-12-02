// ==UserScript==
// @name         인스타 사진·동영상 모으기
// @namespace    igc.personal
// @version      2.0.0
// @description  인스타그램 게시물의 사진 여러 장과 동영상을 한 번에 ZIP·PDF·mp4로 저장
// @match        https://www.instagram.com/*
// @match        https://instagram.com/*
// @grant        none
// @run-at       document-idle
// @noframes
// @updateURL    https://raw.githubusercontent.com/prePEIT/itpe3minutes/main/instagram-saver.user.js
// @downloadURL  https://raw.githubusercontent.com/prePEIT/itpe3minutes/main/instagram-saver.user.js
// ==/UserScript==
(() => {
async function igcRun() {
  "use strict";
  if (!/(^|\.)instagram\.com$/.test(location.hostname)) { alert("인스타그램 게시물 화면에서 눌러 주세요."); return; }
  if (window.__igcPanel) { try { window.__igcPanel.remove(); } catch (e) {} }

  // ---------- small helpers ----------
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const h = (tag, css, text) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (text != null) e.textContent = text; return e; };
  const keyOf = (u) => { try { return new URL(u, location.href).pathname; } catch (e) { return u; } };
  const pad = (n) => String(n).padStart(2, "0");
  const AL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  // in a Firefox add-on, requests must go out as the page itself
  const pfetch = (typeof content !== "undefined" && content && typeof content.fetch === "function") ? content.fetch.bind(content) : window.fetch.bind(window);
  const narrow = innerWidth < 600;

  // ---------- panel (bottom sheet on a phone, corner card on a PC) ----------
  const panel = h("div", (narrow
    ? "left:8px;right:8px;bottom:8px;max-height:75vh;border-radius:18px;font-size:15px;"
    : "top:16px;right:16px;width:330px;max-height:calc(100vh - 32px);border-radius:14px;font-size:14px;")
    + "position:fixed;z-index:2147483647;overflow:auto;background:#fff;color:#111;box-shadow:0 10px 40px rgba(0,0,0,.35);font-family:-apple-system,'Malgun Gothic','Apple SD Gothic Neo',sans-serif;line-height:1.5;padding:14px;box-sizing:border-box;text-align:left");
  window.__igcPanel = panel;
  const head = h("div", "display:flex;align-items:center;gap:8px;margin-bottom:6px");
  const title = h("b", "flex:1;font-size:16px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap", "인스타 사진 모으기");
  const close = h("button", "border:0;background:#f0f0f0;border-radius:50%;width:36px;height:36px;font-size:20px;line-height:1;cursor:pointer;color:#444;flex:none", "×");
  close.onclick = () => panel.remove();
  head.append(title, close);
  const status = h("div", "color:#444;margin-bottom:8px", "찾는 중…");
  const grid = h("div", "display:grid;grid-template-columns:repeat(" + (narrow ? 3 : 4) + ",1fr);gap:4px;margin-bottom:6px");
  const tip = h("div", "font-size:12px;color:#888;margin-bottom:10px;display:none", "하나만 받으려면 그 칸을 누르세요.");
  const btnCss = "border:0;border-radius:12px;padding:0;min-height:" + (narrow ? 50 : 42) + "px;font:inherit;font-weight:700;cursor:pointer;color:#fff;";
  const vidBtn = h("button", btnCss + "display:none;width:100%;margin-bottom:8px;background:#e1306c", "동영상 저장 (mp4)");
  const btns = h("div", "display:flex;gap:8px");
  const zipBtn = h("button", btnCss + "flex:1;background:#0095f6", "ZIP 저장");
  const pdfBtn = h("button", btnCss + "flex:1;background:#111", "PDF 저장");
  btns.append(zipBtn, pdfBtn);
  const note = h("div", "font-size:12px;color:#888;margin-top:8px", "");
  const all = [vidBtn, zipBtn, pdfBtn];
  const lock = (on) => all.forEach((b) => { b.disabled = on; b.style.opacity = on ? ".4" : "1"; });
  lock(true);
  panel.append(head, status, grid, tip, vidBtn, btns, note);
  document.body.append(panel);
  const say = (t, bad) => { status.textContent = t; status.style.color = bad ? "#c62828" : "#444"; };

  // ---------- which post? ----------
  const codeFrom = (p) => { const m = (p || "").match(/\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]{5,})/); return m ? m[1] : null; };
  function centerArticle() {
    let best = null, bestD = 1e9;
    for (const a of document.querySelectorAll("article")) {
      const r = a.getBoundingClientRect(); if (r.height < 50) continue;
      if (r.top < innerHeight / 2 && r.bottom > innerHeight / 2) return a;
      const d = Math.abs((r.top + r.bottom) / 2 - innerHeight / 2);
      if (d < bestD) { bestD = d; best = a; }
    }
    return best;
  }
  const dialog = [...document.querySelectorAll('div[role="dialog"]')].filter((d) => d.getBoundingClientRect().width > 300 && !panel.contains(d)).pop() || null;
  let code = codeFrom(location.pathname), feedArticle = null;
  if (!code) {
    feedArticle = centerArticle();
    if (feedArticle) for (const a of feedArticle.querySelectorAll('a[href*="/p/"],a[href*="/reel/"]')) { code = codeFrom(a.getAttribute("href")); if (code) break; }
  }

  // ---------- way 1: Instagram's own post data (all slides, original size, videos too) ----------
  const bestUrl = (c) => (c && c.length ? c.slice().sort((a, b) => ((b.width || 0) * (b.height || 0)) - ((a.width || 0) * (a.height || 0)))[0].url : null);
  async function fromApi(sc) {
    let id = 0n; for (const ch of sc.slice(0, 11)) { const v = AL.indexOf(ch); if (v < 0) throw 0; id = id * 64n + BigInt(v); }
    const r = await pfetch("/api/v1/media/" + id + "/info/", { credentials: "include", headers: { "X-IG-App-ID": "936619743392459", "X-Requested-With": "XMLHttpRequest" } });
    if (!r.ok) throw new Error("api " + r.status);
    const it = ((await r.json()).items || [])[0]; if (!it) throw new Error("no item");
    const list = it.carousel_media && it.carousel_media.length ? it.carousel_media : [it];
    const items = list.map((m) => ({ img: bestUrl(m.image_versions2 && m.image_versions2.candidates), video: m.video_versions && m.video_versions.length ? bestUrl(m.video_versions) : null })).filter((x) => x.img || x.video);
    if (!items.length) throw new Error("empty");
    return { user: it.user && it.user.username, items };
  }

  // ---------- way 2: page through the carousel on screen ----------
  function srcOf(img) {
    const ss = img.getAttribute("srcset");
    if (ss) {
      let best = null, bw = -1;
      ss.split(",").forEach((part) => { const [u, w] = part.trim().split(/\s+/); const n = parseFloat(w) || 0; if (u && n > bw) { bw = n; best = u; } });
      if (best) return best;
    }
    return img.currentSrc || img.src;
  }
  const isMedia = (el) => {
    if (panel.contains(el)) return false;
    if (el.tagName === "VIDEO") return true;
    if (/프로필 사진|profile picture/i.test(el.alt || "")) return false;
    const r = el.getBoundingClientRect();
    return r.width >= 200 || el.naturalWidth >= 300;
  };
  async function fromPage() {
    const scope = dialog || feedArticle || document.querySelector("main") || document.body;
    const onScreen = (e) => { const r = e.getBoundingClientRect(), cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2; return r.width > 150 && cx > 0 && cx < innerWidth && cy > 0 && cy < innerHeight; };
    const media = () => [...scope.querySelectorAll("img,video")].filter(isMedia);
    const first = media().find(onScreen) || media().find((e) => e.getBoundingClientRect().width > 150);
    if (!first) throw new Error("no media");
    const box = first.closest("ul") || first.parentElement;
    const fr = first.getBoundingClientRect();
    const view = { left: Math.max(0, fr.left), right: Math.min(innerWidth, fr.right), top: Math.max(0, fr.top), bottom: Math.min(innerHeight, fr.bottom) };
    const seen = new Map();
    const collect = () => {
      for (const el of box.querySelectorAll("img,video")) {
        if (!isMedia(el) && el !== first) continue;
        let img, video = null, stuck = false;
        if (el.tagName === "VIDEO") {
          img = el.getAttribute("poster");
          const s = el.currentSrc || el.src || "";
          if (/^https?:/.test(s)) video = s; else stuck = true;
          if (!img && !video) continue;
        } else img = srcOf(el);
        if (img && img.startsWith("data:")) continue;
        const k = keyOf(img || video); if (!seen.has(k)) seen.set(k, { img, video, stuck });
      }
    };
    // the carousel's own arrows sit on top of the picture; the pop-up's "next post" arrows do not
    const findBtn = (labels) => {
      const sel = labels.map((l) => 'button[aria-label="' + l + '"],[role="button"][aria-label="' + l + '"],svg[aria-label="' + l + '"]').join(",");
      let el = box;
      for (let i = 0; i < 14 && el; i++, el = el.parentElement) {
        for (const c of el.querySelectorAll(sel)) {
          const b = c.closest("button,[role=button]") || c, r = b.getBoundingClientRect();
          const cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
          if (r.width && cx > view.left - 4 && cx < view.right + 4 && cy > view.top - 4 && cy < view.bottom + 4) return b;
        }
        if (el === scope) break;
      }
      return null;
    };
    for (let n = 0; n < 40; n++) { const b = findBtn(["이전", "Go back", "Previous"]); if (!b) break; b.click(); say("첫 장으로 돌아가는 중…"); await sleep(350); }
    collect();
    for (let n = 0, idle = 0; n < 40 && idle < 2; n++) {
      const b = findBtn(["다음", "Next"]); if (!b) break;
      const before = seen.size;
      b.click(); say("넘기면서 찾는 중… " + seen.size + "개");
      await sleep(450); collect();
      idle = seen.size > before ? 0 : idle + 1;   // nothing new twice in a row: the end, or not the carousel's arrow
    }
    const userA = scope.querySelector('header a[href^="/"]');
    return { user: userA ? userA.getAttribute("href").replace(/\//g, "") : null, items: [...seen.values()] };
  }

  let post = null, how = "";
  if (code) { try { post = await fromApi(code); how = "원본 크기"; } catch (e) { post = null; } }
  if (!post) { try { post = await fromPage(); how = "화면에서 가져옴"; } catch (e) { post = null; } }
  if (!post || !post.items.length) { say("이 화면에서 게시물을 찾지 못했어요. 게시물을 눌러 크게 연 다음 다시 눌러 주세요.", true); return; }

  const items = post.items;
  const user = (post.user || "instagram").replace(/[^\w.-]/g, "");
  const base = user + "_" + (code || new Date().toISOString().slice(0, 10));
  const nVid = items.filter((x) => x.video).length, nStuck = items.filter((x) => x.stuck).length, nImg = items.length - nVid - nStuck;
  title.textContent = "@" + user;
  const parts = [];
  if (nImg) parts.push("사진 " + nImg + "장");
  if (nVid + nStuck) parts.push("동영상 " + (nVid + nStuck) + "개");
  say(parts.join(" · ") + " · " + how);

  // ---------- download pieces ----------
  const cache = new Map();
  async function grab(url) {
    if (cache.has(url)) return cache.get(url);
    const r = await pfetch(url, { credentials: "omit" });
    if (!r.ok) throw new Error("http " + r.status);
    const b = await r.blob(); cache.set(url, b); return b;
  }
  const extOf = (b, fb) => ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "video/mp4": "mp4" }[b.type] || fb);
  function saveBlob(blob, name) {
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.rel = "noopener";
    document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 60000);
  }
  async function toJpeg(blob) {
    const bmp = await createImageBitmap(blob);
    const c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height;
    const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0);
    const jb = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.95));
    return { bytes: new Uint8Array(await jb.arrayBuffer()), w: c.width, h: c.height };
  }

  // ---------- ZIP (no compression; pictures and videos are already compressed) ----------
  const CRC = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; }
  const crc32 = (b) => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  function makeZip(files) {
    const enc = new TextEncoder(), d = new Date(), out = [], cen = [];
    const dt = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(), tm = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    let off = 0, clen = 0;
    for (const f of files) {
      const nm = enc.encode(f.name), crc = crc32(f.data), sz = f.data.length;
      const l = new DataView(new ArrayBuffer(30));
      l.setUint32(0, 0x04034b50, true); l.setUint16(4, 20, true); l.setUint16(6, 0x0800, true); l.setUint16(10, tm, true); l.setUint16(12, dt, true);
      l.setUint32(14, crc, true); l.setUint32(18, sz, true); l.setUint32(22, sz, true); l.setUint16(26, nm.length, true);
      out.push(l.buffer, nm, f.data);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(12, tm, true); c.setUint16(14, dt, true);
      c.setUint32(16, crc, true); c.setUint32(20, sz, true); c.setUint32(24, sz, true); c.setUint16(28, nm.length, true); c.setUint32(42, off, true);
      cen.push(c.buffer, nm); clen += 46 + nm.length;
      off += 30 + nm.length + sz;
    }
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, clen, true); e.setUint32(16, off, true);
    return new Blob([...out, ...cen, e.buffer], { type: "application/zip" });
  }

  // ---------- PDF (one picture per page, page = picture size) ----------
  function makePdf(imgs) {
    const enc = new TextEncoder(), chunks = [], offs = []; let len = 0;
    const put = (x) => { const b = typeof x === "string" ? enc.encode(x) : x; chunks.push(b); len += b.length; };
    const obj = (i, fn) => { offs[i] = len; put(i + " 0 obj\n"); fn(); put("\nendobj\n"); };
    put("%PDF-1.4\n"); put(new Uint8Array([37, 226, 227, 207, 211, 10]));
    obj(1, () => put("<< /Type /Catalog /Pages 2 0 R >>"));
    obj(2, () => put("<< /Type /Pages /Kids [" + imgs.map((_, i) => (3 + 3 * i) + " 0 R").join(" ") + "] /Count " + imgs.length + " >>"));
    imgs.forEach((im, i) => {
      const p = 3 + 3 * i, pw = +(im.w * 0.75).toFixed(2), ph = +(im.h * 0.75).toFixed(2), cs = "q " + pw + " 0 0 " + ph + " 0 0 cm /Im0 Do Q";
      obj(p, () => put("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + pw + " " + ph + "] /Resources << /XObject << /Im0 " + (p + 2) + " 0 R >> >> /Contents " + (p + 1) + " 0 R >>"));
      obj(p + 1, () => put("<< /Length " + cs.length + " >>\nstream\n" + cs + "\nendstream"));
      obj(p + 2, () => { put("<< /Type /XObject /Subtype /Image /Width " + im.w + " /Height " + im.h + " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + im.bytes.length + " >>\nstream\n"); put(im.bytes); put("\nendstream"); });
    });
    const total = 3 + 3 * imgs.length, xref = len;
    let x = "xref\n0 " + total + "\n0000000000 65535 f \n";
    for (let i = 1; i < total; i++) x += String(offs[i]).padStart(10, "0") + " 00000 n \n";
    put(x + "trailer\n<< /Size " + total + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n");
    return new Blob(chunks, { type: "application/pdf" });
  }

  // one item as a file: the video if there is one, otherwise the picture
  async function fileOf(it, i) {
    const n = base + "_" + pad(i + 1);
    if (it.video) { const vb = await grab(it.video); return { name: n + "." + extOf(vb, "mp4"), blob: vb }; }
    const b = await grab(it.img); return { name: n + "." + extOf(b, "jpg"), blob: b };
  }
  function blocked() {
    say("자동 저장이 막혔어요. 사진을 길게 누르거나 우클릭해서 저장해 주세요.", true);
    grid.style.gridTemplateColumns = "1fr";
    grid.querySelectorAll("img").forEach((im) => { im.style.objectFit = "contain"; im.parentElement.style.aspectRatio = "auto"; });
  }
  let busy = false;
  async function job(label, fn) {
    if (busy) return; busy = true; lock(true);
    try { await fn(); } catch (e) { console.warn("[인스타 사진 모으기]", label, e); blocked(); }
    busy = false; lock(false);
  }

  // tiles: tap one to save just that one
  items.forEach((it, i) => {
    const f = h("button", "position:relative;aspect-ratio:4/5;background:#ddd;border:0;padding:0;border-radius:6px;overflow:hidden;cursor:pointer");
    if (it.img) { const im = h("img", "width:100%;height:100%;object-fit:cover;display:block"); im.src = it.img; im.alt = ""; f.append(im); }
    f.append(h("span", "position:absolute;left:4px;bottom:3px;font-size:12px;font-weight:700;color:#fff;text-shadow:0 0 3px #000", (it.video || it.stuck ? "▶ " : "") + (i + 1)));
    f.onclick = () => {
      if (it.stuck) { say(i + 1 + "번 동영상은 이 화면에서 받을 수 없어요. 게시물을 눌러 크게 연 뒤 다시 시도해 주세요.", true); return; }
      job("one", async () => { say((i + 1) + "번 받는 중…"); const f1 = await fileOf(it, i); saveBlob(f1.blob, f1.name); say("저장했어요: " + f1.name); });
    };
    grid.append(f);
  });
  tip.style.display = items.length > 1 ? "block" : "none";
  const onlyVideo = items.length === 1 && (items[0].video || items[0].stuck);
  if (nVid) { vidBtn.style.display = "block"; vidBtn.textContent = nVid > 1 ? "동영상 " + nVid + "개 모두 저장 (mp4)" : "동영상 저장 (mp4)"; }
  if (onlyVideo) btns.style.display = "none";
  note.textContent = onlyVideo ? "" : "ZIP은 사진·동영상 파일 그대로, PDF는 사진 한 장이 한 페이지예요(동영상은 표지 사진).";
  if (nStuck && !nVid) note.textContent = "이 화면에서는 동영상을 받을 수 없어요. 게시물을 눌러 크게 연 뒤(주소에 /p/ 또는 /reel/) 다시 눌러 주세요.";
  lock(false);

  vidBtn.onclick = () => job("video", async () => {
    let k = 0;
    for (let i = 0; i < items.length; i++) {
      if (!items[i].video) continue;
      say("동영상 받는 중… " + (++k) + " / " + nVid);
      const f1 = await fileOf(items[i], i); saveBlob(f1.blob, f1.name);
      if (k < nVid) await sleep(900);
    }
    say("동영상 " + nVid + "개를 저장했어요.");
  });
  zipBtn.onclick = () => job("zip", async () => {
    const files = [];
    for (let i = 0; i < items.length; i++) {
      if (items[i].stuck && !items[i].img) continue;
      say("ZIP 만드는 중… " + (i + 1) + " / " + items.length);
      const it = items[i].stuck ? { img: items[i].img } : items[i];
      const f1 = await fileOf(it, i); files.push({ name: f1.name, data: new Uint8Array(await f1.blob.arrayBuffer()) });
    }
    saveBlob(makeZip(files), base + ".zip"); say("저장했어요: " + base + ".zip (" + files.length + "개)");
  });
  pdfBtn.onclick = () => job("pdf", async () => {
    const pages = [];
    for (let i = 0; i < items.length; i++) {
      if (!items[i].img) continue;
      say("PDF 만드는 중… " + (i + 1) + " / " + items.length);
      pages.push(await toJpeg(await grab(items[i].img)));
    }
    saveBlob(makePdf(pages), base + ".pdf"); say("저장했어요: " + base + ".pdf (" + pages.length + "쪽)");
  });
}

  // a floating save button that is always there on Instagram
  function addButton() {
    if (document.getElementById("__igcBtn") || !document.body) return;
    const narrow = innerWidth < 600;
    const b = document.createElement("button");
    b.id = "__igcBtn"; b.type = "button"; b.title = "이 게시물 사진·동영상 저장"; b.setAttribute("aria-label", "이 게시물 사진·동영상 저장");
    b.textContent = "⬇";
    b.style.cssText = "position:fixed;right:14px;bottom:" + (narrow ? 84 : 24) + "px;z-index:2147483646;width:54px;height:54px;border-radius:50%;border:0;background:#e1306c;color:#fff;font-size:26px;line-height:54px;text-align:center;padding:0;box-shadow:0 4px 16px rgba(0,0,0,.35);cursor:pointer;opacity:.92";
    b.onclick = () => igcRun();
    document.body.append(b);
  }
  setInterval(() => {
    addButton();
    const b = document.getElementById("__igcBtn");
    if (b) b.style.display = window.__igcPanel && document.body.contains(window.__igcPanel) ? "none" : "block";
  }, 700);
  addButton();
})();
