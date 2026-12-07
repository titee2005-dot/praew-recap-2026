/* ============================================================================
   js/app.js — แพรว BNK48 · Year in Review 2026 (Single-Frame Cinema Train)
   - รถไฟเฟรมเดียวเต็มจอ (100dvh, ไม่มีการเลื่อนหน้าลง) เชื่อมทุกฉากด้วย JS Transition
   - Single Unified rAF Loop ขับเคลื่อนเฟรมภาพ 6 รูปแบบ (A / B / C / D / E / F)
     + เส้นแสงรถไฟวิ่งผ่านระหว่างสถานี + ป้ายประกาศสถานี + แถบ Chapter กดสลับเฟรมได้
   - Thai Word-by-Word Illumination ด้วย Intl.Segmenter('th', { granularity: 'word' })
   - ครบทุกฟีเจอร์เดิม: Boarding Intro (0.8s hold), 3D Split-Flap, Route Map,
     Stamps + Ticket Book Drawer, Holographic 3D Card, Highlight Reel, Final Mosaic,
     Secret Envelope, Lightbox, 1080×1920 PNG Ticket Card, Sound Fade 400ms,
     Auto-Play ("อ่านต่อเนื่อง / หยุดชั่วคราว"), Wheel, Swipe, และ Keyboard
   ============================================================================ */

