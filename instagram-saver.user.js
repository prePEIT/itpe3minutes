// ==UserScript==
// @name         인스타·쓰레드·페이스북·네이버·웹페이지 사진·동영상 모으기
// @namespace    igc.personal
// @version      3.10.0
// @description  인스타그램·쓰레드·페이스북 게시물, 네이버 블로그/카페/뉴스의 사진과 동영상을 한 번에 ZIP·PDF·JPG·PNG·mp4로 저장
// @match        https://www.instagram.com/*
// @match        https://instagram.com/*
// @match        https://*.naver.com/*
// @match        https://www.threads.com/*
// @match        https://threads.com/*
// @match        https://www.threads.net/*
// @match        https://threads.net/*
// @match        https://*.facebook.com/*
// @match        https://facebook.com/*
// @match        *://*/*
// @require      https://cdn.jsdelivr.net/npm/mux.js@7.1.0/dist/mux.min.js
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @grant        GM_registerMenuCommand
// @connect      pstatic.net
// @connect      naver.com
// @connect      naver.net
// @connect      cdninstagram.com
// @connect      fbcdn.net
// @connect      facebook.com
// @connect      *
// @run-at       document-idle
// @updateURL    https://raw.githubusercontent.com/prePEIT/itpe3minutes/main/instagram-saver.user.js
// @downloadURL  https://raw.githubusercontent.com/prePEIT/itpe3minutes/main/instagram-saver.user.js
// ==/UserScript==
(() => {
async function igcRun() {
  "use strict";
  const IG_HOST = /(^|\.)instagram\.com$/, NV_HOST = /(^|\.)naver\.com$/, TH_HOST = /(^|\.)threads\.(com|net)$/, FB_HOST = /(^|\.)facebook\.com$/, PSTATIC = /(^|\.)pstatic\.net$/;
  const FB_WWW = "https://www.facebook.com";
  const site = IG_HOST.test(location.hostname) ? "ig" : NV_HOST.test(location.hostname) ? "naver" : TH_HOST.test(location.hostname) ? "threads" : FB_HOST.test(location.hostname) ? "fb" : "web";
  if (window.__igcPanel) { try { window.__igcPanel.remove(); } catch (e) {} }

  // ---------- small helpers ----------
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const h = (tag, css, text) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (text != null) e.textContent = text; return e; };
  const keyOf = (u) => { try { return new URL(u, location.href).pathname; } catch (e) { return u; } };
  const pad = (n) => String(n).padStart(2, "0");
  const AL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  // a short record of what happened, for the "문제 보고 복사" button
  const LOG = [];
  const log = (...a) => { const line = a.map((x) => (typeof x === "string" ? x : x instanceof Error ? x.message : JSON.stringify(x))).join(" "); LOG.push(line.slice(0, 400)); if (LOG.length > 200) LOG.shift(); };
  // in a Firefox add-on, requests must go out as the page itself
  const pageWin = typeof unsafeWindow !== "undefined" ? unsafeWindow : (typeof content !== "undefined" && content && typeof content.fetch === "function") ? content : window;
  const pfetch = pageWin.fetch.bind(pageWin);
  // Tampermonkey can fetch pictures that the page itself is not allowed to (Naver's picture servers)
  const gmx = typeof GM_xmlhttpRequest === "function" ? GM_xmlhttpRequest : (typeof GM !== "undefined" && GM && typeof GM.xmlHttpRequest === "function") ? GM.xmlHttpRequest : null;
  const gmBlob = (url) => new Promise((res, rej) => gmx({
    method: "GET", url, responseType: "blob", timeout: 120000, headers: { Referer: location.href },
    onload: (r) => (r.status >= 200 && r.status < 300 && r.response ? res(r.response) : rej(new Error("gm " + r.status))),
    onerror: () => rej(new Error("gm error")), ontimeout: () => rej(new Error("gm timeout"))
  }));
  const gmText = (url) => new Promise((res, rej) => gmx({
    method: "GET", url, timeout: 60000,
    onload: (r) => (r.status >= 200 && r.status < 300 ? res(r.responseText) : rej(new Error("gm " + r.status))),
    onerror: () => rej(new Error("gm error")), ontimeout: () => rej(new Error("gm timeout"))
  }));
  // a page of the same site, as text (Tampermonkey takes over when the browser refuses)
  async function pageText(url) {
    try { const r = await pfetch(url, { credentials: "include" }); if (!r.ok) throw new Error("http " + r.status); return await r.text(); }
    catch (e) { if (!gmx) throw e; return gmText(url); }
  }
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
  let stopped = false;
  close.onclick = () => { stopped = true; panel.remove(); };
  head.append(title, close);
  const status = h("div", "color:#444;margin-bottom:8px", "찾는 중…");
  const grid = h("div", "display:grid;grid-template-columns:repeat(" + (narrow ? 3 : 4) + ",1fr);gap:4px;margin-bottom:6px");
  const tip = h("div", "font-size:12px;color:#888;margin-bottom:10px;display:none", "하나만 받으려면 그 칸을 누르세요.");
  const btnCss = "border:0;border-radius:12px;padding:0;min-height:" + (narrow ? 50 : 42) + "px;font:inherit;font-weight:700;cursor:pointer;color:#fff;";
  const vidBtn = h("button", btnCss + "display:none;width:100%;margin-bottom:8px;background:#e1306c", "동영상 저장 (mp4)");
  const modeRow = h("label", "display:none;align-items:center;gap:8px;margin-bottom:8px;font-size:13px;color:#333");
  const frameMode = h("select", "flex:1;min-width:0;font:inherit;font-size:" + (narrow ? 15 : 13) + "px;padding:" + (narrow ? 8 : 5) + "px;border:1px solid #ccc;border-radius:8px;background:#fff;color:#111");
  [["scene", "장면이 바뀔 때마다 (추천)"], ["1", "1초마다 한 장"], ["2", "2초마다 한 장"], ["5", "5초마다 한 장"], ["cover", "표지 한 장만"]].forEach(([v, t]) => { const o = h("option", null, t); o.value = v; frameMode.append(o); });
  try { const m = localStorage.getItem("__igcFrameMode"); if (m) frameMode.value = m; } catch (e) {}
  frameMode.onchange = () => { try { localStorage.setItem("__igcFrameMode", frameMode.value); } catch (e) {} };
  modeRow.append(h("span", "flex:none;font-weight:700", "동영상 장면"), frameMode);
  const btns = h("div", "display:flex;gap:8px");
  const zipBtn = h("button", btnCss + "flex:1;background:#0095f6", "ZIP 저장");
  const pdfBtn = h("button", btnCss + "flex:1;background:#111", "PDF 저장");
  const imgBtn = h("button", btnCss + "flex:1;background:#2e7d32", "이미지 저장");
  btns.append(zipBtn, pdfBtn, imgBtn);
  const fmtRow = h("label", "display:flex;align-items:center;gap:8px;margin-bottom:8px;font-size:13px;color:#333");
  const imgFmt = h("select", frameMode.style.cssText);
  [["image/jpeg", "JPG (용량 작음, 추천)"], ["image/png", "PNG (화질 손실 없음)"]].forEach(([v, t]) => { const o = h("option", null, t); o.value = v; imgFmt.append(o); });
  try { const f = localStorage.getItem("__igcImgFmt"); if (f) imgFmt.value = f; } catch (e) {}
  imgFmt.onchange = () => { try { localStorage.setItem("__igcImgFmt", imgFmt.value); } catch (e) {} };
  fmtRow.append(h("span", "flex:none;font-weight:700", "이미지 형식"), imgFmt);
  const note = h("div", "font-size:12px;color:#888;margin-top:8px", "");
  const all = [vidBtn, zipBtn, pdfBtn, imgBtn];
  const lock = (on) => all.forEach((b) => { b.disabled = on; b.style.opacity = on ? ".4" : "1"; });
  lock(true);
  const foot = h("div", "display:flex;align-items:center;gap:8px;margin-top:8px;font-size:11px;color:#aaa");
  const report = h("button", "border:1px solid #ccc;background:#fff;color:#333;border-radius:8px;padding:6px 10px;font:inherit;font-size:12px;cursor:pointer", "문제 보고 복사");
  if (site === "web") {
    const hide = h("button", "border:1px solid #ccc;background:#fff;color:#333;border-radius:8px;padding:6px 10px;font:inherit;font-size:12px;cursor:pointer", "이 사이트에서 ⬇ 숨기기");
    hide.onclick = () => { try { localStorage.setItem("__igcHide", "1"); } catch (e) {} const b = document.getElementById("__igcBtn"); if (b) b.remove(); panel.remove(); };
    foot.append(hide);
  }
  foot.append(report, h("span", "margin-left:auto", "v3.10.0 · " + (typeof GM_xmlhttpRequest === "function" || (typeof GM !== "undefined" && GM) ? "Tampermonkey" : "북마크")));
  panel.append(head, status, grid, tip, vidBtn, modeRow, fmtRow, btns, note, foot);
  document.body.append(panel);
  const say = (t, bad) => { status.textContent = t; status.style.color = bad ? "#c62828" : "#444"; };
  report.onclick = async () => {
    const text = ["[인스타·네이버 사진 모으기 문제 보고]", "버전 v3.10.0 / " + (typeof gmx !== "undefined" && gmx ? "Tampermonkey" : "북마크"), "주소 " + location.href, "브라우저 " + navigator.userAgent, ...LOG].join("\n");
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch (e) {
      const ta = document.createElement("textarea"); ta.value = text; ta.style.cssText = "position:fixed;top:0;left:0;opacity:0"; document.body.append(ta); ta.select();
      try { ok = document.execCommand("copy"); } catch (e2) {} ta.remove();
    }
    report.textContent = ok ? "복사했어요 → Claude에게 붙여넣기" : "복사가 안 돼요";
  };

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
    const items = list.map((m) => { const video = m.video_versions && m.video_versions.length ? bestUrl(m.video_versions) : null; return { img: bestUrl(m.image_versions2 && m.image_versions2.candidates), video, stuck: !video && m.media_type === 2 }; }).filter((x) => x.img || x.video);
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

  // ---------- Naver: blog, cafe, news, post … ----------
  // bigger copies of a Naver picture: the original (no size option) first, then the widest web sizes, then as shown.
  // Blurred placeholders ("w80_blur") are never used as they are.
  function naverAlts(srcs) {
    const out = [];
    for (const u of srcs) {
      if (!u || /^(data|blob):/.test(u)) continue;
      try {
        const x = new URL(u, location.href);
        if (PSTATIC.test(x.hostname)) {
          const orig = new URL(x.href); orig.search = ""; out.push(orig.href);
          for (const t of ["w966", "w773", "w800"]) { const w = new URL(x.href); w.search = ""; w.searchParams.set("type", t); out.push(w.href); }
          if (!/blur/i.test(x.searchParams.get("type") || "")) out.push(x.href);
        } else out.push(x.href);
      } catch (e) {}
    }
    return [...new Set(out)];
  }
  async function naverVideo(vid, inkey) {
    return naverPlay("https://apis.naver.com/rmcnmv/rmcnmv/vod/play/v2.0/" + encodeURIComponent(vid) + "?key=" + encodeURIComponent(inkey));
  }
  // Naver's video player asks this address for the video files (one per quality); the best mp4 is taken
  async function naverPlay(url) {
    let j;
    try { const r = await pfetch(url, { credentials: "include" }); if (!r.ok) throw new Error("naver video " + r.status); j = await r.json(); }
    catch (e) { if (!gmx) throw e; j = JSON.parse(await gmText(url)); }
    const hgt = (v) => (v.encodingOption && v.encodingOption.height) || parseInt(v.id || (v.encodingOption && v.encodingOption.id) || "0", 10) || 0;
    const list = (j.videos && j.videos.list) || [];
    const best = list.filter((v) => v && v.source).sort((a, b) => hgt(b) - hgt(a))[0];
    const cover = j.meta && j.meta.cover && j.meta.cover.source;
    if (best) return { video: best.source, cover };
    const st = ((j.streams || []).find((x) => /hls/i.test(x.type || "") && x.source)) || null;
    if (st) {
      const u = new URL(st.source);
      for (const k of st.keys || []) if (k && k.name && k.value != null && (!k.type || /param/i.test(k.type))) u.searchParams.set(k.name, k.value);
      return { video: "hls:" + u.href, cover };
    }
    return { video: null, cover };
  }
  // ---------- HLS (.m3u8) streams: download every piece and join them into one file ----------
  // fMP4 pieces join into an mp4 directly; MPEG-TS pieces are converted to mp4 with mux.js (Tampermonkey loads it), otherwise saved as .ts
  const textCache = new Map();
  async function textOf(url) {
    if (textCache.has(url)) return textCache.get(url);
    let t;
    try { const r = await pfetch(url, { credentials: "omit" }); if (!r.ok) throw new Error("http " + r.status); t = await r.text(); }
    catch (e) { if (!gmx) throw e; t = await gmText(url); }
    textCache.set(url, t); return t;
  }
  // total length of an HLS stream in seconds (a quality list: its first quality)
  async function hlsDuration(u) {
    try {
      let t = await textOf(u), base = u;
      if (/#EXT-X-STREAM-INF/.test(t)) { const l = t.split(/\r?\n/).find((x) => x.trim() && !x.startsWith("#")); if (!l) return null; base = new URL(l.trim(), u).href; t = await textOf(base); }
      let d = 0; for (const m of t.matchAll(/#EXTINF:\s*([\d.]+)/g)) d += parseFloat(m[1]);
      return d || null;
    } catch (e) { return null; }
  }
  // short-video feeds: only the clip on screen. Its <video> plays from a blob, so the stream is recognised by its length.
  async function feedCurrent(apiHosts, playUrls) {
    const vids = [...document.querySelectorAll("video")].map((v) => {
      const r = v.getBoundingClientRect();
      const vis = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)) * Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0));
      return { v, vis };
    }).filter((x) => x.vis > 0).sort((a, b) => (b.v.paused ? 0 : 1) - (a.v.paused ? 0 : 1) || b.vis - a.vis);
    const V = vids[0] && vids[0].v;
    if (!V) return [];
    const poster = V.getAttribute("poster") || null;
    const src = V.currentSrc || V.src || "";
    if (/^https?:/.test(src) && !/\.m3u8/.test(src)) return [{ img: poster, video: src }];
    const dur = isFinite(V.duration) ? V.duration : null;
    say("보고 있는 영상을 찾는 중…");
    // candidates, cheapest first; stop as soon as one has the same length
    const tried = [];
    const pick = async (list) => {
      for (const u of list) {
        if (tried.some((t) => t.u === u)) continue;
        const d = await hlsDuration(u); tried.push({ u, d });
        if (dur && d && Math.abs(d - dur) <= 0.75) return u;
      }
      return null;
    };
    let hit = await pick(await hlsFromPage(null));
    if (!hit) for (const pu of playUrls) { try { const v = await naverPlay(pu); if (v.video && v.video.startsWith("hls:")) { hit = await pick([v.video.slice(4)]); if (hit) break; } else if (v.video && !dur) return [{ img: v.cover || poster, video: v.video }]; } catch (e) {} }
    if (!hit) { const f = await mediaFromApis(apiHosts, 15); hit = await pick(f.filter((x) => x.hls).map((x) => x.url)); if (!hit && !f.some((x) => x.hls) && f.length) return [{ img: poster, video: f[0].url }]; }
    log("feed current", "length", dur, "tried", tried.map((t) => (t.d ? t.d.toFixed(1) : "?")).join(","), hit ? "matched" : "no match");
    if (!hit && tried.length) {   // nothing with the same length: the closest one
      const best = tried.filter((t) => t.d).sort((a, b) => Math.abs(a.d - (dur || 0)) - Math.abs(b.d - (dur || 0)))[0] || tried[tried.length - 1];
      hit = best.u;
    }
    return hit ? [{ img: poster, video: "hls:" + hit }] : [];
  }
  async function bytesOf(url) {
    let b; try { const r = await pfetch(url, { credentials: "omit" }); if (!r.ok) throw new Error("http " + r.status); b = await r.blob(); }
    catch (e) { if (!gmx) throw e; b = await gmBlob(url); }
    return new Uint8Array(await b.arrayBuffer());
  }
  const hlsCache = new Map();
  async function hlsBlob(url) {
    if (hlsCache.has(url)) return hlsCache.get(url);
    let txt = await textOf(url), base = url;
    if (/#EXT-X-STREAM-INF/.test(txt)) {   // a list of qualities: take the best
      const lines = txt.split(/\r?\n/); let best = null, bw = -1;
      for (let i = 0; i < lines.length; i++) if (/^#EXT-X-STREAM-INF/.test(lines[i])) {
        const b = +((lines[i].match(/BANDWIDTH=(\d+)/) || [])[1] || 0), res = +((lines[i].match(/RESOLUTION=\d+x(\d+)/) || [])[1] || 0);
        let u = lines[i + 1]; let k = i + 1; while (u !== undefined && (u.startsWith("#") || !u.trim())) u = lines[++k];
        if (u && res * 1e7 + b > bw) { bw = res * 1e7 + b; best = new URL(u.trim(), url).href; }
      }
      if (!best) throw new Error("hls: no variant");
      base = best; txt = await textOf(best);
    }
    if (/#EXT-X-KEY:METHOD=(?!NONE)/.test(txt)) throw new Error("hls: encrypted");
    const init = (txt.match(/#EXT-X-MAP:URI="([^"]+)"/) || [])[1];
    const segs = txt.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith("#")).map((l) => new URL(l.trim(), base).href);
    if (!segs.length) throw new Error("hls: empty");
    const parts = [];
    if (init) parts.push(await bytesOf(new URL(init, base).href));
    for (let i = 0; i < segs.length && !stopped; i++) { say("동영상 조각 받는 중… " + (i + 1) + " / " + segs.length); parts.push(await bytesOf(segs[i])); }
    let blob;
    const isTS = !init && parts[0] && parts[0][0] === 0x47;
    const mux = typeof muxjs !== "undefined" ? muxjs : (pageWin && pageWin.muxjs) || null;
    if (isTS && mux && mux.mp4 && mux.mp4.Transmuxer) {
      say("mp4로 바꾸는 중…");
      blob = await new Promise((res, rej) => {
        const tm = new mux.mp4.Transmuxer({ keepOriginalTimestamps: false }), out = [];
        let initSeg = null;
        tm.on("data", (seg) => { if (!initSeg) initSeg = seg.initSegment; out.push(seg.data); });
        tm.on("done", () => { if (!initSeg) return rej(new Error("hls: convert failed")); res(new Blob([initSeg, ...out], { type: "video/mp4" })); });
        try { for (const p of parts) tm.push(p); tm.flush(); } catch (e) { rej(e); }
      });
    } else blob = new Blob(parts, { type: isTS ? "video/mp2t" : "video/mp4" });
    log("hls", segs.length, "pieces", init ? "fmp4" : isTS ? (mux ? "ts->mp4" : "ts") : "?", blob.size);
    hlsCache.set(url, blob); return blob;
  }
  // HLS lists the page has loaded (newest last); lists that are only one quality of an already found list are skipped
  async function hlsFromPage(hostRe) {
    const urls = [];
    try { for (const e of performance.getEntriesByType("resource")) if (/\.m3u8(\?|$)/i.test(e.name) && (!hostRe || hostRe.test(new URL(e.name).hostname)) && !urls.includes(e.name)) urls.push(e.name); } catch (e) {}
    const keep = [], children = new Set();
    for (const u of urls) {
      if (children.has(u.split("?")[0])) continue;
      try {
        const t = await textOf(u);
        if (/#EXT-X-STREAM-INF/.test(t)) t.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith("#")).forEach((l) => children.add(new URL(l.trim(), u).href.split("?")[0]));
        keep.push(u);
      } catch (e) { log("hls list fail", u.slice(0, 120), e); }
    }
    return keep.filter((u) => !children.has(u.split("?")[0]));
  }
  // the page's own data requests (newest first) are asked again and searched for video addresses
  async function mediaFromApis(hostRe, max) {
    const found = [];
    let ents = [];
    try { ents = performance.getEntriesByType("resource").filter((e) => /^(fetch|xmlhttprequest)$/.test(e.initiatorType) && !/\.(m3u8|mpd|mp4|m4s|ts|jpe?g|png|webp|gif|js|css)(\?|$)/i.test(e.name) && hostRe.test(new URL(e.name).hostname)).sort((a, b) => b.startTime - a.startTime); } catch (e) {}
    const seenU = new Set();
    for (const e of ents) {
      if (seenU.has(e.name) || seenU.size >= (max || 15)) continue; seenU.add(e.name);
      let t = ""; try { t = await pageText(e.name); } catch (er) { continue; }
      if (!/m3u8|\.mp4/.test(t)) continue;
      const clean = t.replace(/\\u002[fF]/g, "/").replace(/\\u0026/g, "&").replace(/\\\//g, "/");
      for (const m of clean.matchAll(/https?:\/\/[^"'\s<>\\]+?\.(m3u8|mp4)(\?[^"'\s<>\\]*)?/g)) {
        const u = m[0].replace(/&amp;/g, "&");
        if (!found.some((f) => f.url === u)) found.push({ url: u, hls: m[1].toLowerCase() === "m3u8", from: e.name });
      }
    }
    log("api scan", seenU.size, "requests", found.length, "video addresses");
    return found;
  }
  // what the page has loaded, in short, for the problem report
  function mediaSummary() {
    try {
      const ents = performance.getEntriesByType("resource");
      const pick = ents.filter((e) => /\.(m3u8|mpd|mp4|m4s|m4v|ts)(\?|$)/i.test(e.name) || /vod|video|play|stream|clip|short/i.test(e.name)).slice(-25);
      log("media requests", pick.map((e) => { try { const u = new URL(e.name); return e.initiatorType + " " + u.hostname + u.pathname.slice(0, 60); } catch (er) { return "?"; } }));
      log("videos on page", [...document.querySelectorAll("video")].map((v) => (v.currentSrc || v.src || "none").slice(0, 40) + " " + Math.round(v.getBoundingClientRect().height)));
      log("frames", [...document.querySelectorAll("iframe")].map((f) => (f.src || "about").slice(0, 80)));
    } catch (e) {}
  }
  async function fromNaver() {
    // the post often sits in a frame of the same site (PC blog "mainFrame", cafe "cafe_main"), sometimes one more level down
    const docs = [];
    const walk = (d, depth) => {
      docs.push(d);
      if (depth > 2) return;
      for (const f of d.querySelectorAll("iframe")) {
        try { const cd = f.contentDocument; if (cd && cd.body && f.getBoundingClientRect().width > 250) walk(cd, depth + 1); } catch (e) {}
      }
    };
    walk(document, 0);
    const SEL = ".se-main-container, #postViewArea, .post_ct, #post-view, .se_component_wrap, #dic_area, #newsct_article, #articeBody, #articleBodyContents, .article_viewer, .ContentRenderer, #viewTypeSelector";
    const withRoots = docs.map((d) => ({ d, roots: [...d.querySelectorAll(SEL)].filter((r) => !r.parentElement || !r.parentElement.closest(SEL)) }));
    // only the documents that hold the post; the outer blog page (title picture, profile, menus) is left out
    let use = withRoots.filter((x) => x.roots.length);
    if (!use.length) use = withRoots.map((x) => ({ d: x.d, roots: [x.d.body] }));
    log("naver docs", docs.map((d) => { try { return d.location.href.slice(0, 120); } catch (e) { return "?"; } }), "post docs", use.length, "roots", use.map((x) => x.roots.map((r) => r.className || r.id).join("|")));
    const out = [], seen = new Set(); let title = null, blogId = null, logNo = null;
    const add = (it) => { const k = keyOf((it.alts && it.alts[0]) || it.img || it.video || ""); if (!k || seen.has(k)) return; seen.add(k); out.push(it); };
    for (const { d, roots } of use) {
      for (const root of roots) {
        const blog = !!root.closest(".se-main-container, #postViewArea, .post_ct") || !!root.querySelector(".se-main-container, .se-image-resource");
        for (const el of root.querySelectorAll("img, script.__se_module_data, [data-module], [data-module-v2]")) {
          if (el.tagName !== "IMG") {
            const txt = el.getAttribute("data-module-v2") || el.getAttribute("data-module") || el.textContent || "";
            const vid = (txt.match(/"vid"\s*:\s*"([^"]+)"/) || [])[1], inkey = (txt.match(/"inkey"\s*:\s*"([^"]+)"/) || [])[1];
            if (!vid || !inkey) continue;
            const thumb = (txt.match(/"thumbnail"\s*:\s*"([^"]+)"/) || [])[1];
            try { const v = await naverVideo(vid, inkey); log("naver video", vid, v.video ? "ok" : "no source"); if (v.video) add({ img: thumb || v.cover || null, alts: naverAlts([thumb, v.cover]), video: v.video }); }
            catch (e) { log("naver video fail", vid, e); }
            continue;
          }
          if (el.closest(".se-sticker, .se-module-sticker, .se-oglink, .se-placesMap, .se-map, .se-material, .profile, .ad, .btn, button, [class*=sticker], [class*=emoticon], [class*=profile], .area_profile, ._VOD_PLAYER_WRAP, .vod_player_wrap, [class*=video_area], [class*=VOD], .se-video, .media_journalistcard, .byline, [class*=journalist], [class*=reporter], .media_end_head_top, [class*=press_logo], [class*=logo]")) continue;
          const srcs = [];
          const link = el.closest("a[data-linkdata]");
          if (link) { try { const j = JSON.parse(link.getAttribute("data-linkdata")); if (j && j.src) srcs.push(j.src); } catch (e) {} }
          srcs.push(el.getAttribute("data-lazy-src"), el.getAttribute("data-src"), el.getAttribute("data-original"), el.currentSrc, el.getAttribute("src"));
          const alts = naverAlts(srcs.filter(Boolean));
          if (!alts.length) continue;
          const r = el.getBoundingClientRect();
          const newsPic = !!el.closest("#dic_area, #articeBody, #articleBodyContents, .article_viewer, ._article_content") && PSTATIC.test((() => { try { return new URL(alts[0]).hostname; } catch (e) { return ""; } })()) && !(+el.getAttribute("width") > 0 && +el.getAttribute("width") < 60);
          const postPic = newsPic || blog && (el.classList.contains("se-image-resource") || el.classList.contains("egjs-visible") || !!el.closest(".se-image, .se-imageStrip, .se-imageGroup, .se-module-image, #postViewArea, .post_ct"));
          if (!postPic && !(el.naturalWidth >= 250 || r.width >= 180 || +el.getAttribute("width") >= 180 || +el.getAttribute("data-width") >= 250)) continue;
          // the picture to show in the panel: a sharp one, never the blurred placeholder
          const show = alts.find((u) => /type=w(7|8|9)/.test(u)) || alts[alts.length - 1];
          add({ img: show, alts, video: null });
        }
      }
      if (!title) {
        for (const q of [".se-title-text", ".se_title .se_textarea", ".pcol1", ".tit_h3", "#title_area", ".media_end_head_headline", ".tit_view", ".title_text", "h3.title"]) {
          const t = d.querySelector(q); if (t && t.textContent.trim()) { title = t.textContent.trim().replace(/\s+/g, " "); break; }
        }
      }
      let href = ""; try { href = d.location.href; } catch (e) {}
      const m = href.match(/blog\.naver\.com\/(?:PostView\.naver\?blogId=)?([\w-]+)[\/&](?:logNo=)?(\d{6,})/) || [];
      if (m[1] && !blogId) { blogId = m[1]; logNo = m[2]; }
    }
    // ---- a short-video feed (네이버 클립·숏폼): just the clip on screen ----
    if (!withRoots.some((x) => x.roots.length) && document.querySelector("video")) {
      const pu = [];
      try { for (const e of performance.getEntriesByType("resource")) if (/\/vod\/play\/|\/[0-9A-F]{32,}\?key=/i.test(e.name) && !pu.includes(e.name)) pu.push(e.name); } catch (e) {}
      const cur = await feedCurrent(/(naver\.(com|net)|navercorp\.com|pstatic\.net)$/, pu.reverse());
      if (!cur.length) mediaSummary();
      return { user: "naver_clip", code: (new URLSearchParams(location.search).get("seedMediaId") || "").slice(0, 12) || null, title: "네이버 클립 · 보고 있는 영상", items: cur, waitPlay: !cur.length };
    }
    // ---- videos of news articles (and any other Naver page): player data, page scripts, the player's own request, a playing <video> ----
    const vids = [], vseen = new Set(out.filter((x) => x.video).map((x) => keyOf(x.video)));
    const pushPair = (vid, key, thumb) => { if (vid && key && !vids.some((v) => v.vid === vid)) vids.push({ vid, key, thumb }); };
    const playUrls = [];
    let playerSeen = false;
    for (const { d } of use) {
      for (const el of d.querySelectorAll("[data-video-id], [data-vid], [data-vod-id], [data-videoid]")) {
        const ds = el.dataset;
        pushPair(ds.videoId || ds.vid || ds.vodId || ds.videoid, ds.inkey || ds.inKey || ds.key || ds.inkeyValue, ds.thumbnail || ds.cover || null);
        playerSeen = true;
      }
      for (const sc of d.querySelectorAll("script:not([src])")) {
        const t = sc.textContent; if (!/inkey|inKey|in_key/.test(t)) continue;
        for (const m of t.matchAll(/["']?(?:vid|videoId|video_id|vodId|masterVid)["']?\s*[:=]\s*["']([0-9A-Fa-f]{20,})["'][\s\S]{0,600}?["']?(?:inkey|inKey|in_key)["']?\s*[:=]\s*["']([^"']{10,})["']/g)) pushPair(m[1], m[2], null);
      }
      if (d.querySelector("._VOD_PLAYER_WRAP, .vod_player_wrap, [class*=video_area], [class*=VideoPlayer], .u_rmc_player, .webplayer-internal-source-wrapper, video")) playerSeen = true;
      try {
        const w = d.defaultView;
        for (const e of (w && w.performance ? w.performance.getEntriesByType("resource") : [])) if (/\/vod\/play\/|\/[0-9A-F]{32,}\?key=/i.test(e.name) && !playUrls.includes(e.name)) playUrls.push(e.name);
      } catch (e) {}
    }
    log("naver video pairs", vids.length, "player requests", playUrls.length, "player seen", playerSeen);
    const newVids = [];
    const addVideo = (v) => { if (!v || !v.video || vseen.has(keyOf(v.video))) return; vseen.add(keyOf(v.video)); newVids.push({ img: v.cover || null, alts: v.cover ? naverAlts([v.cover]) : null, video: v.video }); };
    for (const p of vids) { try { addVideo(await naverVideo(p.vid, p.key)); } catch (e) { log("naver video fail", p.vid, e); } }
    for (const u of playUrls) { try { addVideo(await naverPlay(u)); } catch (e) { log("naver play fail", u.slice(0, 120), e); } }
    for (const { d, roots } of use) for (const v of d.querySelectorAll("video")) {
      const src = v.currentSrc || v.src || (v.querySelector("source") || {}).src || "";
      if (/^https?:/.test(src) && !/\.m3u8/.test(src)) addVideo({ video: src, cover: v.getAttribute("poster") });
    }
    out.unshift(...newVids);
    const feed = !withRoots.some((x) => x.roots.length) && !!document.querySelector("video");
    if (feed) {
      // a short-video feed (네이버 클립·숏폼): the thumbnails around are not wanted, only the videos
      for (let i = out.length - 1; i >= 0; i--) if (!out[i].video) out.splice(i, 1);
      try {
        for (const e of performance.getEntriesByType("resource")) if (/\.mp4(\?|$)/i.test(e.name) && /(pstatic\.net|naver\.(com|net))$/.test(new URL(e.name).hostname)) addVideo({ video: e.name.replace(/[?&](bytestart|byteend)=\d+/g, "") });
      } catch (e) {}
      if (!newVids.length) for (const u of await hlsFromPage(null)) addVideo({ video: "hls:" + u });
      // a player in a frame of another address answers for itself
      if (!newVids.length && gmx && document.querySelector("iframe")) for (const v of await askFrames(1200)) addVideo({ video: v.video, cover: v.poster });
      // the clip list the page asked Naver for: it carries the video addresses
      if (!newVids.length) for (const f of await mediaFromApis(/(naver\.(com|net)|navercorp\.com|pstatic\.net)$/, 15)) addVideo({ video: (f.hls ? "hls:" : "") + f.url });
      // any video file the page itself has loaded
      if (!newVids.length) try { for (const e of performance.getEntriesByType("resource")) if (/\.mp4(\?|$)/i.test(e.name)) addVideo({ video: e.name.replace(/[?&](bytestart|byteend)=\d+/g, "") }); } catch (e) {}
      if (!newVids.length) mediaSummary();
      for (const v of newVids) if (!out.includes(v)) out.push(v);
      // the clip on screen first
      const vis = [...document.querySelectorAll("video")].map((v) => ({ v, r: v.getBoundingClientRect() })).filter((x) => x.r.height > 100 && x.r.top < innerHeight && x.r.bottom > 0).sort((a, b) => Math.abs(a.r.top + a.r.height / 2 - innerHeight / 2) - Math.abs(b.r.top + b.r.height / 2 - innerHeight / 2))[0];
      const poster = vis && vis.v.getAttribute("poster");
      if (poster) { const i = out.findIndex((x) => x.img && keyOf(x.img) === keyOf(poster)); if (i > 0) out.unshift(...out.splice(i, 1)); }
      log("naver feed videos", out.length);
    }
    const waitPlay = playerSeen && !out.some((x) => x.video);
    if (waitPlay && !feed) mediaSummary();
    log("naver items", out.length, out.slice(0, 3).map((x) => (x.alts && x.alts[0]) || x.video), "waitPlay", waitPlay);
    return { user: blogId || "naver", code: logNo, title, items: out, waitPlay };
  }

  // ---------- Threads ----------
  // The page carries the post data as JSON (same shape as Instagram: image_versions2, carousel_media, video_versions).
  const thMedia = (o) => {
    const one = (m) => { const video = m.video_versions && m.video_versions.length ? bestUrl(m.video_versions) : null; return { img: bestUrl(m.image_versions2 && m.image_versions2.candidates), video, stuck: !video && (m.media_type === 2 || !!(m.video_versions && m.video_versions.length === 0 && m.has_audio != null)) }; };
    const list = o.carousel_media && o.carousel_media.length ? o.carousel_media.map(one) : [one(o)];
    return list.filter((x) => x.img || x.video);
  };
  function thPosts(jsons) {
    const posts = new Map(), threads = [];
    const isPost = (o) => typeof o.code === "string" && /^[\w-]{5,}$/.test(o.code) && ("image_versions2" in o || "carousel_media" in o || "video_versions" in o);
    const walk = (o, depth) => {
      if (!o || typeof o !== "object" || depth > 60) return;
      if (Array.isArray(o)) { for (const x of o) walk(x, depth + 1); return; }
      if (isPost(o)) {
        const media = thMedia(o), score = (l) => l.length * 2 + l.filter((x) => x.video).length * 3;
        const old = posts.get(o.code);
        if (!old || score(media) > score(old.media)) posts.set(o.code, { code: o.code, user: (o.user && o.user.username) || (old && old.user), media });
      }
      for (const k in o) {
        if (k === "thread_items" && Array.isArray(o[k])) threads.push(o[k].map((t) => t && t.post && t.post.code).filter(Boolean));
        walk(o[k], depth + 1);
      }
    };
    for (const j of jsons) walk(j, 0);
    return { posts, threads };
  }
  const jsonOf = (txt) => { try { return JSON.parse(txt); } catch (e) { return null; } };
  function thCenterCode() {
    // the post in the middle of the screen: its time stamp links to /@user/post/CODE
    let best = null, bestD = 1e9;
    for (const a of document.querySelectorAll('a[href*="/post/"]')) {
      if (!a.querySelector("time")) continue;
      const box = a.closest('div[role="article"], div[data-pressable-container="true"]') || a.parentElement;
      const r = box.getBoundingClientRect(); if (!r.height) continue;
      const d = r.top <= innerHeight / 2 && r.bottom >= innerHeight / 2 ? 0 : Math.min(Math.abs(r.top - innerHeight / 2), Math.abs(r.bottom - innerHeight / 2));
      if (d < bestD) { bestD = d; best = a.getAttribute("href"); }
    }
    return best;
  }
  async function fromThreads() {
    let path = location.pathname;
    if (!/\/post\/[\w-]{5,}/.test(path)) path = thCenterCode() || "";
    const m = path.match(/\/@([\w.]+)\/post\/([\w-]{5,})/);
    if (!m) throw new Error("no threads post");
    const author = m[1], tcode = m[2];
    log("threads", author, tcode);
    // 1) the data already in this page; 2) if the page was reached by clicking around, the post's own page
    let jsons = [...document.querySelectorAll('script[type="application/json"]')].filter((sc) => sc.textContent.includes(tcode)).map((sc) => jsonOf(sc.textContent)).filter(Boolean);
    let found = thPosts(jsons);
    if (!found.posts.has(tcode)) {
      try {
        const html = await (await pfetch("/@" + author + "/post/" + tcode, { credentials: "include" })).text();
        jsons = [...html.matchAll(/<script type="application\/json"[^>]*>([\s\S]*?)<\/script>/g)].map((x) => x[1]).filter((t) => t.includes(tcode)).map(jsonOf).filter(Boolean);
        found = thPosts(jsons);
        log("threads page fetch", jsons.length, "json blocks");
      } catch (e) { log("threads page fetch fail", e); }
    }
    const main = found.posts.get(tcode);
    if (main && main.media.length) {
      // the author's own continuation of the thread (1/13, 2/13 …), in order
      const line = found.threads.find((t) => t.includes(tcode)) || [tcode];
      const chain = line.map((c) => found.posts.get(c)).filter((p) => p && p.user === (main.user || author));
      const chainItems = chain.flatMap((p) => p.media);
      log("threads json", main.media.length, "chain", chain.length, chainItems.length);
      const choices = chainItems.length > main.media.length ? [{ label: "이 글만", items: main.media }, { label: "이어진 글 " + chain.length + "개 전체", items: chainItems }] : null;
      return { user: main.user || author, code: tcode, items: main.media, choices, how: "원본 크기" };
    }
    // 3) what is on the screen
    const link = [...document.querySelectorAll('a[href*="/post/' + tcode + '"]')].find((a) => a.querySelector("time")) || document.querySelector('a[href*="/post/' + tcode + '"]');
    let box = link && (link.closest('div[role="article"], div[data-pressable-container="true"]'));
    if (!box && link) { box = link; for (let i = 0; i < 6 && box.parentElement; i++) box = box.parentElement; }
    if (!box) box = document.querySelector("main") || document.body;
    const out = [], seen = new Set();
    for (const el of box.querySelectorAll("picture img, img, video")) {
      if (panel.contains(el)) continue;
      let img = null, video = null;
      if (el.tagName === "VIDEO") {
        const s = el.currentSrc || el.src || (el.querySelector("source") || {}).src || "";
        if (/^https?:/.test(s)) video = s;
        img = el.getAttribute("poster");
        if (!video && !img) continue;
      } else {
        if (/프로필 사진|profile picture/i.test(el.alt || "")) continue;
        const r = el.getBoundingClientRect();
        if (!(r.width >= 150 || el.naturalWidth >= 300)) continue;
        img = srcOf(el);
      }
      const k = keyOf(video || img); if (seen.has(k)) continue; seen.add(k);
      out.push({ img, video, stuck: !video && el.tagName === "VIDEO" });
    }
    log("threads dom", out.length);
    return { user: author, code: tcode, items: out, how: "화면에서 가져옴" };
  }

  // ---------- Facebook ----------
  // Pictures in a post are links to photo pages (fbid). The post's own data (JSON in the page) or each photo page gives the full-size picture.
  const scriptJsons = (html) => [...html.matchAll(/<script type="application\/json"[^>]*>([\s\S]*?)<\/script>/g)].map((x) => jsonOf(x[1])).filter(Boolean);
  const docJsons = (doc, need) => [...doc.querySelectorAll('script[type="application/json"]')].filter((sc) => !need || need.some((n) => sc.textContent.includes(n))).map((sc) => jsonOf(sc.textContent)).filter(Boolean);
  const fbBigPic = (o) => {
    let best = null;
    for (const k of ["image", "viewer_image", "photo_image", "large_share_image", "full_image", "image_high_res"]) {
      const v = o && o[k];
      if (v && typeof v.uri === "string" && (!best || (v.width || 0) * (v.height || 0) > (best.width || 0) * (best.height || 0))) best = v;
    }
    return best && best.uri;
  };
  const fbVideoUrl = (o) => {
    let found = null;
    const look = (x, d) => {
      if (found || !x || typeof x !== "object" || d > 4) return;
      for (const k of ["browser_native_hd_url", "playable_url_quality_hd", "hd_src", "browser_native_sd_url", "playable_url", "sd_src"]) if (typeof x[k] === "string" && /^https?:/.test(x[k])) { found = x[k]; return; }
      for (const k in x) if (typeof x[k] === "object") look(x[k], d + 1);
    };
    look(o, 0); return found;
  };
  // walk JSON: every object with one of the wanted ids, and every list of the post's pictures (all_subattachments)
  function fbScan(jsons, ids) {
    const byId = new Map(), lists = [];
    const walk = (o, d) => {
      if (!o || typeof o !== "object" || d > 80) return;
      if (Array.isArray(o)) { for (const x of o) walk(x, d + 1); return; }
      if (typeof o.id === "string" && ids.has(o.id)) {
        const cur = byId.get(o.id) || {};
        cur.img = cur.img || fbBigPic(o); cur.video = cur.video || (o.__typename === "Video" || /video/i.test(o.__typename || "") ? fbVideoUrl(o) : null);
        byId.set(o.id, cur);
      }
      if (o.all_subattachments && Array.isArray(o.all_subattachments.nodes)) {
        const nodes = o.all_subattachments.nodes.map((n) => n && n.media).filter((m) => m && m.id);
        if (nodes.some((m) => ids.has(m.id))) lists.push(nodes.map((m) => ({ id: m.id, img: fbBigPic(m), video: /video/i.test(m.__typename || "") ? fbVideoUrl(m) : null, isVideo: /video/i.test(m.__typename || "") })));
      }
      for (const k in o) walk(o[k], d + 1);
    };
    for (const j of jsons) walk(j, 0);
    return { byId, list: lists.sort((a, b) => b.length - a.length)[0] || null };
  }
  const fbIdOf = (href) => {
    try {
      const u = new URL(href, location.href);
      const p = u.searchParams.get("fbid") || u.searchParams.get("v") || u.searchParams.get("story_fbid");
      if (/^\d{5,}$/.test(p || "") && !u.searchParams.get("story_fbid")) return { id: p, video: /\/watch|\/video/.test(u.pathname) || u.searchParams.has("v") };
      const m = u.pathname.match(/\/(?:photos\/(?:[^/]+\/)?|videos\/(?:[^/]+\/)?|reel\/|watch\/)(\d{5,})/);
      if (m) return { id: m[1], video: /\/(videos|reel|watch)\//.test(u.pathname) };
    } catch (e) {}
    return null;
  };
  function fbScope() {
    const dlg = [...document.querySelectorAll('div[role="dialog"]')].filter((d) => !panel.contains(d) && d.getBoundingClientRect().width > 400 && d.querySelector('a[href*="/photo"], a[href*="fbid="], a[href*="/videos/"], a[href*="/reel/"], video, img')).pop();
    if (dlg) return dlg;
    const SEL = 'div[role="article"], div[aria-posinset], div[data-pagelet^="FeedUnit"], article, div[data-tracking-duration-id]';
    let best = null, bestD = 1e9;
    for (const a of document.querySelectorAll(SEL)) {
      if (a.parentElement && a.parentElement.closest(SEL)) continue;   // a comment inside a post
      const r = a.getBoundingClientRect(); if (r.height < 80) continue;
      const d = r.top <= innerHeight / 2 && r.bottom >= innerHeight / 2 ? 0 : Math.min(Math.abs(r.top - innerHeight / 2), Math.abs(r.bottom - innerHeight / 2));
      if (d < bestD) { bestD = d; best = a; }
    }
    return best || document.querySelector('div[role="main"]') || document.body;
  }
  async function fromFacebook() {
    const scope = fbScope();
    const inComment = (el) => !!el.closest('[role="article"][aria-label*="댓글"], [role="article"][aria-label*="omment"], [role="complementary"], ul[role="list"] [role="article"]');
    // the post's pictures and videos, in the order they appear
    const order = [], seen = new Map(); let hidden = 0;
    for (const a of scope.querySelectorAll('a[href]')) {
      if (panel.contains(a) || inComment(a)) continue;
      const f = fbIdOf(a.getAttribute("href")); if (!f) continue;
      const img = a.querySelector("img");
      if (!f.video && !img) continue;
      const more = (a.textContent.match(/^\s*\+\s*(\d+)\s*$/) || [])[1]; if (more) hidden = +more;
      if (!seen.has(f.id)) { const pv = a.querySelector("video"); const it = { id: f.id, isVideo: f.video, thumb: img ? (srcOf(img) || img.src) : pv ? pv.getAttribute("poster") : null }; seen.set(f.id, it); order.push(it); }
    }
    const vEl = [...scope.querySelectorAll("video")].find((v) => !panel.contains(v) && !inComment(v));
    log("fb scope", scope.getAttribute("role") || scope.tagName, "links", order.map((x) => x.id + (x.isVideo ? "v" : "")), "hidden", hidden, "video el", !!vEl);
    const ids = new Set(order.map((x) => x.id));
    // 1) data already in the page; 2) the post's own page (all pictures, also the "+N" ones)
    let scan = fbScan(docJsons(document, [...ids]), ids);
    if ((!scan.list && hidden) || ![...ids].every((id) => scan.byId.get(id) && (scan.byId.get(id).img || scan.byId.get(id).video))) {
      const link = [...scope.querySelectorAll('a[href*="/posts/"], a[href*="permalink"], a[href*="story_fbid"], a[href*="/permalink/"]')].map((a) => a.href).find(Boolean)
        || (/\/(posts|permalink)/.test(location.pathname) ? location.href : null);
      if (link) {
        try {
          say("원본 사진 찾는 중…");
          const more = fbScan(scriptJsons(await pageText(link.replace(/^https?:\/\/[^/]+/, location.origin))), ids);
          if (more.list) scan.list = more.list;
          more.byId.forEach((v, k) => { const cur = scan.byId.get(k) || {}; scan.byId.set(k, { img: cur.img || v.img, video: cur.video || v.video }); });
          log("fb post page", link.slice(0, 120), "list", more.list ? more.list.length : 0);
        } catch (e) { log("fb post page fail", e); }
      }
    }
    const list = scan.list || order.map((x) => ({ id: x.id, isVideo: x.isVideo }));
    // 3) anything still missing: open its own photo / video page
    const out = [];
    for (let i = 0; i < list.length && !stopped; i++) {
      const m = list[i], known = scan.byId.get(m.id) || {}, shown = seen.get(m.id);
      let img = m.img || known.img, video = m.video || known.video;
      const isVideo = m.isVideo || (shown && shown.isVideo);
      if ((!img && !isVideo) || (isVideo && !video)) {
        say("원본 찾는 중… " + (i + 1) + " / " + list.length);
        const url = FB_WWW + (isVideo ? "/watch/?v=" : "/photo/?fbid=") + m.id;
        try {
          const one = fbScan(scriptJsons(await pageText(url)), new Set([m.id])).byId.get(m.id) || {};
          img = img || one.img; video = video || one.video;
          log("fb single", m.id, img ? "pic" : "-", video ? "video" : "-");
        } catch (e) { log("fb single fail", m.id, e); }
      }
      img = img || (shown && shown.thumb);
      if (img || video) out.push({ img, video, alts: img && shown && shown.thumb && shown.thumb !== img ? [img, shown.thumb] : null });
    }
    // a video in the post with no link to its own page: its address may be in the page data
    if (!out.length && vEl) {
      const s = vEl.currentSrc || vEl.src || "";
      out.push(/^https?:/.test(s) ? { img: vEl.getAttribute("poster"), video: s } : { img: vEl.getAttribute("poster"), video: null, stuck: true });
    }
    // nothing linked at all (a page laid out differently): the big pictures on screen
    if (!out.length) for (const im of scope.querySelectorAll("img")) {
      if (panel.contains(im) || inComment(im)) continue;
      const r = im.getBoundingClientRect(); if (r.width < 200 && im.naturalWidth < 400) continue;
      out.push({ img: srcOf(im) || im.src, video: null });
    }
    const who = scope.querySelector('h2 a, h3 a, strong a, a[role="link"] strong, h2, h3');
    return { user: "facebook", title: who ? who.textContent.trim().slice(0, 40) : "페이스북", code: (list[0] && list[0].id) || null, items: out, partial: hidden && !scan.list ? hidden : 0 };
  }

  // ---------- any other web page ----------
  // bigger copies first: a link around the picture that points to an image file, the biggest srcset entry,
  // a lazy-load attribute, then known thumbnail names (gnuboard "thumb-…_WxH", WordPress "-WxH"), then as shown;
  // an http picture on an https page is also tried over https and on the page's own host
  const IMG_EXT = /\.(jpe?g|png|gif|webp|avif|bmp|heic)(\?|#|$)/i;
  const looksPic = (v) => !!v && /^(https?:)?\/\/|^\//.test(v.trim()) && (IMG_EXT.test(v) || /[?&](fname|url|src|image|img)=https?/i.test(v) || /\/(thumb|image|img|photo|upload|data\/file|data\/editor)/i.test(v));
  function lazyAttrs(el) {
    const out = [];
    for (const at of el.attributes) {
      if (!/^data-/.test(at.name) || /width|height|size|alt|title|id$/i.test(at.name)) continue;
      const v = at.value.trim();
      if (/srcset/i.test(at.name)) { const last = v.split(",").pop().trim().split(/\s+/)[0]; if (looksPic(last)) out.push(last); }
      else if (looksPic(v)) out.push(v);
    }
    // the most "original"-sounding names first
    return out.sort((a, b) => 0);
  }
  function webAlts(el) {
    const raw = [];
    const a = el.closest("a[href]");
    if (a && IMG_EXT.test(a.getAttribute("href"))) raw.push(a.getAttribute("href"));
    const pic = el.closest("picture");
    if (pic) for (const so of pic.querySelectorAll("source[srcset]")) raw.push(srcOf(so));
    if (el.getAttribute("srcset")) raw.push(srcOf(el));
    for (const k of ["data-org-src", "data-original", "data-orig-file", "data-large-file", "data-full", "data-zoom-image", "data-origin", "data-orig"]) { const v = el.getAttribute(k); if (looksPic(v)) raw.push(v); }
    raw.push(...lazyAttrs(el));
    raw.push(el.currentSrc, el.getAttribute("src"));
    const out = [];
    const push = (u) => { if (u && !/^(data|blob|javascript):/.test(u) && !out.includes(u)) out.push(u); };
    for (const r of raw.filter(Boolean)) {
      let x; try { x = new URL(r, el.ownerDocument.baseURI || location.href); } catch (e) { continue; }
      for (const k of ["fname", "url", "src", "image", "img", "u"]) {
        const inner = x.searchParams.get(k);
        if (inner && /^https?:\/\//i.test(inner)) { try { push(new URL(inner).href); } catch (e) {} }
      }
      const variants = [];
      const p = x.pathname;
      const g = p.replace(/\/thumb-([^/]+?)_\d+x\d+(\.\w+)$/, "/$1$2");            // gnuboard thumbnail -> original
      if (g !== p) variants.push(g);
      const w = p.replace(/-\d{2,4}x\d{2,4}(\.\w+)$/, "$1");                        // WordPress size copy -> original
      if (w !== p) variants.push(w);
      variants.push(p);
      for (const v of variants) {
        const y = new URL(x.href); y.pathname = v;
        if (location.protocol === "https:" && y.protocol === "http:") { const z = new URL(y.href); z.protocol = "https:"; push(z.href); }
        if (y.hostname.replace(/^www\./, "") === location.hostname.replace(/^www\./, "") && y.host !== location.host) { const z = new URL(y.href); z.protocol = location.protocol; z.host = location.host; push(z.href); }
        push(y.href);
      }
    }
    return out;
  }
  async function preloadLazy(root) {
    const pending = [...root.querySelectorAll("img")].filter((im) => (!im.complete || im.naturalWidth <= 2) || lazyAttrs(im).length && !im.naturalWidth).length;
    const vids = root.querySelectorAll("video, iframe").length;
    if (!pending && !vids) return;
    const doc = root.ownerDocument, win = doc.defaultView || window;
    const start = win.scrollY, r = root.getBoundingClientRect(), top = r.top + win.scrollY, bottom = r.bottom + win.scrollY, step = Math.max(300, win.innerHeight * 0.8);
    say("사진을 끝까지 불러오는 중… (화면이 잠깐 움직여요)");
    for (let y = Math.max(0, top - 100), n = 0; y < bottom && n < 80 && !stopped; y += step, n++) { win.scrollTo(0, y); await sleep(180); }
    win.scrollTo(0, bottom); await sleep(500);
    win.scrollTo(0, start); await sleep(250);
    log("preload", pending, "pending pictures", vids, "players");
  }
  // videos inside embedded players from other sites: the script copy running in that frame answers (Tampermonkey only)
  function askFrames(ms) {
    return new Promise((res) => {
      const got = [], id = Math.random().toString(36).slice(2);
      const on = (e) => { const d = e.data; if (d && d.__igc === "videos" && d.id === id && Array.isArray(d.list)) for (const v of d.list) if (v && v.video && !got.some((g) => g.video === v.video)) got.push({ video: v.video, poster: v.poster, win: e.source }); };
      window.addEventListener("message", on);
      const send = (w, depth) => { for (let i = 0; i < w.frames.length; i++) { try { w.frames[i].postMessage({ __igc: "ask", id }, "*"); if (depth < 2) send(w.frames[i], depth + 1); } catch (e) {} } };
      send(window, 0);
      setTimeout(() => { window.removeEventListener("message", on); res(got); }, ms);
    });
  }
  async function fromWeb() {
    const docs = [];
    const walk = (d, depth) => { docs.push(d); if (depth > 2) return; for (const f of d.querySelectorAll("iframe")) { try { const cd = f.contentDocument; if (cd && cd.body && f.getBoundingClientRect().width > 250) walk(cd, depth + 1); } catch (e) {} } };
    walk(document, 0);
    const bigEnough = (el) => {
      const r = el.getBoundingClientRect(), wAttr = +el.getAttribute("width") || 0, hAttr = +el.getAttribute("height") || 0;
      if ((wAttr && wAttr < 120) || (hAttr && hAttr < 80)) return false;
      if (el.naturalWidth && el.naturalWidth < 150 && el.naturalHeight < 150) return false;
      return r.width >= 150 || el.naturalWidth >= 300 || wAttr >= 200 || (!el.complete || !el.naturalWidth || el.naturalWidth <= 2) && lazyAttrs(el).length > 0;
    };
    const junk = (el) => /logo|icon|ico_|btn|button|sprite|avatar|profile|emoji|emoticon|banner_s|spacer|pixel|spinner/i.test((el.className && el.className.baseVal == null ? el.className : "") + " " + (el.id || "") + " " + (lazyAttrs(el).length ? "" : (el.getAttribute("src") || ""))) ||
      !!el.closest("header, nav, footer, aside, [role=banner], [role=navigation], [role=contentinfo], .header, .footer, .gnb, .lnb, .snb, #hd, #ft, #aside, .sidebar, .widget, .ad, .ads, [class*=advert], [id*=banner], [class*=banner]");
    // the part of the page that holds the content: the candidate box with the most big pictures
    const SEL = "article, main, [role=main], .article_view, .news_view, #harmonyContainer, #mArticle, [itemprop=articleBody], #articleBody, #article_body, #articleBodyContents, #article-view-content-div, #newsEndContents, .news_end, .article_txt, .article-txt, .view_cont, #news_body_area, .story-news, #bo_v_con, #bo_v, .view_content, .view-content, .board_view, .bbs_view, .entry-content, .post-content, .article-content, .article_body, .article-body, .post_body, .post-body, .content_view, .contents, #content, .content, #container";
    let best = null, bestN = 0;
    for (const d of docs) for (const box of d.querySelectorAll(SEL)) {
      const n = [...box.querySelectorAll("img, video")].filter((e) => e.tagName === "VIDEO" || bigEnough(e)).length;
      if (n > bestN || (n === bestN && best && best.contains(box) && n > 0)) { best = box; bestN = n; }
    }
    const roots = best ? [best] : docs.map((d) => d.body);
    for (const r of roots) await preloadLazy(r);
    log("web root", best ? (best.id || best.className || best.tagName) : "body", "pictures", bestN);
    const out = [], seen = new Set();
    // players from other sites (kakaoTV, embedded players …); YouTube is never downloaded
    let frameVids = [];
    if (gmx && [...document.querySelectorAll("iframe")].some((f) => !/youtube|youtu\.be|google/.test(f.src || ""))) {
      frameVids = await askFrames(1500);
      log("frame videos", frameVids.length);
      if (!frameVids.length && [...document.querySelectorAll("iframe")].some((f) => /kakao|daum|tv\.naver|vimeo|dailymotion|player/i.test(f.src || ""))) post_hint = "동영상은 한 번 재생(▶)한 뒤 다시 ⬇를 누르면 함께 받아요";
    }
    const inside = (w, frame) => { try { for (let x = w; x && x !== x.parent; x = x.parent) if (x === frame) return true; return w === frame; } catch (e) { return false; } };
    const addFrameVids = (frame) => {
      for (const v of frameVids) if (!v.used && (!frame || inside(v.win, frame))) { v.used = true; const k = keyOf(v.video); if (!seen.has(k)) { seen.add(k); out.push({ img: v.poster || null, video: v.video }); } }
    };
    for (const root of roots) for (const el of root.querySelectorAll("img, video, a[href], iframe")) {
      if (panel.contains(el)) continue;
      if (el.tagName === "IFRAME") { addFrameVids(el.contentWindow); continue; }
      if (el.tagName === "A") {   // a link straight to a video file
        const href = el.getAttribute("href") || "";
        if (/\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(href)) { try { const u = new URL(href, location.href).href; if (!seen.has(keyOf(u))) { seen.add(keyOf(u)); out.push({ img: null, video: u }); } } catch (e) {} }
        continue;
      }
      if (el.tagName === "VIDEO") {
        const u = el.currentSrc || el.src || (el.querySelector("source[src]") || {}).src || "";
        if (/^https?:/.test(u) && !/\.(m3u8|mpd)(\?|$)/.test(u)) { if (!seen.has(keyOf(u))) { seen.add(keyOf(u)); out.push({ img: el.getAttribute("poster"), video: u }); } }
        else if (el.getAttribute("poster")) out.push({ img: el.getAttribute("poster"), video: null, stuck: true });
        continue;
      }
      if (!bigEnough(el) || junk(el)) continue;
      const alts = webAlts(el); if (!alts.length) continue;
      // the same picture twice (e.g. thumbnail + original link) is kept once; image-proxy addresses differ only in their query, so the whole address counts
      const k = alts[0].split("#")[0]; if (seen.has(k)) continue; seen.add(k);
      const show = el.currentSrc || alts[alts.length - 1];
      out.push({ img: show, alts, video: null });
    }
    addFrameVids(null);   // videos from frames outside the content area go last
    if (![...out].some((x) => x.video) && [...document.querySelectorAll("video")].some((v) => /^blob:/.test(v.currentSrc || v.src || ""))) {
      for (const u of await hlsFromPage(null)) { const k = keyOf(u); if (!seen.has(k)) { seen.add(k); out.push({ img: null, video: "hls:" + u }); } }
    }
    const h1 = (best && best.querySelector("h1, h2, .title, .subject, #bo_v_title")) || document.querySelector("h1");
    const name = location.hostname.replace(/^www\./, "").replace(/[^\w.-]/g, "");
    const stamp = (location.pathname + location.search).match(/\d{2,}/g);
    return { user: name, code: stamp ? stamp.slice(-2).join("_") : null, title: (h1 && h1.textContent.trim().replace(/\s+/g, " ").slice(0, 40)) || document.title.slice(0, 40) || name, items: out };
  }

  let post = null, how = "", post_hint = "";
  if (site === "web") {
    try { post = await fromWeb(); how = (gmx ? "원본 크기" : "북마크 방식") + (post_hint ? " · " + post_hint : ""); } catch (e) { log("web fail", e); post = null; }
    if (post && post.code) code = post.code;
  } else if (site === "fb") {
    try { post = await fromFacebook(); how = post.partial ? "보이는 사진만 (+" + post.partial + "장은 못 찾음)" : "원본 크기"; } catch (e) { log("fb fail", e); post = null; }
    if (post && post.code) code = post.code;
  } else if (site === "threads") {
    try { post = await fromThreads(); how = post.how; } catch (e) { log("threads fail", e); post = null; }
    if (post && post.code) code = post.code;
  } else if (site === "naver") {
    try { post = await fromNaver(); how = gmx ? "원본 크기로 받기" : "북마크 방식"; } catch (e) { console.warn("[인스타 사진 모으기] naver", e); post = null; }
    if (post && post.waitPlay) {
      if (!post.items.length) {
        const playing = [...document.querySelectorAll("video")].some((v) => !v.paused && v.currentTime > 0);
        say(playing ? "재생 중인 영상의 파일 주소를 찾지 못했어요. 아래 '문제 보고 복사'를 눌러 Claude에게 붙여 넣어 주세요. 이 사이트에 맞게 고칠 수 있어요." : "동영상을 찾으려면 영상을 한 번 재생(▶)한 다음 다시 ⬇를 눌러 주세요.", true);
        return;
      }
      how += " · 동영상은 한 번 재생한 뒤 다시 누르면 함께 받아요";
    }
    if (post && post.code) code = post.code;
  } else {
    if (code) { try { post = await fromApi(code); how = "원본 크기"; } catch (e) { post = null; } }
    if (!post) { try { post = await fromPage(); how = "화면에서 가져옴"; } catch (e) { post = null; } }
  }
  if (!post || !post.items.length) { say(site === "web" ? "이 페이지에서 저장할 만한 사진이나 동영상을 찾지 못했어요." : site === "fb" ? "이 화면에서 페이스북 게시물 사진을 찾지 못했어요. 게시물을 눌러 크게 연 다음 다시 눌러 주세요." : site === "threads" ? "이 화면에서 쓰레드 글을 찾지 못했어요. 글을 눌러 그 글 화면을 연 다음 다시 눌러 주세요." : site === "naver" ? "이 화면에서 사진을 찾지 못했어요. 글 본문이 보이는 화면에서 다시 눌러 주세요." : "이 화면에서 게시물을 찾지 못했어요. 게시물을 눌러 크게 연 다음 다시 눌러 주세요.", true); return; }

  // ---------- videos the data did not give an address for: take it from the page ----------
  // (1) <video> elements of the post with a real address, (2) the video files the page has loaded (newest first)
  function pageVideoUrls(scopeEl) {
    const fromDom = [], fromNet = [];
    const norm = (u) => { try { const x = new URL(u, location.href); x.searchParams.delete("bytestart"); x.searchParams.delete("byteend"); return x.href; } catch (e) { return null; } };
    for (const v of (scopeEl || document).querySelectorAll("video")) {
      if (panel.contains(v)) continue;
      const u = v.currentSrc || v.src || (v.querySelector("source") || {}).src || "";
      if (/^https?:/.test(u) && !/\.(m3u8|mpd)(\?|$)/.test(u)) { const n = norm(u); if (n && !fromDom.includes(n)) fromDom.push(n); }
    }
    try {
      const ents = performance.getEntriesByType("resource").filter((e) => /\.mp4(\?|$)/i.test(e.name) && /(cdninstagram|fbcdn|pstatic)\./i.test(e.name)).sort((a, b) => b.startTime - a.startTime);
      for (const e of ents) { const n = norm(e.name); if (n && !fromNet.includes(n) && !fromDom.includes(n)) fromNet.push(n); }
    } catch (e) {}
    return { fromDom, fromNet };
  }
  function postBox() {
    if (site === "threads" && code) {
      const a = [...document.querySelectorAll('a[href*="/post/' + code + '"]')].find((x) => x.querySelector("time"));
      const b = a && a.closest('div[role="article"], div[data-pressable-container="true"]');
      if (b) return b;
      if (a) { let p = a; for (let i = 0; i < 6 && p.parentElement; i++) p = p.parentElement; return p; }
    }
    if (site === "fb") return fbScope();
    if (site === "ig") return [...document.querySelectorAll('div[role="dialog"]')].pop() || document.querySelector("article") || document.querySelector("main");
    return null;
  }
  {
    const every = [...new Set([...post.items, ...(post.choices || []).flatMap((c) => c.items)])];
    const missing = every.filter((x) => x.stuck && !x.video);
    if (missing.length) {
      const { fromDom, fromNet } = pageVideoUrls(postBox());
      const used = new Set(every.filter((x) => x.video).map((x) => keyOf(x.video)));
      const pool = [...fromDom, ...fromNet].filter((u) => !used.has(keyOf(u)));
      log("video fill", missing.length, "dom", fromDom.length, "net", fromNet.length);
      missing.forEach((x) => { const u = pool.shift(); if (u) { x.video = u; x.stuck = false; x.fromPage = true; } });
    }
  }
  let items = post.items, nVid = 0, nStuck = 0, nImg = 0, onlyVideo = false;
  const user = (post.user || site).replace(/[^\w.-]/g, "");
  const base = user + "_" + (code || new Date().toISOString().slice(0, 10).replace(/-/g, ""));
  title.textContent = site === "naver" ? (post.title || "네이버") : site === "fb" ? (post.title || "페이스북") : site === "web" ? post.title : "@" + user;
  let choiceRow = null;
  if (post.choices) {
    // Threads: just this post, or the author's whole thread
    const row = h("div", "display:flex;gap:6px;margin-bottom:8px");
    post.choices.forEach((c, k) => {
      const b = h("button", "flex:1;border:1px solid #ccc;border-radius:10px;min-height:" + (narrow ? 42 : 34) + "px;font:inherit;font-size:13px;font-weight:700;cursor:pointer;background:#fff;color:#333", c.label);
      b.onclick = () => { if (busy) return; items = c.items; row.querySelectorAll("button").forEach((x, j) => { x.style.background = j === k ? "#111" : "#fff"; x.style.color = j === k ? "#fff" : "#333"; }); render(); };
      row.append(b);
    });
    panel.insertBefore(row, grid);
    choiceRow = row;
  }

  // ---------- download pieces ----------
  const cache = new Map();
  async function grab(url) {
    if (url && url.startsWith("hls:")) return hlsBlob(url.slice(4));
    if (cache.has(url)) return cache.get(url);
    let b = null;
    try { const r = await pfetch(url, { credentials: "omit" }); if (!r.ok) throw new Error("http " + r.status); b = await r.blob(); }
    catch (e) {
      if (!gmx) { log("fetch fail (no Tampermonkey)", url.slice(0, 160), e); throw e; }
      try { b = await gmBlob(url); } catch (e2) { log("fetch fail", url.slice(0, 160), e, "| TM", e2); throw e2; }
    }
    cache.set(url, b); return b;
  }
  // a picture item: try the bigger copies first, keep the first one that really is a picture
  async function grabImg(it) {
    const list = it.alts && it.alts.length ? it.alts : [it.img];
    let last = null;
    for (const u of list) {
      try { const b = await grab(u); if (b.size > 500 && (!b.type || /^image\//.test(b.type) || b.type === "application/octet-stream")) return b; last = new Error("not a picture " + b.type + " " + b.size); log("skip", u.slice(0, 160), last); }
      catch (e) { last = e; }
    }
    throw last || new Error("no picture");
  }
  const extOf = (b, fb) => ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "video/mp4": "mp4", "video/mp2t": "ts" }[b.type] || fb);
  function saveBlob(blob, name) {
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.rel = "noopener";
    document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 60000);
  }
  async function toImage(blob, type) {
    const bmp = await createImageBitmap(blob);
    const c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height;
    const x = c.getContext("2d"); if (type === "image/jpeg") { x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); }
    x.drawImage(bmp, 0, 0);
    const out = await new Promise((r) => c.toBlob(r, type, 0.95));
    return { blob: out, w: c.width, h: c.height };
  }
  async function toJpeg(blob) { const r = await toImage(blob, "image/jpeg"); return { bytes: new Uint8Array(await r.blob.arrayBuffer()), w: r.w, h: r.h }; }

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

  // ---------- video -> pictures: jump through the video and keep a picture whenever the scene changes ----------
  async function videoFrames(url, label, type) {
    type = type || "image/jpeg";
    const mode = frameMode.value;
    const blob = await grab(url);
    const v = document.createElement("video");
    v.muted = true; v.playsInline = true; v.setAttribute("playsinline", ""); v.preload = "auto";
    const src = URL.createObjectURL(blob); v.src = src;
    try {
      await new Promise((res, rej) => { const to = setTimeout(() => rej(new Error("video timeout")), 30000); v.onloadeddata = () => { clearTimeout(to); res(); }; v.onerror = () => { clearTimeout(to); rej(new Error("video decode")); }; });
      const dur = v.duration, W = v.videoWidth, H = v.videoHeight;
      if (!isFinite(dur) || !W || !H) throw new Error("video size");
      const seek = (t) => new Promise((res) => { let done = false; const fin = () => { if (done) return; done = true; v.removeEventListener("seeked", fin); res(); }; v.addEventListener("seeked", fin); v.currentTime = t; setTimeout(fin, 4000); });
      const sw = 96, sh = Math.max(8, Math.round(96 * H / W));
      const sc = document.createElement("canvas"); sc.width = sw; sc.height = sh;
      const sx = sc.getContext("2d", { willReadFrequently: true });
      const big = document.createElement("canvas"); big.width = W; big.height = H;
      const bx = big.getContext("2d");
      // small colour copy of the frame (colour matters: red and blue can look the same in grey)
      const sig = () => {
        sx.drawImage(v, 0, 0, sw, sh);
        const d = sx.getImageData(0, 0, sw, sh).data, n = sw * sh, g = new Uint8Array(n * 3); let sum = 0, sq = 0;
        for (let i = 0, p = 0; i < n; i++, p += 4) { g[i * 3] = d[p]; g[i * 3 + 1] = d[p + 1]; g[i * 3 + 2] = d[p + 2]; const y = (d[p] * 77 + d[p + 1] * 150 + d[p + 2] * 29) >> 8; sum += y; sq += y * y; }
        const m = sum / n; g.blank = sq / n - m * m < 40; return g;
      };
      const diff = (a, b) => {
        let c = 0; const n = a.length / 3;
        for (let i = 0; i < a.length; i += 3) { if (Math.abs(a[i] - b[i]) > 28 || Math.abs(a[i + 1] - b[i + 1]) > 28 || Math.abs(a[i + 2] - b[i + 2]) > 28) c++; }
        return c / n;
      };
      const snap = async () => { bx.drawImage(v, 0, 0, W, H); const jb = await new Promise((r) => big.toBlob(r, type, 0.92)); return { blob: jb, bytes: new Uint8Array(await jb.arrayBuffer()), w: W, h: H }; };
      const pages = [], kept = [], MAX = 120, end = Math.max(0, dur - 0.05);
      const show = (t) => say(label + " 장면 찾는 중… " + Math.min(100, Math.round(t / dur * 100)) + "% · " + pages.length + "장");
      if (mode === "cover") { await seek(Math.min(0.1, end)); pages.push(await snap()); }
      else if (mode !== "scene") {
        for (let t = 0; t <= end && !stopped && pages.length < MAX; t += Number(mode)) { await seek(t); show(t); pages.push(await snap()); }
      } else {
        const step = dur > 180 ? 1 : 0.5, CUT = 0.06;
        for (let t = 0; t <= end && !stopped && pages.length < MAX; t += step) {
          await seek(t); show(t);
          let s = sig();
          if (kept.length && diff(kept[kept.length - 1], s) < CUT) continue;
          // caught in the middle of a fade or animation? look a little later until the picture holds still
          for (let k = 0, tt = t; k < 3; k++) {
            const t2 = tt + step / 2; if (t2 > end) break;
            await seek(t2); const s2 = sig(), still = diff(s, s2) < 0.02; s = s2; tt = t2;
            if (still) break;
          }
          if (s.blank) continue;
          if (kept.slice(-10).some((k) => diff(k, s) < CUT)) continue;   // a screen we already have
          kept.push(s); pages.push(await snap());
        }
      }
      return { pages, capped: pages.length >= MAX, moving: mode === "scene" && pages.length > 15 && pages.length > dur / 1.5 };
    } finally { v.removeAttribute("src"); v.load(); URL.revokeObjectURL(src); }
  }

  // one item as a file: the video if there is one, otherwise the picture
  async function fileOf(it, i) {
    const n = base + "_" + pad(i + 1);
    if (it.video) { const vb = await grab(it.video); return { name: n + "." + extOf(vb, "mp4"), blob: vb }; }
    const b = await grabImg(it); return { name: n + "." + extOf(b, "jpg"), blob: b };
  }
  function blocked() {
    say(site === "web" && !gmx
      ? "이 사이트는 사진을 다른 곳에서 가져가는 걸 막아 둬서 북마크로는 저장이 안 돼요. Tampermonkey 스크립트로 써 주세요. 지금은 사진을 길게 누르거나 우클릭해서 저장할 수 있어요."
      : site === "naver" && !gmx
      ? "네이버 사진은 북마크로는 저장이 막혀요. Tampermonkey 스크립트로 써 주세요. 지금은 사진을 길게 누르거나 우클릭해서 저장할 수 있어요."
      : "자동 저장이 막혔어요. 아래 '문제 보고 복사'를 눌러 Claude에게 붙여 넣어 주세요. 지금은 사진을 길게 누르거나 우클릭해서 저장할 수 있어요.", true);
    report.style.display = "inline-block";
    grid.style.gridTemplateColumns = "1fr";
    grid.querySelectorAll("img").forEach((im) => { im.style.objectFit = "contain"; im.parentElement.style.aspectRatio = "auto"; });
  }
  let busy = false;
  async function job(label, fn) {
    if (busy) return; busy = true; lock(true);
    try { await fn(); } catch (e) { console.warn("[인스타 사진 모으기]", label, e); log("job fail", label, e); blocked(); }
    busy = false; lock(false);
  }

  function render() {
    nVid = items.filter((x) => x.video).length; nStuck = items.filter((x) => x.stuck).length; nImg = items.length - nVid - nStuck;
    const parts = [];
    if (nImg) parts.push("사진 " + nImg + "장");
    if (nVid + nStuck) parts.push("동영상 " + (nVid + nStuck) + "개");
    say(parts.join(" · ") + " · " + how + (nStuck ? " · 동영상 " + nStuck + "개는 한 번 재생(▶)한 뒤 다시 누르면 mp4로 받아요" : ""));
    grid.textContent = "";
    vidBtn.style.display = "none"; modeRow.style.display = "none"; zipBtn.style.display = ""; pdfBtn.textContent = "PDF 저장"; imgBtn.textContent = "이미지 저장";
    // tiles: tap one to save just that one
    items.forEach((it, i) => {
      const f = h("button", "position:relative;aspect-ratio:4/5;background:#ddd;border:0;padding:0;border-radius:6px;overflow:hidden;cursor:pointer");
      if (it.img) { const im = h("img", "width:100%;height:100%;object-fit:cover;display:block"); im.src = it.img; im.alt = ""; f.append(im); }
      f.append(h("span", "position:absolute;left:4px;bottom:3px;font-size:12px;font-weight:700;color:#fff;text-shadow:0 0 3px #000", (it.video || it.stuck ? "▶ " : "") + (i + 1)));
      f.onclick = () => {
        if (it.stuck) { say((i + 1) + "번 동영상 파일 주소를 아직 못 찾았어요. 그 영상을 한 번 재생(▶)한 뒤 ⬇를 다시 눌러 주세요.", true); return; }
        job("one", async () => { say((i + 1) + "번 받는 중…"); const f1 = await fileOf(it, i); saveBlob(f1.blob, f1.name); say("저장했어요: " + f1.name); });
      };
      grid.append(f);
    });
    tip.style.display = items.length > 1 ? "block" : "none";
    onlyVideo = items.length === 1 && (items[0].video || items[0].stuck);
    if (nVid) { vidBtn.style.display = "block"; vidBtn.textContent = nVid > 1 ? "동영상 " + nVid + "개 모두 저장 (mp4)" : "동영상 저장 (mp4)"; }
    if (nVid) modeRow.style.display = "flex";
    if (onlyVideo) { zipBtn.style.display = "none"; if (nVid) { pdfBtn.textContent = "장면 PDF"; imgBtn.textContent = "장면 이미지"; } }
    note.textContent = nVid
      ? "PDF·이미지에는 동영상이 장면별 사진으로 들어가요. 움직임이 많은 영상은 'N초마다'가 나아요." + (onlyVideo ? "" : " ZIP에는 사진·mp4 파일이 그대로 들어가요.")
      : "ZIP은 원본 파일을 한 묶음으로, 이미지 저장은 한 장씩 따로, PDF는 한 장이 한 페이지예요.";
    if (!narrow) note.textContent += " 이미지를 처음 여러 장 받을 때 브라우저가 '여러 파일 다운로드'를 물으면 허용을 누르세요.";
    if (nStuck && !nVid) note.textContent = "이 화면에서는 동영상을 받을 수 없어요. 게시물을 눌러 크게 연 뒤(주소에 /p/ 또는 /reel/) 다시 눌러 주세요.";

  }
  if (choiceRow) choiceRow.lastChild.click(); else render();   // Threads: the whole thread by default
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
    const files = []; let failed = 0;
    for (let i = 0; i < items.length; i++) {
      if (items[i].stuck && !items[i].img) continue;
      say("ZIP 만드는 중… " + (i + 1) + " / " + items.length);
      const it = items[i].stuck ? { img: items[i].img } : items[i];
      try { const f1 = await fileOf(it, i); files.push({ name: f1.name, data: new Uint8Array(await f1.blob.arrayBuffer()) }); } catch (e) { failed++; }
    }
    if (!files.length) throw new Error("nothing saved");
    saveBlob(makeZip(files), base + ".zip"); say("저장했어요: " + base + ".zip (" + files.length + "개)" + (failed ? " · " + failed + "개는 받지 못했어요" : ""));
  });
  // every picture (and every video scene) as its own image file
  imgBtn.onclick = () => job("img", async () => {
    stopped = false;
    const type = imgFmt.value, ext = type === "image/png" ? "png" : "jpg";
    let saved = 0, capped = false, moving = false, failedVid = 0, failedPic = 0;
    const out = async (b, name) => { saveBlob(b, name); saved++; await sleep(450); };
    for (let i = 0; i < items.length && !stopped; i++) {
      const it = items[i], n = base + "_" + pad(i + 1);
      if (it.video && frameMode.value !== "cover") {
        try {
          const r = await videoFrames(it.video, items.length > 1 ? (i + 1) + "번 동영상" : "동영상", type);
          capped = capped || r.capped; moving = moving || r.moving;
          for (let k = 0; k < r.pages.length && !stopped; k++) { say("이미지 저장 중… " + (saved + 1) + "장"); await out(r.pages[k].blob, n + "_scene" + pad(k + 1) + "." + ext); }
          continue;
        } catch (e) { console.warn("[인스타 사진 모으기] video frames", e); failedVid++; }
      }
      if (!it.img) continue;
      say("이미지 저장 중… " + (saved + 1) + "장");
      let src; try { src = await grabImg(it); } catch (e) { failedPic++; continue; }
      const b = type === "image/jpeg" && src.type === "image/jpeg" ? src : (await toImage(src, type)).blob;   // a JPG stays untouched as JPG
      await out(b, n + "." + ext);
    }
    if (stopped) return;
    if (!saved) throw new Error("nothing saved");
    say("이미지 " + saved + "장을 저장했어요 (" + ext.toUpperCase() + ")" + (failedPic ? " · " + failedPic + "장은 받지 못했어요" : "") + (failedVid ? " · 동영상 " + failedVid + "개는 열 수 없어 표지만 저장했어요." : "") + (capped ? " · 동영상마다 120장까지만 저장했어요." : moving ? " · 화면이 계속 움직이는 영상이라 장면이 많았어요. 줄이려면 '2초마다'나 '5초마다'를 고르세요." : ""));
  });

  pdfBtn.onclick = () => job("pdf", async () => {
    stopped = false;
    const pages = []; let capped = false, failedVid = 0, moving = false, failedPic = 0;
    for (let i = 0; i < items.length && !stopped; i++) {
      const it = items[i];
      if (it.video && frameMode.value !== "cover") {
        try {
          const r = await videoFrames(it.video, items.length > 1 ? (i + 1) + "번 동영상" : "동영상");
          pages.push(...r.pages); capped = capped || r.capped; moving = moving || r.moving;
          continue;
        } catch (e) { console.warn("[인스타 사진 모으기] video frames", e); failedVid++; }   // can't open this video here: fall back to its cover
      }
      if (!it.img) continue;
      say("PDF 만드는 중… " + (i + 1) + " / " + items.length);
      try { pages.push(await toJpeg(await grabImg(it))); } catch (e) { failedPic++; }
    }
    if (stopped) return;
    if (!pages.length) { if (failedPic) throw new Error("nothing saved"); say("PDF에 넣을 장면을 찾지 못했어요. '1초마다 한 장'으로 바꿔서 다시 눌러 보세요.", true); return; }
    saveBlob(makePdf(pages), base + ".pdf");
    say("저장했어요: " + base + ".pdf (" + pages.length + "쪽)" + (failedPic ? " · " + failedPic + "장은 받지 못했어요" : "") + (failedVid ? " · 동영상 " + failedVid + "개는 이 브라우저에서 열 수 없어 표지만 넣었어요." : "") + (capped ? " · 장면이 너무 많아 동영상마다 120장까지만 넣었어요. 'N초마다'를 골라 보세요." : moving ? " · 화면이 계속 움직이는 영상이라 장면이 많이 잡혔어요. 줄이려면 '2초마다'나 '5초마다'를 고르세요." : ""));
  });
}

  // inside a frame (an embedded video player): no button; just tell the page which video files this player has
  if (window.top !== window) {
    window.addEventListener("message", (e) => {
      const d = e.data; if (!d || d.__igc !== "ask") return;
      if (/(^|\.)(youtube\.com|youtube-nocookie\.com|googlevideo\.com)$/.test(location.hostname)) return;
      const list = [], norm = (u) => { try { const x = new URL(u, location.href); x.searchParams.delete("bytestart"); x.searchParams.delete("byteend"); return x.href; } catch (er) { return null; } };
      const add = (u, poster) => { const n = norm(u); if (n && !list.some((x) => x.video === n)) list.push({ video: n, poster: poster || null }); };
      for (const v of document.querySelectorAll("video")) { const u = v.currentSrc || v.src || (v.querySelector("source") || {}).src || ""; if (/^https?:/.test(u) && !/\.(m3u8|mpd)(\?|$)/.test(u)) add(u, v.poster); }
      try { for (const en of performance.getEntriesByType("resource")) if (/\.mp4(\?|$)/i.test(en.name)) add(en.name, null); } catch (er) {}
      try { e.source.postMessage({ __igc: "videos", id: d.id, list }, "*"); } catch (er) {}
    });
    return;
  }
  // a floating save button that is always there on Instagram
  function addButton() {
    if (document.getElementById("__igcBtn") || !document.body) return;
    const narrow = innerWidth < 600;
    const b = document.createElement("button");
    b.id = "__igcBtn"; b.type = "button"; b.title = "이 글의 사진·동영상 저장"; b.setAttribute("aria-label", "이 글의 사진·동영상 저장");
    b.textContent = "⬇";
    b.style.cssText = "position:fixed;right:14px;bottom:" + (narrow ? 84 : 24) + "px;z-index:2147483646;width:54px;height:54px;border-radius:50%;border:0;background:#e1306c;color:#fff;font-size:26px;line-height:54px;text-align:center;padding:0;box-shadow:0 4px 16px rgba(0,0,0,.35);cursor:pointer;opacity:.92";
    b.onclick = () => igcRun();
    document.body.append(b);
  }
  // on Naver, only where there is a post or article with pictures (not on mail, search and so on)
  const NAVER_POST = ".se-main-container, #postViewArea, .post_ct, #dic_area, #newsct_article, #articeBody, #articleBodyContents, .article_viewer, .ContentRenderer, .se-viewer";
  const KNOWN = /(^|\.)(instagram\.com|threads\.(com|net)|facebook\.com)$/;
  let lastCheck = 0, lastAnswer = false;
  function worthIt() {
    if (KNOWN.test(location.hostname)) return true;
    try { if (localStorage.getItem("__igcHide") === "1") return false; } catch (e) {}
    if (!/(^|\.)naver\.com$/.test(location.hostname)) {
      // any other site: only on pages with a few big pictures or a video, checked every few seconds
      const now = Date.now(); if (now - lastCheck < 3000) return lastAnswer; lastCheck = now;
      let n = 0;
      for (const im of document.images) { if ((im.naturalWidth >= 300 && im.naturalHeight >= 200) || (im.width >= 300 && im.height >= 200)) { if (++n >= 2) break; } }
      if (n < 2) n += Math.min(2, document.querySelectorAll("img[data-src], img[data-org-src], img[data-original], img[data-lazy-src], img[data-lazy], img[data-echo]").length);
      return (lastAnswer = n >= 2 || !!document.querySelector("video, iframe[src*='player'], iframe[src*='embed'], iframe[src*='kakao'], iframe[src*='tv.naver']"));
    }
    if (document.querySelector(NAVER_POST) || document.querySelector("video")) return true;
    for (const f of document.querySelectorAll("iframe#mainFrame, iframe#cafe_main, iframe[name=mainFrame], iframe[name=cafe_main]")) {
      try { if (f.contentDocument && f.contentDocument.querySelector(NAVER_POST)) return true; } catch (e) {}
    }
    return false;
  }
  setInterval(() => {
    if (!worthIt()) { const old = document.getElementById("__igcBtn"); if (old) old.remove(); return; }
    if (worthIt()) addButton();
    const b = document.getElementById("__igcBtn");
    if (b) b.style.display = window.__igcPanel && document.body.contains(window.__igcPanel) ? "none" : "block";
  }, 700);
  if (worthIt()) addButton();
  // Tampermonkey menu: run here anyway, or bring the button back on a site where it was hidden
  try {
    if (typeof GM_registerMenuCommand === "function") {
      GM_registerMenuCommand("이 페이지 사진·동영상 모으기", () => igcRun());
      GM_registerMenuCommand("이 사이트에서 ⬇ 버튼 다시 보이기", () => { try { localStorage.removeItem("__igcHide"); } catch (e) {} lastCheck = 0; addButton(); });
    }
  } catch (e) {}
})();