(() => {
  "use strict";

  const DATA = window.YEAR_REVIEW_DATA;
  const CONFIG = window.PRAEW_CONFIG;
  const MEDIA_CFG = window.PRAEW_MEDIA_CONFIG;
  const MONTH_META = window.MONTH_META;
  const CATEGORY_META = window.CATEGORY_META;

  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeOutExpo = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
  const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  const prefersReducedMotion = () =>
    Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const isSaveDataEnabled = () =>
    Boolean(navigator.connection && navigator.connection.saveData);
  const isMobileViewport = () => window.innerWidth < 768;
  const isDesktopRail = () => window.innerWidth >= 1024;

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function vibrateSoft(ms = 14) {
    try {
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function" && !prefersReducedMotion()) {
        navigator.vibrate(ms);
      }
    } catch (_) {}
  }

  // ตัดคำภาษาไทยด้วย Intl.Segmenter (ห้ามตัดทีละตัวอักษรเพื่อไม่ให้สระ/วรรณยุกต์เพี้ยน)
  function segmentThaiWords(text) {
    if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
      return Array.from(new Intl.Segmenter("th", { granularity: "word" }).segment(text), s => s.segment);
    }
    return String(text || "").split(/(\s+)/);
  }

  function wrapThaiWordsHtml(text) {
    if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
      const words = segmentThaiWords(text);
      return words.map((w, idx) =>
        `<span class="th-word" data-widx="${idx}">${escapeHtml(w)}</span>`
      ).join("");
    }
    // Fallback หากเบราว์เซอร์ไม่รองรับ Intl.Segmenter: เปลี่ยนทีละบรรทัด/ประโยคแทน
    return `<span class="th-word" data-widx="0">${escapeHtml(text)}</span>`;
  }

  /* ==========================================================================
     1) ระบบเสียงฉบับเต็ม (ปิดเริ่มต้น, Fade In/Out 400ms, ไฟล์เสียงจริง + Web Audio Fallback)
     ========================================================================== */
  const SoundEngine = (() => {
    let ctx = null;
    let enabled = CONFIG.soundDefaultOn;
    let clackTimer = null;
    let railMasterGain = null;
    let railFileAudio = null;
    let railFadeRaf = null;
    let lastFlapTickAt = 0;
    let lastStationChimeAt = 0;
    let lastStationChimeIdx = -1;

    function ensureCtx() {
      if (!ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        ctx = new AudioCtx();
      }
      if (!railMasterGain && ctx) {
        railMasterGain = ctx.createGain();
        railMasterGain.gain.value = 0.0001;
        railMasterGain.connect(ctx.destination);
      }
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      return ctx;
    }

    function fadeHtmlAudio(audioEl, targetVol, durationMs = 400, pauseAtZero = false) {
      if (!audioEl) return;
      if (railFadeRaf) cancelAnimationFrame(railFadeRaf);
      const startVol = audioEl.volume;
      const startTs = performance.now();
      const step = (now) => {
        const t = clamp01((now - startTs) / durationMs);
        audioEl.volume = clamp01(startVol + (targetVol - startVol) * t);
        if (t < 1) railFadeRaf = requestAnimationFrame(step);
        else {
          railFadeRaf = null;
          if (pauseAtZero && targetVol <= 0.001) {
            try { audioEl.pause(); } catch (_) {}
          }
        }
      };
      railFadeRaf = requestAnimationFrame(step);
    }

    function playOptionalFile(src, volume = 0.35) {
      if (!src || !enabled || document.hidden) return false;
      try {
        const a = new Audio(src);
        a.volume = volume;
        a.play().catch(() => {});
        return true;
      } catch (_) {
        return false;
      }
    }

    function syncSoundButtonUi() {
      const btn = document.getElementById("soundBtn");
      if (!btn) return;
      btn.classList.toggle("active", enabled);
      btn.setAttribute("aria-pressed", String(enabled));
      const onI = document.getElementById("soundIconOn");
      const offI = document.getElementById("soundIconOff");
      if (onI) onI.style.display = enabled ? "block" : "none";
      if (offI) offI.style.display = enabled ? "none" : "block";
    }

    function setEnabled(next) {
      enabled = Boolean(next);
      if (enabled) {
        ensureCtx();
        playChime(true);
        startRailLoop();
      } else {
        stopRailLoop();
      }
      syncSoundButtonUi();
      return enabled;
    }

    function playChime(soft = false) {
      if (!enabled || document.hidden) return;
      if (MEDIA_CFG.audio?.chime && playOptionalFile(MEDIA_CFG.audio.chime, soft ? 0.25 : 0.4)) return;
      const c = ensureCtx();
      if (!c) return;
      const now = c.currentTime;
      const vol = soft ? 0.065 : 0.1;
      [{ f: 659.25, t: 0, d: 0.45 }, { f: 523.25, t: 0.22, d: 0.68 }].forEach(n => {
        const osc = c.createOscillator();
        const gain = c.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(n.f, now + n.t);
        gain.gain.setValueAtTime(0.0001, now + n.t);
        gain.gain.exponentialRampToValueAtTime(vol, now + n.t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + n.t + n.d);
        osc.connect(gain);
        gain.connect(c.destination);
        osc.start(now + n.t);
        osc.stop(now + n.t + n.d + 0.03);
      });
    }

    function playStationChime(monthIdx) {
      if (!enabled || document.hidden || monthIdx === lastStationChimeIdx) return;
      const nowMs = performance.now();
      if (nowMs - lastStationChimeAt < 6000) return;
      lastStationChimeAt = nowMs;
      lastStationChimeIdx = monthIdx;
      playChime(true);
    }

    function playRailClack() {
      if (!enabled || document.hidden) return;
      const c = ensureCtx();
      if (!c || !railMasterGain) return;
      const now = c.currentTime;
      [0, 0.16].forEach((offset, idx) => {
        const len = Math.floor(c.sampleRate * 0.05);
        const buf = c.createBuffer(1, len, c.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.24));
        const src = c.createBufferSource();
        src.buffer = buf;
        const filter = c.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.value = idx === 0 ? 180 : 140;
        filter.Q.value = 2.0;
        const gain = c.createGain();
        gain.gain.value = 0.045;
        src.connect(filter);
        filter.connect(gain);
        gain.connect(railMasterGain);
        src.start(now + offset);
      });
    }

    function startSynthRailLoop() {
      const c = ensureCtx();
      if (c && railMasterGain) {
        const now = c.currentTime;
        railMasterGain.gain.cancelScheduledValues(now);
        railMasterGain.gain.setValueAtTime(Math.max(0.0001, railMasterGain.gain.value), now);
        railMasterGain.gain.linearRampToValueAtTime(1.0, now + 0.4);
      }
      if (!clackTimer) clackTimer = setInterval(playRailClack, 1080);
    }

    function startRailLoop() {
      if (!enabled) return;
      if (MEDIA_CFG.audio?.railLoop) {
        try {
          if (!railFileAudio) {
            railFileAudio = new Audio(MEDIA_CFG.audio.railLoop);
            railFileAudio.loop = true;
            railFileAudio.volume = 0;
          }
          const p = railFileAudio.play();
          if (p && typeof p.then === "function") {
            p.then(() => fadeHtmlAudio(railFileAudio, 0.26, 400, false)).catch(() => startSynthRailLoop());
            return;
          }
        } catch (_) {}
      }
      startSynthRailLoop();
    }

    function stopRailLoop() {
      if (railFileAudio && !railFileAudio.paused) fadeHtmlAudio(railFileAudio, 0, 400, true);
      if (ctx && railMasterGain) {
        const now = ctx.currentTime;
        railMasterGain.gain.cancelScheduledValues(now);
        railMasterGain.gain.setValueAtTime(railMasterGain.gain.value, now);
        railMasterGain.gain.linearRampToValueAtTime(0.0001, now + 0.4);
      }
      if (clackTimer) {
        const ref = clackTimer;
        clackTimer = null;
        setTimeout(() => clearInterval(ref), 420);
      }
    }

    function playWhistle() {
      if (!enabled || document.hidden) return;
      const c = ensureCtx();
      if (!c) return;
      const now = c.currentTime;
      [587.33, 739.99].forEach(freq => {
        const osc = c.createOscillator();
        const gain = c.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, now);
        osc.frequency.linearRampToValueAtTime(freq * 1.015, now + 0.45);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.06, now + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);
        osc.connect(gain);
        gain.connect(c.destination);
        osc.start(now);
        osc.stop(now + 0.64);
      });
    }

    function playFlapTick() {
      if (!enabled || document.hidden) return;
      const nowMs = performance.now();
      if (nowMs - lastFlapTickAt < 75) return;
      lastFlapTickAt = nowMs;
      const c = ensureCtx();
      if (!c) return;
      const now = c.currentTime;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.028);
      gain.gain.setValueAtTime(0.025, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.036);
    }

    function playPunchStamp() {
      if (!enabled || document.hidden) return;
      if (MEDIA_CFG.audio?.stamp && playOptionalFile(MEDIA_CFG.audio.stamp, 0.35)) return;
      const c = ensureCtx();
      if (!c) return;
      const now = c.currentTime;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.exponentialRampToValueAtTime(68, now + 0.09);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.12);
    }

    return {
      setEnabled,
      isEnabled: () => enabled,
      playChime,
      playStationChime,
      startRailLoop,
      stopRailLoop,
      playWhistle,
      playFlapTick,
      playPunchStamp
    };
  })();

  /* ==========================================================================
     2) คำนวณสถิติ + SVG Helpers + ดึงสีเด่นด้วย Canvas 16×16
     ========================================================================== */
  function computeStats(data) {
    const events = data.events || [];
    const byMonth = MONTH_META.map(meta => ({ month: meta.num, meta, items: [] }));
    const byType = {
      "เพลง/MV": 0,
      "คอนเสิร์ต/อีเวนต์/แฟนมีต": 0,
      "ละคร/ซีรีส์/รายการ": 0,
      "โฆษณา/แบรนด์/นิตยสาร": 0,
      "อื่นๆ": 0
    };
    events.forEach(ev => {
      const m = Number(ev.month);
      if (m >= 1 && m <= 12) byMonth[m - 1].items.push(ev);
      if (Object.prototype.hasOwnProperty.call(byType, ev.type)) byType[ev.type] += 1;
      else byType["อื่นๆ"] += 1;
    });
    let busiestMonth = byMonth[0];
    byMonth.forEach(m => { if (m.items.length > busiestMonth.items.length) busiestMonth = m; });
    const activeStationsCount = byMonth.filter(m => m.items.length > 0).length;
    const sortedCats = Object.entries(byType).sort((a, b) => b[1] - a[1]);
    return {
      totalEvents: events.length,
      byMonth,
      byType,
      busiestMonth,
      activeStationsCount,
      restStationsCount: 12 - activeStationsCount,
      topCategoryName: (sortedCats[0] || ["เพลง/MV", 0])[0],
      sortedCats
    };
  }

  function getStationMedia(mObj) {
    const featured = mObj.items.find(i => i.featured) || mObj.items[0] || null;
    const photos = [];
    let video = null;

    mObj.items.forEach(ev => {
      if (Array.isArray(ev.photos)) {
        ev.photos.forEach(p => {
          if (p && p.src) {
            photos.push({
              src: p.src,
              mobileSrc: p.mobileSrc || "",
              webp: p.webp || "",
              avif: p.avif || "",
              srcset: p.srcset || "",
              alt: p.alt || `${DATA.profile.name} — ${ev.title}`,
              focalPoint: p.focalPoint || ev.focalPoint || { x: 50, y: 28 },
              eventTitle: ev.title,
              date: ev.date
            });
          }
        });
      }
      if (ev.image) {
        photos.push({
          src: ev.image,
          mobileSrc: "",
          webp: "",
          avif: "",
          srcset: "",
          alt: `${DATA.profile.name} — ${ev.title}`,
          focalPoint: ev.focalPoint || { x: 50, y: 28 },
          eventTitle: ev.title,
          date: ev.date
        });
      }
      if (!video && ev.video && ev.video.src) {
        video = {
          src: ev.video.src,
          webm: ev.video.webm || "",
          poster: ev.video.poster || "",
          alt: `${DATA.profile.name} — วิดีโอ ${ev.title}`,
          focalPoint: ev.focalPoint || { x: 50, y: 28 },
          eventTitle: ev.title,
          date: ev.date
        };
      }
    });

    // รองรับรูปที่อัปโหลดเองในสถานีพักผ่อน (เมษายน) หรือภาพตัวอย่างประจำเดือน
    if (photos.length === 0) {
      const customRest = window.PRAEW_STATION_CUSTOM_PHOTOS && window.PRAEW_STATION_CUSTOM_PHOTOS[mObj.month];
      const fallbackList = (Array.isArray(customRest) && customRest.length > 0)
        ? customRest
        : (Array.isArray(mObj.meta.samplePhotos) ? mObj.meta.samplePhotos : []);
      fallbackList.forEach(p => {
        if (p && p.src) {
          photos.push({
            src: p.src,
            mobileSrc: p.mobileSrc || "",
            webp: p.webp || "",
            avif: p.avif || "",
            srcset: "",
            alt: p.alt || `สถานี${mObj.meta.name}`,
            focalPoint: p.focalPoint || { x: 50, y: 34 },
            eventTitle: featured ? featured.title : `สถานีพักผ่อน (${mObj.meta.name})`,
            date: featured ? featured.date : `${mObj.meta.name} 2026`
          });
        }
      });
    }

    return { featured, photos, video };
  }

  function extractDominantColor(imgEl, fallbackHex) {
    try {
      const c = document.createElement("canvas");
      c.width = 16;
      c.height = 16;
      const ctx = c.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(imgEl, 0, 0, 16, 16);
      const data = ctx.getImageData(0, 0, 16, 16).data;
      let bestScore = -1, bestRgb = null;
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
        if (a < 128) continue;
        const max = Math.max(r, g, b), min = Math.min(r, g, b);
        const lum = (max + min) / 510;
        if (lum < 0.2 || lum > 0.85) continue;
        const sat = max === 0 ? 0 : (max - min) / max;
        const score = sat * 1.4 + (1 - Math.abs(lum - 0.56));
        if (score > bestScore) { bestScore = score; bestRgb = [r, g, b]; }
      }
      if (!bestRgb) return fallbackHex;
      const h = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
      return `#${h(bestRgb[0])}${h(bestRgb[1])}${h(bestRgb[2])}`;
    } catch (_) {
      return fallbackHex;
    }
  }

  function buildAutoSummary(stats, data) {
    const topCat = stats.topCategoryName;
    const total = stats.totalEvents;
    const busy = stats.busiestMonth;
    const top1 = data.topWorks?.[0]?.title || "ช่วงเวลาแห่งความทรงจำ";
    if (total === 0) return `ปี ${data.profile.year} คือขบวนรถไฟแห่งการพักผ่อนและเก็บแรงบันดาลใจ เพื่อเตรียมพร้อมออกเดินทางครั้งใหม่ไปด้วยกัน`;
    if (topCat === "เพลง/MV") return `ปี ${data.profile.year} ของ${data.profile.name} คือการเดินทางที่อบอวลด้วยเสียงเพลงกว่า ${total} หมุดหมาย พีกที่สุดในเดือน${busy.meta.name} และตราตรึงใจที่สุดกับ ${top1}`;
    if (topCat === "คอนเสิร์ต/อีเวนต์/แฟนมีต") return `ปี ${data.profile.year} ของ${data.profile.name} คือปีแห่งเวทีและรอยยิ้มใกล้ชิดแฟนคลับตลอด ${total} เหตุการณ์ คึกคักที่สุดในเดือน${busy.meta.name} พร้อมจุดหมายสุดพิเศษอย่าง ${top1}`;
    if (topCat === "ละคร/ซีรีส์/รายการ") return `ปี ${data.profile.year} ของ${data.profile.name} คือปีแห่งการสวมบทบาทและเรื่องเล่าหน้าจอ ผ่าน ${total} สถานีความทรงจำที่มีเดือน${busy.meta.name}เป็นช่วงเวลาที่เปล่งประกายที่สุด`;
    return `ปี ${data.profile.year} ของ${data.profile.name} คือปีแห่งก้าวเติบโตครั้งสำคัญตลอด ${total} เรื่องราว โดยมีเดือน${busy.meta.name}เป็นสถานีที่คึกคักที่สุดของขบวน`;
  }

  function getCategoryIconSvg(type) {
    switch (type) {
      case "เพลง/MV":
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>`;
      case "คอนเสิร์ต/อีเวนต์/แฟนมีต":
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`;
      case "ละคร/ซีรีส์/รายการ":
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="6" width="20" height="14" rx="2"/><path d="M2 10h20"/><path d="M7 6l2 4M13 6l2 4"/></svg>`;
      case "โฆษณา/แบรนด์/นิตยสาร":
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>`;
      default:
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="6"/><path d="M15.477 12.89L17 22l-5-3-5 3 1.523-9.11"/></svg>`;
    }
  }

  function getBarcodeSvg() {
    return `<svg class="ticket-barcode" viewBox="0 0 110 22" fill="currentColor" aria-hidden="true">
      <rect x="0" y="0" width="3" height="22"/><rect x="5" y="0" width="1.5" height="22"/>
      <rect x="9" y="0" width="4" height="22"/><rect x="16" y="0" width="2" height="22"/>
      <rect x="20" y="0" width="1.5" height="22"/><rect x="24" y="0" width="3.5" height="22"/>
      <rect x="30" y="0" width="2" height="22"/><rect x="35" y="0" width="4.5" height="22"/>
      <rect x="42" y="0" width="1.5" height="22"/><rect x="46" y="0" width="3" height="22"/>
      <rect x="52" y="0" width="2" height="22"/><rect x="57" y="0" width="4" height="22"/>
      <rect x="64" y="0" width="1.5" height="22"/><rect x="68" y="0" width="3" height="22"/>
      <rect x="74" y="0" width="2" height="22"/><rect x="79" y="0" width="4" height="22"/>
      <rect x="86" y="0" width="1.5" height="22"/><rect x="90" y="0" width="3" height="22"/>
      <rect x="96" y="0" width="2" height="22"/><rect x="101" y="0" width="3.5" height="22"/>
      <rect x="107" y="0" width="2.5" height="22"/>
    </svg>`;
  }

  function getStationStampSvg(meta) {
    const num = String(meta.num).padStart(2, "0");
    return `
      <svg viewBox="0 0 100 100" fill="none" aria-hidden="true">
        <circle cx="50" cy="50" r="44" stroke="currentColor" stroke-width="3.2" stroke-dasharray="6 3"/>
        <circle cx="50" cy="50" r="36" stroke="currentColor" stroke-width="1.6"/>
        <line x1="16" y1="38" x2="84" y2="38" stroke="currentColor" stroke-width="1.4"/>
        <line x1="16" y1="62" x2="84" y2="62" stroke="currentColor" stroke-width="1.4"/>
        <text x="50" y="31" text-anchor="middle" fill="currentColor" font-family="IBM Plex Mono, monospace" font-size="10.5" font-weight="700">ST.${num}</text>
        <text x="50" y="55" text-anchor="middle" fill="currentColor" font-family="Prompt, sans-serif" font-size="14" font-weight="800">${escapeHtml(meta.short)}</text>
        <text x="50" y="75" text-anchor="middle" fill="currentColor" font-family="IBM Plex Mono, monospace" font-size="9.5" font-weight="700">2026</text>
      </svg>
    `;
  }

  function buildSplitFlapCellHtml(finalChar) {
    const ch = escapeHtml(finalChar);
    return `
      <span class="flap-tile-3d" aria-hidden="true" data-flap-char="${ch}">
        <span class="flap-half top-static"><span>${ch}</span></span>
        <span class="flap-half bot-static"><span>${ch}</span></span>
        <span class="flap-half leaf-top"><span>${ch}</span></span>
        <span class="flap-half leaf-bot"><span>${ch}</span></span>
      </span>
    `;
  }

  // วาดภาพประกอบสไตล์ภาพยนตร์รถไฟยามเย็น-กลางคืน (Makoto Shinkai / MV Atmosphere)
  // ใช้แทนช่วงที่ยังไม่ได้ใส่รูปจริง และให้ทุกสถานี 12 เดือนมีบรรยากาศเฉพาะตัวชัดเจน
  let motifUidCounter = 0;
  function getPlaceholderMotifSvg(motif, accent, opts = {}) {
    const uid = `m${++motifUidCounter}`;
    const c1 = opts.c1 || "#161634";
    const c2 = opts.c2 || "#a8574c";
    const frameIdx = Number(opts.frameIdx || 0);
    const sunShiftX = [680, 560, 760, 620][frameIdx % 4];
    const sunShiftY = [275, 240, 315, 290][frameIdx % 4];

    // เลเยอร์ท้องฟ้า เมฆแสงทอง และดวงดาวพื้นฐานที่ใช้ร่วมกัน
    const commonSky = `
      <defs>
        <linearGradient id="${uid}_sky" x1="0" y1="0" x2="0.18" y2="1">
          <stop offset="0%" stop-color="${c1}"/>
          <stop offset="52%" stop-color="${c2}" stop-opacity="0.72"/>
          <stop offset="100%" stop-color="${accent}" stop-opacity="0.92"/>
        </linearGradient>
        <radialGradient id="${uid}_sun" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#fff8dc" stop-opacity="0.92"/>
          <stop offset="32%" stop-color="#ffd58c" stop-opacity="0.52"/>
          <stop offset="68%" stop-color="${accent}" stop-opacity="0.18"/>
          <stop offset="100%" stop-color="${accent}" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="${uid}_beam" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#fff4cf" stop-opacity="0.34"/>
          <stop offset="100%" stop-color="${accent}" stop-opacity="0"/>
        </linearGradient>
        <linearGradient id="${uid}_cloud" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#ffe7bd" stop-opacity="0.46"/>
          <stop offset="100%" stop-color="${c1}" stop-opacity="0.14"/>
        </linearGradient>
      </defs>
      <rect width="1200" height="800" fill="url(#${uid}_sky)"/>
      <circle cx="${sunShiftX}" cy="${sunShiftY}" r="280" fill="url(#${uid}_sun)"/>
      <!-- ดาวระยิบระยับบนฟ้ายามเย็น -->
      <g fill="#fff8e3">
        <circle cx="150" cy="96" r="2.2" opacity="0.75"/><circle cx="290" cy="145" r="1.6" opacity="0.6"/>
        <circle cx="430" cy="78" r="2.5" opacity="0.8"/><circle cx="575" cy="122" r="1.5" opacity="0.55"/>
        <circle cx="845" cy="88" r="2.4" opacity="0.85"/><circle cx="970" cy="154" r="1.8" opacity="0.7"/>
        <circle cx="1085" cy="105" r="2.1" opacity="0.75"/><circle cx="215" cy="212" r="1.4" opacity="0.5"/>
        <circle cx="910" cy="220" r="1.5" opacity="0.6"/>
      </g>
      <!-- แนวเมฆยามเย็นขอบสีทอง -->
      <g fill="url(#${uid}_cloud)">
        <ellipse cx="240" cy="240" rx="220" ry="38" opacity="0.55"/>
        <ellipse cx="360" cy="226" rx="145" ry="30" opacity="0.62"/>
        <ellipse cx="920" cy="205" rx="250" ry="42" opacity="0.58"/>
        <ellipse cx="790" cy="192" rx="150" ry="28" opacity="0.52"/>
        <ellipse cx="620" cy="360" rx="340" ry="26" opacity="0.34"/>
      </g>
    `;

    // โบเก้แสงอุ่นลอยหน้าฉาก (เพิ่มมิติเหมือนถ่ายด้วยเลนส์ภาพยนตร์)
    const bokehForeground = `
      <g pointer-events="none">
        <circle cx="190" cy="480" r="34" fill="#ffe6ad" opacity="0.1"/>
        <circle cx="1030" cy="340" r="46" fill="${accent}" opacity="0.14"/>
        <circle cx="885" cy="520" r="26" fill="#fff3cf" opacity="0.12"/>
        <circle cx="340" cy="310" r="18" fill="#ffd9a0" opacity="0.14"/>
        <circle cx="740" cy="180" r="22" fill="#ffffff" opacity="0.09"/>
      </g>
    `;

    // สายไฟเหนือรางรถไฟสไตล์ญี่ปุ่น (โค้งพาดมุมบนสร้างบรรยากาศรถไฟทันที)
    const railwayWires = `
      <g fill="none" stroke="#191430" stroke-opacity="0.38" stroke-width="2">
        <path d="M0 110 Q540 198 1200 135"/>
        <path d="M0 148 Q560 228 1200 165" stroke-opacity="0.24" stroke-width="1.4"/>
      </g>
      <g fill="#121024" opacity="0.55">
        <rect x="128" y="88" width="9" height="470"/>
        <rect x="114" y="128" width="46" height="6" rx="2"/>
        <rect x="1062" y="112" width="10" height="450"/>
        <rect x="1038" y="152" width="52" height="6" rx="2"/>
      </g>
    `;

    let fg = "";
    switch (motif) {
      case "track":
        fg = `
          ${railwayWires}
          <!-- ภูเขา 2 ชั้น + แสงไฟเมืองไกลๆ -->
          <path d="M0 520 Q230 390 480 468 T960 445 T1200 470 L1200 800 L0 800 Z" fill="#1b1636" opacity="0.72"/>
          <path d="M0 570 Q310 470 610 530 T1200 505 L1200 800 L0 800 Z" fill="#110f24" opacity="0.92"/>
          <!-- รางรถไฟพุ่งสู่เส้นขอบฟ้าสะท้อนแสงตะวัน -->
          <path d="M565 520 L185 800 M635 520 L1015 800" stroke="#ffe5aa" stroke-width="5.5" opacity="0.75"/>
          <path d="M565 520 L185 800 M635 520 L1015 800" stroke="${accent}" stroke-width="2.5" opacity="0.95"/>
          <g stroke="#ffe3a3" stroke-linecap="round">
            <line x1="510" y1="560" x2="690" y2="560" stroke-width="3" opacity="0.45"/>
            <line x1="445" y1="608" x2="755" y2="608" stroke-width="4" opacity="0.52"/>
            <line x1="365" y1="668" x2="835" y2="668" stroke-width="5" opacity="0.58"/>
            <line x1="270" y1="738" x2="930" y2="738" stroke-width="6.5" opacity="0.65"/>
          </g>
          <!-- เงาขบวนรถไฟไกลๆ พร้อมไฟหน้าอุ่น -->
          <rect x="526" y="476" width="148" height="44" rx="12" fill="#171630" stroke="#ffd896" stroke-opacity="0.45" stroke-width="2"/>
          <rect x="546" y="487" width="38" height="16" rx="4" fill="#ffe6a8" opacity="0.88"/>
          <rect x="594" y="487" width="38" height="16" rx="4" fill="#ffe6a8" opacity="0.88"/>
          <circle cx="548" cy="512" r="5" fill="#fff7d6"/><circle cx="652" cy="512" r="5" fill="#fff7d6"/>
        `;
        break;
      case "vinyl":
        fg = `
          <!-- ลำแสงโกลเดนอาวร์ + แผ่นเสียงเรืองแสงกลางฟ้ายามเย็น -->
          <polygon points="${sunShiftX},${sunShiftY} 220,800 540,800" fill="url(#${uid}_beam)" opacity="0.5"/>
          <polygon points="${sunShiftX},${sunShiftY} 720,800 1080,800" fill="url(#${uid}_beam)" opacity="0.45"/>
          <g transform="translate(690 360)">
            <circle r="228" fill="#121126" fill-opacity="0.72" stroke="#ffe5a3" stroke-opacity="0.34" stroke-width="2.5"/>
            <circle r="192" fill="none" stroke="#ffe5a3" stroke-opacity="0.22" stroke-width="1.5" stroke-dasharray="14 10"/>
            <circle r="154" fill="none" stroke="${accent}" stroke-opacity="0.36" stroke-width="2"/>
            <circle r="118" fill="none" stroke="#fff3d1" stroke-opacity="0.24" stroke-width="1.5"/>
            <circle r="68" fill="${accent}" opacity="0.9"/>
            <circle r="48" fill="none" stroke="#fff7df" stroke-opacity="0.6" stroke-width="1.5"/>
            <circle r="14" fill="#141326"/>
          </g>
          <path d="M0 615 Q340 535 680 595 T1200 560 L1200 800 L0 800 Z" fill="#100f22" opacity="0.88"/>
          <!-- คลื่นเสียงสีทองอ่อน -->
          <path d="M120 685 Q240 640 360 685 T600 685 T840 685 T1080 685" fill="none" stroke="#ffe5a3" stroke-opacity="0.42" stroke-width="2.5"/>
        `;
        break;
      case "stage":
        fg = `
          <!-- ลำแสงสปอตไลต์เวทีคอนเสิร์ต 5 ลำ -->
          <polygon points="180,0 480,800 70,800" fill="url(#${uid}_beam)" opacity="0.75"/>
          <polygon points="440,0 710,800 320,800" fill="url(#${uid}_beam)" opacity="0.68"/>
          <polygon points="620,0 820,800 420,800" fill="url(#${uid}_beam)" opacity="0.8"/>
          <polygon points="840,0 1090,800 660,800" fill="url(#${uid}_beam)" opacity="0.65"/>
          <polygon points="1040,0 1200,800 880,800" fill="url(#${uid}_beam)" opacity="0.7"/>
          <!-- เวที + ทะเลแท่งไฟอบอุ่น -->
          <rect x="0" y="575" width="1200" height="225" fill="#0f0e21" opacity="0.88"/>
          <line x1="0" y1="575" x2="1200" y2="575" stroke="#ffe4a4" stroke-width="3.5" opacity="0.78"/>
          <ellipse cx="600" cy="575" rx="340" ry="34" fill="${accent}" opacity="0.34"/>
          <g fill="#ffe6a8">
            <circle cx="120" cy="655" r="4" opacity="0.75"/><circle cx="185" cy="690" r="5" opacity="0.85"/>
            <circle cx="260" cy="665" r="3.5" opacity="0.65"/><circle cx="340" cy="705" r="5.5" opacity="0.8"/>
            <circle cx="430" cy="672" r="4.5" opacity="0.75"/><circle cx="520" cy="712" r="5" opacity="0.9"/>
            <circle cx="620" cy="678" r="4" opacity="0.7"/><circle cx="715" cy="708" r="5.5" opacity="0.85"/>
            <circle cx="810" cy="668" r="4" opacity="0.75"/><circle cx="910" cy="695" r="5" opacity="0.85"/>
            <circle cx="1005" cy="662" r="4.5" opacity="0.7"/><circle cx="1095" cy="702" r="5" opacity="0.8"/>
          </g>
        `;
        break;
      case "film":
        fg = `
          <!-- ฟิล์มภาพยนตร์ + แสงไฟเมืองยามค่ำคืน -->
          <rect x="110" y="105" width="980" height="575" rx="30" fill="#121026" fill-opacity="0.32" stroke="#ffe5a3" stroke-opacity="0.36" stroke-width="2.5"/>
          <line x1="110" y1="168" x2="1090" y2="168" stroke="#ffe5a3" stroke-opacity="0.2" stroke-width="1.5"/>
          <line x1="110" y1="618" x2="1090" y2="618" stroke="#ffe5a3" stroke-opacity="0.2" stroke-width="1.5"/>
          <g fill="#ffe5a3" opacity="0.28">
            <rect x="155" y="124" width="38" height="24" rx="5"/><rect x="235" y="124" width="38" height="24" rx="5"/>
            <rect x="315" y="124" width="38" height="24" rx="5"/><rect x="850" y="124" width="38" height="24" rx="5"/>
            <rect x="930" y="124" width="38" height="24" rx="5"/><rect x="1010" y="124" width="38" height="24" rx="5"/>
          </g>
          <circle cx="600" cy="392" r="118" fill="${accent}" opacity="0.26"/>
          <circle cx="600" cy="392" r="82" fill="none" stroke="#ffe8b5" stroke-opacity="0.58" stroke-width="2.5"/>
          <polygon points="578,348 654,392 578,436" fill="#fff7e2" opacity="0.86"/>
        `;
        break;
      case "moon":
      case "stars":
        fg = `
          <!-- พระจันทร์เสี้ยว + ทางช้างเผือก + เงาสะท้อนผิวน้ำสงบ -->
          <path d="M120 440 Q580 175 1120 95" fill="none" stroke="#fff2d2" stroke-opacity="0.14" stroke-width="85" stroke-linecap="round"/>
          <circle cx="815" cy="215" r="76" fill="#fff4d2" opacity="0.92"/>
          <circle cx="848" cy="196" r="66" fill="${c1}"/>
          <path d="M0 545 Q280 455 560 515 T1200 485 L1200 620 L0 620 Z" fill="#0d1126" opacity="0.84"/>
          <rect x="0" y="618" width="1200" height="182" fill="#090c1c" opacity="0.9"/>
          <!-- เงาพระจันทร์สะท้อนผิวน้ำ -->
          <g fill="#ffe8b5" opacity="0.48">
            <rect x="765" y="636" width="102" height="4" rx="2"/>
            <rect x="782" y="656" width="70" height="3.5" rx="2" opacity="0.72"/>
            <rect x="795" y="676" width="44" height="3" rx="2" opacity="0.55"/>
            <rect x="772" y="698" width="84" height="3" rx="2" opacity="0.38"/>
          </g>
        `;
        break;
      case "lantern":
        fg = `
          <!-- โคมเทศกาลญี่ปุ่น Bon Odori + พลุแสงทอง -->
          <g stroke="#ffe6a8" stroke-width="2" opacity="0.65">
            <line x1="880" y1="180" x2="880" y2="115"/><line x1="880" y1="180" x2="940" y2="145"/>
            <line x1="880" y1="180" x2="940" y2="215"/><line x1="880" y1="180" x2="880" y2="245"/>
            <line x1="880" y1="180" x2="820" y2="215"/><line x1="880" y1="180" x2="820" y2="145"/>
          </g>
          <path d="M0 165 Q600 320 1200 160" fill="none" stroke="#ffe5a3" stroke-opacity="0.52" stroke-width="3"/>
          <g>
            <ellipse cx="210" cy="222" rx="34" ry="44" fill="${accent}" opacity="0.88"/>
            <ellipse cx="210" cy="222" rx="18" ry="26" fill="#fff2c8" opacity="0.55"/>
            <ellipse cx="420" cy="268" rx="30" ry="40" fill="#f8a85e" opacity="0.9"/>
            <ellipse cx="420" cy="268" rx="15" ry="22" fill="#fff5d4" opacity="0.55"/>
            <ellipse cx="640" cy="276" rx="36" ry="46" fill="${accent}" opacity="0.92"/>
            <ellipse cx="640" cy="276" rx="19" ry="28" fill="#fff3c9" opacity="0.6"/>
            <ellipse cx="860" cy="252" rx="32" ry="42" fill="#f7965c" opacity="0.88"/>
            <ellipse cx="1040" cy="205" rx="34" ry="44" fill="${accent}" opacity="0.86"/>
          </g>
          <path d="M0 570 Q360 510 720 555 T1200 530 L1200 800 L0 800 Z" fill="#130e24" opacity="0.9"/>
        `;
        break;
      case "badge":
        fg = `
          <!-- เส้นขอบฟ้าเมืองทอง + เหรียญดาวเกียรติยศเปล่งแสง -->
          <polygon points="620,295 280,800 960,800" fill="url(#${uid}_beam)" opacity="0.55"/>
          <g transform="translate(620 310)">
            <circle r="142" fill="${accent}" opacity="0.22"/>
            <circle r="102" fill="none" stroke="#ffe8b0" stroke-opacity="0.62" stroke-width="2.5" stroke-dasharray="10 7"/>
            <polygon points="0,-68 18,-20 68,-20 28,12 42,60 0,30 -42,60 -28,12 -68,-20 -18,-20" fill="#ffe7ad" opacity="0.9"/>
          </g>
          <!-- เงาตึกเมืองสว่างไฟ -->
          <g fill="#121024" opacity="0.88">
            <rect x="0" y="570" width="1200" height="230"/>
            <rect x="65" y="475" width="95" height="120"/><rect x="190" y="435" width="84" height="160"/>
            <rect x="315" y="495" width="110" height="100"/><rect x="820" y="450" width="105" height="145"/>
            <rect x="960" y="420" width="92" height="175"/><rect x="1080" y="485" width="85" height="110"/>
          </g>
          <g fill="#ffe4a4" opacity="0.62">
            <rect x="208" y="460" width="12" height="12"/><rect x="234" y="460" width="12" height="12"/>
            <rect x="208" y="486" width="12" height="12"/><rect x="980" y="446" width="14" height="12"/>
            <rect x="1008" y="446" width="14" height="12"/><rect x="980" y="472" width="14" height="12"/>
          </g>
        `;
        break;
      default:
        fg = `
          ${railwayWires}
          <!-- ฉากยามเย็นแนวภูเขา สะพานรถไฟ และทะเลแสงทอง -->
          <polygon points="${sunShiftX},${sunShiftY} 140,800 540,800" fill="url(#${uid}_beam)" opacity="0.46"/>
          <path d="M0 535 Q280 418 580 492 T1200 468 L1200 800 L0 800 Z" fill="#181533" opacity="0.74"/>
          <!-- สะพานรถไฟโค้งพาดขอบฟ้า -->
          <path d="M0 595 L1200 560" stroke="#ffe4a8" stroke-opacity="0.45" stroke-width="5"/>
          <path d="M0 605 Q150 560 300 605 T600 595 T900 585 T1200 575 L1200 800 L0 800 Z" fill="#100f22" opacity="0.92"/>
          <!-- หน้าต่างรถไฟสว่างอุ่นแล่นบนสะพาน -->
          <g fill="#ffe8b0" opacity="0.88">
            <rect x="440" y="556" width="38" height="16" rx="4"/>
            <rect x="490" y="554" width="38" height="16" rx="4"/>
            <rect x="540" y="552" width="38" height="16" rx="4"/>
            <rect x="590" y="550" width="38" height="16" rx="4"/>
            <rect x="640" y="548" width="38" height="16" rx="4"/>
          </g>
        `;
        break;
    }

    return `<svg class="${opts.cls || "placeholder-plate-art"}" viewBox="0 0 1200 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${commonSky}${fg}${bokehForeground}</svg>`;
  }

  /* ==========================================================================
     3) สร้าง DOM ทุกส่วน (Hero Scrub + S1–S3 + 12 Pinned Sticky Stations +
        Transit Bridges + Mode D Scale-out Grid + Reel + S16–S21)
     ========================================================================== */
  const STATS = computeStats(DATA);
  const LIGHTBOX_ITEMS = [];
  const STATION_MEDIA_CACHE = [];
  let selectedCardMonth = 10;

  function renderAllSections() {
    const main = document.getElementById("journeyMain");
    LIGHTBOX_ITEMS.length = 0;
    STATION_MEDIA_CACHE.length = 0;

    STATS.byMonth.forEach((mObj, idx) => {
      const media = getStationMedia(mObj);
      STATION_MEDIA_CACHE.push({ monthIndex: idx, mObj, media, accent: mObj.meta.accent });

      if (media.photos.length > 0) {
        media.photos.forEach(p => {
          LIGHTBOX_ITEMS.push({
            kind: "photo", src: p.src, webp: p.webp, alt: p.alt,
            title: p.eventTitle, sub: `สถานี${mObj.meta.name} · ${p.date}`,
            monthIndex: idx, meta: mObj.meta
          });
        });
      } else if (media.video) {
        LIGHTBOX_ITEMS.push({
          kind: "video", src: media.video.src, webm: media.video.webm, poster: media.video.poster,
          alt: media.video.alt, title: media.video.eventTitle,
          sub: `สถานี${mObj.meta.name} · ${media.video.date}`,
          monthIndex: idx, meta: mObj.meta
        });
      } else {
        LIGHTBOX_ITEMS.push({
          kind: "placeholder",
          title: media.featured ? media.featured.title : `สถานีพักผ่อน (${mObj.meta.name})`,
          sub: `สถานี${mObj.meta.name} · วางไฟล์รูปที่ assets/photos/${mObj.meta.code}-01.jpg`,
          monthIndex: idx, meta: mObj.meta
        });
      }
    });

    const dramaBrandOther =
      (STATS.byType["ละคร/ซีรีส์/รายการ"] || 0) +
      (STATS.byType["โฆษณา/แบรนด์/นิตยสาร"] || 0) +
      (STATS.byType["อื่นๆ"] || 0);

    const boardRows = [
      { val: STATS.totalEvents, title: "งานและความทรงจำทั้งปี", desc: `กระจายตัวใน ${STATS.activeStationsCount} สถานีที่มีกิจกรรม และ ${STATS.restStationsCount} สถานีพักผ่อน` },
      { val: STATS.byType["เพลง/MV"] || 0, title: "ผลงานเพลง / MV", desc: "บทเพลงสำคัญที่พาเสียงร้องและรอยยิ้มของแพรวออกเดินทาง" },
      { val: STATS.byType["คอนเสิร์ต/อีเวนต์/แฟนมีต"] || 0, title: "คอนเสิร์ต / อีเวนต์ / แฟนมีต", desc: "เวทีการแสดงสด โรดโชว์ และช่วงเวลาใกล้ชิดกับแฟนคลับ" },
      { val: dramaBrandOther, title: "ซีรีส์ / นิตยสาร / ก้าวสำคัญ", desc: "บทบาทการแสดง งานการกุศล การเลื่อนขั้นทีม และผลเลือกตั้ง GE6" }
    ];

    const worksOrder = [3, 2, 1]
      .map(r => (DATA.topWorks || []).find(w => w.rank === r))
      .filter(Boolean);

    // สร้าง 12 สถานีแบบเฟรมเดียว (เรียงเป็นลูกตรงของ #journeyMain เพื่อให้เปลี่ยนฉากต่อกันทันที)
    const stationsHtml = STATION_MEDIA_CACHE.map((entry) => buildPinnedStationSceneHtml(entry)).join("");

    main.innerHTML = `
      <!-- ===================== S0: HERO SINGLE-FRAME SCENE ===================== -->
      <section class="story-scene train-scene scene-hero" id="hero" data-scene-type="hero" data-stop-key="hero" data-short="ต้นทาง" data-label="ชานชาลาต้นทาง" data-accent="#f59e56">
        <div class="scene-stage hero-section">
          <div class="scene-visual-shell">
            ${buildHeroVisualHtml()}
            <div class="scrub-load-bar" id="heroScrubBar"><div class="scrub-load-fill" id="heroScrubFill"></div></div>
          </div>
          <div class="hero-scrim" aria-hidden="true"></div>

          <div class="section-container hero-grid" style="padding:calc(68px + var(--sat)) 20px calc(86px + var(--sab));">
            <div class="hero-copy" id="heroCopyBlock">
              <span class="eyebrow-mono">PLATFORM 2026 · SINGLE-FRAME EXPRESS</span>
              <h1 class="hero-super-title">แพรว 2026</h1>
              <p class="editorial-lead">
                การเดินทางหนึ่งปีบนรถไฟ <strong>“${escapeHtml(DATA.profile.songTheme)}”</strong> —
                ชมเรื่องราวต่อเนื่องในเฟรมเดียวผ่าน ${STATS.totalEvents} หมุดหมายแห่งความทรงจำของ ${escapeHtml(DATA.profile.name)} ตลอด 12 สถานีของปี ${DATA.profile.year}
              </p>
              <div class="hero-cta-row">
                <button type="button" class="btn-primary" id="heroStartBtn">
                  <span>ขึ้นรถไฟออกเดินทาง</span>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M12 5l7 7-7 7"/></svg>
                </button>
                <button type="button" class="btn-ghost" id="heroCruiseBtn">
                  <span>เปิดโหมดอ่านต่อเนื่อง</span>
                </button>
              </div>
            </div>

            <aside class="ticket-card" id="heroTicketAside" aria-label="ตั๋วขึ้นรถไฟขบวนพิเศษ">
              <div class="ticket-top-meta">
                <span>SPECIAL EXPRESS PASS</span>
                <span>${escapeHtml(DATA.profile.trainCode)}</span>
              </div>
              <div style="text-align:center;padding:10px 0;border-top:1px solid var(--ticket-border);border-bottom:1px solid var(--ticket-border);">
                <h2 style="font-family:var(--font-head);font-size:clamp(20px,3vw,28px);font-weight:800;margin:0;line-height:1.3;color:var(--ticket-ink);">
                  ${escapeHtml(DATA.profile.name)} · ${DATA.profile.year}<br/>ขบวนพิเศษ
                </h2>
                <p style="font-family:var(--font-head);font-size:13.5px;font-weight:600;color:#a9442a;margin:6px 0 0;">
                  ${escapeHtml(DATA.profile.team)}
                </p>
              </div>
              <div class="hero-route-strip">
                <span>สถานีมกราคม</span>
                <span class="route-arrow-line"></span>
                <span>ปลายทาง 2026</span>
              </div>
              <div class="ticket-stub">
                <div class="ticket-code">
                  ผู้โดยสาร: แฟนคลับของแพรว<br/>
                  12 สถานี · ${STATS.totalEvents} ความทรงจำ
                </div>
                ${getBarcodeSvg()}
              </div>
            </aside>
          </div>
        </div>
      </section>

      <!-- ===================== S1: ออกเดินทาง ===================== -->
      <section class="story-section train-scene departure-section" id="departure" data-scene-type="section" data-stop-key="departure" data-short="ออกเดินทาง" data-label="ออกเดินทาง" data-accent="#e36d8b">
        <div class="section-container departure-lines">
          <div class="chime-pill reveal-up">♪ ติ๊ง-ต่อง · ขบวนพิเศษกำลังออกจากชานชาลา</div>
          <p class="departure-line"><span class="mask-line"><span class="mask-line-inner">ปี ${DATA.profile.year} นี้...</span></span></p>
          <p class="departure-line"><span class="mask-line mask-delay-1"><span class="mask-line-inner">มีเรื่องราวมากมายเกิดขึ้นตลอดสองข้างทาง...</span></span></p>
          <p class="departure-line highlight"><span class="mask-line mask-delay-2"><span class="mask-line-inner">ขึ้นรถไฟไปด้วยกันนะ</span></span></p>
        </div>
      </section>

      <!-- ===================== S2: ป้ายบอกเที่ยวรถ Split-Flap 3D ===================== -->
      <section class="story-section train-scene" id="board" data-scene-type="section" data-stop-key="board" data-short="ป้าย" data-label="ป้ายบอกเที่ยวรถ" data-accent="#f8cf86">
        <div class="section-container">
          <div class="eyebrow-mono reveal-up">DEPARTURE SUMMARY BOARD</div>
          <h2 class="display-heading"><span class="mask-line"><span class="mask-line-inner">ป้ายบอกเที่ยวรถปี ${DATA.profile.year}</span></span></h2>

          <div class="splitflap-board reveal-up reveal-d1">
            <div class="board-topbar">
              <span><i class="board-dot"></i>ขบวน ${escapeHtml(DATA.profile.name)}</span>
              <span>ON TIME · ${DATA.profile.year}</span>
            </div>
            <div class="flap-grid">
              ${boardRows.map(row => {
                const str = String(Math.min(99, row.val)).padStart(2, "0");
                return `
                  <div class="flap-row" data-flap-target="${row.val}">
                    <div class="flap-digits" aria-label="${row.val} ${escapeHtml(row.title)}">
                      ${buildSplitFlapCellHtml(str[0])}
                      ${buildSplitFlapCellHtml(str[1])}
                    </div>
                    <div>
                      <p class="flap-label-title">${escapeHtml(row.title)}</p>
                      <p class="flap-label-desc">${escapeHtml(row.desc)}</p>
                    </div>
                  </div>
                `;
              }).join("")}
            </div>
          </div>
        </div>
      </section>

      <!-- ===================== S3: แผนที่เส้นทาง 12 สถานี ===================== -->
      <section class="story-section train-scene" id="route" data-scene-type="section" data-stop-key="route" data-short="แผนที่" data-label="แผนที่ 12 สถานี" data-accent="#f09c56">
        <div class="section-container">
          <div class="eyebrow-mono reveal-up">2026 RAILWAY ROUTE MAP</div>
          <h2 class="display-heading"><span class="mask-line"><span class="mask-line-inner">แผนที่เส้นทาง 12 สถานี</span></span></h2>
          ${buildRouteMapContentHtml()}
        </div>
      </section>

      <!-- ===================== S4-S15: 12 สถานีแบบเฟรมเดียว (Transition A/B/C/E/F) ===================== -->
      ${stationsHtml}

      <!-- ===================== รูปแบบ D: Scale-Out to Grid (ฉากแกลเลอรี 12 เดือน) ===================== -->
      <section class="story-scene train-scene scene-grid" id="gallery" data-scene-type="scale-grid" data-stop-key="gallery" data-short="แกลเลอรี" data-label="แกลเลอรีแห่งปี" data-accent="#e8bd74">
        <div class="scene-stage scale-grid-stage">
          <div class="scale-grid-header">
            <div class="eyebrow-mono">SCALE-OUT GALLERY · 12 STATIONS</div>
            <h2 class="display-heading" style="font-size:clamp(1.5rem,3.6vw,2.7rem);">แกลเลอรีความทรงจำทั้ง 12 เดือน</h2>
            <p style="font-size:12.5px;color:var(--text-soft);margin:4px 0 0;">แตะที่ภาพเพื่อเปิด Lightbox เต็มจอหรือกระโดดกลับไปยังสถานีนั้นได้ทันที</p>
          </div>
          <div class="scale-grid-viewport">
            <div class="scale-grid-matrix" id="scaleGridMatrix">
              ${buildScaleGridTilesHtml()}
            </div>
          </div>
        </div>
      </section>

      <!-- ===================== ไฮไลต์รีล 2026 ===================== -->
      <section class="story-section train-scene reel-section" id="highlight-reel" data-scene-type="section" data-stop-key="highlight-reel" data-short="รีล" data-label="ไฮไลต์รีล 2026" data-accent="#f47948">
        <div class="section-container">
          <div class="eyebrow-mono reveal-up">2026 HIGHLIGHT REEL · AUTO CUT</div>
          <h2 class="display-heading"><span class="mask-line"><span class="mask-line-inner">ไฮไลต์รีลก่อนถึงปลายทาง</span></span></h2>
          <p class="editorial-lead reveal-up reveal-d1" style="margin-top:6px;">
            รวบรวมช่วงเวลาเด่นของทั้งปีตัดต่อสลับอัตโนมัติทีละ 2.6 วินาที (รองรับทั้งวิดีโอและภาพนิ่งจากแต่ละสถานี)
          </p>
          ${buildHighlightReelHtml()}
        </div>
      </section>

      <!-- ===================== S16: ก่อนถึงปลายทาง ===================== -->
      <section class="story-section train-scene preclimax-section" id="preclimax" data-scene-type="section" data-stop-key="preclimax" data-short="ใกล้ถึง" data-label="ใกล้ถึงปลายทาง" data-accent="#f8cf86">
        <div class="section-container">
          <div class="cabin-lamp-glow reveal-up" aria-hidden="true"></div>
          <div class="eyebrow-mono reveal-up">APPROACHING FINAL DESTINATION</div>
          <h2 class="display-heading" style="margin-top:8px;">
            <span class="mask-line"><span class="mask-line-inner" style="color:var(--warm-gold);">และใกล้ถึงปลายทางแล้ว...</span></span>
          </h2>
          <p class="editorial-lead reveal-up reveal-d1" style="margin:14px auto 0;text-align:center;">
            รถไฟกำลังชะลอความเร็ว · ไฟในตู้โดยสารค่อยๆ หรี่ลง
          </p>
        </div>
      </section>

      <!-- ===================== S17: ปลายทาง "งานแห่งปี" Top 3 ===================== -->
      <section class="story-section train-scene top-works-section" id="top-works" data-scene-type="section" data-stop-key="top-works" data-short="งานแห่งปี" data-label="ปลายทาง · งานแห่งปี" data-accent="#f47948">
        <canvas class="confetti-canvas" id="s17Confetti" aria-hidden="true"></canvas>
        <div class="section-container">
          <div class="eyebrow-mono reveal-up">FINAL DESTINATION · TOP 3 OF 2026</div>
          <h2 class="display-heading"><span class="mask-line"><span class="mask-line-inner">ปลายทาง “งานแห่งปี”</span></span></h2>
          <div class="top-works-grid">
            ${worksOrder.map((w, idx) => {
              const fp = w.focalPoint || { x: 50, y: 34 };
              return `
                <article class="work-ticket rank-${w.rank} reveal-up reveal-d${idx + 1}">
                  ${w.image ? `
                    <div class="work-photo-banner">
                      <img src="${escapeHtml(w.image)}" alt="${escapeHtml(w.title)}" loading="lazy" style="object-position:${fp.x}% ${fp.y}%;" />
                    </div>
                  ` : ""}
                  <div class="work-rank-row">
                    <span class="rank-chip">${w.rank === 1 ? "★ อันดับ #1 แห่งปี" : `อันดับ #${w.rank}`}</span>
                    <span class="type-pill" data-cat="${escapeHtml(w.type)}">${getCategoryIconSvg(w.type)}<span>${escapeHtml(CATEGORY_META[w.type]?.short || w.type)}</span></span>
                  </div>
                  <h3 class="work-title">${escapeHtml(w.title)}</h3>
                  <p class="work-reason">${escapeHtml(w.reason)}</p>
                </article>
              `;
            }).join("")}
          </div>
        </div>
      </section>

      <!-- ===================== S18: สัดส่วนประเภทงาน (โดนัทล้อรถไฟ) ===================== -->
      <section class="story-section train-scene" id="breakdown" data-scene-type="section" data-stop-key="breakdown" data-short="สัดส่วน" data-label="สัดส่วนประเภทงาน" data-accent="#b67dd1">
        <div class="section-container">
          <div class="eyebrow-mono reveal-up">TRAIN WHEEL BREAKDOWN</div>
          <h2 class="display-heading"><span class="mask-line"><span class="mask-line-inner">สัดส่วนประเภทงานตลอดปี</span></span></h2>
          ${buildWheelChartHtml()}
        </div>
      </section>

      <!-- ===================== S19: สรุปหนึ่งประโยคอัตโนมัติ ===================== -->
      <section class="story-section train-scene" id="summary" data-scene-type="section" data-stop-key="summary" data-short="บทสรุป" data-label="บทสรุปหนึ่งประโยค" data-accent="#f59e56">
        <div class="section-container">
          <div class="eyebrow-mono reveal-up" style="text-align:center;">ONE-LINE STORY SUMMARY</div>
          <h2 class="display-heading" style="text-align:center;"><span class="mask-line"><span class="mask-line-inner">บันทึกการเดินทางในหนึ่งประโยค</span></span></h2>
          <div class="quote-card reveal-up reveal-d1">
            <div class="quote-mark" aria-hidden="true">“</div>
            <p class="auto-summary-text">${escapeHtml(buildAutoSummary(STATS, DATA))}</p>
            <div class="auto-summary-tags">
              <span class="summary-chip">เด่นสุด: ${escapeHtml(CATEGORY_META[STATS.topCategoryName]?.short || STATS.topCategoryName)}</span>
              <span class="summary-chip">คึกคักสุด: ${escapeHtml(STATS.busiestMonth.meta.name)}</span>
            </div>
          </div>
        </div>
      </section>

      <!-- ===================== S20: ข้อความจากแฟนคลับบนกระจกไอน้ำ ===================== -->
      <section class="story-section train-scene" id="fan-message" data-scene-type="section" data-stop-key="fan-message" data-short="ถึงแพรว" data-label="ข้อความถึงแพรว" data-accent="#e36d8b">
        <div class="section-container">
          <div class="eyebrow-mono reveal-up" style="text-align:center;">WRITTEN ON THE TRAIN WINDOW</div>
          <h2 class="display-heading" style="text-align:center;"><span class="mask-line"><span class="mask-line-inner">ข้อความจากแฟนคลับถึงแพรว</span></span></h2>
          <div class="steamy-window reveal-up reveal-d1">
            <canvas class="floating-hearts-canvas" id="s20HeartsCanvas" aria-hidden="true"></canvas>
            <p class="fan-letter-text">${escapeHtml(DATA.fanMessage)}</p>
            <div class="fan-signature">— จากผู้โดยสารที่นั่งข้างหน้าต่างไปกับแพรวเสมอ —</div>
          </div>
        </div>
      </section>

      <!-- ===================== ฉากจบโมเสก (24 ช่อง ≤ 48) ===================== -->
      <section class="story-section train-scene mosaic-section" id="final-mosaic" data-scene-type="section" data-stop-key="final-mosaic" data-short="โมเสก" data-label="โมเสกทั้งปี 2026" data-accent="#f8cf86">
        <div class="section-container">
          <div class="eyebrow-mono reveal-up" style="text-align:center;">FINAL STATION MOSAIC · 2026</div>
          <h2 class="display-heading" style="text-align:center;"><span class="mask-line"><span class="mask-line-inner">ทุกความทรงจำรวมกันเป็นปีนี้</span></span></h2>
          ${buildFinalMosaicHtml()}
        </div>
      </section>

      <!-- ===================== S21: ตั๋วเที่ยวกลับ 2027 + โฮโลแกรม + การ์ดสรุป PNG 1080×1920 ===================== -->
      <section class="story-section train-scene closing-section" id="closing" data-scene-type="section" data-stop-key="closing" data-short="2027" data-label="แล้วเจอกันปี 2027" data-accent="#f8cf86">
        <div class="section-container closing-grid">
          <article class="ticket-card reveal-up">
            <div class="ticket-top-meta">
              <span>RETURN EXPRESS PASS</span>
              <span>NEXT · 2027</span>
            </div>
            <h2 style="font-family:var(--font-head);font-size:clamp(22px,3.6vw,32px);font-weight:800;text-align:center;margin:8px 0 4px;line-height:1.3;">
              แล้วเจอกันปี 2027
            </h2>
            <p style="text-align:center;font-size:13px;color:var(--ticket-muted);margin:0;">
              ขอบคุณที่ร่วมเดินทางกับ ${escapeHtml(DATA.profile.name)} ตลอดทั้งปี ${DATA.profile.year}
            </p>
            <div class="return-mini-stats">
              <div><div class="mini-stat-val">${STATS.totalEvents}</div><div class="mini-stat-lbl">ความทรงจำ</div></div>
              <div><div class="mini-stat-val">${STATS.activeStationsCount}/12</div><div class="mini-stat-lbl">สถานีที่แวะ</div></div>
              <div><div class="mini-stat-val">${escapeHtml(STATS.busiestMonth.meta.short)}</div><div class="mini-stat-lbl">คึกคักที่สุด</div></div>
            </div>
            <div class="ticket-stub">
              <div class="ticket-code">
                ${escapeHtml(DATA.profile.creditLine)}<br/>
                ขบวนหน้า: พ.ศ. 2570
              </div>
              ${getBarcodeSvg()}
            </div>
          </article>

          <div class="closing-actions reveal-up reveal-d1">
            <div class="holo-showcase" id="holoShowcase"></div>

            <div class="card-photo-picker">
              <p class="card-photo-picker-title">เลือกธีม/ภาพสถานีสำหรับพื้นหลังการ์ดสรุป (1080×1920):</p>
              <div class="picker-chips" id="cardPhotoPicker">
                ${MONTH_META.map(m => `
                  <button type="button" class="picker-chip ${m.num === selectedCardMonth ? "active" : ""}" data-pick-month="${m.num}">
                    ${m.short}
                  </button>
                `).join("")}
              </div>
            </div>

            <button type="button" class="btn-primary" id="saveCardBtn" style="border-radius:16px;">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
              <span>บันทึกการ์ดสรุป (1080×1920)</span>
            </button>

            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
              <button type="button" class="btn-ghost" id="shareBtn" style="border-radius:16px;">แชร์เรื่องราว</button>
              <button type="button" class="btn-ghost" id="replayBtn" style="border-radius:16px;">นั่งอีกรอบ</button>
            </div>

            <button type="button" class="btn-ghost" id="openSecretBtn" style="border-radius:16px;border-color:rgba(248,207,134,0.45);color:var(--warm-gold);">
              เปิดตั๋วลับจากนายสถานี
            </button>
          </div>
        </div>
      </section>
    `;
  }

  function buildHeroVisualHtml() {
    const hero = MEDIA_CFG.hero;
    const fp = hero.focalPoint || { x: 50, y: 28 };
    if (hero.scrubVideoSrc && !isSaveDataEnabled() && !prefersReducedMotion()) {
      return `
        <video
          class="scrub-video"
          id="heroScrubVideo"
          muted playsinline preload="auto"
          ${hero.poster ? `poster="${escapeHtml(hero.poster)}"` : ""}
          aria-label="${escapeHtml(hero.alt)}"
          style="width:100%;height:100%;object-fit:cover;object-position:${fp.x}% ${fp.y}%;"
        >
          <source src="${escapeHtml(hero.scrubVideoSrc)}" type="video/mp4" />
        </video>
      `;
    }
    if (hero.sequence?.enabled && hero.sequence.frameCount > 0) {
      return `<canvas id="heroSeqCanvas" width="1280" height="720" style="width:100%;height:100%;object-fit:cover;" aria-label="${escapeHtml(hero.alt)}"></canvas>`;
    }
    if (hero.poster) {
      return `
        <picture style="width:100%;height:100%;display:block;">
          ${hero.mobilePoster ? `<source media="(max-width: 767px)" srcset="${escapeHtml(hero.mobilePoster)}" />` : ""}
          <img id="heroPosterImg" src="${escapeHtml(hero.poster)}" alt="${escapeHtml(hero.alt)}" fetchpriority="high" style="width:100%;height:100%;object-fit:cover;object-position:${fp.x}% ${fp.y}%;will-change:transform;" />
        </picture>
      `;
    }
    // ฉาก Hero Interactive Canvas ผูกกับ p (0..1): พระอาทิตย์ตก -> ไฟชานชาลาติด -> รถไฟแล่นเข้าเทียบชานชาลา!
    return `<canvas id="heroScrubCanvas" width="1280" height="720" style="width:100%;height:100%;display:block;" aria-hidden="true"></canvas>`;
  }

  // สร้าง 1 สถานี Pinned Sticky (รองรับ 3–4 เฟรม + ท่า A/B/C/E/F + ข้อความ 2–4 ชุด + เน้นคำ + ตราประทับที่ p=0.85)
  function buildPinnedStationSceneHtml(entry) {
    const { monthIndex, mObj, media } = entry;
    const meta = mObj.meta;
    const numPadded = String(meta.num).padStart(2, "0");
    const items = mObj.items;
    const featured = media.featured;
    const subItems = featured ? items.filter(i => i !== featured) : [];
    const isRest = !featured;
    const lightboxIndex = LIGHTBOX_ITEMS.findIndex(item => item.monthIndex === monthIndex);

    // สลับเลย์เอาต์บนคอมระหว่าง full-bleed กับ split ซ้ายข้อความ-ขวาภาพ เพื่อความหลากหลาย
    const layoutClass = meta.useWindowOverlay ? "layout-split" : "layout-fullbleed";
    const heightClass = isRest ? "scene-rest" : (meta.isPrototypeClimax ? "scene-climax" : "");

    // เตรียมเฟรมภาพ 2–4 เฟรม (ถ้ามีรูปจริงใช้รูปจริงพร้อม <picture> art direction, ถ้ายังไม่มีใช้ชุดภาพตัวอย่าง 3–4 มุม)
    const maxFrames = isMobileViewport() ? 3 : 4;
    const realPhotos = media.photos.slice(0, maxFrames);
    const hasScrubVideo = Boolean(meta.scrubVideoSrc && !isSaveDataEnabled() && !prefersReducedMotion());

    let framesHtml = "";
    if (hasScrubVideo) {
      framesHtml += `
        <div class="story-frame frame-active" data-scrub-frame="true" style="opacity:1;">
          <video class="station-scrub-video" muted playsinline preload="auto"
            ${media.video?.poster ? `poster="${escapeHtml(media.video.poster)}"` : ""}
            aria-label="วิดีโอสถานี${escapeHtml(meta.name)}"
            style="object-position:50% 28%;">
            <source src="${escapeHtml(meta.scrubVideoSrc)}" type="video/mp4" />
          </video>
        </div>
      `;
    }

    if (realPhotos.length > 0) {
      framesHtml += realPhotos.map((p, fIdx) => {
        const fp = p.focalPoint || { x: 50, y: 28 };
        return `
          <div class="story-frame ${fIdx === 0 ? "frame-active" : ""}" data-frame-idx="${fIdx}" data-fx="${fp.x}" data-fy="${fp.y}">
            <picture>
              ${p.mobileSrc ? `<source media="(max-width: 767px)" srcset="${escapeHtml(p.mobileSrc)}" />` : ""}
              ${p.avif ? `<source srcset="${escapeHtml(p.avif)}" type="image/avif" />` : ""}
              ${p.webp ? `<source srcset="${escapeHtml(p.webp)}" type="image/webp" />` : ""}
              <img
                src="${escapeHtml(p.src)}"
                ${p.srcset ? `srcset="${escapeHtml(p.srcset)}" sizes="(max-width: 1023px) 100vw, 56vw"` : ""}
                alt="${escapeHtml(p.alt)}"
                loading="${monthIndex === 0 && fIdx === 0 ? "eager" : "lazy"}"
                ${monthIndex === 0 && fIdx === 0 ? 'fetchpriority="high"' : ""}
                data-extract-month="${fIdx === 0 ? monthIndex : ""}"
                style="object-position:${fp.x}% ${fp.y}%;"
              />
            </picture>
          </div>
        `;
      }).join("");
    } else {
      const plates = (meta.placeholderFrames || []).slice(0, maxFrames);
      framesHtml += plates.map((pl, fIdx) => `
        <div class="story-frame ${fIdx === 0 ? "frame-active" : ""}" data-frame-idx="${fIdx}" data-fx="50" data-fy="28">
          <div class="placeholder-plate" style="--p-c1:${pl.c1};--p-c2:${pl.c2};">
            ${getPlaceholderMotifSvg(pl.motif, meta.accent, { c1: pl.c1, c2: pl.c2, frameIdx: fIdx })}
            <span class="placeholder-plate-badge">${escapeHtml(pl.tag)} · ${fIdx + 1}/${plates.length}</span>
            <div class="placeholder-plate-caption">
              <div style="font-family:var(--font-head);font-size:13.5px;font-weight:700;color:#fffaf2;line-height:1.35;">
                ${escapeHtml(pl.sub)}
              </div>
              ${CONFIG.showPlaceholderHints ? `<div style="font-family:var(--font-mono);font-size:9.5px;color:rgba(255,245,230,0.62);margin-top:3px;">assets/photos/${meta.code}-0${fIdx + 1}.jpg</div>` : ""}
            </div>
          </div>
        </div>
      `).join("");
    }

    // เลเยอร์ตกแต่งหน้าต่างรถไฟ (เปิดเฉพาะสถานีที่ตั้ง useWindowOverlay: true)
    const windowOverlayMarkup = meta.useWindowOverlay ? `
      <div class="window-glass-reflection" aria-hidden="true"></div>
      <div class="window-pole-shadow" data-pole-shadow="${monthIndex}" aria-hidden="true"></div>
    ` : "";

    // ข้อความ 3 ชุดต่อสถานีตามช่วง p (เข้า -> เน้นคำทีละคำ -> ตั๋ว + งานรอง + ตราประทับที่ p >= 0.85)
    const modeLabels = {
      "crossfade": "A · Crossfade + Ken Burns",
      "mask-circle": "B · Circle Mask Reveal",
      "mask-wipe": "B · Railway Wipe Mask",
      "mask-window": "B · Expanding Window Mask",
      "zoom-through": "C · Zoom-Through",
      "focus-pull": "E · Focus Pull"
    };

    const beatsHtml = isRest ? `
      <div class="beat-item" data-beat-start="0" data-beat-end="0.52">
        <h3 class="beat-headline">สถานีพักผ่อนใต้แสงดาว</h3>
        <p class="word-reveal-para" data-word-reveal="0.08:0.44">${wrapThaiWordsHtml(`รถไฟจอดนิ่งๆ ใต้แสงดาวในเดือน${meta.name} พักหายใจ มองท้องฟ้า และเติมพลังใจไว้สำหรับสถานีถัดไป`)}</p>
      </div>
      <div class="beat-item" data-beat-start="0.48" data-beat-end="1.01">
        <div class="rest-station-box" data-stamp-card="${monthIndex}" style="position:relative;">
          <div class="station-stamp-seal" data-station-stamp="${monthIndex}" style="color:var(--warm-gold);">${getStationStampSvg(meta)}</div>
          <h3 class="rest-title">สถานีพักผ่อน · ${escapeHtml(meta.name)}</h3>
          <p class="editorial-lead">พักหายใจ มองท้องฟ้า และเติมพลังใจไว้สำหรับสถานีถัดไป</p>
        </div>
      </div>
    ` : `
      <!-- จังหวะ 1 (p: 0.00 - 0.34): เปิดฉากสถานี + ชื่องานเด่น -->
      <div class="beat-item" data-beat-start="0" data-beat-end="0.35">
        <div style="margin-bottom:8px;display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <span class="type-pill" data-cat="${escapeHtml(featured.type)}">${getCategoryIconSvg(featured.type)}<span>${escapeHtml(featured.type)}</span></span>
          <span style="font-family:var(--font-mono);font-size:12px;color:var(--warm-gold);font-weight:700;">${escapeHtml(featured.date)}</span>
        </div>
        <h3 class="beat-headline">${escapeHtml(featured.title)}</h3>
      </div>

      <!-- จังหวะ 2 (p: 0.31 - 0.68): เน้นคำทีละคำตามการเลื่อนด้วย Intl.Segmenter -->
      <div class="beat-item" data-beat-start="0.31" data-beat-end="0.69">
        <p class="word-reveal-para" data-word-reveal="0.35:0.62">${wrapThaiWordsHtml(featured.desc)}</p>
      </div>

      <!-- จังหวะ 3 (p: 0.65 - 1.00): ตั๋วรถไฟ + งานรอง + ตราประทับปรากฏที่ p ≈ 0.85 -->
      <div class="beat-item" data-beat-start="0.65" data-beat-end="1.01">
        <article class="ticket-card" data-stamp-card="${monthIndex}">
          <div class="station-stamp-seal" data-station-stamp="${monthIndex}">${getStationStampSvg(meta)}</div>
          <div class="ticket-top-meta">
            <span>${escapeHtml(meta.coach)}</span>
            <span>${escapeHtml(featured.date)}</span>
          </div>
          <h4 class="featured-title">${escapeHtml(featured.title)}</h4>
          <div class="ticket-stub">
            <span class="ticket-code">TICKET · M${numPadded}-2026</span>
            ${getBarcodeSvg()}
          </div>
        </article>
        ${subItems.length > 0 ? `
          <div class="sub-events-list" style="margin-top:8px;" aria-label="งานรองในเดือน${escapeHtml(meta.name)}">
            ${subItems.map(sub => {
              const c = CATEGORY_META[sub.type]?.color || "#f8cf86";
              return `
                <div class="sub-event-row">
                  <span class="sub-dot" style="background:${c};color:${c};"></span>
                  <div style="min-width:0;flex:1;">
                    <p class="sub-title">${escapeHtml(sub.title)}</p>
                    <div class="sub-meta">${escapeHtml(sub.date)} · ${escapeHtml(CATEGORY_META[sub.type]?.short || sub.type)}</div>
                  </div>
                </div>
              `;
            }).join("")}
          </div>
        ` : ""}
      </div>
    `;

    const chapters = isRest
      ? [
          { lbl: "01 · พักสายตา", targetP: 0.08, s: 0, e: 0.5 },
          { lbl: "02 · ตั๋วพักผ่อน", targetP: 0.85, s: 0.5, e: 1.0 }
        ]
      : [
          { lbl: "01 · เปิดฉาก", targetP: 0.08, s: 0, e: 0.34 },
          { lbl: "02 · เรื่องราว", targetP: 0.48, s: 0.34, e: 0.67 },
          { lbl: "03 · ตั๋วสถานี", targetP: 0.86, s: 0.67, e: 1.0 }
        ];

    return `
      <section
        class="story-scene train-scene ${layoutClass} ${heightClass}"
        id="station-${numPadded}"
        data-scene-type="station"
        data-month-index="${monthIndex}"
        data-story-mode="${meta.storyMode}"
        data-is-rest="${isRest ? "1" : "0"}"
        data-is-climax="${meta.isPrototypeClimax ? "1" : "0"}"
        data-stop-key="station-${numPadded}"
        data-short="${escapeHtml(meta.short)}"
        data-label="สถานี ${numPadded} / 12 · ${escapeHtml(meta.name)}"
        data-accent="${meta.accent}"
        style="--s-top:${meta.top};--s-mid:${meta.mid};--s-bot:${meta.bot};--s-accent:${meta.accent};"
      >
        <div class="scene-stage">
          <div class="station-ambient-glow" data-station-glow="${monthIndex}" aria-hidden="true"></div>
          <div class="giant-station-num" data-scene-num="${monthIndex}" aria-hidden="true">${numPadded}</div>

          <div class="scene-visual-shell ${meta.useWindowOverlay ? "has-window-overlay" : ""}" data-visual-shell="${monthIndex}">
            ${framesHtml}
            ${windowOverlayMarkup}
          </div>

          <div class="scene-text-scrim" aria-hidden="true"></div>

          <div class="scene-hud-layer">
            <div class="scene-copy-column">
              <div class="station-header-bar">
                <span class="station-sign-pill">
                  <span class="station-sign-code">ST.${numPadded}</span>
                  <span>สถานี${escapeHtml(meta.name)}</span>
                </span>
                <span class="station-count-badge">
                  <span class="station-count-num" data-p-count="${items.length}">0</span>
                  <span>${items.length === 0 ? "พักผ่อน" : "งานที่สถานีนี้"}</span>
                </span>
              </div>

              <div class="station-chapter-bars" role="group" aria-label="สลับช่วงเรื่องราวของสถานี${escapeHtml(meta.name)}">
                ${chapters.map((ch, cIdx) => `
                  <button type="button" class="chapter-bar-btn" data-chapter-jump="${ch.targetP}" data-ch-start="${ch.s}" data-ch-end="${ch.e}" aria-label="${escapeHtml(ch.lbl)}">
                    <span class="chapter-bar-track"><span class="chapter-bar-fill"></span></span>
                    <span class="chapter-bar-lbl">${escapeHtml(ch.lbl)}</span>
                  </button>
                `).join("")}
              </div>

              <div class="beats-viewport" aria-live="polite">
                ${beatsHtml}
              </div>

              <div class="scene-bottom-tools">
                <span class="mode-badge-mono">${hasScrubVideo ? "F · Video Scrub" : (modeLabels[meta.storyMode] || "A · Crossfade")}</span>
                <button type="button" class="media-ctrl-btn" data-open-lightbox="${lightboxIndex}" aria-label="ดูภาพสถานี${escapeHtml(meta.name)}เต็มจอ">ขยายดูภาพ</button>
              </div>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  function buildScaleGridTilesHtml() {
    return STATION_MEDIA_CACHE.map((entry, idx) => {
      const { mObj, media } = entry;
      const meta = mObj.meta;
      const photo = media.photos[0];
      const plate = (meta.placeholderFrames && meta.placeholderFrames[0]) || { c1: meta.sky1, c2: meta.sky2, motif: "track" };
      const title = media.featured ? media.featured.title : `สถานีพักผ่อน (${meta.name})`;
      const lbIdx = LIGHTBOX_ITEMS.findIndex(it => it.monthIndex === idx);
      const isHeroTile = idx === 9; // ตุลาคม (Double Center อยากจะไปกับเธอ) เป็นจุดโฟกัสตอนย่อจากเต็มจอ
      return `
        <button type="button" class="grid-tile-card ${isHeroTile ? "is-hero-tile" : ""}" data-grid-tile="${idx}" data-open-lightbox="${lbIdx}" style="--g-c1:${meta.sky1};--g-c2:${meta.sky2};">
          ${photo
            ? `<img src="${escapeHtml(photo.src)}" alt="${escapeHtml(photo.alt)}" loading="lazy" style="object-position:${photo.focalPoint.x}% ${photo.focalPoint.y}%;" />`
            : getPlaceholderMotifSvg(plate.motif, meta.accent, { c1: plate.c1, c2: plate.c2, frameIdx: idx, cls: "grid-tile-art" })
          }
          <div class="grid-tile-overlay">
            <span class="grid-tile-month">ST.${String(meta.num).padStart(2, "0")} · ${escapeHtml(meta.short)}</span>
            <p class="grid-tile-title">${escapeHtml(title)}</p>
          </div>
        </button>
      `;
    }).join("");
  }

  function buildRouteMapContentHtml() {
    const pts = [
      { x: 64, y: 44 },  { x: 190, y: 44 },  { x: 316, y: 44 },
      { x: 316, y: 152 }, { x: 190, y: 152 }, { x: 64, y: 152 },
      { x: 64, y: 262 }, { x: 190, y: 262 }, { x: 316, y: 262 },
      { x: 316, y: 372 }, { x: 190, y: 372 }, { x: 64, y: 372 }
    ];
    const pathD =
      `M 64 44 L 316 44 Q 354 44 354 98 Q 354 152 316 152 ` +
      `L 64 152 Q 26 152 26 207 Q 26 262 64 262 ` +
      `L 316 262 Q 354 262 354 317 Q 354 372 316 372 L 64 372`;
    const busiestNum = STATS.busiestMonth.month;

    const nodesSvg = STATS.byMonth.map((mObj, i) => {
      const p = pts[i];
      const count = mObj.items.length;
      const isBusiest = mObj.month === busiestNum && count > 0;
      const isRest = count === 0;
      return `
        <g class="station-node" data-jump-month="${i}" role="button" tabindex="0" aria-label="ไปยังสถานี${escapeHtml(mObj.meta.name)} (${count} งาน)">
          ${isBusiest ? `
            <circle class="busiest-pulse" cx="${p.x}" cy="${p.y}" r="14" fill="none" stroke="#f8cf86" stroke-width="2.5"/>
            <rect x="${p.x - 58}" y="${p.y - 43}" width="116" height="22" rx="11" fill="#f8cf86"/>
            <text x="${p.x}" y="${p.y - 28}" text-anchor="middle" fill="#211510" font-family="Prompt, sans-serif" font-size="10.5" font-weight="700">★ สถานีที่คึกคักที่สุด</text>
          ` : ""}
          <circle cx="${p.x}" cy="${p.y}" r="${isBusiest ? 13 : 10}" fill="${isBusiest ? "#f59e56" : (isRest ? "#1b2342" : "#fbf4e6")}" stroke="${isBusiest ? "#fff7df" : mObj.meta.accent}" stroke-width="${isBusiest ? 3 : 2.5}"/>
          <text x="${p.x}" y="${p.y + 3.5}" text-anchor="middle" fill="${isBusiest ? "#1d120c" : (isRest ? "#9aa7d4" : "#221814")}" font-family="IBM Plex Mono, monospace" font-size="9.5" font-weight="700">${isRest ? "☽" : count}</text>
          <text x="${p.x}" y="${p.y + 27}" text-anchor="middle" fill="#fffaf2" font-family="Prompt, sans-serif" font-size="12" font-weight="700">${mObj.meta.short}</text>
        </g>
      `;
    }).join("");

    return `
      <div class="route-layout">
        <div class="route-svg-card reveal-up reveal-d1">
          <svg class="route-svg" viewBox="0 0 380 420" aria-label="แผนที่เส้นทางรถไฟ 12 เดือน">
            <defs>
              <linearGradient id="routeGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stop-color="#f8cf86"/>
                <stop offset="50%" stop-color="#f59e56"/>
                <stop offset="100%" stop-color="#e06b82"/>
              </linearGradient>
            </defs>
            <path class="route-track-bg" d="${pathD}"/>
            <path class="route-track-active" pathLength="100" d="${pathD}"/>
            ${nodesSvg}
          </svg>
        </div>
        <div class="reveal-up reveal-d2">
          <p class="editorial-lead">
            กดที่จุดสถานีบนแผนที่หรือเลือกเดือนด้านล่างเพื่อกระโดดไปยังจุดเริ่มต้นของช่วงสถานีนั้นทันที —
            สถานีที่คึกคักที่สุดคือ <strong style="color:var(--warm-gold);">สถานี${escapeHtml(STATS.busiestMonth.meta.name)} (${STATS.busiestMonth.items.length} งาน)</strong>
          </p>
          <div class="route-station-pills">
            ${STATS.byMonth.map((mObj, i) => `
              <button type="button" class="station-jump-chip ${mObj.month === busiestNum ? "is-busiest" : ""}" data-jump-month="${i}">
                ${String(mObj.month).padStart(2, "0")} · ${escapeHtml(mObj.meta.name)} (${mObj.items.length})
              </button>
            `).join("")}
          </div>
        </div>
      </div>
    `;
  }

  function buildHighlightReelHtml() {
    const reelEntries = STATION_MEDIA_CACHE.filter(e => e.media.featured).slice(0, 8);
    return `
      <div class="reel-player reveal-up reveal-d2" id="highlightReelPlayer">
        <div class="reel-progress-row" id="reelProgressRow" aria-hidden="true">
          ${reelEntries.map((_, i) => `<div class="reel-seg" data-reel-seg="${i}"><div class="reel-seg-fill"></div></div>`).join("")}
        </div>
        <div class="reel-slides" id="reelSlides">
          ${reelEntries.map((entry, idx) => {
            const meta = entry.mObj.meta;
            const feat = entry.media.featured;
            const photo = entry.media.photos[0];
            const video = entry.media.video;
            const fp = photo?.focalPoint || video?.focalPoint || { x: 50, y: 28 };
            let visual = "";
            if (video?.src && !isSaveDataEnabled() && !prefersReducedMotion()) {
              visual = `<video class="reel-slide-bg" muted loop playsinline preload="metadata" ${video.poster ? `poster="${escapeHtml(video.poster)}"` : ""} style="object-position:${fp.x}% ${fp.y}%;"><source src="${escapeHtml(video.src)}" type="video/mp4" /></video>`;
            } else if (photo?.src) {
              visual = `<img class="reel-slide-bg" src="${escapeHtml(photo.src)}" alt="${escapeHtml(photo.alt)}" loading="lazy" style="object-position:${fp.x}% ${fp.y}%;" />`;
            } else {
              const plate = (meta.placeholderFrames && meta.placeholderFrames[0]) || { c1: meta.sky1, c2: meta.sky2, motif: "stage" };
              visual = `
                <div class="reel-slide-bg" style="background:linear-gradient(145deg, ${meta.sky1} 0%, ${meta.mid} 55%, ${meta.sky2} 100%);">
                  ${getPlaceholderMotifSvg(plate.motif, meta.accent, { c1: plate.c1, c2: plate.c2, frameIdx: idx })}
                </div>
              `;
            }
            return `
              <div class="reel-slide ${idx === 0 ? "active" : ""}" data-reel-idx="${idx}" data-reel-month="สถานี${escapeHtml(meta.name)} · ${escapeHtml(feat.date)}" data-reel-title="${escapeHtml(feat.title)}">
                ${visual}
              </div>
            `;
          }).join("")}
        </div>
        <div class="reel-scrim" aria-hidden="true"></div>
        <div class="reel-hud">
          <div class="reel-caption">
            <div class="reel-caption-month" id="reelCaptionMonth">${reelEntries[0] ? `สถานี${escapeHtml(reelEntries[0].mObj.meta.name)} · ${escapeHtml(reelEntries[0].media.featured.date)}` : ""}</div>
            <h3 class="reel-caption-title" id="reelCaptionTitle">${reelEntries[0] ? escapeHtml(reelEntries[0].media.featured.title) : ""}</h3>
          </div>
          <div class="reel-controls">
            <button type="button" class="hud-btn icon-only" id="reelPrevBtn" aria-label="คลิปไฮไลต์ก่อนหน้า">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>
            </button>
            <button type="button" class="hud-btn icon-only" id="reelPlayPauseBtn" aria-pressed="false" aria-label="พักหรือเล่นไฮไลต์รีล">
              <svg id="reelPauseSvg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>
              <svg id="reelPlaySvg" style="display:none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"/></svg>
            </button>
            <button type="button" class="hud-btn icon-only" id="reelNextBtn" aria-label="คลิปไฮไลต์ถัดไป">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>
            </button>
          </div>
        </div>
      </div>
    `;
  }

  function buildFinalMosaicHtml() {
    const allPhotos = LIGHTBOX_ITEMS.filter(it => it.kind === "photo");
    const tiles = Array.from({ length: 24 }, (_, idx) => {
      const mIdx = idx % 12;
      const meta = MONTH_META[mIdx];
      const photo = allPhotos.length > 0 ? allPhotos[idx % allPhotos.length] : null;
      const colNorm = ((idx % 8) - 3.5) / 3.5;
      const rowNorm = Math.floor(idx / 8) - 1;
      const ox = `${Math.round(colNorm * 150)}px`;
      const oy = `${Math.round((rowNorm === 0 ? (idx % 2 === 0 ? -1 : 1) : rowNorm) * 100)}px`;
      const rot = `${Math.round(colNorm * 14)}deg`;
      const delay = `${idx * 24}ms`;
      return `
        <div class="mosaic-tile" style="--mt-c1:${meta.sky1};--mt-c2:${meta.sky2};--ox:${ox};--oy:${oy};--rot:${rot};--mdelay:${delay};">
          ${photo ? `<img src="${escapeHtml(photo.src)}" alt="${escapeHtml(photo.alt)}" loading="lazy" />` : `
            <div class="mosaic-tile-label">
              <span class="mosaic-tile-num">${String(meta.num).padStart(2, "0")}</span>
              <span class="mosaic-tile-short">${escapeHtml(meta.short)}</span>
            </div>
          `}
        </div>
      `;
    }).join("");

    return `
      <div class="mosaic-stage" id="mosaicStage">
        <div class="mosaic-grid-frame">${tiles}</div>
        <div class="mosaic-center-plaque">
          <div>
            <div class="eyebrow-mono">DESTINATION REACHED · 12 STATIONS</div>
            <p style="font-family:var(--font-head);font-size:17px;font-weight:700;margin:3px 0 0;color:#fffaf2;">
              ก่อนลงจากขบวนรถไฟปี 2026 นายสถานีฝากซองตั๋วลับไว้ให้คุณ
            </p>
          </div>
          <button type="button" class="btn-primary" id="mosaicSecretBtn" style="border-radius:14px;">
            <span>เปิดซองตั๋วลับจากนายสถานี</span>
          </button>
        </div>
      </div>
    `;
  }

  function buildWheelChartHtml() {
    const radius = 84;
    const circumference = 2 * Math.PI * radius;
    const total = Math.max(STATS.totalEvents, 1);
    const activeCats = STATS.sortedCats.filter(([, count]) => count > 0);
    let offsetAcc = 0;
    const arcsHtml = activeCats.map(([cat, count]) => {
      const segLen = (count / total) * circumference;
      const color = CATEGORY_META[cat]?.color || "#f8cf86";
      const startOffset = -offsetAcc;
      offsetAcc += segLen;
      return `<circle class="wheel-arc" cx="120" cy="120" r="${radius}" fill="none" stroke="${color}" stroke-width="24" stroke-dasharray="${segLen.toFixed(2)} ${circumference.toFixed(2)}" stroke-dashoffset="${startOffset.toFixed(2)}"/>`;
    }).join("");
    const spokesHtml = Array.from({ length: 8 }, (_, i) => {
      const a = (i * 45 * Math.PI) / 180;
      return `<line x1="120" y1="120" x2="${(120 + Math.cos(a) * 68).toFixed(1)}" y2="${(120 + Math.sin(a) * 68).toFixed(1)}" stroke="rgba(248,207,134,0.22)" stroke-width="2.5"/>`;
    }).join("");
    return `
      <div class="wheel-layout reveal-up reveal-d1">
        <div class="wheel-svg-box">
          <svg class="wheel-svg" viewBox="0 0 240 240" aria-label="แผนภูมิโดนัทรูปล้อรถไฟแสดงสัดส่วนประเภทงาน">
            <circle cx="120" cy="120" r="104" fill="none" stroke="rgba(248,207,134,0.22)" stroke-width="2" stroke-dasharray="6 5"/>
            <circle cx="120" cy="120" r="${radius}" fill="none" stroke="rgba(255,248,236,0.1)" stroke-width="24"/>
            ${spokesHtml}
            <circle cx="120" cy="120" r="52" fill="#141326" stroke="rgba(248,207,134,0.4)" stroke-width="2.5"/>
            ${arcsHtml}
          </svg>
          <div class="wheel-center-label">
            <div class="wheel-total-num">${STATS.totalEvents}</div>
            <div class="wheel-total-sub">งานทั้งหมด</div>
          </div>
        </div>
        <div class="wheel-legend">
          ${activeCats.map(([cat, count]) => `
            <div class="legend-item">
              <div class="legend-left">
                <span class="legend-swatch" style="background:${CATEGORY_META[cat]?.color || "#f8cf86"};"></span>
                <span>${escapeHtml(cat)}</span>
              </div>
              <div class="legend-right">${count} งาน (${Math.round((count / total) * 100)}%)</div>
            </div>
          `).join("")}
        </div>
      </div>
    `;
  }

  /* ==========================================================================
     4) SINGLE-FRAME TRAIN DECK ENGINE (Pure JavaScript + Single Unified rAF Loop)
        - เฟรมเดียว 100dvh ไม่มีการเลื่อนหน้าลง เชื่อมทุกฉากด้วย Directional Transition
        - ขับเคลื่อน Hero Canvas, 12 สถานี (ท่า A/B/C/E/F + Chapter Bars + เน้นคำ + ตราประทับ),
          Scale-Out Grid (D), แถบรางด้านล่าง, Wheel, Swipe, Keyboard, และโหมดอ่านต่อเนื่อง
     ========================================================================== */
  const TrainDeck = (() => {
    let scenes = [];
    let currentIdx = 0;
    let isTransitioning = false;
    let transitionTimer = null;
    let wipeTimer = null;
    let sceneElapsed = 0;
    let ambientPhase = 0;
    let autoCruising = false;
    let currentAccent = "#f59e56";
    let rafId = null;
    let lastRafTs = 0;
    let lastWheelAt = 0;
    let touchStartX = null;
    let touchStartY = null;
    let preloadedMonths = new Set();
    let heroCanvasCtx = null;
    let heroSeqFrames = [];

    function isOverlayBlocking() {
      return Boolean(
        BoardingIntro.isActive() ||
        document.querySelector(".modal-backdrop.open, .lightbox-backdrop.open, .drawer-backdrop.open")
      );
    }

    function setGlobalAccent(hex, label) {
      if (hex && hex !== currentAccent) {
        currentAccent = hex;
        document.documentElement.style.setProperty("--accent", hex);
      }
      if (label) {
        const hudNow = document.getElementById("hudStationNow");
        const railInd = document.getElementById("railCurrentIndicator");
        if (hudNow) hudNow.textContent = label;
        if (railInd) railInd.textContent = label;
      }
    }

    function preloadNextStation(monthIdx) {
      const next = monthIdx + 1;
      if (next > 11 || preloadedMonths.has(next)) return;
      preloadedMonths.add(next);
      const entry = STATION_MEDIA_CACHE[next];
      if (!entry) return;
      entry.media.photos.slice(0, 2).forEach(p => {
        if (!p.src) return;
        const img = new Image();
        img.src = p.src;
        if (typeof img.decode === "function") img.decode().catch(() => {});
      });
    }

    // วาดฉาก Hero Canvas สไตล์ภาพยนตร์ชานชาลารถไฟยามเย็น (เมฆแสงทอง, เสาไฟชานชาลา, ไฟหน้ารถไฟส่องหมอก)
    function drawHeroScrubCanvas(p) {
      const canvas = document.getElementById("heroScrubCanvas");
      if (!canvas) return;
      if (!heroCanvasCtx) heroCanvasCtx = canvas.getContext("2d");
      const ctx = heroCanvasCtx;
      const w = canvas.width, h = canvas.height;

      // 1) ท้องฟ้ายามเย็นไล่เฉดสีลึกหลายชั้น
      const skyGrad = ctx.createLinearGradient(0, 0, 0, h * 0.78);
      skyGrad.addColorStop(0, "#0c0d22");
      skyGrad.addColorStop(0.32, "#241740");
      skyGrad.addColorStop(0.66, p < 0.55 ? "#7a3654" : "#592b4c");
      skyGrad.addColorStop(1, p < 0.65 ? "#e88854" : "#b85c48");
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, w, h);

      // 2) แสงตะวันตกดินและลำแสงอุ่นขอบฟ้า
      const sunX = w * 0.68;
      const sunY = lerp(h * 0.36, h * 0.54, p);
      const sunGlow = ctx.createRadialGradient(sunX, sunY, 12, sunX, sunY, 340);
      sunGlow.addColorStop(0, "rgba(255, 246, 208, 0.95)");
      sunGlow.addColorStop(0.24, "rgba(255, 206, 128, 0.58)");
      sunGlow.addColorStop(0.58, "rgba(244, 126, 76, 0.22)");
      sunGlow.addColorStop(1, "rgba(244, 126, 76, 0)");
      ctx.fillStyle = sunGlow;
      ctx.fillRect(0, 0, w, h);

      // 3) ดวงดาวระยิบระยับ
      for (let i = 0; i < 42; i++) {
        const sx = (i * 197 + 60) % w;
        const sy = (i * 73 + 22) % (h * 0.4);
        const tw = 0.32 + 0.55 * Math.abs(Math.sin(p * 4 + i));
        ctx.fillStyle = `rgba(255, 248, 226, ${(tw * (0.35 + p * 0.6)).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, (i % 3 === 0 ? 2.1 : 1.2), 0, Math.PI * 2);
        ctx.fill();
      }

      // 4) เมฆยามเย็นขอบสีทอง
      const drawCloud = (cx, cy, rx, ry, alpha) => {
        const cg = ctx.createLinearGradient(cx, cy - ry, cx, cy + ry);
        cg.addColorStop(0, `rgba(255, 228, 178, ${alpha})`);
        cg.addColorStop(1, `rgba(52, 26, 66, ${(alpha * 0.45).toFixed(2)})`);
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
      };
      drawCloud(w * 0.22 + p * 26, h * 0.25, 210, 32, 0.38);
      drawCloud(w * 0.34 + p * 22, h * 0.23, 130, 24, 0.44);
      drawCloud(w * 0.78 - p * 18, h * 0.21, 235, 36, 0.42);
      drawCloud(w * 0.64 - p * 14, h * 0.34, 280, 22, 0.3);

      // 5) แนวภูเขาไกล + ไฟเมืองอบอุ่นริมขอบฟ้า
      ctx.fillStyle = "rgba(26, 18, 48, 0.78)";
      ctx.beginPath();
      ctx.moveTo(0, h * 0.61);
      ctx.quadraticCurveTo(w * 0.2, h * 0.46, w * 0.46, h * 0.56);
      ctx.quadraticCurveTo(w * 0.75, h * 0.64, w, h * 0.51);
      ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "rgba(255, 216, 148, 0.55)";
      for (let i = 0; i < 28; i++) {
        const tx = (i * 47 + 30) % w;
        const ty = h * 0.58 + ((i * 19) % 24);
        ctx.fillRect(tx, ty, 3, 3);
      }

      // 6) เสาไฟเหนือราง + สายไฟพาดโค้งสไตล์สถานีญี่ปุ่น
      ctx.strokeStyle = "rgba(24, 18, 44, 0.55)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.24);
      ctx.quadraticCurveTo(w * 0.52, h * 0.39, w, h * 0.28);
      ctx.stroke();

      // 7) โคมไฟชานชาลาด้านบนส่องลำแสงอุ่นลงมา
      [0.24, 0.54, 0.84].forEach((rx) => {
        const lx = w * rx;
        const cone = ctx.createRadialGradient(lx, h * 0.16, 4, lx, h * 0.38, 175);
        cone.addColorStop(0, "rgba(255, 238, 188, 0.48)");
        cone.addColorStop(0.55, "rgba(245, 168, 92, 0.12)");
        cone.addColorStop(1, "rgba(245, 168, 92, 0)");
        ctx.fillStyle = cone;
        ctx.beginPath();
        ctx.moveTo(lx - 26, h * 0.12);
        ctx.lineTo(lx + 26, h * 0.12);
        ctx.lineTo(lx + 150, h * 0.68);
        ctx.lineTo(lx - 150, h * 0.68);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#fff5d2";
        ctx.fillRect(lx - 18, h * 0.115, 36, 5);
      });

      // 8) ขบวนรถไฟด่วนพิเศษแล่นเข้ามาเทียบชานชาลา + ลำแสงไฟหน้ารถไฟ!
      const trainX = lerp(w * 0.94, w * 0.34, easeInOutCubic(clamp01(p)));
      const trainY = h * 0.535;

      // ลำแสงไฟหน้ารถไฟส่องตัดหมอกยามเย็น
      const headBeam = ctx.createLinearGradient(trainX, trainY + 62, trainX - 360, trainY + 120);
      headBeam.addColorStop(0, "rgba(255, 244, 198, 0.52)");
      headBeam.addColorStop(1, "rgba(255, 214, 134, 0)");
      ctx.fillStyle = headBeam;
      ctx.beginPath();
      ctx.moveTo(trainX + 6, trainY + 62);
      ctx.lineTo(trainX - 340, trainY + 18);
      ctx.lineTo(trainX - 340, trainY + 152);
      ctx.closePath();
      ctx.fill();

      // ตัวถังรถไฟไล่เฉดเมทัลลิกเข้ม
      const bodyGrad = ctx.createLinearGradient(trainX, trainY, trainX, trainY + 126);
      bodyGrad.addColorStop(0, "#292848");
      bodyGrad.addColorStop(0.55, "#171832");
      bodyGrad.addColorStop(1, "#0e0f20");
      ctx.fillStyle = bodyGrad;
      ctx.strokeStyle = "rgba(248, 207, 134, 0.55)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(trainX, trainY, 760, 124, [34, 14, 10, 16]) : ctx.rect(trainX, trainY, 760, 124);
      ctx.fill();
      ctx.stroke();

      // หน้าต่างรถไฟสว่างสีทองอุ่น + แสงฟุ้งจากในตู้
      for (let k = 0; k < 6; k++) {
        const wx = trainX + 52 + k * 104;
        const wy = trainY + 26;
        const wg = ctx.createLinearGradient(wx, wy, wx, wy + 44);
        wg.addColorStop(0, "#fff8db");
        wg.addColorStop(1, "#f7b261");
        ctx.fillStyle = wg;
        ctx.beginPath();
        ctx.roundRect ? ctx.roundRect(wx, wy, 72, 42, 8) : ctx.rect(wx, wy, 72, 42);
        ctx.fill();
      }
      // แถบคาดทอง-ส้มข้างตัวรถ
      ctx.fillStyle = "#f59e56";
      ctx.fillRect(trainX + 10, trainY + 84, 748, 6);
      ctx.fillStyle = "#ffe8b0";
      ctx.fillRect(trainX + 10, trainY + 93, 748, 2.5);
      // ดวงไฟหน้ารถ
      ctx.fillStyle = "#fffbe4";
      ctx.beginPath();
      ctx.arc(trainX + 18, trainY + 72, 7, 0, Math.PI * 2);
      ctx.fill();

      // 9) ชานชาลา + เงาสะท้อนอุ่นบนพื้นชานชาลา + เส้นเหลืองเตือน
      const platGrad = ctx.createLinearGradient(0, h * 0.705, 0, h);
      platGrad.addColorStop(0, "#15142a");
      platGrad.addColorStop(1, "#090916");
      ctx.fillStyle = platGrad;
      ctx.fillRect(0, h * 0.705, w, h * 0.295);

      const refGlow = ctx.createLinearGradient(trainX, h * 0.71, trainX, h * 0.84);
      refGlow.addColorStop(0, "rgba(248, 198, 122, 0.24)");
      refGlow.addColorStop(1, "rgba(248, 198, 122, 0)");
      ctx.fillStyle = refGlow;
      ctx.fillRect(trainX + 20, h * 0.71, 680, 90);

      ctx.strokeStyle = "rgba(248, 207, 134, 0.58)";
      ctx.lineWidth = 4;
      ctx.setLineDash([20, 12]);
      ctx.beginPath();
      ctx.moveTo(0, h * 0.745);
      ctx.lineTo(w, h * 0.725);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    function initHeroSequenceIfConfigured() {
      const seq = MEDIA_CFG.hero?.sequence;
      if (!seq || !seq.enabled || !seq.frameCount) return;
      const pattern = isMobileViewport() && seq.mobilePattern ? seq.mobilePattern : seq.desktopPattern;
      if (!pattern) return;
      const bar = document.getElementById("heroScrubBar");
      const fill = document.getElementById("heroScrubFill");
      bar?.classList.add("loading");
      let loaded = 0;
      const total = isMobileViewport() ? Math.min(seq.frameCount, 60) : seq.frameCount;
      heroSeqFrames = new Array(total);
      const loadFrame = (idx) => {
        const img = new Image();
        const numStr = String(idx + 1).padStart(3, "0");
        img.src = pattern.replace("{000}", numStr);
        img.onload = () => {
          heroSeqFrames[idx] = img;
          loaded++;
          if (fill) fill.style.transform = `scaleX(${(loaded / total).toFixed(3)})`;
          if (idx === 0) drawHeroSeqFrame(0);
          if (loaded >= total) bar?.classList.remove("loading");
        };
      };
      for (let i = 0; i < Math.min(12, total); i++) loadFrame(i);
      setTimeout(() => { for (let i = 12; i < total; i++) loadFrame(i); }, 350);
    }

    function drawHeroSeqFrame(p) {
      const canvas = document.getElementById("heroSeqCanvas");
      if (!canvas || heroSeqFrames.length === 0) return;
      const idx = Math.min(heroSeqFrames.length - 1, Math.round(p * (heroSeqFrames.length - 1)));
      const img = heroSeqFrames[idx] || heroSeqFrames[0];
      if (!img) return;
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
    }

    // แปลงค่า p (0..1) เป็นแอนิเมชันของแต่ละเฟรมภาพในสถานี (A/B/C/E/F)
    function renderStationFrames(sc, frameP) {
      if (sc.scrubVideo && sc.scrubVideo.readyState >= 2 && Number.isFinite(sc.scrubVideo.duration) && sc.scrubVideo.duration > 0) {
        const targetT = frameP * sc.scrubVideo.duration;
        if (Math.abs(sc.scrubVideo.currentTime - targetT) > 0.04) {
          try { sc.scrubVideo.currentTime = targetT; } catch (_) {}
        }
      }

      const frames = sc.frames;
      const n = frames.length;
      if (n === 0) return;

      if (prefersReducedMotion()) {
        frames.forEach((fr, i) => {
          fr.classList.toggle("frame-active", i === 0);
          fr.style.opacity = i === 0 ? "1" : "0";
          fr.style.transform = "none";
          fr.style.clipPath = "none";
          fr.style.filter = "";
        });
        return;
      }

      const segPos = frameP * Math.max(1, n - 1);
      const idx = Math.min(n - 1, Math.floor(segPos));
      const localT = n === 1 ? frameP : segPos - idx;
      const maxBlur = isMobileViewport() ? 7 : 12;

      frames.forEach((fr, i) => {
        const isCurr = i === idx;
        const isNext = i === idx + 1;
        const active = isCurr || (isNext && localT > 0.002);

        if (!active) {
          if (fr.classList.contains("frame-active")) {
            fr.classList.remove("frame-active");
            fr.style.opacity = "0";
            fr.style.clipPath = "";
            fr.style.filter = "";
          }
          return;
        }

        if (!fr.classList.contains("frame-active")) fr.classList.add("frame-active");
        const fx = fr.dataset.fx || "50";
        const fy = fr.dataset.fy || "28";
        fr.style.transformOrigin = `${fx}% ${fy}%`;

        const kbScale = (1.0 + 0.11 * clamp01((segPos - i + 0.5) / 1.5)).toFixed(4);

        if (sc.mode === "mask-circle") {
          if (isCurr) {
            fr.style.zIndex = "1"; fr.style.opacity = "1"; fr.style.clipPath = "none";
            fr.style.transform = `scale(${kbScale})`; fr.style.filter = "";
          } else {
            const rad = (easeInOutCubic(localT) * 145).toFixed(1);
            fr.style.zIndex = "2"; fr.style.opacity = "1";
            fr.style.clipPath = `circle(${rad}% at ${fx}% ${fy}%)`;
            fr.style.transform = `scale(${(1.06 - localT * 0.06).toFixed(4)})`; fr.style.filter = "";
          }
        } else if (sc.mode === "mask-wipe") {
          if (isCurr) {
            fr.style.zIndex = "1"; fr.style.opacity = "1"; fr.style.clipPath = "none";
            fr.style.transform = `scale(${kbScale})`; fr.style.filter = "";
          } else {
            const rightInset = ((1 - easeInOutCubic(localT)) * 100).toFixed(1);
            fr.style.zIndex = "2"; fr.style.opacity = "1";
            fr.style.clipPath = `inset(0 ${rightInset}% 0 0)`;
            fr.style.transform = `scale(${(1.05 - localT * 0.05).toFixed(4)})`; fr.style.filter = "";
          }
        } else if (sc.mode === "mask-window") {
          if (isCurr) {
            fr.style.zIndex = "1"; fr.style.opacity = "1"; fr.style.clipPath = "none";
            fr.style.transform = `scale(${kbScale})`; fr.style.filter = "";
          } else {
            const t = easeInOutCubic(localT);
            const padV = ((1 - t) * 26).toFixed(1);
            const padH = ((1 - t) * 20).toFixed(1);
            const rad = Math.round((1 - t) * 34);
            fr.style.zIndex = "2"; fr.style.opacity = "1";
            fr.style.clipPath = `inset(${padV}% ${padH}% ${padV}% ${padH}% round ${rad}px)`;
            fr.style.transform = `scale(${(1.06 - t * 0.06).toFixed(4)})`; fr.style.filter = "";
          }
        } else if (sc.mode === "zoom-through") {
          if (isCurr) {
            const s = lerp(1.0, 1.32, easeInOutCubic(localT));
            const op = localT < 0.5 ? 1 : clamp01(1 - (localT - 0.5) * 2.2);
            fr.style.zIndex = "1"; fr.style.opacity = op.toFixed(3);
            fr.style.transform = `scale(${s.toFixed(4)})`; fr.style.clipPath = "none"; fr.style.filter = "";
          } else {
            const t = clamp01((localT - 0.35) / 0.65);
            const s = lerp(1.24, 1.0, easeOutExpo(t));
            fr.style.zIndex = "2"; fr.style.opacity = easeInOutCubic(t).toFixed(3);
            fr.style.transform = `scale(${s.toFixed(4)})`; fr.style.clipPath = "none"; fr.style.filter = "";
          }
        } else if (sc.mode === "focus-pull") {
          const blurCurve = Math.sin(localT * Math.PI);
          const px = (blurCurve * maxBlur).toFixed(1);
          if (isCurr) {
            fr.style.zIndex = "1"; fr.style.opacity = clamp01(1 - localT * 1.15).toFixed(3);
            fr.style.transform = `scale(${kbScale})`;
            fr.style.filter = blurCurve > 0.06 ? `blur(${px}px) brightness(${(1 - blurCurve * 0.25).toFixed(2)})` : "";
            fr.style.clipPath = "none";
          } else {
            fr.style.zIndex = "2"; fr.style.opacity = easeInOutCubic(localT).toFixed(3);
            fr.style.transform = `scale(${(1.06 - localT * 0.06).toFixed(4)})`;
            const inBlur = ((1 - localT) * maxBlur).toFixed(1);
            fr.style.filter = localT < 0.92 ? `blur(${inBlur}px) brightness(${(0.75 + localT * 0.25).toFixed(2)})` : "";
            fr.style.clipPath = "none";
          }
        } else {
          // Mode A: Crossfade + Ken Burns (scale 1.00 -> 1.11)
          if (isCurr) {
            fr.style.zIndex = "1"; fr.style.opacity = n === 1 ? "1" : clamp01(1 - localT).toFixed(3);
            fr.style.transform = `scale(${kbScale})`; fr.style.clipPath = "none"; fr.style.filter = "";
          } else {
            fr.style.zIndex = "2"; fr.style.opacity = easeInOutCubic(localT).toFixed(3);
            fr.style.transform = `scale(${(1.0 + localT * 0.08).toFixed(4)})`; fr.style.clipPath = "none"; fr.style.filter = "";
          }
        }
      });
    }

    // อัปเดตฉากสถานีตาม progress p (0..1) + Chapter Bars + Beats + Word Reveal + Stamp
    function renderStationAtP(sc, p, ambientFrameP = null) {
      sc.el.style.setProperty("--p", p.toFixed(4));
      renderStationFrames(sc, ambientFrameP !== null ? ambientFrameP : p);

      if (sc.giantNum && !prefersReducedMotion()) {
        sc.giantNum.style.transform = `translate3d(0, ${((0.5 - p) * 58).toFixed(1)}px, 0)`;
      }

      if (sc.countNum) {
        const target = Number(sc.countNum.dataset.pCount || 0);
        const countVal = Math.round(target * easeOutExpo(clamp01(p / 0.2)));
        if (sc.countNum.textContent !== String(countVal)) sc.countNum.textContent = String(countVal);
      }

      // อัปเดตแถบ Chapter Progress ของสถานี
      sc.chapters.forEach(ch => {
        const ratio = clamp01((p - ch.start) / Math.max(0.05, ch.end - ch.start));
        if (ch.fill) ch.fill.style.transform = `scaleX(${ratio.toFixed(3)})`;
        const isCurrentCh = p >= ch.start && (p < ch.end || ch.end >= 1);
        ch.btn.classList.toggle("active", isCurrentCh);
      });

      // อัปเดต Beat ข้อความ 2–3 ชุด + เน้นคำไทยทีละคำ
      sc.beats.forEach(beat => {
        const s = beat.start, e = beat.end;
        const span = Math.max(0.05, e - s);
        const bp = (p - s) / span;
        let op = 0, ty = 22;

        if (prefersReducedMotion()) {
          // แสดงชุดสุดท้าย (ตั๋ว + งานรอง) ชัดเจนเมื่อลด motion
          const show = e >= 1;
          op = show ? 1 : 0;
          ty = 0;
        } else if (bp >= 0 && bp <= 1) {
          if (bp < 0.18) {
            const t = bp / 0.18;
            op = t;
            ty = lerp(22, 0, easeOutExpo(t));
          } else if (bp <= 0.84 || e >= 1) {
            op = 1;
            ty = 0;
          } else {
            const t = (bp - 0.84) / 0.16;
            op = 1 - t;
            ty = lerp(0, -16, t);
          }
        }

        beat.el.style.opacity = clamp01(op).toFixed(3);
        beat.el.style.transform = `translate3d(0, ${ty.toFixed(1)}px, 0)`;
        beat.el.classList.toggle("beat-active", op > 0.45);
        beat.el.setAttribute("aria-hidden", String(op < 0.08));

        if (beat.words.length > 0 && op > 0.02) {
          const wp = prefersReducedMotion() ? 1 : clamp01((p - beat.wordStart) / Math.max(0.05, beat.wordEnd - beat.wordStart));
          const litCount = Math.ceil(wp * beat.words.length);
          beat.words.forEach((wEl, wIdx) => wEl.classList.toggle("lit", wIdx < litCount));
        }
      });

      // ประทับตราสถานีเมื่อเข้าสู่ช่วงตั๋วสถานี (p >= 0.76)
      if (p >= 0.76) {
        StampCollector.collect(sc.monthIndex);
      }
    }

    // โหมด D: Scale-Out to Grid (#gallery) เล่นนุ่มนวล 1.15 วินาทีเมื่อเข้าฉาก
    function renderScaleGridAtT(sc, rawT) {
      const matrix = document.getElementById("scaleGridMatrix");
      if (!matrix) return;
      if (prefersReducedMotion()) {
        matrix.style.transform = "none";
        sc.gridTiles.forEach(t => { t.style.opacity = "1"; });
        return;
      }
      const zoomOutT = easeInOutCubic(clamp01(rawT));
      const scale = lerp(isMobileViewport() ? 1.52 : 1.78, 1.0, zoomOutT);
      const shiftY = lerp(isMobileViewport() ? -10 : -16, 0, zoomOutT);
      matrix.style.transform = `translate3d(0, ${shiftY.toFixed(1)}%, 0) scale(${scale.toFixed(3)})`;
      sc.gridTiles.forEach((tile, idx) => {
        if (idx === 9) tile.style.opacity = "1";
        else tile.style.opacity = clamp01((zoomOutT - 0.1) / 0.55).toFixed(3);
      });
    }

    // แสดงเอฟเฟกต์เส้นแสงรถไฟวิ่งผ่าน + ป้ายชื่อสถานีระหว่างเปลี่ยนฉาก
    function triggerTransitionWipe(dir, nextScene) {
      if (prefersReducedMotion()) return;
      const wipe = document.getElementById("trainTransitionWipe");
      const pill = document.getElementById("wipeStationPill");
      if (!wipe) return;

      wipe.classList.remove("sweep-next", "sweep-prev");
      if (pill) pill.classList.remove("show");
      void wipe.offsetWidth;

      if (pill && nextScene.type === "station") {
        pill.textContent = nextScene.label;
        pill.classList.add("show");
      } else if (pill) {
        pill.textContent = "";
      }

      wipe.classList.add(dir >= 0 ? "sweep-next" : "sweep-prev");
      if (wipeTimer) clearTimeout(wipeTimer);
      wipeTimer = setTimeout(() => {
        wipe.classList.remove("sweep-next", "sweep-prev");
        pill?.classList.remove("show");
      }, 720);
    }

    // อัปเดตแถบรางด้านล่าง (ปุ่มย้อนกลับ/ถัดไป, จุดสถานี, รถไฟวิ่งบนราง, เลขหน้า 01/25)
    function updateRailUi() {
      const total = scenes.length;
      const ratio = total > 1 ? currentIdx / (total - 1) : 0;
      const fill = document.getElementById("railTrackFill");
      const marker = document.getElementById("railTrainMarker");
      const wrap = document.getElementById("railTrackWrap");
      const pctEl = document.getElementById("railProgressPct");
      const prevBtn = document.getElementById("railPrevBtn");
      const nextBtn = document.getElementById("railNextBtn");

      if (pctEl) pctEl.textContent = `${String(currentIdx + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}`;
      if (fill) fill.style.transform = `scaleX(${ratio.toFixed(4)})`;
      if (marker && wrap) {
        const usableW = Math.max(0, wrap.clientWidth - 12);
        marker.style.transform = `translate3d(${(ratio * usableW).toFixed(1)}px, 0, 0)`;
      }
      if (prevBtn) prevBtn.disabled = currentIdx <= 0;
      if (nextBtn) nextBtn.disabled = currentIdx >= total - 1;

      document.querySelectorAll(".rail-stop-dot").forEach((dot, idx) => {
        dot.classList.toggle("active", idx === currentIdx);
        dot.classList.toggle("passed", idx < currentIdx);
        dot.setAttribute("aria-current", idx === currentIdx ? "step" : "false");
      });
    }

    function onLeaveScene(sc) {
      if (!sc) return;
      if (sc.id === "highlight-reel") HighlightReelController.setInView(false);
      if (sc.id === "fan-message") HeartsFx.stop();
    }

    function onEnterScene(sc) {
      if (!sc) return;
      sc.el.classList.add("is-visible");
      // รีเซ็ตตำแหน่ง scroll ภายใน (ถ้ามี container ที่เคยเลื่อนบนจอมือถือเล็ก)
      const inner = sc.el.querySelector(".section-container");
      if (inner) inner.scrollTop = 0;

      if (sc.type === "station") {
        const entry = STATION_MEDIA_CACHE[sc.monthIndex];
        setGlobalAccent(entry ? entry.accent : sc.accent, sc.label);
        preloadNextStation(sc.monthIndex);
        SoundEngine.playStationChime(sc.monthIndex);
        renderStationAtP(sc, prefersReducedMotion() ? 1 : 0);
      } else {
        setGlobalAccent(sc.accent, sc.label);
      }

      if (sc.type === "scale-grid") renderScaleGridAtT(sc, prefersReducedMotion() ? 1 : 0);
      if (sc.id === "board") SplitFlapController.trigger();
      if (sc.id === "highlight-reel") HighlightReelController.setInView(true);
      if (sc.id === "top-works") ConfettiFx.start(document.getElementById("s17Confetti"));
      if (sc.id === "fan-message") HeartsFx.start(document.getElementById("s20HeartsCanvas"));
      if (sc.id === "final-mosaic") document.getElementById("mosaicStage")?.classList.add("assembled");
      if (sc.id === "closing" && autoCruising) stopAutoCruise(true);
    }

    // เปลี่ยนฉากแบบเฟรมเดียวพร้อม Directional Train Transition!
    function goTo(targetIdx, forcedDir = null, opts = {}) {
      const nextIdx = Math.max(0, Math.min(scenes.length - 1, targetIdx));
      const { instant = false, updateHash = true } = opts;
      if (!instant && nextIdx === currentIdx) return;

      const prevIdx = currentIdx;
      const prevSc = scenes[prevIdx];
      const nextSc = scenes[nextIdx];
      const dir = forcedDir !== null ? forcedDir : (nextIdx >= prevIdx ? 1 : -1);

      if (transitionTimer) {
        clearTimeout(transitionTimer);
        transitionTimer = null;
      }

      // เคลียร์คลาสค้างจากทุกฉากก่อนเริ่มเปลี่ยน
      scenes.forEach((s, i) => {
        if (i !== prevIdx && i !== nextIdx) {
          s.el.classList.remove("is-current", "is-entering-next", "is-entering-prev", "is-exiting-next", "is-exiting-prev");
        }
      });

      onLeaveScene(prevSc);
      currentIdx = nextIdx;
      sceneElapsed = 0;
      ambientPhase = 0;

      if (instant || prefersReducedMotion()) {
        if (prevSc && prevSc !== nextSc) {
          prevSc.el.classList.remove("is-current", "is-entering-next", "is-entering-prev", "is-exiting-next", "is-exiting-prev");
        }
        nextSc.el.classList.remove("is-entering-next", "is-entering-prev", "is-exiting-next", "is-exiting-prev");
        nextSc.el.classList.add("is-current");
        isTransitioning = false;
      } else {
        isTransitioning = true;
        // ตั้งตำแหน่งเริ่มต้นของฉากใหม่แล้วค่อยปล่อยให้ transition ไหลเข้า
        nextSc.el.classList.remove("is-current", "is-exiting-next", "is-exiting-prev", "is-entering-next", "is-entering-prev");
        nextSc.el.classList.add(dir >= 0 ? "is-entering-next" : "is-entering-prev");
        void nextSc.el.offsetWidth;

        if (prevSc && prevSc !== nextSc) {
          prevSc.el.classList.remove("is-current", "is-entering-next", "is-entering-prev");
          prevSc.el.classList.add(dir >= 0 ? "is-exiting-next" : "is-exiting-prev");
        }

        nextSc.el.classList.remove("is-entering-next", "is-entering-prev");
        nextSc.el.classList.add("is-current");
        triggerTransitionWipe(dir, nextSc);

        transitionTimer = setTimeout(() => {
          if (prevSc && prevSc !== nextSc) {
            prevSc.el.classList.remove("is-exiting-next", "is-exiting-prev");
          }
          isTransitioning = false;
          transitionTimer = null;
        }, CONFIG.transitionDurationMs || 720);
      }

      onEnterScene(nextSc);
      updateRailUi();

      if (updateHash && nextSc.id) {
        try { history.replaceState(null, "", `#${nextSc.id}`); } catch (_) {}
      }
    }

    function step(delta) {
      goTo(currentIdx + delta, delta >= 0 ? 1 : -1);
    }

    function jumpToMonth(monthIdx, updateHash = true) {
      const clamped = Math.max(0, Math.min(11, monthIdx));
      const idx = scenes.findIndex(s => s.type === "station" && s.monthIndex === clamped);
      if (idx !== -1) goTo(idx, null, { updateHash });
    }

    function jumpToId(id, instant = false) {
      const clean = String(id || "").replace(/^#/, "");
      const idx = scenes.findIndex(s => s.id === clean);
      if (idx !== -1) goTo(idx, null, { instant, updateHash: !instant });
    }

    // ลูป rAF เดียวทั้งเว็บ: เล่นแอนิเมชันภายในฉากปัจจุบัน (Hero / สถานี 3–4 เฟรม / แกลเลอรี D / Auto-Play)
    function tick(now) {
      const dt = Math.min(50, Math.max(0, now - lastRafTs));
      lastRafTs = now;

      if (document.hidden) {
        rafId = null;
        return;
      }

      const sc = scenes[currentIdx];
      const blocked = isOverlayBlocking();

      if (sc && !blocked) {
        sceneElapsed += dt;

        if (sc.type === "hero") {
          const heroP = prefersReducedMotion()
            ? 0.72
            : (sceneElapsed < 4200
                ? lerp(0.05, 0.86, easeInOutCubic(sceneElapsed / 4200))
                : 0.86 + Math.sin((sceneElapsed - 4200) * 0.0012) * 0.04);
          const scrubVid = document.getElementById("heroScrubVideo");
          if (scrubVid && scrubVid.readyState >= 2 && Number.isFinite(scrubVid.duration) && scrubVid.duration > 0) {
            const targetT = heroP * scrubVid.duration;
            if (Math.abs(scrubVid.currentTime - targetT) > 0.04) {
              try { scrubVid.currentTime = targetT; } catch (_) {}
            }
          } else if (heroSeqFrames.length > 0) {
            drawHeroSeqFrame(heroP);
          } else {
            const heroImg = document.getElementById("heroPosterImg");
            if (heroImg && !prefersReducedMotion()) {
              const s = 1.0 + Math.sin(sceneElapsed * 0.00035) * 0.035 + 0.035;
              heroImg.style.transform = `scale(${s.toFixed(4)})`;
            } else {
              drawHeroScrubCanvas(heroP);
            }
          }
          if (autoCruising && sceneElapsed >= CONFIG.sceneAutoDelayMs) {
            goTo(currentIdx + 1, 1);
          }
        } else if (sc.type === "station") {
          const p = prefersReducedMotion() ? 1 : clamp01(sceneElapsed / sc.durationMs);
          if (p < 1) {
            renderStationAtP(sc, p);
          } else if (autoCruising) {
            renderStationAtP(sc, 1);
            goTo(currentIdx + 1, 1);
          } else {
            // เมื่อเล่นจบ 1 รอบในสถานีแล้วและไม่ได้เปิด Auto-Play ให้ค้างหน้าตั๋วสถานีไว้อ่านสบายๆ
            // พร้อมวนภาพพื้นหลังช้าๆ อย่างต่อเนื่องให้ภาพยังไหลมีชีวิตชีวา
            ambientPhase += dt / 9500;
            const pingPong = 1 - Math.abs((ambientPhase % 2) - 1);
            renderStationAtP(sc, 1, prefersReducedMotion() ? 0 : pingPong);
          }
        } else if (sc.type === "scale-grid") {
          renderScaleGridAtT(sc, sceneElapsed / 1150);
          if (autoCruising && sceneElapsed >= 5400) {
            goTo(currentIdx + 1, 1);
          }
        } else {
          // ฉากทั่วไป (S1–S3, Highlight Reel, S16–S21)
          if (autoCruising && sc.id !== "closing" && sceneElapsed >= sc.durationMs) {
            goTo(currentIdx + 1, 1);
          }
        }
      }

      // เอฟเฟกต์เสริม (ละอองโบเก้ทั้งขบวน + คอนเฟตติ S17 + หัวใจลอย S20)
      AmbientParticlesFx.step(dt, currentAccent);
      ConfettiFx.step(dt);
      HeartsFx.step(dt);

      rafId = requestAnimationFrame(tick);
    }

    function startLoop() {
      if (rafId === null && !document.hidden) {
        lastRafTs = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    }

    function buildRailStops() {
      const container = document.getElementById("railStops");
      container.innerHTML = scenes.map((sc, idx) => `
        <button type="button" class="rail-stop-dot" data-rail-stop="${idx}" aria-label="ไปยัง ${escapeHtml(sc.label)}">
          <span class="dot-tip">${escapeHtml(sc.short)}</span>
        </button>
      `).join("");

      container.querySelectorAll("[data-rail-stop]").forEach(btn => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          stopAutoCruise(true);
          goTo(Number(btn.dataset.railStop));
        });
      });

      const trackWrap = document.getElementById("railTrackWrap");
      trackWrap.addEventListener("click", (e) => {
        if (e.target.closest(".rail-stop-dot")) return;
        stopAutoCruise(true);
        const rect = trackWrap.getBoundingClientRect();
        const ratio = clamp01((e.clientX - rect.left) / Math.max(1, rect.width));
        goTo(Math.round(ratio * (scenes.length - 1)));
      });

      document.getElementById("railPrevBtn")?.addEventListener("click", () => {
        stopAutoCruise(true);
        step(-1);
      });
      document.getElementById("railNextBtn")?.addEventListener("click", () => {
        stopAutoCruise(true);
        step(1);
      });
    }

    // ตรวจว่ากล่องภายใน (เช่น sub-events-list หรือ section-container บนจอเล็กมาก) ยังเลื่อนในทิศนั้นได้หรือไม่
    function canInnerContainerScroll(target, deltaY) {
      let el = target;
      while (el && el !== document.body) {
        if (el.matches && el.matches(".section-container, .sub-events-list, .drawer-panel, .modal-box")) {
          if (el.scrollHeight > el.clientHeight + 4) {
            if (deltaY > 0 && el.scrollTop + el.clientHeight < el.scrollHeight - 3) return true;
            if (deltaY < 0 && el.scrollTop > 3) return true;
          }
        }
        el = el.parentElement;
      }
      return false;
    }

    function startAutoCruise() {
      if (BoardingIntro.isActive()) {
        showToast("กรุณาปั๊มตั๋วขึ้นรถไฟหรือกดข้ามก่อนเริ่มอ่านต่อเนื่อง");
        return;
      }
      if (autoCruising) return;
      if (currentIdx >= scenes.length - 1) goTo(0, -1);
      autoCruising = true;
      syncCruiseUi();
      showToast("เริ่มโหมดอ่านต่อเนื่อง — ขบวนรถไฟจะเปลี่ยนฉากให้อัตโนมัติ");
    }

    function stopAutoCruise(silent = false) {
      if (!autoCruising) return;
      autoCruising = false;
      syncCruiseUi();
      if (!silent) showToast("หยุดชั่วคราวแล้ว");
    }

    function toggleAutoCruise() {
      if (autoCruising) stopAutoCruise();
      else startAutoCruise();
    }

    function syncCruiseUi() {
      const btn = document.getElementById("autoScrollBtn");
      const lbl = document.getElementById("autoScrollLabel");
      const playI = document.getElementById("cruisePlayIcon");
      const pauseI = document.getElementById("cruisePauseIcon");
      if (!btn) return;
      btn.classList.toggle("active", autoCruising);
      btn.setAttribute("aria-pressed", String(autoCruising));
      if (lbl) lbl.textContent = autoCruising ? "หยุดชั่วคราว" : "อ่านต่อเนื่อง";
      if (playI) playI.style.display = autoCruising ? "none" : "block";
      if (pauseI) pauseI.style.display = autoCruising ? "block" : "none";
    }

    function init() {
      scenes = Array.from(document.querySelectorAll("#journeyMain > .train-scene")).map(el => {
        const type = el.dataset.sceneType || "section";
        const isRest = el.dataset.isRest === "1";
        const isClimax = el.dataset.isClimax === "1";
        let durationMs = CONFIG.sceneAutoDelayMs || 4600;
        if (type === "station") {
          durationMs = isRest ? CONFIG.restDurationMs : (isClimax ? CONFIG.climaxDurationMs : CONFIG.stationDurationMs);
        } else if (el.id === "highlight-reel") {
          durationMs = 8400;
        } else if (el.id === "fan-message") {
          durationMs = 6800;
        } else if (el.id === "top-works") {
          durationMs = 5800;
        }

        const frames = Array.from(el.querySelectorAll(".story-frame[data-frame-idx]"));
        const beats = Array.from(el.querySelectorAll(".beat-item")).map(bEl => {
          const wr = bEl.querySelector("[data-word-reveal]");
          const [ws, we] = wr ? wr.dataset.wordReveal.split(":").map(Number) : [0, 1];
          return {
            el: bEl,
            start: Number(bEl.dataset.beatStart || 0),
            end: Number(bEl.dataset.beatEnd || 1),
            words: Array.from(bEl.querySelectorAll(".th-word")),
            wordStart: ws,
            wordEnd: we
          };
        });
        const chapters = Array.from(el.querySelectorAll(".chapter-bar-btn")).map(btn => ({
          btn,
          fill: btn.querySelector(".chapter-bar-fill"),
          targetP: Number(btn.dataset.chapterJump || 0),
          start: Number(btn.dataset.chStart || 0),
          end: Number(btn.dataset.chEnd || 1)
        }));

        const scObj = {
          el,
          id: el.id,
          type,
          mode: el.dataset.storyMode || "crossfade",
          monthIndex: Number(el.dataset.monthIndex ?? -1),
          label: el.dataset.label || "",
          short: el.dataset.short || el.dataset.label || "",
          accent: el.dataset.accent || "#f59e56",
          durationMs,
          frames,
          beats,
          chapters,
          giantNum: el.querySelector("[data-scene-num]"),
          countNum: el.querySelector("[data-p-count]"),
          scrubVideo: el.querySelector("video.station-scrub-video"),
          gridTiles: type === "scale-grid" ? Array.from(el.querySelectorAll("[data-grid-tile]")) : []
        };

        // กดที่แถบ Chapter ภายในสถานีเพื่อกระโดดไปยังช่วงเฟรม/ตั๋วที่ต้องการได้ทันที
        chapters.forEach(ch => {
          ch.btn.addEventListener("click", (e) => {
            e.stopPropagation();
            sceneElapsed = ch.targetP * scObj.durationMs;
            ambientPhase = 0;
            renderStationAtP(scObj, ch.targetP);
          });
        });

        return scObj;
      });

      buildRailStops();
      initHeroSequenceIfConfigured();

      // โหลดรูปจริงด้วย img.decode() กันกระพริบ + ดึงสีเด่นด้วย Canvas 16×16
      document.querySelectorAll("img[data-extract-month]").forEach(img => {
        const mIdxStr = img.dataset.extractMonth;
        if (!mIdxStr) return;
        const mIdx = Number(mIdxStr);
        const onReady = () => {
          const runExtract = () => {
            const entry = STATION_MEDIA_CACHE[mIdx];
            if (!entry) return;
            const domColor = extractDominantColor(img, entry.mObj.meta.accent);
            entry.accent = domColor;
            const sceneObj = scenes.find(s => s.monthIndex === mIdx);
            if (sceneObj) {
              sceneObj.accent = domColor;
              sceneObj.el.style.setProperty("--s-accent", domColor);
              if (scenes[currentIdx] === sceneObj) setGlobalAccent(domColor, sceneObj.label);
            }
            const glow = document.querySelector(`[data-station-glow="${mIdx}"]`);
            if (glow) glow.style.backgroundImage = `url("${img.currentSrc || img.src}")`;
          };
          if (typeof img.decode === "function") img.decode().then(runExtract).catch(runExtract);
          else runExtract();
        };
        if (img.complete && img.naturalWidth > 0) onReady();
        else img.addEventListener("load", onReady, { once: true });
      });

      // ปุ่มข้ามสถานีบนแผนที่ S3
      document.querySelectorAll("[data-jump-month]").forEach(el => {
        const go = () => { stopAutoCruise(true); jumpToMonth(Number(el.dataset.jumpMonth), true); };
        el.addEventListener("click", go);
        el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
      });

      // ล้อเมาส์ / Trackpad: หมุนขึ้นลงเพื่อเปลี่ยนฉากรถไฟ (มี cooldown กันข้ามหลายฉาก)
      window.addEventListener("wheel", (e) => {
        if (isOverlayBlocking()) return;
        if (canInnerContainerScroll(e.target, e.deltaY)) return;
        const primaryDelta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
        if (Math.abs(primaryDelta) < 14) return;
        const now = performance.now();
        if (now - lastWheelAt < 620) return;
        lastWheelAt = now;
        stopAutoCruise(true);
        step(primaryDelta > 0 ? 1 : -1);
      }, { passive: true });

      // ปัดนิ้วบนมือถือ (ซ้าย/ขวา หรือ ขึ้น/ลง) เพื่อเปลี่ยนฉากรถไฟ
      window.addEventListener("touchstart", (e) => {
        if (isOverlayBlocking() || e.touches.length !== 1) return;
        if (e.target.closest(".holo-card, .railway-progress")) return;
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
      }, { passive: true });

      window.addEventListener("touchend", (e) => {
        if (touchStartX === null || touchStartY === null || isOverlayBlocking()) {
          touchStartX = null; touchStartY = null;
          return;
        }
        const dx = e.changedTouches[0].clientX - touchStartX;
        const dy = e.changedTouches[0].clientY - touchStartY;
        touchStartX = null; touchStartY = null;

        if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 44) {
          stopAutoCruise(true);
          step(dx < 0 ? 1 : -1);
        } else if (Math.abs(dy) > 58 && !canInnerContainerScroll(e.target, -dy)) {
          stopAutoCruise(true);
          step(dy < 0 ? 1 : -1);
        }
      }, { passive: true });

      // คีย์บอร์ด: ลูกศรซ้าย/ขวา/ขึ้น/ลง, PageUp/PageDown, Home/End, Space
      window.addEventListener("keydown", (e) => {
        if (isOverlayBlocking()) return;
        if (e.target.closest("input, textarea, select")) return;

        if (e.key === "ArrowRight" || e.key === "ArrowDown" || e.key === "PageDown") {
          e.preventDefault();
          stopAutoCruise(true);
          step(1);
        } else if (e.key === "ArrowLeft" || e.key === "ArrowUp" || e.key === "PageUp") {
          e.preventDefault();
          stopAutoCruise(true);
          step(-1);
        } else if (e.key === "Home") {
          e.preventDefault();
          stopAutoCruise(true);
          goTo(0, -1);
        } else if (e.key === "End") {
          e.preventDefault();
          stopAutoCruise(true);
          goTo(scenes.length - 1, 1);
        } else if (e.code === "Space" && !e.target.closest("button, a")) {
          e.preventDefault();
          toggleAutoCruise();
        }
      });

      window.addEventListener("resize", () => updateRailUi());
      window.addEventListener("hashchange", () => {
        if (window.location.hash) jumpToId(window.location.hash, false);
      });

      document.addEventListener("visibilitychange", () => {
        if (document.hidden) {
          SoundEngine.stopRailLoop();
          if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null; }
        } else {
          if (SoundEngine.isEnabled()) SoundEngine.startRailLoop();
          startLoop();
        }
      });

      // ตั้งฉากเริ่มต้น (รองรับ URL hash เช่น #station-10)
      drawHeroScrubCanvas(0.05);
      const startHash = window.location.hash ? window.location.hash.slice(1) : "";
      const hashIdx = startHash ? scenes.findIndex(s => s.id === startHash) : -1;
      goTo(hashIdx >= 0 ? hashIdx : 0, 1, { instant: true, updateHash: false });
      startLoop();
    }

    return {
      init,
      goTo,
      step,
      jumpToMonth,
      jumpToId,
      toggleAutoCruise,
      stopAutoCruise,
      getActiveMonth: () => {
        const sc = scenes[currentIdx];
        return sc && sc.type === "station" ? sc.monthIndex : -1;
      }
    };
  })();

  /* ==========================================================================
     5) เอฟเฟกต์เสริม: ละอองโบเก้/ดาวลอยทั้งขบวน, คอนเฟตติ S17, หัวใจลอย S20, เงาเสาไฟ
     ========================================================================== */
  const AmbientParticlesFx = (() => {
    let canvas = null, ctx = null, particles = [], w = 1280, h = 720, ready = false;
    function resize() {
      if (!canvas) return;
      w = window.innerWidth || 1280;
      h = window.innerHeight || 720;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx = canvas.getContext("2d");
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    function init() {
      if (prefersReducedMotion() || document.body.classList.contains("reduced-effects")) return;
      canvas = document.getElementById("ambientParticlesCanvas");
      if (!canvas) return;
      resize();
      const count = isMobileViewport() ? 16 : Math.min(26, CONFIG.maxParticles || 26);
      particles = Array.from({ length: count }, (_, i) => ({
        x: Math.random() * w,
        y: Math.random() * h,
        r: i % 4 === 0 ? 10 + Math.random() * 14 : 1.6 + Math.random() * 3.4,
        vx: -0.18 - Math.random() * 0.34,
        vy: -0.08 - Math.random() * 0.24,
        phase: Math.random() * Math.PI * 2,
        isBokeh: i % 4 === 0,
        alpha: i % 4 === 0 ? 0.08 + Math.random() * 0.1 : 0.28 + Math.random() * 0.42
      }));
      window.addEventListener("resize", resize);
      ready = true;
    }
    function step(dtMs, accentHex) {
      if (!ready || !ctx || document.hidden) return;
      const dt = dtMs / 16.67;
      ctx.clearRect(0, 0, w, h);
      particles.forEach(p => {
        p.phase += 0.025 * dt;
        p.x += p.vx * dt;
        p.y += (p.vy + Math.sin(p.phase) * 0.08) * dt;
        if (p.x < -30) p.x = w + 30;
        if (p.y < -30) { p.y = h + 25; p.x = Math.random() * w; }

        const twinkle = 0.65 + 0.35 * Math.sin(p.phase * 1.4);
        ctx.save();
        ctx.globalAlpha = p.alpha * twinkle;
        if (p.isBokeh) {
          const g = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, p.r);
          g.addColorStop(0, "#fff3cf");
          g.addColorStop(0.5, accentHex || "#f59e56");
          g.addColorStop(1, "rgba(245,158,86,0)");
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = "#fff7de";
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      });
    }
    return { init, step };
  })();

  const ConfettiFx = (() => {
    let pieces = [], active = false, canvas = null, ctx = null, fired = false;
    function start(el) {
      if (fired || prefersReducedMotion() || !el) return;
      fired = true;
      canvas = el;
      const r = el.getBoundingClientRect();
      const w = r.width || window.innerWidth, h = r.height || window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx = canvas.getContext("2d"); ctx.scale(dpr, dpr);
      const colors = ["#f8cf86", "#f59e56", "#e06b82", "#fff5e0", "#7ad1c9"];
      pieces = Array.from({ length: CONFIG.maxConfetti }, () => ({
        x: w * 0.5 + (Math.random() - 0.5) * 180, y: h * 0.45,
        vx: (Math.random() - 0.5) * 9, vy: -7 - Math.random() * 6,
        g: 0.16, rot: Math.random() * Math.PI * 2, vr: (Math.random() - 0.5) * 0.2,
        size: 6 + Math.random() * 5, color: colors[Math.floor(Math.random() * colors.length)], alpha: 1
      }));
      active = true;
    }
    function step(dtMs) {
      if (!active || !ctx || !canvas) return false;
      const dt = dtMs / 16.67;
      const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
      ctx.clearRect(0, 0, w, h);
      let alive = 0;
      pieces.forEach(p => {
        p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
        if (p.y > h * 0.85) p.alpha -= 0.03 * dt;
        if (p.alpha > 0.02) {
          alive++;
          ctx.save(); ctx.globalAlpha = clamp01(p.alpha);
          ctx.translate(p.x, p.y); ctx.rotate(p.rot);
          ctx.fillStyle = p.color; ctx.fillRect(-p.size / 2, -p.size * 0.32, p.size, p.size * 0.64);
          ctx.restore();
        }
      });
      if (alive === 0) active = false;
      return active;
    }
    return { start, step };
  })();

  const HeartsFx = (() => {
    let items = [], active = false, canvas = null, ctx = null;
    function start(el) {
      if (active || prefersReducedMotion() || !el) return;
      canvas = el;
      const r = el.getBoundingClientRect();
      const w = r.width || 600, h = r.height || 360;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx = canvas.getContext("2d"); ctx.scale(dpr, dpr);
      items = Array.from({ length: 20 }, () => ({
        x: Math.random() * w, y: Math.random() * h,
        vy: -0.4 - Math.random() * 0.5, sway: Math.random() * Math.PI * 2,
        size: 7 + Math.random() * 6, kind: Math.random() > 0.45 ? "heart" : "star",
        alpha: 0.25 + Math.random() * 0.38
      }));
      active = true;
    }
    function step(dtMs) {
      if (!active || !ctx || !canvas) return false;
      const dt = dtMs / 16.67;
      const w = canvas.clientWidth || 600, h = canvas.clientHeight || 360;
      ctx.clearRect(0, 0, w, h);
      items.forEach(p => {
        p.sway += 0.03 * dt; p.y += p.vy * dt; p.x += Math.sin(p.sway) * 0.35 * dt;
        if (p.y < -18) { p.y = h + 16; p.x = Math.random() * w; }
        ctx.save(); ctx.translate(p.x, p.y); ctx.globalAlpha = p.alpha;
        if (p.kind === "heart") {
          ctx.fillStyle = "#ff9db5";
          const s = p.size * 0.55;
          ctx.beginPath(); ctx.moveTo(0, s * 0.4);
          ctx.bezierCurveTo(-s, -s * 0.4, -s * 1.1, s * 0.8, 0, s * 1.5);
          ctx.bezierCurveTo(s * 1.1, s * 0.8, s, -s * 0.4, 0, s * 0.4); ctx.fill();
        } else {
          ctx.fillStyle = "#ffe2a6";
          const rad = p.size * 0.45;
          ctx.beginPath(); ctx.moveTo(0, -rad);
          ctx.quadraticCurveTo(0, 0, rad, 0); ctx.quadraticCurveTo(0, 0, 0, rad);
          ctx.quadraticCurveTo(0, 0, -rad, 0); ctx.quadraticCurveTo(0, 0, 0, -rad); ctx.fill();
        }
        ctx.restore();
      });
      return true;
    }
    function stop() {
      active = false;
    }
    return { start, stop, step };
  })();

  const PoleShadowScheduler = (() => {
    function scheduleNext() {
      const delay = 8000 + Math.random() * 6000;
      setTimeout(() => {
        if (!document.hidden && !prefersReducedMotion() && !document.body.classList.contains("reduced-effects")) {
          const m = TrainDeck.getActiveMonth();
          if (m >= 0 && m <= 11) {
            const pole = document.querySelector(`[data-pole-shadow="${m}"]`);
            if (pole) { pole.classList.remove("sweep"); void pole.offsetWidth; pole.classList.add("sweep"); }
          }
        }
        scheduleNext();
      }, delay);
    }
    return { init: () => { if (!prefersReducedMotion() && !document.body.classList.contains("reduced-effects")) scheduleNext(); } };
  })();

  /* ==========================================================================
     6) Boarding Intro, Split-Flap 3D, Stamps + สมุดตั๋ว + โฮโลแกรม, ไฮไลต์รีล
     ========================================================================== */
  const BoardingIntro = (() => {
    const SESSION_KEY = "praew2026_boarded_v1";
    const HOLD_MS = 800;
    let active = false, holding = false, completed = false, progress = 0, rafId = null, lastTs = 0;

    const hasSeen = () => { try { return sessionStorage.getItem(SESSION_KEY) === "1"; } catch (_) { return false; } };
    const markSeen = () => { try { sessionStorage.setItem(SESSION_KEY, "1"); } catch (_) {} };
    const setRingPos = (x, y) => {
      const ring = document.getElementById("punchCursorRing");
      if (ring) ring.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    };
    const updateRing = () => {
      const fill = document.getElementById("punchRingFill");
      if (fill) fill.style.strokeDashoffset = String((100 - progress * 100).toFixed(1));
    };

    function tickHold(now) {
      if (!active || completed) return;
      const dt = Math.max(0, now - lastTs);
      lastTs = now;
      if (holding) {
        progress = clamp01(progress + dt / HOLD_MS);
        updateRing();
        if (progress >= 1) { completePunch(); return; }
        rafId = requestAnimationFrame(tickHold);
      } else if (progress > 0) {
        progress = clamp01(progress - dt / (HOLD_MS * 0.5));
        updateRing();
        if (progress > 0) rafId = requestAnimationFrame(tickHold);
        else { document.getElementById("punchCursorRing")?.classList.remove("active"); rafId = null; }
      } else rafId = null;
    }

    function beginHold(x, y) {
      if (!active || completed) return;
      holding = true;
      document.getElementById("holdPunchBtn")?.classList.add("holding");
      document.getElementById("boardingTicketShell")?.classList.add("holding");
      setRingPos(x, y);
      document.getElementById("punchCursorRing")?.classList.add("active");
      lastTs = performance.now();
      if (!rafId) rafId = requestAnimationFrame(tickHold);
    }

    function releaseHold() {
      if (!holding || completed) return;
      holding = false;
      document.getElementById("holdPunchBtn")?.classList.remove("holding");
      document.getElementById("boardingTicketShell")?.classList.remove("holding");
      lastTs = performance.now();
      if (!rafId) rafId = requestAnimationFrame(tickHold);
    }

    function completePunch() {
      completed = true; holding = false; markSeen();
      const overlay = document.getElementById("boardingIntro");
      const shell = document.getElementById("boardingTicketShell");
      document.getElementById("punchCursorRing")?.classList.remove("active");
      document.getElementById("holdPunchBtn")?.classList.remove("holding");
      shell?.classList.remove("holding");
      shell?.classList.add("punched");
      document.getElementById("punchHoleCircle")?.setAttribute("r", "18");
      const lbl = document.getElementById("holdPunchLabel");
      if (lbl) lbl.textContent = "ปั๊มตั๋วเรียบร้อย! กำลังเปิดประตู...";
      vibrateSoft(20); SoundEngine.playPunchStamp();
      overlay.querySelectorAll(".platform-lamp").forEach((l, i) => setTimeout(() => l.classList.add("lit"), 220 + i * 165));
      setTimeout(() => {
        SoundEngine.playChime(true);
        overlay.classList.add("doors-opening");
        document.body.classList.remove("hero-clip-init");
        document.body.classList.add("hero-clip-reveal");
      }, 960);
      setTimeout(finishHide, 2000);
    }

    function finishHide() {
      active = false; completed = true;
      const overlay = document.getElementById("boardingIntro");
      if (overlay) { overlay.hidden = true; overlay.classList.remove("doors-opening"); }
      document.body.classList.remove("hero-clip-init", "hero-clip-reveal");
      document.getElementById("punchCursorRing")?.classList.remove("active");
      markSeen();
    }

    function init() {
      const overlay = document.getElementById("boardingIntro");
      if (!overlay) return;
      if (prefersReducedMotion() || hasSeen()) { overlay.hidden = true; return; }
      active = true; overlay.hidden = false;
      document.body.classList.add("hero-clip-init");
      const btn = document.getElementById("holdPunchBtn");
      document.getElementById("boardingSkipBtn")?.addEventListener("click", finishHide);
      btn?.addEventListener("pointerdown", (e) => { e.preventDefault(); beginHold(e.clientX, e.clientY); });
      window.addEventListener("pointermove", (e) => { if (holding) setRingPos(e.clientX, e.clientY); }, { passive: true });
      window.addEventListener("pointerup", releaseHold);
      window.addEventListener("pointercancel", releaseHold);
      btn?.addEventListener("keydown", (e) => {
        if ((e.key === "Enter" || e.code === "Space") && !e.repeat) {
          e.preventDefault();
          const r = btn.getBoundingClientRect();
          beginHold(r.left + r.width / 2, r.top + r.height / 2);
        }
      });
      btn?.addEventListener("keyup", (e) => { if (e.key === "Enter" || e.code === "Space") releaseHold(); });
      overlay.addEventListener("keydown", (e) => { trapFocusInModal(overlay, e); if (e.key === "Escape") finishHide(); });
      setTimeout(() => btn?.focus(), 60);
    }

    return { init, isActive: () => active };
  })();

  const SplitFlapController = (() => {
    let triggered = false;
    const CHARS = "0123456789";
    function flipCellTo(cell, nextChar) {
      const topS = cell.querySelector(".top-static span");
      const botS = cell.querySelector(".bot-static span");
      const leafT = cell.querySelector(".leaf-top span");
      const leafB = cell.querySelector(".leaf-bot span");
      if (leafT) leafT.textContent = topS ? topS.textContent : "0";
      if (topS) topS.textContent = nextChar;
      if (leafB) leafB.textContent = nextChar;
      cell.classList.remove("flipping"); void cell.offsetWidth; cell.classList.add("flipping");
      SoundEngine.playFlapTick();
      setTimeout(() => { if (botS) botS.textContent = nextChar; }, 220);
    }
    function trigger() {
      if (triggered) return;
      triggered = true;
      const cells = Array.from(document.querySelectorAll("#board .flap-tile-3d"));
      if (prefersReducedMotion()) {
        cells.forEach(c => c.querySelectorAll("span > span").forEach(s => { s.textContent = c.dataset.flapChar || "0"; }));
        return;
      }
      cells.forEach((cell, idx) => {
        const finalChar = cell.dataset.flapChar || "0";
        const totalFlips = 6 + (idx % 3);
        const startDelay = idx * 40;
        for (let step = 1; step <= totalFlips; step++) {
          setTimeout(() => {
            flipCellTo(cell, step === totalFlips ? finalChar : CHARS[Math.floor(Math.random() * 10)]);
          }, startDelay + step * 88);
        }
      });
    }
    return { trigger };
  })();

  const StampCollector = (() => {
    const STORAGE_KEY = "praew2026_stamps_v1";
    const collected = new Set();
    const load = () => {
      try {
        const arr = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
        if (Array.isArray(arr)) arr.forEach(n => { if (Number.isInteger(n) && n >= 0 && n <= 11) collected.add(n); });
      } catch (_) {}
    };
    const save = () => { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(collected).sort((a, b) => a - b))); } catch (_) {} };

    function collect(mIdx) {
      if (mIdx < 0 || mIdx > 11) return;
      document.querySelector(`[data-station-stamp="${mIdx}"]`)?.classList.add("stamped");
      if (collected.has(mIdx)) return;
      collected.add(mIdx);
      save();
      const card = document.querySelector(`[data-stamp-card="${mIdx}"]`);
      if (card && !prefersReducedMotion()) {
        card.classList.remove("stamped-shake"); void card.offsetWidth; card.classList.add("stamped-shake");
      }
      vibrateSoft(12); SoundEngine.playPunchStamp();
      syncUi();
      if (collected.size === 12) showToast("สะสมครบ 12 สถานีแล้ว! ปลดล็อกการ์ดโฮโลแกรมในหน้าปิดท้าย");
    }

    function syncUi() {
      const count = collected.size;
      const pill = document.getElementById("hudStampCount");
      if (pill) pill.textContent = `${count}/12`;
      const pt = document.getElementById("drawerProgressText");
      const st = document.getElementById("drawerUnlockStatus");
      const bar = document.getElementById("drawerBarFill");
      if (pt) pt.textContent = `สะสมแล้ว ${count} / 12 สถานี`;
      if (st) st.textContent = count >= 12 ? "ปลดล็อกโฮโลแกรมแล้ว!" : `ขาดอีก ${12 - count} ดวง`;
      if (bar) bar.style.transform = `scaleX(${(count / 12).toFixed(4)})`;
      renderBook();
      renderHolo();
    }

    function renderBook() {
      const grid = document.getElementById("stampBookGrid");
      if (!grid) return;
      grid.innerHTML = MONTH_META.map((meta, idx) => {
        const has = collected.has(idx);
        return `
          <button type="button" class="stamp-book-card ${has ? "collected" : ""}" data-book-jump="${idx}">
            <div class="stamp-book-svg" style="color:${has ? meta.accent : "currentColor"};">${getStationStampSvg(meta)}</div>
            <div style="font-family:var(--font-head);font-size:13.5px;font-weight:700;">สถานี${escapeHtml(meta.name)}</div>
            <div style="font-family:var(--font-mono);font-size:10.5px;opacity:0.8;">${has ? escapeHtml(meta.coach) : "ยังไม่ประทับ · แตะเพื่อไป"}</div>
          </button>
        `;
      }).join("");
      grid.querySelectorAll("[data-book-jump]").forEach(btn => {
        btn.addEventListener("click", () => {
          closeAllModals();
          TrainDeck.stopAutoCruise(true);
          TrainDeck.jumpToMonth(Number(btn.dataset.bookJump), true);
        });
      });
    }

    function renderHolo() {
      const host = document.getElementById("holoShowcase");
      if (!host) return;
      const count = collected.size;
      if (count < 12) {
        host.innerHTML = `
          <div class="holo-locked-box">
            <span class="eyebrow-mono">HOLOGRAPHIC COLLECTOR CARD</span>
            <p style="margin:0;font-size:13.5px;color:var(--text-soft);">
              สะสมตราประทับแล้ว <strong style="color:var(--warm-gold);">${count} / 12 สถานี</strong> — เดินทางผ่านครบ 12 สถานีเพื่อปลดล็อกการ์ดโฮโลแกรม!
            </p>
            <button type="button" class="btn-ghost" id="holoOpenBookBtn" style="min-height:44px;padding:8px 18px;font-size:13px;">
              เปิดสมุดตั๋วดูสถานีที่ยังขาด
            </button>
          </div>
        `;
        document.getElementById("holoOpenBookBtn")?.addEventListener("click", () => openAccessibleModal(document.getElementById("ticketBookDrawer")));
        return;
      }
      const top1 = DATA.topWorks[0];
      host.innerHTML = `
        <div class="holo-card-stage">
          <div class="holo-card" id="holoCard" aria-label="การ์ดโฮโลแกรมพิเศษสะสมครบ 12 สถานี ขยับเมาส์หรือลากนิ้วเพื่อเอียงการ์ด">
            <div class="holo-sheen" aria-hidden="true"></div>
            <div class="holo-card-inner">
              <div class="eyebrow-mono">★ ALL 12 STATIONS COMPLETE ★</div>
              <h3 style="font-family:var(--font-head);font-size:22px;font-weight:800;margin:8px 0 4px;">${escapeHtml(DATA.profile.name)} · 2026</h3>
              <p style="font-size:12.5px;color:rgba(255,248,236,0.9);margin:0 0 10px;">${escapeHtml(top1 ? top1.title : DATA.profile.songTheme)}</p>
              <div style="font-family:var(--font-mono);font-size:11px;padding:5px 12px;border-radius:999px;display:inline-block;background:rgba(16,15,34,0.45);border:1px solid rgba(255,232,186,0.5);">GOLD PASSENGER · 12/12 STAMPS</div>
              <p style="font-size:11px;color:rgba(255,245,230,0.75);margin:10px 0 0;">ขยับเมาส์หรือลากนิ้วบนการ์ดเพื่อชมแสงโฮโลแกรม</p>
            </div>
          </div>
        </div>
      `;
      const card = document.getElementById("holoCard");
      if (card && !prefersReducedMotion()) {
        const tilt = (x, y) => {
          const r = card.getBoundingClientRect();
          const px = clamp01((x - r.left) / r.width), py = clamp01((y - r.top) / r.height);
          card.style.setProperty("--mx", `${(px * 100).toFixed(1)}%`);
          card.style.setProperty("--my", `${(py * 100).toFixed(1)}%`);
          card.style.setProperty("--rx", `${((0.5 - py) * 18).toFixed(1)}deg`);
          card.style.setProperty("--ry", `${((px - 0.5) * 20).toFixed(1)}deg`);
        };
        const reset = () => {
          card.style.setProperty("--mx", "50%"); card.style.setProperty("--my", "50%");
          card.style.setProperty("--rx", "0deg"); card.style.setProperty("--ry", "0deg");
        };
        card.addEventListener("pointermove", (e) => tilt(e.clientX, e.clientY));
        card.addEventListener("pointerleave", reset);
        card.addEventListener("pointerup", reset);
      }
    }

    function init() {
      load();
      collected.forEach(m => document.querySelector(`[data-station-stamp="${m}"]`)?.classList.add("stamped"));
      syncUi();
      const drawer = document.getElementById("ticketBookDrawer");
      document.getElementById("ticketBookBtn")?.addEventListener("click", () => openAccessibleModal(drawer));
      document.getElementById("ticketBookCloseBtn")?.addEventListener("click", closeAllModals);
      drawer?.addEventListener("click", (e) => { if (e.target === drawer) closeAllModals(); });
      drawer?.addEventListener("keydown", (e) => trapFocusInModal(drawer, e));
    }

    return { init, collect };
  })();

  const HighlightReelController = (() => {
    const SLIDE_MS = 2600;
    let current = 0, inView = false, userPaused = false, elapsed = 0, lastTs = performance.now();
    const getSlides = () => Array.from(document.querySelectorAll("#reelSlides .reel-slide"));

    function showSlide(nextIdx) {
      const slides = getSlides();
      if (slides.length === 0) return;
      current = (nextIdx + slides.length) % slides.length;
      elapsed = 0;
      slides.forEach((s, i) => {
        const act = i === current;
        s.classList.toggle("active", act);
        const v = s.querySelector("video");
        if (v) { if (act && inView && !userPaused && !prefersReducedMotion()) { v.currentTime = 0; v.play().catch(() => {}); } else v.pause(); }
      });
      const active = slides[current];
      const m = document.getElementById("reelCaptionMonth");
      const t = document.getElementById("reelCaptionTitle");
      if (m) m.textContent = active.dataset.reelMonth || "";
      if (t) t.textContent = active.dataset.reelTitle || "";
      updateProgress(0);
    }

    function updateProgress(ratio) {
      document.querySelectorAll("[data-reel-seg]").forEach((seg, i) => {
        const fill = seg.querySelector(".reel-seg-fill");
        if (!fill) return;
        if (i < current) { seg.classList.add("done"); fill.style.transform = "scaleX(1)"; }
        else if (i === current) { seg.classList.remove("done"); fill.style.transform = `scaleX(${clamp01(ratio).toFixed(3)})`; }
        else { seg.classList.remove("done"); fill.style.transform = "scaleX(0)"; }
      });
    }

    function tick(now) {
      const dt = Math.min(50, now - lastTs);
      lastTs = now;
      if (inView && !userPaused && !document.hidden && !prefersReducedMotion()) {
        elapsed += dt;
        updateProgress(elapsed / SLIDE_MS);
        if (elapsed >= SLIDE_MS) showSlide(current + 1);
      }
      requestAnimationFrame(tick);
    }

    function init() {
      if (prefersReducedMotion()) userPaused = true;
      const syncBtn = () => {
        const b = document.getElementById("reelPlayPauseBtn");
        if (b) b.setAttribute("aria-pressed", String(userPaused));
        const p = document.getElementById("reelPauseSvg"), pl = document.getElementById("reelPlaySvg");
        if (p) p.style.display = userPaused ? "none" : "block";
        if (pl) pl.style.display = userPaused ? "block" : "none";
      };
      syncBtn();
      document.getElementById("reelPrevBtn")?.addEventListener("click", () => showSlide(current - 1));
      document.getElementById("reelNextBtn")?.addEventListener("click", () => showSlide(current + 1));
      document.getElementById("reelPlayPauseBtn")?.addEventListener("click", () => { userPaused = !userPaused; syncBtn(); showSlide(current); });
      showSlide(0);
      lastTs = performance.now();
      requestAnimationFrame(tick);
    }

    return { init, setInView: (flag) => { inView = Boolean(flag); if (inView) showSlide(current); else getSlides().forEach(s => s.querySelector("video")?.pause()); } };
  })();

  /* ==========================================================================
     7) Lightbox + Accessible Modals + Ticket Card 1080×1920 PNG + Secret Envelope
     ========================================================================== */
  let lastFocusedBeforeModal = null;

  function trapFocusInModal(modalEl, e) {
    if (e.key !== "Tab") return;
    const focusables = modalEl.querySelectorAll('button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])');
    if (focusables.length === 0) return;
    const first = focusables[0], last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  function openAccessibleModal(modalEl) {
    lastFocusedBeforeModal = document.activeElement;
    modalEl.classList.add("open");
    const firstBtn = modalEl.querySelector("button");
    if (firstBtn) firstBtn.focus();
  }

  function closeAllModals() {
    const secretModal = document.getElementById("secretModal");
    if (secretModal && secretModal.classList.contains("open")) {
      if (prefersReducedMotion()) secretModal.classList.remove("open", "closing-fade");
      else {
        secretModal.classList.add("closing-fade");
        setTimeout(() => secretModal.classList.remove("open", "closing-fade"), 380);
      }
    }
    document.querySelectorAll(".modal-backdrop.open:not(#secretModal), .lightbox-backdrop.open, .drawer-backdrop.open").forEach(m => {
      m.classList.remove("open");
      m.querySelectorAll("video").forEach(v => v.pause());
    });
    if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === "function") {
      lastFocusedBeforeModal.focus();
      lastFocusedBeforeModal = null;
    }
  }

  const Lightbox = (() => {
    let idx = 0, zoomed = false, touchStartX = null;
    function render() {
      const item = LIGHTBOX_ITEMS[idx];
      if (!item) return;
      zoomed = false;
      const box = document.getElementById("lightboxMediaBox");
      box.classList.remove("zoomed");
      document.getElementById("lightboxCounter").textContent = `${String(idx + 1).padStart(2, "0")} / ${String(LIGHTBOX_ITEMS.length).padStart(2, "0")}`;
      document.getElementById("lightboxTitle").textContent = item.title;
      document.getElementById("lightboxSub").textContent = item.sub;
      if (item.kind === "photo") {
        box.innerHTML = `<img src="${escapeHtml(item.src)}" alt="${escapeHtml(item.alt)}" />`;
      } else if (item.kind === "video") {
        box.innerHTML = `<video controls playsinline autoplay ${item.poster ? `poster="${escapeHtml(item.poster)}"` : ""} aria-label="${escapeHtml(item.alt)}"><source src="${escapeHtml(item.src)}" type="video/mp4" /></video>`;
      } else {
        const plate = (item.meta.placeholderFrames && item.meta.placeholderFrames[0]) || { c1: item.meta.sky1, c2: item.meta.sky2, motif: "track" };
        box.innerHTML = `
          <div class="lightbox-placeholder-card" style="position:relative;overflow:hidden;background:linear-gradient(150deg, ${item.meta.sky1}, ${item.meta.sky2});">
            ${getPlaceholderMotifSvg(plate.motif, item.meta.accent, { c1: plate.c1, c2: plate.c2, frameIdx: item.monthIndex })}
            <div style="position:relative;z-index:2;padding:14px 18px;border-radius:16px;background:rgba(12,11,26,0.62);border:1px solid rgba(248,207,134,0.32);backdrop-filter:blur(10px);text-align:center;max-width:92%;">
              <span class="eyebrow-mono">STATION ${String(item.meta.num).padStart(2, "0")} · ${escapeHtml(item.meta.name)}</span>
              <h4 style="font-family:var(--font-head);font-size:clamp(17px,2.8vw,22px);margin:6px 0 6px;color:#fffaf2;line-height:1.36;">${escapeHtml(item.title)}</h4>
              <p style="font-size:12px;color:rgba(255,248,236,0.78);margin:0;">รองรับภาพจริงผ่าน <code>assets/photos/${item.meta.code}-01.jpg</code> ใน <code>js/data.js</code></p>
            </div>
          </div>
        `;
      }
    }
    function open(startIdx) {
      idx = Math.max(0, Math.min(LIGHTBOX_ITEMS.length - 1, startIdx));
      render();
      openAccessibleModal(document.getElementById("lightboxModal"));
    }
    function step(delta) { idx = (idx + delta + LIGHTBOX_ITEMS.length) % LIGHTBOX_ITEMS.length; render(); }
    function init() {
      const modal = document.getElementById("lightboxModal");
      const box = document.getElementById("lightboxMediaBox");
      const stage = document.getElementById("lightboxStage");
      document.getElementById("lightboxCloseBtn").addEventListener("click", closeAllModals);
      document.getElementById("lightboxPrevBtn").addEventListener("click", () => step(-1));
      document.getElementById("lightboxNextBtn").addEventListener("click", () => step(1));
      document.getElementById("lightboxZoomBtn").addEventListener("click", () => { zoomed = !zoomed; box.classList.toggle("zoomed", zoomed); });
      document.getElementById("lightboxJumpStationBtn").addEventListener("click", () => {
        const item = LIGHTBOX_ITEMS[idx]; closeAllModals();
        if (item) TrainDeck.jumpToMonth(item.monthIndex, true);
      });
      stage.addEventListener("touchstart", (e) => { touchStartX = e.touches[0].clientX; }, { passive: true });
      stage.addEventListener("touchend", (e) => {
        if (touchStartX === null) return;
        const dx = e.changedTouches[0].clientX - touchStartX; touchStartX = null;
        if (Math.abs(dx) > 45) step(dx < 0 ? 1 : -1);
      }, { passive: true });
      modal.addEventListener("click", (e) => { if (e.target === modal || e.target === stage) closeAllModals(); });
      modal.addEventListener("keydown", (e) => { trapFocusInModal(modal, e); if (e.key === "ArrowRight") step(1); else if (e.key === "ArrowLeft") step(-1); });
      document.querySelectorAll("[data-open-lightbox]").forEach(el => {
        el.addEventListener("click", (e) => { e.stopPropagation(); open(Number(el.dataset.openLightbox)); });
      });
    }
    return { init, open };
  })();

  let toastTimer = null;
  function showToast(msg) {
    const bar = document.getElementById("toastBar");
    bar.textContent = msg;
    bar.classList.add("show");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => bar.classList.remove("show"), 2600);
  }

  function splitSecretMessageIntoLines(rawText) {
    const explicit = String(rawText || "").split(/\n+/).map(s => s.trim()).filter(Boolean);
    if (explicit.length > 1) return explicit;
    const parts = rawText.split(/(?<=[!:”])\s+|\s+(?=“|ไม่ว่าจะ|และพวกเรา)/).map(s => s.trim()).filter(Boolean);
    return parts.length > 0 ? parts : [rawText];
  }

  function drawWrappedText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 4) {
    const tokens = segmentThaiWords(text);
    let line = "", lines = [];
    for (let i = 0; i < tokens.length; i++) {
      const test = line + tokens[i];
      if (ctx.measureText(test).width > maxWidth && line.trim().length > 0) {
        lines.push(line.trimEnd()); line = tokens[i].trimStart();
      } else line = test;
    }
    if (line.trim()) lines.push(line.trimEnd());
    if (lines.length > maxLines) { lines = lines.slice(0, maxLines); lines[maxLines - 1] = lines[maxLines - 1].slice(0, -1) + "…"; }
    lines.forEach((l, i) => ctx.fillText(l, x, y + i * lineHeight));
    return y + lines.length * lineHeight;
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  function loadImageSafe(src) {
    return new Promise(resolve => {
      if (!src) return resolve(null);
      const img = new Image(); img.crossOrigin = "anonymous";
      img.onload = () => resolve(img); img.onerror = () => resolve(null); img.src = src;
    });
  }

  async function buildShareCardDataUrl() {
    const W = 1080, H = 1920;
    const canvas = document.createElement("canvas");
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext("2d");
    const chosenEntry = STATION_MEDIA_CACHE[selectedCardMonth - 1] || STATION_MEDIA_CACHE[9];
    const chosenMeta = chosenEntry.mObj.meta;
    const bgImg = await loadImageSafe(chosenEntry.media.photos[0]?.src || DATA.topWorks[0]?.image || "");

    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#141326"); bg.addColorStop(0.5, chosenMeta.mid); bg.addColorStop(1, chosenMeta.bot);
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

    if (bgImg) {
      const sc = Math.max(W / bgImg.naturalWidth, H / bgImg.naturalHeight);
      ctx.save(); ctx.globalAlpha = 0.55;
      ctx.drawImage(bgImg, (W - bgImg.naturalWidth * sc) / 2, (H - bgImg.naturalHeight * sc) / 2, bgImg.naturalWidth * sc, bgImg.naturalHeight * sc);
      ctx.restore();
      const scrim = ctx.createLinearGradient(0, 0, 0, H);
      scrim.addColorStop(0, "rgba(20,19,38,0.72)"); scrim.addColorStop(0.5, "rgba(20,19,38,0.45)"); scrim.addColorStop(1, "rgba(20,19,38,0.88)");
      ctx.fillStyle = scrim; ctx.fillRect(0, 0, W, H);
    }

    ctx.textAlign = "center"; ctx.fillStyle = "#f8cf86";
    ctx.font = "700 30px 'IBM Plex Mono', monospace";
    ctx.fillText(`YEAR IN REVIEW ${DATA.profile.year} · ${chosenMeta.short}`, W / 2, 140);
    ctx.fillStyle = "#fffaf2"; ctx.font = "800 72px 'Prompt', 'Noto Sans Thai', sans-serif";
    ctx.fillText(DATA.profile.name, W / 2, 232);
    ctx.fillStyle = "rgba(255,244,228,0.88)"; ctx.font = "600 34px 'Prompt', 'Noto Sans Thai', sans-serif";
    ctx.fillText(`ขบวนรถไฟ “${DATA.profile.songTheme}”`, W / 2, 294);

    const tx = 86, ty = 365, tw = W - 172, th = 1290;
    const tGrad = ctx.createLinearGradient(tx, ty, tx, ty + th);
    tGrad.addColorStop(0, "#fdf6ea"); tGrad.addColorStop(1, "#f2e2c6");
    roundRectPath(ctx, tx, ty, tw, th, 42); ctx.fillStyle = tGrad; ctx.fill();
    roundRectPath(ctx, tx + 16, ty + 16, tw - 32, th - 32, 30);
    ctx.strokeStyle = "rgba(186,122,54,0.42)"; ctx.lineWidth = 3; ctx.stroke();

    const notchY = ty + 1015;
    ctx.fillStyle = "#1c1830";
    ctx.beginPath(); ctx.arc(tx, notchY, 34, 0, Math.PI * 2); ctx.arc(tx + tw, notchY, 34, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.setLineDash([14, 12]); ctx.strokeStyle = "rgba(94,75,64,0.35)"; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(tx + 54, notchY); ctx.lineTo(tx + tw - 54, notchY); ctx.stroke(); ctx.restore();

    ctx.textAlign = "left"; ctx.fillStyle = "#7a5e4c"; ctx.font = "700 26px 'IBM Plex Mono', monospace";
    ctx.fillText("BOARDING PASS · 2026", tx + 58, ty + 84);
    ctx.textAlign = "right"; ctx.fillText(DATA.profile.trainCode, tx + tw - 58, ty + 84);

    const statY = ty + 145, boxW = (tw - 116 - 36) / 3;
    [{ val: String(STATS.totalEvents), lbl: "งานทั้งปี" }, { val: `${STATS.activeStationsCount}/12`, lbl: "สถานีที่แวะ" }, { val: STATS.busiestMonth.meta.short, lbl: "คึกคักสุด" }].forEach((sc, i) => {
      const bx = tx + 58 + i * (boxW + 18);
      roundRectPath(ctx, bx, statY, boxW, 180, 24); ctx.fillStyle = "rgba(44,30,62,0.08)"; ctx.fill();
      ctx.textAlign = "center"; ctx.fillStyle = "#b0472a"; ctx.font = "700 66px 'IBM Plex Mono', monospace";
      ctx.fillText(sc.val, bx + boxW / 2, statY + 96);
      ctx.fillStyle = "#4b3930"; ctx.font = "600 28px 'Noto Sans Thai', sans-serif";
      ctx.fillText(sc.lbl, bx + boxW / 2, statY + 148);
    });

    const top1 = DATA.topWorks[0], fY = statY + 230;
    roundRectPath(ctx, tx + 58, fY, tw - 116, 460, 28);
    const goldBox = ctx.createLinearGradient(tx + 58, fY, tx + tw - 58, fY + 460);
    goldBox.addColorStop(0, "#231938"); goldBox.addColorStop(1, "#4c2642");
    ctx.fillStyle = goldBox; ctx.fill();
    roundRectPath(ctx, tx + 96, fY + 38, 305, 54, 27); ctx.fillStyle = chosenMeta.accent; ctx.fill();
    ctx.textAlign = "left"; ctx.fillStyle = "#1c130e"; ctx.font = "800 26px 'Prompt', sans-serif";
    ctx.fillText("★ ปลายทาง · งานแห่งปี #1", tx + 118, fY + 75);
    ctx.fillStyle = "#fff9ed"; ctx.font = "700 44px 'Prompt', 'Noto Sans Thai', sans-serif";
    const nextY = drawWrappedText(ctx, top1 ? top1.title : "", tx + 96, fY + 154, tw - 192, 58, 3);
    ctx.fillStyle = "rgba(255,238,212,0.88)"; ctx.font = "400 29px 'Noto Sans Thai', sans-serif";
    drawWrappedText(ctx, top1 ? top1.reason : "", tx + 96, nextY + 22, tw - 192, 44, 4);

    ctx.textAlign = "left"; ctx.fillStyle = "#221814"; ctx.font = "700 36px 'Prompt', 'Noto Sans Thai', sans-serif";
    ctx.fillText("แล้วเจอกันใหม่ปี 2027", tx + 58, notchY + 95);
    ctx.fillStyle = "#5e4b40"; ctx.font = "500 26px 'Noto Sans Thai', sans-serif";
    ctx.fillText(DATA.profile.creditLine, tx + 58, notchY + 144);

    ctx.fillStyle = "#221814";
    let cx = tx + tw - 335;
    [7, 3, 10, 4, 3, 8, 5, 11, 3, 7, 4, 9, 3, 7, 5, 10, 4, 8, 3, 9, 6].forEach((bw, idx) => {
      ctx.fillRect(cx, notchY + 58, bw, 92); cx += bw + (idx % 2 === 0 ? 5 : 4);
    });
    ctx.textAlign = "center"; ctx.fillStyle = "rgba(255,246,232,0.8)"; ctx.font = "500 26px 'Noto Sans Thai', sans-serif";
    ctx.fillText("ทำด้วยรักจากแฟนคลับ · Praew BNK48 Year in Review 2026", W / 2, 1785);
    return canvas.toDataURL("image/png");
  }

  function triggerDownload(url) {
    try {
      const a = document.createElement("a"); a.href = url; a.download = "praew-bnk48-year-in-review-2026.png";
      document.body.appendChild(a); a.click(); a.remove();
      showToast("กำลังดาวน์โหลดการ์ดสรุป 1080×1920 PNG");
    } catch (_) { showToast("แตะค้างที่ภาพในหน้าต่างเพื่อบันทึกได้เลย"); }
  }

  async function handleShare() {
    const top1 = DATA.topWorks[0]?.title || "";
    const text = `ร่วมนั่งรถไฟย้อนความทรงจำปี 2026 ของ ${DATA.profile.name} (${STATS.totalEvents} หมุดหมายแห่งปี · งานแห่งปี #1: ${top1})`;
    if (navigator.share) {
      try { await navigator.share({ title: `${DATA.profile.name} · Year in Review ${DATA.profile.year}`, text, url: window.location.href }); showToast("แชร์เรื่องราวเรียบร้อยแล้ว"); return; }
      catch (err) { if (err && err.name === "AbortError") return; }
    }
    try { await navigator.clipboard.writeText(`${text}\n${window.location.href}`); showToast("คัดลอกลิงก์และข้อความสรุปแล้ว"); }
    catch (_) { showToast("คัดลอก URL จากแถบเบราว์เซอร์เพื่อแชร์ได้เลย"); }
  }

  function bindGlobalUi() {
    document.getElementById("heroStartBtn")?.addEventListener("click", () => TrainDeck.goTo(1, 1));
    document.getElementById("heroCruiseBtn")?.addEventListener("click", () => TrainDeck.toggleAutoCruise());
    document.getElementById("autoScrollBtn")?.addEventListener("click", () => TrainDeck.toggleAutoCruise());
    document.getElementById("soundBtn")?.addEventListener("click", () => {
      const on = SoundEngine.setEnabled(!SoundEngine.isEnabled());
      showToast(on ? "เปิดเสียงเอฟเฟกต์รถไฟแล้ว" : "ปิดเสียงเอฟเฟกต์แล้ว");
    });

    const openSecret = () => {
      const host = document.getElementById("secretMessageLines");
      if (host) {
        const lines = splitSecretMessageIntoLines(DATA.secretMessage);
        host.innerHTML = lines.map((l, i) => `<span class="secret-line" style="--sdelay:${260 + i * 320}ms;">${escapeHtml(l)}</span>`).join("");
      }
      const m = document.getElementById("secretModal");
      m?.classList.remove("closing-fade");
      openAccessibleModal(m);
    };

    let bellCount = 0, bellTimer = null;
    const bellBtn = document.getElementById("whistleBtn");
    bellBtn?.addEventListener("click", () => {
      bellCount++; bellBtn.classList.remove("ping"); void bellBtn.offsetWidth; bellBtn.classList.add("ping");
      SoundEngine.playChime(true);
      if (bellTimer) clearTimeout(bellTimer);
      bellTimer = setTimeout(() => { bellCount = 0; }, 4000);
      if (bellCount >= CONFIG.whistleTapTarget) { bellCount = 0; SoundEngine.playWhistle(); openSecret(); }
      else if (bellCount >= 2) showToast(`แตะระฆังอีก ${CONFIG.whistleTapTarget - bellCount} ครั้งเพื่อปลดล็อกตั๋วลับ`);
    });

    document.getElementById("openSecretBtn")?.addEventListener("click", openSecret);
    document.getElementById("mosaicSecretBtn")?.addEventListener("click", openSecret);
    document.getElementById("replayBtn")?.addEventListener("click", () => { TrainDeck.stopAutoCruise(true); TrainDeck.goTo(0, -1); });
    document.getElementById("shareBtn")?.addEventListener("click", handleShare);

    document.querySelectorAll("[data-pick-month]").forEach(chip => {
      chip.addEventListener("click", () => {
        selectedCardMonth = Number(chip.dataset.pickMonth);
        document.querySelectorAll("[data-pick-month]").forEach(c => c.classList.remove("active"));
        chip.classList.add("active");
      });
    });

    document.getElementById("saveCardBtn")?.addEventListener("click", async () => {
      const url = await buildShareCardDataUrl();
      document.getElementById("sharePreviewImg").src = url;
      openAccessibleModal(document.getElementById("shareModal"));
      triggerDownload(url);
      document.getElementById("modalDownloadBtn").onclick = () => triggerDownload(url);
    });

    document.getElementById("modalCloseBtn")?.addEventListener("click", closeAllModals);
    document.getElementById("secretCloseBtn")?.addEventListener("click", closeAllModals);
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && document.querySelector(".modal-backdrop.open, .lightbox-backdrop.open, .drawer-backdrop.open")) {
        e.preventDefault();
        closeAllModals();
      }
    });
    document.querySelectorAll(".modal-backdrop").forEach(m => {
      m.addEventListener("click", (e) => { if (e.target === m) closeAllModals(); });
      m.addEventListener("keydown", (e) => trapFocusInModal(m, e));
    });
  }

  document.addEventListener("DOMContentLoaded", async () => {
    if (isSaveDataEnabled() || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4 && window.innerWidth < 1024)) {
      document.body.classList.add("reduced-effects");
    }
    if (window.PraewMediaStore && typeof window.PraewMediaStore.applySavedMediaToData === "function") {
      await window.PraewMediaStore.applySavedMediaToData();
    }
    renderAllSections();
    AmbientParticlesFx.init();
    StampCollector.init();
    TrainDeck.init();
    HighlightReelController.init();
    Lightbox.init();
    bindGlobalUi();
    BoardingIntro.init();
    PoleShadowScheduler.init();
  });
})();
