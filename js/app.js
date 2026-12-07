/* ============================================================================
   js/app.js — ตัวควบคุมหลัก (เฟส A)
   - True Responsive (มือถือแนวตั้ง 100dvh + คอมเต็มจอกว้าง & ตู้รถไฟแนวนอน sticky)
   - Typography ใหญ่กล้า + Mask Reveal + เลขสถานียักษ์ Parallax
   - Ambient Glow ตามสีสถานี และดึงสีเด่นจากรูปจริงด้วย Canvas 16×16 อัตโนมัติ
   - สื่อภาพ/วิดีโอเป็นพระเอก (Ken Burns, Portrait Blur-Backdrop, Polaroid, Video IO, Preload ถัดไป)
   - แกลเลอรี Masonry + Lightbox เต็มจอ + การ์ดสรุป 1080×1920 + ตั๋วลับ Focus Trap + Web Audio
   ============================================================================ */

(() => {
  "use strict";

  const DATA = window.YEAR_REVIEW_DATA;
  const CONFIG = window.PRAEW_CONFIG;
  const MEDIA_CFG = window.PRAEW_MEDIA_CONFIG;
  const MONTH_META = window.MONTH_META;
  const CATEGORY_META = window.CATEGORY_META;

  const prefersReducedMotion = () =>
    Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  const isSaveDataEnabled = () =>
    Boolean(navigator.connection && navigator.connection.saveData);

  const isDesktopHorizontal = () =>
    Boolean(window.matchMedia && window.matchMedia("(min-width: 1024px) and (pointer: fine)").matches);

  const easeOutExpo = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  /* ==========================================================================
     1) ระบบเสียง (Web Audio API สังเคราะห์ + รองรับไฟล์เสียงจริง, ปิดเป็นค่าเริ่มต้น)
     ========================================================================== */
  const SoundEngine = (() => {
    let ctx = null;
    let enabled = CONFIG.soundDefaultOn;
    let clackTimer = null;
    let railMasterGain = null;
    let railFileAudio = null;
    let railFadeRaf = null;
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
        const t = Math.min(1, (now - startTs) / durationMs);
        audioEl.volume = Math.max(0, Math.min(1, startVol + (targetVol - startVol) * t));
        if (t < 1) {
          railFadeRaf = requestAnimationFrame(step);
        } else {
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

    function isEnabled() {
      return enabled;
    }

    function syncSoundButtonUi() {
      const btn = document.getElementById("soundBtn");
      if (!btn) return;
      btn.classList.toggle("active", enabled);
      btn.setAttribute("aria-pressed", String(enabled));
      const onIcon = document.getElementById("soundIconOn");
      const offIcon = document.getElementById("soundIconOff");
      if (onIcon) onIcon.style.display = enabled ? "block" : "none";
      if (offIcon) offIcon.style.display = enabled ? "none" : "block";
    }

    function playChime(soft = false) {
      if (!enabled || document.hidden) return;
      if (MEDIA_CFG.audio && MEDIA_CFG.audio.chime && playOptionalFile(MEDIA_CFG.audio.chime, soft ? 0.25 : 0.4)) {
        return;
      }
      const c = ensureCtx();
      if (!c) return;
      const now = c.currentTime;
      const vol = soft ? 0.065 : 0.1;
      [
        { f: 659.25, t: 0, d: 0.45 },
        { f: 523.25, t: 0.22, d: 0.68 }
      ].forEach(n => {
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

    // เสียงประกาศเข้าสถานีใหม่ (จำกัดความถี่อย่างน้อยทุก 6 วินาที ไม่ให้ถี่เกินไป)
    function playStationChime(monthIdx) {
      if (!enabled || document.hidden) return;
      if (monthIdx === lastStationChimeIdx) return;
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
        for (let i = 0; i < len; i++) {
          data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.24));
        }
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

    // จังหวะรางวนต่อเนื่องพร้อม Fade In ~400ms (รองรับไฟล์เสียงจริงและ fallback สังเคราะห์)
    function startRailLoop() {
      if (!enabled) return;
      if (MEDIA_CFG.audio && MEDIA_CFG.audio.railLoop) {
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

    function startSynthRailLoop() {
      const c = ensureCtx();
      if (c && railMasterGain) {
        const now = c.currentTime;
        railMasterGain.gain.cancelScheduledValues(now);
        railMasterGain.gain.setValueAtTime(Math.max(0.0001, railMasterGain.gain.value), now);
        railMasterGain.gain.linearRampToValueAtTime(1.0, now + 0.4);
      }
      if (!clackTimer) {
        clackTimer = setInterval(playRailClack, 1080);
      }
    }

    // หยุดเสียงรางด้วย Fade Out ~400ms
    function stopRailLoop() {
      if (railFileAudio && !railFileAudio.paused) {
        fadeHtmlAudio(railFileAudio, 0, 400, true);
      }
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
      if (!enabled) return;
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

    // เสียงคลิกแผ่นพลิก Split-Flap (จำกัดความถี่ไม่ให้ซ้อนกันถี่เกินไป)
    let lastFlapTickAt = 0;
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

    // เสียงปั๊มตั๋ว / ประทับตราเบาๆ
    function playPunchStamp() {
      if (!enabled || document.hidden) return;
      if (MEDIA_CFG.audio && MEDIA_CFG.audio.stamp && playOptionalFile(MEDIA_CFG.audio.stamp, 0.35)) {
        return;
      }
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

    return { setEnabled, isEnabled, playChime, playStationChime, startRailLoop, stopRailLoop, playWhistle, playFlapTick, playPunchStamp };
  })();

  // แรงสั่นเบาๆ เฉพาะตอนปั๊มตั๋ว/ประทับตรา (ตรวจก่อนใช้เสมอ เพราะ iOS Safari ไม่รองรับ)
  function vibrateSoft(ms = 14) {
    try {
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function" && !prefersReducedMotion()) {
        navigator.vibrate(ms);
      }
    } catch (_) {}
  }

  // สร้างตราประทับ SVG ประจำสถานี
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

  // สร้างแผ่นพลิก Split-Flap 3D 1 หลัก (ใช้เฉพาะตัวเลข/ละติน/สัญลักษณ์ ห้ามแยกอักษรไทย)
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

  /* ==========================================================================
     2) คำนวณสถิติอัตโนมัติ & รวบรวมสื่อต่อสถานี
     ========================================================================== */
  function computeStats(data) {
    const events = data.events || [];
    const byMonth = MONTH_META.map(meta => ({
      month: meta.num,
      meta,
      items: []
    }));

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
    byMonth.forEach(m => {
      if (m.items.length > busiestMonth.items.length) busiestMonth = m;
    });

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

  // รวมรายการรูปภาพ/วิดีโอทั้งหมดของสถานีหนึ่งๆ (รองรับทั้ง photos[], image เดิม และ video{})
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

    return { featured, photos, video };
  }

  function buildAutoSummary(stats, data) {
    const topCat = stats.topCategoryName;
    const total = stats.totalEvents;
    const busy = stats.busiestMonth;
    const top1 = data.topWorks && data.topWorks[0] ? data.topWorks[0].title : "ช่วงเวลาแห่งความทรงจำ";
    if (total === 0) {
      return `ปี ${data.profile.year} คือขบวนรถไฟแห่งการพักผ่อนและเก็บแรงบันดาลใจ เพื่อเตรียมพร้อมออกเดินทางครั้งใหม่ไปด้วยกัน`;
    }
    if (topCat === "เพลง/MV") {
      return `ปี ${data.profile.year} ของ${data.profile.name} คือการเดินทางที่อบอวลด้วยเสียงเพลงกว่า ${total} หมุดหมาย พีกที่สุดในเดือน${busy.meta.name} และตราตรึงใจที่สุดกับ ${top1}`;
    }
    if (topCat === "คอนเสิร์ต/อีเวนต์/แฟนมีต") {
      return `ปี ${data.profile.year} ของ${data.profile.name} คือปีแห่งเวทีและรอยยิ้มใกล้ชิดแฟนคลับตลอด ${total} เหตุการณ์ คึกคักที่สุดในเดือน${busy.meta.name} พร้อมจุดหมายสุดพิเศษอย่าง ${top1}`;
    }
    if (topCat === "ละคร/ซีรีส์/รายการ") {
      return `ปี ${data.profile.year} ของ${data.profile.name} คือปีแห่งการสวมบทบาทและเรื่องเล่าหน้าจอ ผ่าน ${total} สถานีความทรงจำที่มีเดือน${busy.meta.name}เป็นช่วงเวลาที่เปล่งประกายที่สุด`;
    }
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

  /* ==========================================================================
     3) ดึงสีเด่นจากรูปจริง (Canvas 16×16) พร้อม Fallback เมื่อข้ามโดเมนหรือยังไม่มีรูป
     ========================================================================== */
  function extractDominantColor(imgEl, fallbackHex) {
    try {
      const c = document.createElement("canvas");
      c.width = 16;
      c.height = 16;
      const ctx = c.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(imgEl, 0, 0, 16, 16);
      const data = ctx.getImageData(0, 0, 16, 16).data;

      let bestScore = -1;
      let bestRgb = null;
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
        if (a < 128) continue;
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        const lum = (max + min) / 510;
        if (lum < 0.2 || lum > 0.85) continue; // ตัดสีมืดจัดหรือขาวจัดเพื่อให้แสงสีสดอ่านง่าย
        const sat = max === 0 ? 0 : (max - min) / max;
        const score = sat * 1.4 + (1 - Math.abs(lum - 0.56));
        if (score > bestScore) {
          bestScore = score;
          bestRgb = [r, g, b];
        }
      }
      if (!bestRgb) return fallbackHex;
      const toHex = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
      return `#${toHex(bestRgb[0])}${toHex(bestRgb[1])}${toHex(bestRgb[2])}`;
    } catch (_) {
      return fallbackHex;
    }
  }

  /* ==========================================================================
     4) สร้าง DOM ของทุก Section + 12 สถานี + แกลเลอรี Masonry
     ========================================================================== */
  const STATS = computeStats(DATA);
  const LIGHTBOX_ITEMS = []; // รายการสื่อทั้งหมดสำหรับ Lightbox
  const STATION_MEDIA_CACHE = []; // เก็บสื่อแต่ละสถานีเพื่อ preload และใช้ในการ์ดสรุป
  let selectedCardMonth = 10; // ค่าเริ่มต้น: ตุลาคม (เพลงอยากจะไปกับเธอ) หรือตามงานแห่งปี #1

  function renderAllSections() {
    const main = document.getElementById("journeyMain");
    LIGHTBOX_ITEMS.length = 0;
    STATION_MEDIA_CACHE.length = 0;

    // เตรียมสื่อของทั้ง 12 สถานีก่อน
    STATS.byMonth.forEach((mObj, idx) => {
      const media = getStationMedia(mObj);
      STATION_MEDIA_CACHE.push({ monthIndex: idx, mObj, media, accent: mObj.meta.accent });

      if (media.photos.length > 0) {
        media.photos.forEach(p => {
          LIGHTBOX_ITEMS.push({
            kind: "photo",
            src: p.src,
            webp: p.webp,
            alt: p.alt,
            title: p.eventTitle,
            sub: `สถานี${mObj.meta.name} · ${p.date}`,
            monthIndex: idx,
            meta: mObj.meta
          });
        });
      } else if (media.video) {
        LIGHTBOX_ITEMS.push({
          kind: "video",
          src: media.video.src,
          webm: media.video.webm,
          poster: media.video.poster,
          alt: media.video.alt,
          title: media.video.eventTitle,
          sub: `สถานี${mObj.meta.name} · ${media.video.date}`,
          monthIndex: idx,
          meta: mObj.meta
        });
      } else {
        LIGHTBOX_ITEMS.push({
          kind: "placeholder",
          title: media.featured ? media.featured.title : `สถานีพักผ่อน (${mObj.meta.name})`,
          sub: `สถานี${mObj.meta.name} · วางไฟล์รูปที่ assets/photos/${mObj.meta.code}-01.jpg`,
          monthIndex: idx,
          meta: mObj.meta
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

    main.innerHTML = `
      <!-- ===================== S0: HERO ชานชาลาต้นทาง ===================== -->
      <section class="story-section hero-section is-visible" id="hero" data-stop-key="hero" data-label="ชานชาลาต้นทาง" data-accent="#f59e56">
        ${buildHeroBackgroundHtml()}
        <div class="hero-scrim" aria-hidden="true"></div>

        <div class="section-container hero-grid">
          <div class="hero-copy">
            <span class="eyebrow-mono reveal-up">PLATFORM 2026 · YEAR IN REVIEW</span>
            <h1 class="hero-super-title">
              <span class="mask-line"><span class="mask-line-inner">แพรว 2026</span></span>
            </h1>
            <p class="editorial-lead reveal-up reveal-d1">
              การเดินทางหนึ่งปีบนรถไฟ <strong>“${escapeHtml(DATA.profile.songTheme)}”</strong> —
              ร่วมออกเดินทางย้อนรอย ${STATS.totalEvents} หมุดหมายแห่งความทรงจำของ ${escapeHtml(DATA.profile.name)} ตลอด 12 สถานีของปี ${DATA.profile.year}
            </p>
            <div class="hero-cta-row reveal-up reveal-d2">
              <button type="button" class="btn-primary" id="heroStartBtn">
                <span>ขึ้นรถไฟออกเดินทาง</span>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M12 5l7 7-7 7"/></svg>
              </button>
              <button type="button" class="btn-ghost" id="heroCruiseBtn">
                <span>เปิดโหมดอ่านต่อเนื่อง</span>
              </button>
              ${MEDIA_CFG.hero.videoSrc ? `
                <button type="button" class="btn-ghost" id="heroVideoSoundBtn" aria-pressed="false" aria-label="เปิดหรือปิดเสียงวิดีโอหน้าแรก">
                  <span>เปิดเสียงวิดีโอ</span>
                </button>
              ` : ""}
            </div>
          </div>

          <aside class="ticket-card reveal-up reveal-d2" aria-label="ตั๋วขึ้นรถไฟขบวนพิเศษ">
            <div class="ticket-top-meta">
              <span>SPECIAL EXPRESS PASS</span>
              <span>${escapeHtml(DATA.profile.trainCode)}</span>
            </div>
            <div style="text-align:center;padding:10px 0;border-top:1px solid var(--ticket-border);border-bottom:1px solid var(--ticket-border);">
              <h2 style="font-family:var(--font-head);font-size:clamp(22px,3vw,30px);font-weight:800;margin:0;line-height:1.3;color:var(--ticket-ink);">
                ${escapeHtml(DATA.profile.name)} · ${DATA.profile.year}<br/>ขบวนพิเศษ
              </h2>
              <p style="font-family:var(--font-head);font-size:14px;font-weight:600;color:#a9442a;margin:6px 0 0;">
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
      </section>

      <!-- ===================== S1: ออกเดินทาง ===================== -->
      <section class="story-section departure-section" id="departure" data-stop-key="departure" data-label="ออกเดินทาง" data-accent="#e36d8b">
        <div class="section-container departure-lines">
          <div class="chime-pill reveal-up">♪ ติ๊ง-ต่อง · ขบวนพิเศษกำลังออกจากชานชาลา</div>
          <p class="departure-line"><span class="mask-line"><span class="mask-line-inner">ปี ${DATA.profile.year} นี้...</span></span></p>
          <p class="departure-line"><span class="mask-line mask-delay-1"><span class="mask-line-inner">มีเรื่องราวมากมายเกิดขึ้นตลอดสองข้างทาง...</span></span></p>
          <p class="departure-line highlight"><span class="mask-line mask-delay-2"><span class="mask-line-inner">ขึ้นรถไฟไปด้วยกันนะ</span></span></p>
        </div>
      </section>

      <!-- ===================== S2: ป้ายบอกเที่ยวรถ Split-Flap ===================== -->
      <section class="story-section" id="board" data-stop-key="board" data-label="ป้ายบอกเที่ยวรถ" data-accent="#f8cf86">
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
      <section class="story-section" id="route" data-stop-key="route" data-label="แผนที่ 12 สถานี" data-accent="#f09c56">
        <div class="section-container">
          <div class="eyebrow-mono reveal-up">2026 RAILWAY ROUTE MAP</div>
          <h2 class="display-heading"><span class="mask-line"><span class="mask-line-inner">แผนที่เส้นทาง 12 สถานี</span></span></h2>
          ${buildRouteMapContentHtml()}
        </div>
      </section>

      <!-- ===================== S4-S15: 12 สถานีรายเดือน (ตู้รถไฟแนวนอนบนคอม / แนวตั้งเต็มจอบนมือถือ) ===================== -->
      <section class="stations-horizontal-track" id="stations-track" aria-label="12 สถานีรายเดือนของปี 2026">
        <div class="stations-sticky-viewport" id="stationsStickyViewport">
          <div class="stations-rail-strip" id="stationsRailStrip">
            ${STATION_MEDIA_CACHE.map(entry => buildStationSlideHtml(entry)).join("")}
          </div>
        </div>
      </section>

      <!-- ===================== แกลเลอรีแห่งปี (Masonry Grid + Lightbox) ===================== -->
      <section class="story-section gallery-section" id="gallery" data-stop-key="gallery" data-label="แกลเลอรีแห่งปี" data-accent="#e8bd74">
        <div class="section-container">
          <div class="eyebrow-mono reveal-up">YEAR IN PHOTOS · MASONRY GALLERY</div>
          <h2 class="display-heading"><span class="mask-line"><span class="mask-line-inner">แกลเลอรีความทรงจำทั้ง 12 เดือน</span></span></h2>
          <p class="editorial-lead reveal-up reveal-d1" style="margin-top:8px;">
            แตะที่ภาพเพื่อขยายดูเต็มจอใน Lightbox ซูมหรือปัดเลื่อนชมได้ และกดข้ามไปยังสถานีของเดือนนั้นได้ทันที
          </p>
          <div class="masonry-grid reveal-up reveal-d2">
            ${buildMasonryGalleryHtml()}
          </div>
        </div>
      </section>

      <!-- ===================== เฟส D: ไฮไลต์รีล (Highlight Reel ตัดต่อสลับอัตโนมัติ 2.5 วิต่อคลิป) ===================== -->
      <section class="story-section reel-section" id="highlight-reel" data-stop-key="highlight-reel" data-label="ไฮไลต์รีล 2026" data-accent="#f47948">
        <div class="section-container">
          <div class="eyebrow-mono reveal-up">2026 HIGHLIGHT REEL · AUTO CUT</div>
          <h2 class="display-heading"><span class="mask-line"><span class="mask-line-inner">ไฮไลต์รีลก่อนถึงปลายทาง</span></span></h2>
          <p class="editorial-lead reveal-up reveal-d1" style="margin-top:8px;">
            รวบรวมช่วงเวลาเด่นของทั้งปีตัดต่อสลับอัตโนมัติทีละ 2.5 วินาที (รองรับทั้งวิดีโอและภาพนิ่งจากแต่ละสถานี)
          </p>
          ${buildHighlightReelHtml()}
        </div>
      </section>

      <!-- ===================== S16: ก่อนถึงปลายทาง ===================== -->
      <section class="story-section preclimax-section" id="preclimax" data-stop-key="preclimax" data-label="ใกล้ถึงปลายทาง" data-accent="#f8cf86">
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
      <section class="story-section top-works-section" id="top-works" data-stop-key="top-works" data-label="ปลายทาง · งานแห่งปี" data-accent="#f47948">
        <canvas class="confetti-canvas" id="s17Confetti" aria-hidden="true"></canvas>
        <div class="section-container">
          <div class="eyebrow-mono reveal-up">FINAL DESTINATION · TOP 3 OF 2026</div>
          <h2 class="display-heading"><span class="mask-line"><span class="mask-line-inner">ปลายทาง “งานแห่งปี”</span></span></h2>
          <div class="top-works-grid">
            ${worksOrder.map((w, idx) => `
              <article class="work-ticket rank-${w.rank} reveal-up reveal-d${idx + 1}">
                <div class="work-rank-row">
                  <span class="rank-chip">${w.rank === 1 ? "★ อันดับ #1 แห่งปี" : `อันดับ #${w.rank}`}</span>
                  <span class="type-pill" data-cat="${escapeHtml(w.type)}">${getCategoryIconSvg(w.type)}<span>${escapeHtml(CATEGORY_META[w.type]?.short || w.type)}</span></span>
                </div>
                <h3 class="work-title">${escapeHtml(w.title)}</h3>
                <p class="work-reason">${escapeHtml(w.reason)}</p>
              </article>
            `).join("")}
          </div>
        </div>
      </section>

      <!-- ===================== S18: สัดส่วนประเภทงาน (โดนัทล้อรถไฟ) ===================== -->
      <section class="story-section" id="breakdown" data-stop-key="breakdown" data-label="สัดส่วนประเภทงาน" data-accent="#b67dd1">
        <div class="section-container">
          <div class="eyebrow-mono reveal-up">TRAIN WHEEL BREAKDOWN</div>
          <h2 class="display-heading"><span class="mask-line"><span class="mask-line-inner">สัดส่วนประเภทงานตลอดปี</span></span></h2>
          ${buildWheelChartHtml()}
        </div>
      </section>

      <!-- ===================== S19: สรุปหนึ่งประโยคอัตโนมัติ ===================== -->
      <section class="story-section" id="summary" data-stop-key="summary" data-label="บทสรุปหนึ่งประโยค" data-accent="#f59e56">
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
      <section class="story-section" id="fan-message" data-stop-key="fan-message" data-label="ข้อความถึงแพรว" data-accent="#e36d8b">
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

      <!-- ===================== เฟส D: ฉากจบโมเสก (24 ช่อง ≤ 48 ไหลเข้าจากขอบประกอบเป็นภาพเดียว) ===================== -->
      <section class="story-section mosaic-section" id="final-mosaic" data-stop-key="final-mosaic" data-label="โมเสกทั้งปี 2026" data-accent="#f8cf86">
        <div class="section-container">
          <div class="eyebrow-mono reveal-up" style="text-align:center;">FINAL STATION MOSAIC · 2026</div>
          <h2 class="display-heading" style="text-align:center;"><span class="mask-line"><span class="mask-line-inner">ทุกความทรงจำรวมกันเป็นปีนี้</span></span></h2>
          ${buildFinalMosaicHtml()}
        </div>
      </section>

      <!-- ===================== S21: ตั๋วเที่ยวกลับ 2027 + การ์ดสรุป + ตั๋วลับ ===================== -->
      <section class="story-section closing-section" id="closing" data-stop-key="closing" data-label="แล้วเจอกันปี 2027" data-accent="#f8cf86">
        <div class="section-container closing-grid">
          <article class="ticket-card reveal-up">
            <div class="ticket-top-meta">
              <span>RETURN EXPRESS PASS</span>
              <span>NEXT · 2027</span>
            </div>
            <h2 style="font-family:var(--font-head);font-size:clamp(24px,4vw,34px);font-weight:800;text-align:center;margin:8px 0 4px;line-height:1.3;">
              แล้วเจอกันปี 2027
            </h2>
            <p style="text-align:center;font-size:13.5px;color:var(--ticket-muted);margin:0;">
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
            <!-- พื้นที่การ์ดโฮโลแกรม (เฟส C — ปลดล็อกเมื่อสะสมครบ 12/12 สถานี) -->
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

  function buildHeroBackgroundHtml() {
    const hero = MEDIA_CFG.hero;
    const fp = hero.focalPoint || { x: 50, y: 35 };
    if (hero.videoSrc && !isSaveDataEnabled() && !prefersReducedMotion()) {
      return `
        <div class="hero-bg-layer">
          <video
            class="hero-bg-video managed-video"
            id="heroVideo"
            autoplay muted loop playsinline
            preload="metadata"
            ${hero.poster ? `poster="${escapeHtml(hero.poster)}"` : ""}
            aria-label="${escapeHtml(hero.alt)}"
            style="object-position:${fp.x}% ${fp.y}%;"
          >
            ${hero.videoWebm ? `<source src="${escapeHtml(hero.videoWebm)}" type="video/webm" />` : ""}
            <source src="${escapeHtml(hero.videoSrc)}" type="video/mp4" />
          </video>
        </div>
      `;
    }
    if (hero.poster) {
      return `
        <div class="hero-bg-layer">
          <img class="hero-bg-img" src="${escapeHtml(hero.poster)}" alt="${escapeHtml(hero.alt)}" fetchpriority="high" style="object-position:${fp.x}% ${fp.y}%;" />
        </div>
      `;
    }
    // ฉากชานชาลายามเย็นเวกเตอร์เต็มจอกว้าง (Fallback สวยๆ ก่อนใส่ไฟล์วิดีโอจริง)
    return `
      <div class="hero-bg-layer">
        <svg class="hero-svg-fallback" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <radialGradient id="heroSun" cx="68%" cy="42%" r="36%">
              <stop offset="0%" stop-color="#ffe6a6" stop-opacity="0.72"/>
              <stop offset="50%" stop-color="#f28349" stop-opacity="0.22"/>
              <stop offset="100%" stop-color="#f28349" stop-opacity="0"/>
            </radialGradient>
          </defs>
          <rect width="1440" height="900" fill="url(#heroSun)"/>
          <g fill="#fff5df" opacity="0.6">
            <circle cx="160" cy="120" r="2"/><circle cx="380" cy="84" r="1.6"/>
            <circle cx="880" cy="95" r="2.2"/><circle cx="1180" cy="145" r="1.8"/>
            <circle cx="620" cy="150" r="1.4"/><circle cx="1320" cy="90" r="2"/>
          </g>
          <path d="M0 570 Q280 450 560 535 T1120 510 T1440 530 L1440 900 L0 900 Z" fill="#231838" opacity="0.72"/>
          <path d="M0 640 L1440 600 L1440 900 L0 900 Z" fill="#131226" opacity="0.88"/>
          <line x1="0" y1="680" x2="1440" y2="635" stroke="#f8cf86" stroke-width="4" stroke-dasharray="18 12" opacity="0.5"/>
          <rect x="860" y="510" width="600" height="118" rx="18" fill="#171932" stroke="#f8cf86" stroke-opacity="0.32" stroke-width="2"/>
          <g fill="#ffe2a8" opacity="0.85">
            <rect x="895" y="534" width="62" height="40" rx="7"/>
            <rect x="975" y="534" width="62" height="40" rx="7"/>
            <rect x="1055" y="534" width="62" height="40" rx="7"/>
            <rect x="1135" y="534" width="62" height="40" rx="7"/>
            <rect x="1215" y="534" width="62" height="40" rx="7"/>
            <rect x="1295" y="534" width="62" height="40" rx="7"/>
          </g>
          <rect x="860" y="590" width="600" height="8" fill="#f59e56" opacity="0.82"/>
        </svg>
      </div>
    `;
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
            กดที่จุดสถานีบนแผนที่หรือเลือกเดือนด้านล่างเพื่อกระโดดขึ้นตู้รถไฟของเดือนนั้นทันที —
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

  function buildStationSlideHtml(entry) {
    const { monthIndex, mObj, media } = entry;
    const meta = mObj.meta;
    const numPadded = String(meta.num).padStart(2, "0");
    const items = mObj.items;
    const featured = media.featured;
    const subItems = featured ? items.filter(i => i !== featured) : [];
    const altLayout = monthIndex % 2 === 1 ? "layout-alt" : "";
    const lightboxIndex = LIGHTBOX_ITEMS.findIndex(item => item.monthIndex === monthIndex);

    const mediaStageHtml = buildStationMediaStageHtml(meta, media, monthIndex, lightboxIndex);

    let infoBodyHtml = "";
    if (!featured) {
      infoBodyHtml = `
        <div class="rest-station-box reveal-up reveal-d2" data-stamp-card="${monthIndex}" style="position:relative;">
          <div class="station-stamp-seal" data-station-stamp="${monthIndex}" style="color:var(--warm-gold);">${getStationStampSvg(meta)}</div>
          <h3 class="rest-title">สถานีพักผ่อน</h3>
          <p class="editorial-lead">
            รถไฟจอดนิ่งๆ ใต้แสงดาวในเดือน${escapeHtml(meta.name)}<br/>
            พักหายใจ มองท้องฟ้า และเติมพลังใจไว้สำหรับสถานีถัดไป
          </p>
        </div>
      `;
    } else {
      infoBodyHtml = `
        <article class="ticket-card reveal-up reveal-d2" data-stamp-card="${monthIndex}">
          <div class="station-stamp-seal" data-station-stamp="${monthIndex}">${getStationStampSvg(meta)}</div>
          <div class="ticket-top-meta">
            <span class="type-pill" data-cat="${escapeHtml(featured.type)}">${getCategoryIconSvg(featured.type)}<span>${escapeHtml(featured.type)}</span></span>
            <span>${escapeHtml(featured.date)}</span>
          </div>
          <h3 class="featured-title">${escapeHtml(featured.title)}</h3>
          <p class="featured-desc">${escapeHtml(featured.desc)}</p>
          <div class="ticket-stub">
            <span class="ticket-code">${escapeHtml(meta.coach)} · M${numPadded}</span>
            ${getBarcodeSvg()}
          </div>
        </article>
        ${subItems.length > 0 ? `
          <div class="sub-events-list reveal-up reveal-d3" aria-label="งานรองในเดือน${escapeHtml(meta.name)}">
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
      `;
    }

    return `
      <article
        class="station-slide ${altLayout}"
        id="station-${numPadded}"
        data-month-index="${monthIndex}"
        data-accent="${meta.accent}"
        style="--s-top:${meta.top};--s-mid:${meta.mid};--s-bot:${meta.bot};--s-sky1:${meta.sky1};--s-sky2:${meta.sky2};--s-accent:${meta.accent};"
      >
        <div class="carriage-pillar left" aria-hidden="true"></div>
        <div class="carriage-pillar right" aria-hidden="true"></div>
        <div class="station-ambient-glow" data-station-glow="${monthIndex}" aria-hidden="true"></div>
        <div class="giant-station-num" data-parallax-num="${monthIndex}" aria-hidden="true">${numPadded}</div>

        <div class="station-inner">
          <div class="station-media-col">
            ${mediaStageHtml}
          </div>

          <div class="station-info-col">
            <div class="station-header-bar reveal-up">
              <span class="station-sign-pill">
                <span class="station-sign-code">ST.${numPadded}</span>
                <span>${escapeHtml(meta.coach)}</span>
              </span>
              <span class="station-count-badge">
                <span class="station-count-num" data-count-target="${items.length}">${items.length}</span>
                <span>${items.length === 0 ? "พักผ่อน" : "งานที่สถานีนี้"}</span>
              </span>
            </div>

            <h2 class="station-hero-title">
              <span class="mask-line"><span class="mask-line-inner">สถานี${escapeHtml(meta.name)}</span></span>
            </h2>

            ${infoBodyHtml}
          </div>
        </div>
      </article>
    `;
  }

  function buildStationMediaStageHtml(meta, media, monthIndex, lightboxIndex) {
    // ชั้นเอฟเฟกต์กระจกหน้าต่างรถไฟ (ฝุ่นแสง + เงาสะท้อน screen 3-8% + เงาเสาไฟผ่านนานๆ ครั้ง)
    const windowLayersHtml = `
      <div class="window-dust-layer" data-parallax-dust="${monthIndex}" aria-hidden="true"></div>
      <div class="window-glass-reflection" aria-hidden="true"></div>
      <div class="window-pole-shadow" data-pole-shadow="${monthIndex}" aria-hidden="true"></div>
    `;

    // กรณีมีวิดีโอของสถานี
    if (media.video && media.video.src) {
      const fp = media.video.focalPoint || { x: 50, y: 28 };
      const skipAuto = isSaveDataEnabled() || prefersReducedMotion();
      return `
        <div class="train-window-bezel" data-parallax-media="${monthIndex}">
          <div class="media-stage" data-open-lightbox="${lightboxIndex}" role="button" tabindex="0" aria-label="ขยายดูสื่อของสถานี${escapeHtml(meta.name)}">
            <video
              class="station-video managed-video"
              muted loop playsinline
              preload="metadata"
              ${skipAuto ? 'data-no-autoplay="true"' : ""}
              ${media.video.poster ? `poster="${escapeHtml(media.video.poster)}"` : ""}
              aria-label="${escapeHtml(media.video.alt)}"
              style="object-position:${fp.x}% ${fp.y}%;"
            >
              ${media.video.webm ? `<source src="${escapeHtml(media.video.webm)}" type="video/webm" />` : ""}
              <source src="${escapeHtml(media.video.src)}" type="video/mp4" />
            </video>
            ${windowLayersHtml}
            <button type="button" class="video-play-fallback ${skipAuto ? "visible" : ""}" data-video-play-btn aria-label="เล่นวิดีโอ">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><polygon points="7 4 20 12 7 20 7 4"/></svg>
            </button>
            <div class="media-scrim"></div>
            <div class="media-overlay-bar">
              <span class="media-caption-chip">VIDEO · ${escapeHtml(meta.name)}</span>
              <div class="media-btn-group">
                <button type="button" class="media-ctrl-btn" data-video-mute-btn aria-pressed="false" aria-label="เปิดหรือปิดเสียงวิดีโอ">เสียง</button>
                <button type="button" class="media-ctrl-btn" data-open-lightbox="${lightboxIndex}" aria-label="ดูเต็มจอ">เต็มจอ</button>
              </div>
            </div>
          </div>
          <div class="train-window-sill" aria-hidden="true"></div>
        </div>
      `;
    }

    // กรณีมีรูปถ่ายจริง (1 รูป หรือหลายรูปพร้อมแถบ Polaroid Collage)
    if (media.photos.length > 0) {
      const heroPhoto = media.photos[0];
      const fp = heroPhoto.focalPoint || { x: 50, y: 28 };
      const collageHtml = media.photos.length > 1 ? `
        <div class="polaroid-strip" aria-label="ภาพถ่ายเพิ่มเติมของเดือน${escapeHtml(meta.name)}">
          ${media.photos.map((p, pIdx) => {
            const tilt = ((pIdx % 2 === 0 ? -1 : 1) * (1.8 + (pIdx % 3) * 0.9)).toFixed(1);
            const lbIdx = LIGHTBOX_ITEMS.findIndex(item => item.src === p.src);
            return `
              <button type="button" class="polaroid-card" style="--tilt:${tilt}deg;" data-open-lightbox="${lbIdx >= 0 ? lbIdx : lightboxIndex}" aria-label="ดูภาพ ${escapeHtml(p.alt)}">
                <img src="${escapeHtml(p.src)}" alt="${escapeHtml(p.alt)}" loading="lazy" style="object-position:${p.focalPoint.x}% ${p.focalPoint.y}%;" />
              </button>
            `;
          }).join("")}
        </div>
      ` : "";

      return `
        <div class="train-window-bezel" data-parallax-media="${monthIndex}">
          <div class="media-stage" data-media-stage="${monthIndex}" data-open-lightbox="${lightboxIndex}" role="button" tabindex="0" aria-label="ขยายดูภาพ ${escapeHtml(heroPhoto.alt)}">
            <img class="portrait-backdrop" src="${escapeHtml(heroPhoto.src)}" alt="" aria-hidden="true" loading="lazy" />
            <picture class="hero-photo-picture">
              ${heroPhoto.avif ? `<source srcset="${escapeHtml(heroPhoto.avif)}" type="image/avif" />` : ""}
              ${heroPhoto.webp ? `<source srcset="${escapeHtml(heroPhoto.webp)}" type="image/webp" />` : ""}
              <img
                class="hero-photo-img"
                src="${escapeHtml(heroPhoto.src)}"
                ${heroPhoto.srcset ? `srcset="${escapeHtml(heroPhoto.srcset)}" sizes="(max-width: 1023px) 92vw, 56vw"` : ""}
                alt="${escapeHtml(heroPhoto.alt)}"
                loading="${monthIndex === 0 ? "eager" : "lazy"}"
                data-extract-month="${monthIndex}"
                style="object-position:${fp.x}% ${fp.y}%;"
              />
            </picture>
            ${windowLayersHtml}
            <div class="media-scrim"></div>
            <div class="media-overlay-bar">
              <span class="media-caption-chip">${escapeHtml(heroPhoto.eventTitle)}</span>
              <div class="media-btn-group">
                <button type="button" class="media-ctrl-btn" data-open-lightbox="${lightboxIndex}" aria-label="ขยายดูภาพเต็มจอ">ขยายภาพ</button>
              </div>
            </div>
          </div>
          <div class="train-window-sill" aria-hidden="true"></div>
        </div>
        ${collageHtml}
      `;
    }

    // โหมด Placeholder สวยๆ ในกรอบหน้าต่างรถไฟ
    const hintText = CONFIG.showPlaceholderHints
      ? `โหมดตัวอย่าง · วางรูปที่ assets/photos/${meta.code}-01.jpg`
      : `สถานี${meta.name} · ${DATA.profile.year}`;

    return `
      <div class="train-window-bezel" data-parallax-media="${monthIndex}">
        <div class="media-stage" data-open-lightbox="${lightboxIndex}" role="button" tabindex="0" aria-label="เปิดดูรายละเอียดสื่อสถานี${escapeHtml(meta.name)}">
          <canvas class="media-placeholder-canvas" data-month-canvas="${monthIndex}" width="720" height="450" aria-hidden="true"></canvas>
          ${windowLayersHtml}
          <div class="media-scrim"></div>
          <div class="media-overlay-bar">
            <span class="media-caption-chip">${escapeHtml(hintText)}</span>
            <div class="media-btn-group">
              <button type="button" class="media-ctrl-btn" data-open-lightbox="${lightboxIndex}" aria-label="เปิด Lightbox สถานี${escapeHtml(meta.name)}">ดูมุมกว้าง</button>
            </div>
          </div>
        </div>
        <div class="train-window-sill" aria-hidden="true"></div>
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
            if (video && video.src && !isSaveDataEnabled() && !prefersReducedMotion()) {
              visual = `<video class="reel-slide-bg reel-video" muted loop playsinline preload="metadata" ${video.poster ? `poster="${escapeHtml(video.poster)}"` : ""} style="object-position:${fp.x}% ${fp.y}%;"><source src="${escapeHtml(video.src)}" type="video/mp4" /></video>`;
            } else if (photo && photo.src) {
              visual = `<img class="reel-slide-bg" src="${escapeHtml(photo.src)}" alt="${escapeHtml(photo.alt)}" loading="lazy" style="object-position:${fp.x}% ${fp.y}%;" />`;
            } else {
              visual = `
                <div class="reel-slide-art" style="background:linear-gradient(145deg, ${meta.sky1} 0%, ${meta.mid} 55%, ${meta.sky2} 100%);">
                  <span style="font-family:var(--font-mono);font-size:clamp(42px,10vw,92px);font-weight:700;color:rgba(255,248,236,0.16);line-height:1;">ST.${String(meta.num).padStart(2, "0")}</span>
                  <span style="font-size:12px;color:rgba(255,245,230,0.75);font-family:var(--font-mono);margin-top:8px;">${escapeHtml(meta.name)} · ${escapeHtml(feat.date)}</span>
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
    // 24 ช่อง (≤ 48 ตามงบประสิทธิภาพ: 4×6 บนมือถือ, 6×4 แท็บเล็ต, 8×3 บนคอม)
    const allPhotos = LIGHTBOX_ITEMS.filter(it => it.kind === "photo");
    const tiles = Array.from({ length: 24 }, (_, idx) => {
      const mIdx = idx % 12;
      const meta = MONTH_META[mIdx];
      const photo = allPhotos.length > 0 ? allPhotos[idx % allPhotos.length] : null;
      const colNorm = ((idx % 8) - 3.5) / 3.5;
      const rowNorm = (Math.floor(idx / 8) - 1);
      const ox = `${Math.round(colNorm * 160)}px`;
      const oy = `${Math.round((rowNorm === 0 ? (idx % 2 === 0 ? -1 : 1) : rowNorm) * 110)}px`;
      const rot = `${Math.round(colNorm * 14)}deg`;
      const delay = `${idx * 26}ms`;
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
        <div class="mosaic-grid-frame">
          ${tiles}
        </div>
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

  function buildMasonryGalleryHtml() {
    const ratios = ["4 / 5", "4 / 3", "1 / 1", "16 / 10", "3 / 4", "4 / 3"];
    return STATION_MEDIA_CACHE.map((entry, idx) => {
      const { mObj, media } = entry;
      const meta = mObj.meta;
      const photo = media.photos[0];
      const title = media.featured ? media.featured.title : `สถานีพักผ่อน (${meta.name})`;
      const lbIdx = LIGHTBOX_ITEMS.findIndex(item => item.monthIndex === idx);
      const ar = ratios[idx % ratios.length];
      return `
        <button type="button" class="masonry-item" data-open-lightbox="${lbIdx}" style="--card-ar:${ar};--g-c1:${meta.sky1};--g-c2:${meta.sky2};">
          <div class="masonry-media">
            ${photo ? `
              <img src="${escapeHtml(photo.src)}" alt="${escapeHtml(photo.alt)}" loading="lazy" style="object-position:${photo.focalPoint.x}% ${photo.focalPoint.y}%;" />
            ` : `
              <div class="masonry-placeholder-art">
                <span class="masonry-month-num">${String(meta.num).padStart(2, "0")}</span>
                <span style="font-size:11px;color:rgba(255,248,236,0.75);font-family:var(--font-mono);">${meta.code}-01.jpg</span>
              </div>
            `}
          </div>
          <div class="masonry-caption">
            <div class="masonry-month">ST.${String(meta.num).padStart(2, "0")} · ${escapeHtml(meta.name)}</div>
            <p class="masonry-title">${escapeHtml(title)}</p>
          </div>
        </button>
      `;
    }).join("");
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
      return `
        <circle
          class="wheel-arc"
          cx="120" cy="120" r="${radius}"
          fill="none"
          stroke="${color}"
          stroke-width="24"
          stroke-dasharray="${segLen.toFixed(2)} ${circumference.toFixed(2)}"
          stroke-dashoffset="${startOffset.toFixed(2)}"
        />
      `;
    }).join("");

    const spokesHtml = Array.from({ length: 8 }, (_, i) => {
      const angle = (i * 45 * Math.PI) / 180;
      return `<line x1="120" y1="120" x2="${(120 + Math.cos(angle) * 68).toFixed(1)}" y2="${(120 + Math.sin(angle) * 68).toFixed(1)}" stroke="rgba(248,207,134,0.22)" stroke-width="2.5"/>`;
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
          ${activeCats.map(([cat, count]) => {
            const pct = Math.round((count / total) * 100);
            const color = CATEGORY_META[cat]?.color || "#f8cf86";
            return `
              <div class="legend-item">
                <div class="legend-left">
                  <span class="legend-swatch" style="background:${color};"></span>
                  <span>${escapeHtml(cat)}</span>
                </div>
                <div class="legend-right">${count} งาน (${pct}%)</div>
              </div>
            `;
          }).join("")}
        </div>
      </div>
    `;
  }

  /* ==========================================================================
     5) ทิวทัศน์ Canvas Placeholder ประจำเดือน (ทำงานเฉพาะสถานีที่อยู่ในจอ)
     ========================================================================== */
  const PlaceholderCanvasEngine = (() => {
    const states = new Map();

    function initAll() {
      document.querySelectorAll("[data-month-canvas]").forEach(canvas => {
        const idx = Number(canvas.dataset.monthCanvas);
        const meta = MONTH_META[idx];
        const w = 720, h = 450;
        const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        canvas.width = w * dpr;
        canvas.height = h * dpr;
        const ctx = canvas.getContext("2d");
        ctx.scale(dpr, dpr);

        const isRest = STATS.byMonth[idx].items.length === 0;
        const count = prefersReducedMotion() ? 0 : Math.min(CONFIG.maxParticles, 26);
        const particles = Array.from({ length: count }, () => ({
          x: Math.random() * w,
          y: Math.random() * h,
          vx: meta.particle === "rain" ? -1.8 : -0.7 - Math.random() * 0.7,
          vy: meta.particle === "rain" ? 5.2 + Math.random() * 2.2 : (meta.particle === "lantern" || meta.particle === "firefly" ? -0.45 : 0.45 + Math.random() * 0.65),
          size: meta.particle === "rain" ? 11 + Math.random() * 7 : 2.5 + Math.random() * 3.5,
          phase: Math.random() * Math.PI * 2,
          alpha: 0.45 + Math.random() * 0.5
        }));

        const st = { ctx, w, h, meta, isRest, particles, offFar: idx * 37, offMid: idx * 61, offNear: idx * 91 };
        states.set(idx, st);
        draw(st, 0);
      });
    }

    function stepVisible(activeMonthIdx, dtMs) {
      if (activeMonthIdx < 0 || activeMonthIdx > 11) return;
      const st = states.get(activeMonthIdx);
      if (st) draw(st, dtMs);
    }

    function draw(st, dtMs) {
      const { ctx, w, h, meta, isRest } = st;
      const dt = prefersReducedMotion() ? 0 : dtMs / 16.67;
      const spd = isRest ? 0 : 0.55;

      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, meta.sky1);
      sky.addColorStop(1, meta.sky2);
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      if (isRest || meta.scene === "winterNight" || meta.scene === "nightConcert") {
        ctx.fillStyle = "rgba(255, 240, 198, 0.92)";
        ctx.beginPath();
        ctx.arc(w * 0.78, h * 0.24, 28, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = meta.sky1;
        ctx.beginPath();
        ctx.arc(w * 0.78 + 10, h * 0.24 - 6, 24, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const sun = ctx.createRadialGradient(w * 0.72, h * 0.48, 12, w * 0.72, h * 0.48, 140);
        sun.addColorStop(0, "rgba(255, 238, 184, 0.88)");
        sun.addColorStop(0.5, "rgba(245, 158, 86, 0.28)");
        sun.addColorStop(1, "rgba(245, 158, 86, 0)");
        ctx.fillStyle = sun;
        ctx.fillRect(0, 0, w, h);
      }

      st.offFar = (st.offFar + spd * 0.4 * dt) % 280;
      st.offMid = (st.offMid + spd * 1.1 * dt) % 180;
      st.offNear = (st.offNear + spd * 2.8 * dt) % 240;

      // ภูเขาไกล
      ctx.fillStyle = "rgba(20, 17, 40, 0.48)";
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = -280; x <= w + 280; x += 140) {
        const px = x - st.offFar;
        ctx.lineTo(px, h * 0.68);
        ctx.quadraticCurveTo(px + 70, h * 0.48, px + 140, h * 0.68);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();

      // เมือง/ต้นไม้กลาง
      ctx.fillStyle = "rgba(15, 14, 34, 0.74)";
      const isCity = ["goldenCity", "nightConcert", "twilightBridge", "winterNight"].includes(meta.scene);
      for (let x = -180; x <= w + 180; x += 60) {
        const px = x - st.offMid;
        if (isCity) {
          const bh = 62 + Math.abs(Math.sin(x * 0.17)) * 78;
          ctx.fillRect(px, h - bh, 42, bh);
          ctx.fillStyle = "rgba(255, 224, 156, 0.55)";
          ctx.fillRect(px + 8, h - bh + 14, 7, 7);
          ctx.fillRect(px + 24, h - bh + 28, 7, 7);
          ctx.fillStyle = "rgba(15, 14, 34, 0.74)";
        } else {
          const r = 34 + Math.abs(Math.cos(x * 0.13)) * 22;
          ctx.beginPath();
          ctx.arc(px + 28, h - 42, r, Math.PI, 0);
          ctx.fill();
          ctx.fillRect(px, h - 42, 64, 48);
        }
      }

      // เสาไฟริมทางรถไฟ
      ctx.fillStyle = "rgba(12, 11, 24, 0.85)";
      for (let x = -240; x <= w + 240; x += 240) {
        const px = x - st.offNear;
        ctx.fillRect(px, 60, 7, h - 60);
        ctx.fillRect(px - 18, 80, 43, 5);
        ctx.fillStyle = "rgba(255, 222, 160, 0.78)";
        ctx.beginPath();
        ctx.arc(px + 3.5, 88, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(12, 11, 24, 0.85)";
      }

      // อนุภาคประจำเดือน
      st.particles.forEach(p => {
        p.phase += 0.04 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.x < -14) p.x = w + 12;
        if (p.y > h + 12) { p.y = -10; p.x = Math.random() * w; }
        if (p.y < -12) { p.y = h + 10; p.x = Math.random() * w; }
        const tw = 0.55 + 0.45 * Math.sin(p.phase);

        if (meta.particle === "rain") {
          ctx.strokeStyle = `rgba(218, 236, 255, ${p.alpha * 0.55})`;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - 3, p.y + p.size);
          ctx.stroke();
        } else {
          ctx.fillStyle = meta.particle === "petal" || meta.particle === "blossom"
            ? `rgba(255, 200, 214, ${p.alpha})`
            : `rgba(255, 238, 198, ${p.alpha * tw})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 0.78, 0, Math.PI * 2);
          ctx.fill();
        }
      });
    }

    return { initAll, stepVisible };
  })();

  /* ==========================================================================
     6) Scroll Choreography:
        - คอม (≥1024px & fine pointer): แปลงการเลื่อนแนวตั้งใน #stations-track เป็น translateX
        - มือถือ: แนวตั้งเต็มจอ + scroll-snap
        - Railway Progress Bar + ไอคอนรถไฟวิ่งตาม + Ambient Accent Switching
        - ปุ่ม "อ่านต่อเนื่อง" เลื่อนอัตโนมัติและหยุดเองเมื่อผู้ใช้เลื่อน
     ========================================================================== */
  const JourneyController = (() => {
    const NAV_STOPS = [
      { key: "hero", label: "ชานชาลาต้นทาง", short: "ต้นทาง" },
      { key: "board", label: "ป้ายบอกเที่ยวรถ", short: "ป้าย" },
      { key: "route", label: "แผนที่ 12 สถานี", short: "แผนที่" },
      ...MONTH_META.map((m, i) => ({ key: `station-${i}`, label: `สถานี ${String(m.num).padStart(2, "0")} / 12 · ${m.name}`, short: m.short, monthIndex: i })),
      { key: "gallery", label: "แกลเลอรีแห่งปี", short: "แกลเลอรี" },
      { key: "highlight-reel", label: "ไฮไลต์รีล 2026", short: "รีล" },
      { key: "top-works", label: "ปลายทาง · งานแห่งปี", short: "งานแห่งปี" },
      { key: "final-mosaic", label: "โมเสกทั้งปี 2026", short: "โมเสก" },
      { key: "closing", label: "แล้วเจอกันปี 2027", short: "2027" }
    ];

    let activeStopIdx = 0;
    let activeMonthIdx = -1;
    let currentAccent = "#f59e56";
    let autoCruising = false;
    let preloadedMonths = new Set();
    let lastRaf = performance.now();

    function buildRailStops() {
      const container = document.getElementById("railStops");
      container.innerHTML = NAV_STOPS.map((stop, idx) => `
        <button type="button" class="rail-stop-dot" data-rail-stop="${idx}" aria-label="ไปยัง ${escapeHtml(stop.label)}">
          <span class="dot-tip">${escapeHtml(stop.short)}</span>
        </button>
      `).join("");

      container.querySelectorAll("[data-rail-stop]").forEach(btn => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          stopAutoCruise();
          jumpToStop(Number(btn.dataset.railStop));
        });
      });

      // คลิกที่ไหนก็ได้บนรางเพื่อกระโดดไปตำแหน่งนั้น
      const trackWrap = document.getElementById("railTrackWrap");
      trackWrap.addEventListener("click", (e) => {
        if (e.target.closest(".rail-stop-dot")) return;
        stopAutoCruise();
        const rect = trackWrap.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        window.scrollTo({ top: ratio * maxScroll, behavior: prefersReducedMotion() ? "auto" : "smooth" });
      });
    }

    function getScrollYForMonth(monthIdx) {
      const track = document.getElementById("stations-track");
      if (!track) return 0;
      if (isDesktopHorizontal()) {
        const trackTop = track.getBoundingClientRect().top + window.scrollY;
        const maxTrackScroll = Math.max(1, track.offsetHeight - window.innerHeight);
        return trackTop + (monthIdx / 11) * maxTrackScroll;
      }
      const el = document.getElementById(`station-${String(monthIdx + 1).padStart(2, "0")}`);
      return el ? el.getBoundingClientRect().top + window.scrollY : 0;
    }

    function jumpToMonth(monthIdx, updateHash = true) {
      const clamped = Math.max(0, Math.min(11, monthIdx));
      const y = getScrollYForMonth(clamped);
      window.scrollTo({ top: y, behavior: prefersReducedMotion() ? "auto" : "smooth" });
      if (updateHash) {
        const hash = `#station-${String(clamped + 1).padStart(2, "0")}`;
        try { history.pushState(null, "", hash); } catch (_) {}
      }
    }

    function jumpToStop(stopIdx) {
      const clamped = Math.max(0, Math.min(NAV_STOPS.length - 1, stopIdx));
      const stop = NAV_STOPS[clamped];
      if (typeof stop.monthIndex === "number") {
        jumpToMonth(stop.monthIndex, true);
        return;
      }
      const el = document.getElementById(stop.key);
      if (el) {
        const y = el.getBoundingClientRect().top + window.scrollY;
        window.scrollTo({ top: y, behavior: prefersReducedMotion() ? "auto" : "smooth" });
        try { history.pushState(null, "", `#${stop.key}`); } catch (_) {}
      }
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
      const photo = entry.media.photos[0];
      if (photo && photo.src) {
        const img = new Image();
        img.src = photo.src;
      }
    }

    function updateHorizontalStations() {
      const track = document.getElementById("stations-track");
      const strip = document.getElementById("stationsRailStrip");
      if (!track || !strip) return;

      const desktop = isDesktopHorizontal();
      const hintEl = document.getElementById("railModeHint");
      if (hintEl) {
        hintEl.textContent = desktop ? "เลื่อนเพื่อขับรถไฟ · ลูกศร ← → · Space" : "ปัดขึ้นลง · แตะรางข้ามสถานี";
      }

      const slides = strip.querySelectorAll(".station-slide");

      if (!desktop) {
        strip.style.transform = "";
        slides.forEach(s => {
          const rect = s.getBoundingClientRect();
          const inView = rect.top < window.innerHeight * 0.7 && rect.bottom > window.innerHeight * 0.3;
          if (inView) {
            s.classList.add("is-visible");
            const mIdx = Number(s.dataset.monthIndex);
            activeMonthIdx = mIdx;
            const entry = STATION_MEDIA_CACHE[mIdx];
            setGlobalAccent(entry.accent, `สถานี ${String(mIdx + 1).padStart(2, "0")} / 12 · ${entry.mObj.meta.name}`);
            preloadNextStation(mIdx);
            StampCollector.collect(mIdx);
            SoundEngine.playStationChime(mIdx);
          }
          // ล้าง transform แนวนอนค้าง (กรณีสลับขนาดจอจากคอมเป็นมือถือ) และใช้ Parallax แนวตั้งเท่านั้น
          const mediaEl = s.querySelector("[data-parallax-media]");
          if (mediaEl) mediaEl.style.transform = "";
          if (!prefersReducedMotion()) {
            const numEl = s.querySelector("[data-parallax-num]");
            const dustEl = s.querySelector("[data-parallax-dust]");
            if (numEl) numEl.style.transform = `translate3d(0, ${(rect.top * 0.18).toFixed(1)}px, 0)`;
            if (dustEl) dustEl.style.transform = `translate3d(0, ${(rect.top * -0.06).toFixed(1)}px, 0)`;
          } else {
            const numEl = s.querySelector("[data-parallax-num]");
            const dustEl = s.querySelector("[data-parallax-dust]");
            if (numEl) numEl.style.transform = "";
            if (dustEl) dustEl.style.transform = "";
          }
        });
        return;
      }

      // คอม (≥1024px & fine pointer): แปลงการเลื่อนแนวตั้งเป็น translate3d แนวนอน
      const vp = document.getElementById("stationsStickyViewport");
      if (vp && vp.scrollLeft !== 0) vp.scrollLeft = 0;
      const rect = track.getBoundingClientRect();
      const maxTrackScroll = Math.max(1, track.offsetHeight - window.innerHeight);
      const rawProgress = Math.max(0, Math.min(1, -rect.top / maxTrackScroll));
      const maxShift = Math.max(0, (slides.length - 1) * window.innerWidth);
      const shiftX = rawProgress * maxShift;

      strip.style.transform = `translate3d(${-shiftX.toFixed(1)}px, 0, 0)`;

      const currentFloat = rawProgress * (slides.length - 1);
      const nearestIdx = Math.round(currentFloat);

      if (rect.top <= 40 && rect.bottom >= window.innerHeight - 40) {
        activeMonthIdx = nearestIdx;
        const entry = STATION_MEDIA_CACHE[nearestIdx];
        if (entry) {
          setGlobalAccent(entry.accent, `สถานี ${String(nearestIdx + 1).padStart(2, "0")} / 12 · ${entry.mObj.meta.name}`);
          preloadNextStation(nearestIdx);
          StampCollector.collect(nearestIdx);
          SoundEngine.playStationChime(nearestIdx);
        }
      }

      slides.forEach((slide, i) => {
        const dist = i - currentFloat;
        if (Math.abs(dist) < 0.72) {
          slide.classList.add("is-visible");
        }
        // ชั้นความลึก Parallax 3–4 ชั้นด้วย transform เท่านั้น (0.2 / 0.5 / 1.0)
        if (!prefersReducedMotion()) {
          const numEl = slide.querySelector("[data-parallax-num]");
          const mediaEl = slide.querySelector("[data-parallax-media]");
          const dustEl = slide.querySelector("[data-parallax-dust]");
          if (numEl) numEl.style.transform = `translate3d(${(dist * 140).toFixed(1)}px, 0, 0)`;
          if (mediaEl) mediaEl.style.transform = `translate3d(${(dist * 34).toFixed(1)}px, 0, 0)`;
          if (dustEl) dustEl.style.transform = `translate3d(${(dist * -68).toFixed(1)}px, 0, 0)`;
        }
      });
    }

    function updateGlobalProgress() {
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const progress = Math.max(0, Math.min(1, window.scrollY / maxScroll));

      const fill = document.getElementById("railTrackFill");
      const marker = document.getElementById("railTrainMarker");
      const wrap = document.getElementById("railTrackWrap");
      if (fill) fill.style.transform = `scaleX(${progress.toFixed(4)})`;
      if (marker && wrap) {
        const usableW = Math.max(0, wrap.clientWidth - 16);
        marker.style.transform = `translate3d(${(progress * usableW).toFixed(1)}px, 0, 0)`;
      }

      // เช็ก Section นอกช่วง 12 สถานีเพื่ออัปเดตชื่อและสี --accent
      const track = document.getElementById("stations-track");
      const trackRect = track ? track.getBoundingClientRect() : null;
      const inStations = trackRect && trackRect.top <= window.innerHeight * 0.45 && trackRect.bottom >= window.innerHeight * 0.55;

      if (!inStations) {
        activeMonthIdx = -1;
        document.querySelectorAll(".story-section").forEach(sec => {
          const r = sec.getBoundingClientRect();
          if (r.top <= window.innerHeight * 0.5 && r.bottom >= window.innerHeight * 0.35) {
            sec.classList.add("is-visible");
            setGlobalAccent(sec.dataset.accent, sec.dataset.label);
            const idx = NAV_STOPS.findIndex(s => s.key === sec.dataset.stopKey);
            if (idx >= 0) activeStopIdx = idx;
          }
        });
      } else {
        const idx = NAV_STOPS.findIndex(s => s.monthIndex === activeMonthIdx);
        if (idx >= 0) activeStopIdx = idx;
      }

      // ไฮไลต์จุดปัจจุบันบนราง
      document.querySelectorAll(".rail-stop-dot").forEach((dot, idx) => {
        dot.classList.toggle("active", idx === activeStopIdx);
      });
    }

    function startAutoCruise() {
      // ปุ่ม "อ่านต่อเนื่อง" เริ่มทำงานได้หลังฉากเปิด Boarding Intro จบเท่านั้น
      if (BoardingIntro.isActive()) {
        showToast("กรุณาปั๊มตั๋วขึ้นรถไฟหรือกดข้ามก่อนเริ่มอ่านต่อเนื่อง");
        return;
      }
      if (autoCruising) return;
      autoCruising = true;
      syncCruiseUi();
      showToast("เริ่มโหมดอ่านต่อเนื่อง (เลื่อนหรือแตะจอเพื่อหยุด)");
    }

    function stopAutoCruise(silent = false) {
      if (!autoCruising) return;
      autoCruising = false;
      syncCruiseUi();
      if (!silent) showToast("หยุดอ่านต่อเนื่องแล้ว");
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

    function handleHashNavigation() {
      const hash = window.location.hash;
      if (!hash) return;
      const mMatch = hash.match(/^#station-(\d{2})$/);
      if (mMatch) {
        jumpToMonth(Number(mMatch[1]) - 1, false);
        return;
      }
      const target = document.querySelector(hash);
      if (target) {
        target.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth" });
      }
    }

    function startLoop() {
      lastRaf = performance.now();
      const tick = (now) => {
        const dt = Math.min(50, now - lastRaf);
        lastRaf = now;

        if (!document.hidden) {
          if (autoCruising) {
            const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
            if (window.scrollY >= maxScroll - 2) {
              stopAutoCruise(true);
            } else {
              const pxPerSec = isDesktopHorizontal() ? CONFIG.autoScrollPxPerSecDesktop : CONFIG.autoScrollPxPerSecMobile;
              window.scrollBy(0, (pxPerSec * dt) / 1000);
            }
          }

          updateHorizontalStations();
          updateGlobalProgress();
          PlaceholderCanvasEngine.stepVisible(activeMonthIdx, dt);
          HeartsFx.step(dt);
          ConfettiFx.step(dt);
        }

        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }

    function init() {
      buildRailStops();

      // หยุดโหมดอ่านต่อเนื่องทันทีเมื่อผู้ใช้เลื่อนหรือแตะเอง
      ["wheel", "touchstart"].forEach(ev => {
        window.addEventListener(ev, () => {
          if (autoCruising) stopAutoCruise(true);
        }, { passive: true });
      });

      window.addEventListener("hashchange", handleHashNavigation);
      window.addEventListener("popstate", handleHashNavigation);

      // ปุ่มข้ามสถานีบนแผนที่ S3
      document.querySelectorAll("[data-jump-month]").forEach(el => {
        const go = () => {
          stopAutoCruise(true);
          jumpToMonth(Number(el.dataset.jumpMonth), true);
        };
        el.addEventListener("click", go);
        el.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            go();
          }
        });
      });

      // คีย์บอร์ดมาตรฐาน: ลูกศรซ้าย/ขวา/ขึ้น/ลง, Home/End, Space
      window.addEventListener("keydown", (e) => {
        if (document.querySelector(".modal-backdrop.open, .lightbox-backdrop.open")) return;
        if (e.target.closest("input, textarea, select")) return;

        if (e.key === "ArrowRight" || e.key === "ArrowDown") {
          e.preventDefault();
          stopAutoCruise(true);
          jumpToStop(activeStopIdx + 1);
        } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
          e.preventDefault();
          stopAutoCruise(true);
          jumpToStop(activeStopIdx - 1);
        } else if (e.key === "Home") {
          e.preventDefault();
          stopAutoCruise(true);
          jumpToStop(0);
        } else if (e.key === "End") {
          e.preventDefault();
          stopAutoCruise(true);
          jumpToStop(NAV_STOPS.length - 1);
        } else if (e.code === "Space" && !e.target.closest("button, a")) {
          e.preventDefault();
          toggleAutoCruise();
        }
      });

      // สังเกต Section เข้าจอ (Split-Flap S2 / รีล / คอนเฟตติ S17 / หัวใจลอย S20 / โมเสกฉากจบ)
      const secObserver = new IntersectionObserver(entries => {
        entries.forEach(entry => {
          if (entry.target.id === "highlight-reel") {
            HighlightReelController.setInView(entry.isIntersecting);
          }
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            if (entry.target.id === "board") {
              SplitFlapController.trigger();
            }
            if (entry.target.id === "top-works") {
              ConfettiFx.start(document.getElementById("s17Confetti"));
            }
            if (entry.target.id === "fan-message") {
              HeartsFx.start(document.getElementById("s20HeartsCanvas"));
            }
            if (entry.target.id === "final-mosaic") {
              document.getElementById("mosaicStage")?.classList.add("assembled");
            }
          }
        });
      }, { threshold: 0.25 });

      document.querySelectorAll(".story-section").forEach(s => secObserver.observe(s));

      // โหลดสื่อจริงเสร็จ -> ปลด blur-up, เช็กรูปแนวตั้งบนคอม, ดึงสีเด่น Canvas 16×16
      document.querySelectorAll("img[data-extract-month]").forEach(img => {
        const onReady = () => {
          img.classList.add("is-loaded");
          const mIdx = Number(img.dataset.extractMonth);
          const stage = document.querySelector(`[data-media-stage="${mIdx}"]`);
          if (stage && img.naturalHeight > img.naturalWidth) {
            stage.classList.add("is-portrait");
          }
          const entry = STATION_MEDIA_CACHE[mIdx];
          if (entry) {
            const domColor = extractDominantColor(img, entry.mObj.meta.accent);
            entry.accent = domColor;
            const slide = document.getElementById(`station-${String(mIdx + 1).padStart(2, "0")}`);
            if (slide) slide.style.setProperty("--s-accent", domColor);
            const glow = document.querySelector(`[data-station-glow="${mIdx}"]`);
            if (glow) {
              glow.style.backgroundImage = `url("${img.currentSrc || img.src}")`;
              glow.classList.add("has-photo");
            }
          }
        };
        if (img.complete && img.naturalWidth > 0) onReady();
        else img.addEventListener("load", onReady, { once: true });
      });

      startLoop();
      if (window.location.hash) setTimeout(handleHashNavigation, 120);
    }

    return { init, jumpToMonth, jumpToStop, toggleAutoCruise, stopAutoCruise, getActiveMonth: () => activeMonthIdx };
  })();

  /* ==========================================================================
     7) ตัวควบคุมวิดีโออัจฉริยะ (IntersectionObserver, จำกัดเล่นพร้อมกัน ≤ 2, Save-Data)
     ========================================================================== */
  function initManagedVideos() {
    const videos = Array.from(document.querySelectorAll("video.managed-video"));
    if (videos.length === 0) return;

    const playing = new Set();

    const tryPlay = (v) => {
      if (v.dataset.noAutoplay === "true" || isSaveDataEnabled() || prefersReducedMotion()) return;
      // จำกัดวิดีโอที่เล่นพร้อมกันไม่เกิน 2 ไฟล์
      while (playing.size >= 2) {
        const oldest = playing.values().next().value;
        oldest.pause();
        playing.delete(oldest);
      }
      const p = v.play();
      if (p && typeof p.then === "function") {
        p.then(() => {
          playing.add(v);
          const fb = v.parentElement?.querySelector("[data-video-play-btn]");
          if (fb) fb.classList.remove("visible");
        }).catch(() => {
          // autoplay ถูกบล็อก (เช่น iOS โหมดประหยัดพลังงาน) -> โชว์ปุ่มกดเล่นสำรอง
          const fb = v.parentElement?.querySelector("[data-video-play-btn]");
          if (fb) fb.classList.add("visible");
        });
      }
    };

    const io = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        const v = entry.target;
        if (entry.isIntersecting) tryPlay(v);
        else {
          v.pause();
          playing.delete(v);
        }
      });
    }, { threshold: 0.35 });

    videos.forEach(v => {
      io.observe(v);
      const wrap = v.closest(".media-stage");
      const playBtn = wrap?.querySelector("[data-video-play-btn]");
      const muteBtn = wrap?.querySelector("[data-video-mute-btn]");

      if (playBtn) {
        playBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          v.play().then(() => playBtn.classList.remove("visible")).catch(() => {});
        });
      }
      if (muteBtn) {
        muteBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          v.muted = !v.muted;
          muteBtn.setAttribute("aria-pressed", String(!v.muted));
          muteBtn.textContent = v.muted ? "เสียง" : "ปิดเสียง";
          if (!v.muted && SoundEngine.isEnabled()) {
            SoundEngine.setEnabled(false); // หยุดเสียงรถไฟเมื่อเปิดเสียงวิดีโอ
          }
        });
      }
    });

    // ปุ่มเปิดเสียงวิดีโอหน้า Hero (ถ้ามี)
    const heroSoundBtn = document.getElementById("heroVideoSoundBtn");
    const heroVideo = document.getElementById("heroVideo");
    if (heroSoundBtn && heroVideo) {
      heroSoundBtn.addEventListener("click", () => {
        heroVideo.muted = !heroVideo.muted;
        heroSoundBtn.setAttribute("aria-pressed", String(!heroVideo.muted));
        heroSoundBtn.querySelector("span").textContent = heroVideo.muted ? "เปิดเสียงวิดีโอ" : "ปิดเสียงวิดีโอ";
        if (!heroVideo.muted && SoundEngine.isEnabled()) SoundEngine.setEnabled(false);
      });
    }

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        videos.forEach(v => v.pause());
        playing.clear();
        SoundEngine.stopRailLoop();
      } else if (SoundEngine.isEnabled()) {
        SoundEngine.startRailLoop();
      }
    });
  }

  /* ==========================================================================
     8) เอฟเฟกต์เบาๆ: คอนเฟตติ S17 & หัวใจ/ดาวลอย S20
     ========================================================================== */
  const ConfettiFx = (() => {
    let pieces = [], active = false, canvas = null, ctx = null, fired = false;

    function start(el) {
      if (fired || prefersReducedMotion() || !el) return;
      fired = true;
      canvas = el;
      const r = el.getBoundingClientRect();
      const w = r.width || window.innerWidth, h = r.height || window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx = canvas.getContext("2d");
      ctx.scale(dpr, dpr);
      const colors = ["#f8cf86", "#f59e56", "#e06b82", "#fff5e0", "#7ad1c9"];
      pieces = Array.from({ length: CONFIG.maxConfetti }, () => ({
        x: w * 0.5 + (Math.random() - 0.5) * 180,
        y: h * 0.45,
        vx: (Math.random() - 0.5) * 9,
        vy: -7 - Math.random() * 6,
        g: 0.16,
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 0.2,
        size: 6 + Math.random() * 5,
        color: colors[Math.floor(Math.random() * colors.length)],
        alpha: 1
      }));
      active = true;
    }

    function step(dtMs) {
      if (!active || !ctx || !canvas) return;
      const dt = dtMs / 16.67;
      const r = canvas.getBoundingClientRect();
      ctx.clearRect(0, 0, r.width, r.height);
      let alive = 0;
      pieces.forEach(p => {
        p.vy += p.g * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        if (p.y > r.height * 0.85) p.alpha -= 0.03 * dt;
        if (p.alpha > 0.02) {
          alive++;
          ctx.save();
          ctx.globalAlpha = Math.max(0, p.alpha);
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size / 2, -p.size * 0.32, p.size, p.size * 0.64);
          ctx.restore();
        }
      });
      if (alive === 0) active = false;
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
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx = canvas.getContext("2d");
      ctx.scale(dpr, dpr);
      items = Array.from({ length: 22 }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        vy: -0.4 - Math.random() * 0.5,
        sway: Math.random() * Math.PI * 2,
        size: 7 + Math.random() * 6,
        kind: Math.random() > 0.45 ? "heart" : "star",
        alpha: 0.25 + Math.random() * 0.38
      }));
      active = true;
    }

    function step(dtMs) {
      if (!active || !ctx || !canvas) return;
      const dt = dtMs / 16.67;
      const r = canvas.getBoundingClientRect();
      ctx.clearRect(0, 0, r.width, r.height);
      items.forEach(p => {
        p.sway += 0.03 * dt;
        p.y += p.vy * dt;
        p.x += Math.sin(p.sway) * 0.35 * dt;
        if (p.y < -18) { p.y = r.height + 16; p.x = Math.random() * r.width; }
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.globalAlpha = p.alpha;
        if (p.kind === "heart") {
          ctx.fillStyle = "#ff9db5";
          const s = p.size * 0.55;
          ctx.beginPath();
          ctx.moveTo(0, s * 0.4);
          ctx.bezierCurveTo(-s, -s * 0.4, -s * 1.1, s * 0.8, 0, s * 1.5);
          ctx.bezierCurveTo(s * 1.1, s * 0.8, s, -s * 0.4, 0, s * 0.4);
          ctx.fill();
        } else {
          ctx.fillStyle = "#ffe2a6";
          const rad = p.size * 0.45;
          ctx.beginPath();
          ctx.moveTo(0, -rad);
          ctx.quadraticCurveTo(0, 0, rad, 0);
          ctx.quadraticCurveTo(0, 0, 0, rad);
          ctx.quadraticCurveTo(0, 0, -rad, 0);
          ctx.quadraticCurveTo(0, 0, 0, -rad);
          ctx.fill();
        }
        ctx.restore();
      });
    }

    return { start, step };
  })();

  /* ==========================================================================
     9) Lightbox เต็มจอ + Focus Trap สำหรับ Modal ทั้งหมด
     ========================================================================== */
  let lastFocusedBeforeModal = null;

  function trapFocusInModal(modalEl, e) {
    if (e.key !== "Tab") return;
    const focusables = modalEl.querySelectorAll('button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])');
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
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
      if (prefersReducedMotion()) {
        secretModal.classList.remove("open", "closing-fade");
      } else {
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
    let idx = 0;
    let zoomed = false;
    let touchStartX = null;

    function render() {
      const item = LIGHTBOX_ITEMS[idx];
      if (!item) return;
      zoomed = false;
      const box = document.getElementById("lightboxMediaBox");
      box.classList.remove("zoomed");
      document.getElementById("lightboxCounter").textContent =
        `${String(idx + 1).padStart(2, "0")} / ${String(LIGHTBOX_ITEMS.length).padStart(2, "0")}`;
      document.getElementById("lightboxTitle").textContent = item.title;
      document.getElementById("lightboxSub").textContent = item.sub;

      if (item.kind === "photo") {
        box.innerHTML = `<img src="${escapeHtml(item.src)}" alt="${escapeHtml(item.alt)}" />`;
      } else if (item.kind === "video") {
        box.innerHTML = `
          <video controls playsinline autoplay ${item.poster ? `poster="${escapeHtml(item.poster)}"` : ""} aria-label="${escapeHtml(item.alt)}">
            ${item.webm ? `<source src="${escapeHtml(item.webm)}" type="video/webm" />` : ""}
            <source src="${escapeHtml(item.src)}" type="video/mp4" />
          </video>
        `;
      } else {
        box.innerHTML = `
          <div class="lightbox-placeholder-card" style="background:linear-gradient(150deg, ${item.meta.sky1}, ${item.meta.sky2});">
            <span class="eyebrow-mono">STATION ${String(item.meta.num).padStart(2, "0")} · PLACEHOLDER</span>
            <h4 style="font-family:var(--font-head);font-size:22px;margin:0;color:#fffaf2;">${escapeHtml(item.title)}</h4>
            <p style="font-size:13px;color:rgba(255,248,236,0.85);margin:0;">วางไฟล์ภาพจริงที่ <code>assets/photos/${item.meta.code}-01.jpg</code> และระบุชื่อใน <code>js/data.js</code></p>
          </div>
        `;
      }
    }

    function open(startIdx) {
      idx = Math.max(0, Math.min(LIGHTBOX_ITEMS.length - 1, startIdx));
      render();
      openAccessibleModal(document.getElementById("lightboxModal"));
    }

    function step(delta) {
      idx = (idx + delta + LIGHTBOX_ITEMS.length) % LIGHTBOX_ITEMS.length;
      render();
    }

    function init() {
      const modal = document.getElementById("lightboxModal");
      const box = document.getElementById("lightboxMediaBox");
      const stage = document.getElementById("lightboxStage");

      document.getElementById("lightboxCloseBtn").addEventListener("click", closeAllModals);
      document.getElementById("lightboxPrevBtn").addEventListener("click", () => step(-1));
      document.getElementById("lightboxNextBtn").addEventListener("click", () => step(1));
      document.getElementById("lightboxZoomBtn").addEventListener("click", () => {
        zoomed = !zoomed;
        box.classList.toggle("zoomed", zoomed);
      });
      document.getElementById("lightboxJumpStationBtn").addEventListener("click", () => {
        const item = LIGHTBOX_ITEMS[idx];
        closeAllModals();
        if (item) JourneyController.jumpToMonth(item.monthIndex, true);
      });

      // ปัดซ้าย/ขวาใน Lightbox บนทัชสกรีน
      stage.addEventListener("touchstart", (e) => {
        touchStartX = e.touches[0].clientX;
      }, { passive: true });
      stage.addEventListener("touchend", (e) => {
        if (touchStartX === null) return;
        const dx = e.changedTouches[0].clientX - touchStartX;
        touchStartX = null;
        if (Math.abs(dx) > 45) step(dx < 0 ? 1 : -1);
      }, { passive: true });

      modal.addEventListener("click", (e) => {
        if (e.target === modal || e.target === stage) closeAllModals();
      });

      modal.addEventListener("keydown", (e) => {
        trapFocusInModal(modal, e);
        if (e.key === "ArrowRight") step(1);
        else if (e.key === "ArrowLeft") step(-1);
        else if (e.key === "Escape") closeAllModals();
      });

      // เชื่อมปุ่มเปิด Lightbox ทุกจุดในหน้า
      document.querySelectorAll("[data-open-lightbox]").forEach(trigger => {
        const handler = (e) => {
          if (e.target.closest("[data-video-mute-btn], [data-video-play-btn]")) return;
          e.stopPropagation();
          open(Number(trigger.dataset.openLightbox));
        };
        trigger.addEventListener("click", handler);
        trigger.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            handler(e);
          }
        });
      });
    }

    return { init, open };
  })();

  /* ==========================================================================
     10) การ์ดสรุปปี PNG 1080×1920 (วาดบน Canvas นิ่ง รองรับภาพสถานีที่เลือก) & Web Share
     ========================================================================== */
  let toastTimer = null;
  function showToast(msg) {
    const bar = document.getElementById("toastBar");
    bar.textContent = msg;
    bar.classList.add("show");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => bar.classList.remove("show"), 2600);
  }

  function segmentThaiWords(text) {
    if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
      return Array.from(new Intl.Segmenter("th", { granularity: "word" }).segment(text), s => s.segment);
    }
    return Array.from(text);
  }

  function drawWrappedText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 4) {
    const tokens = segmentThaiWords(text);
    let line = "";
    let lines = [];
    for (let i = 0; i < tokens.length; i++) {
      const test = line + tokens[i];
      if (ctx.measureText(test).width > maxWidth && line.trim().length > 0) {
        lines.push(line.trimEnd());
        line = tokens[i].trimStart();
      } else {
        line = test;
      }
    }
    if (line.trim()) lines.push(line.trimEnd());
    if (lines.length > maxLines) {
      lines = lines.slice(0, maxLines);
      lines[maxLines - 1] = lines[maxLines - 1].slice(0, -1) + "…";
    }
    lines.forEach((l, i) => ctx.fillText(l, x, y + i * lineHeight));
    return y + lines.length * lineHeight;
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function loadImageSafe(src) {
    return new Promise(resolve => {
      if (!src) return resolve(null);
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  async function buildShareCardDataUrl() {
    const W = 1080, H = 1920;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");

    const chosenEntry = STATION_MEDIA_CACHE[selectedCardMonth - 1] || STATION_MEDIA_CACHE[9];
    const chosenMeta = chosenEntry.mObj.meta;
    const chosenPhotoSrc =
      chosenEntry.media.photos[0]?.src ||
      DATA.topWorks[0]?.image ||
      "";
    const bgImg = await loadImageSafe(chosenPhotoSrc);

    // พื้นหลังการ์ด: ใช้ภาพจริงที่เลือก (หรือไล่สีตามสถานีที่เลือก)
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#141326");
    bg.addColorStop(0.5, chosenMeta.mid);
    bg.addColorStop(1, chosenMeta.bot);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    if (bgImg) {
      const scale = Math.max(W / bgImg.naturalWidth, H / bgImg.naturalHeight);
      const dw = bgImg.naturalWidth * scale;
      const dh = bgImg.naturalHeight * scale;
      ctx.save();
      ctx.globalAlpha = 0.55;
      ctx.drawImage(bgImg, (W - dw) / 2, (H - dh) / 2, dw, dh);
      ctx.restore();
      const scrim = ctx.createLinearGradient(0, 0, 0, H);
      scrim.addColorStop(0, "rgba(20, 19, 38, 0.72)");
      scrim.addColorStop(0.5, "rgba(20, 19, 38, 0.45)");
      scrim.addColorStop(1, "rgba(20, 19, 38, 0.88)");
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, W, H);
    } else {
      const glow = ctx.createRadialGradient(540, 420, 40, 540, 420, 500);
      glow.addColorStop(0, "rgba(255, 224, 160, 0.35)");
      glow.addColorStop(1, "rgba(255, 224, 160, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);
    }

    ctx.textAlign = "center";
    ctx.fillStyle = "#f8cf86";
    ctx.font = "700 30px 'IBM Plex Mono', monospace";
    ctx.fillText(`YEAR IN REVIEW ${DATA.profile.year} · ${chosenMeta.short}`, W / 2, 140);

    ctx.fillStyle = "#fffaf2";
    ctx.font = "800 72px 'Prompt', 'Noto Sans Thai', sans-serif";
    ctx.fillText(DATA.profile.name, W / 2, 232);

    ctx.fillStyle = "rgba(255, 244, 228, 0.88)";
    ctx.font = "600 34px 'Prompt', 'Noto Sans Thai', sans-serif";
    ctx.fillText(`ขบวนรถไฟ “${DATA.profile.songTheme}”`, W / 2, 294);

    // ตั๋วใบใหญ่ตรงกลาง (วาดแบบนิ่ง ไม่ใช้ filter ที่เพี้ยนบนมือถือ)
    const tx = 86, ty = 365, tw = W - 172, th = 1290;
    const ticketGrad = ctx.createLinearGradient(tx, ty, tx, ty + th);
    ticketGrad.addColorStop(0, "#fdf6ea");
    ticketGrad.addColorStop(1, "#f2e2c6");
    roundRectPath(ctx, tx, ty, tw, th, 42);
    ctx.fillStyle = ticketGrad;
    ctx.fill();

    roundRectPath(ctx, tx + 16, ty + 16, tw - 32, th - 32, 30);
    ctx.strokeStyle = "rgba(186, 122, 54, 0.42)";
    ctx.lineWidth = 3;
    ctx.stroke();

    const notchY = ty + 1015;
    ctx.fillStyle = "#1c1830";
    ctx.beginPath();
    ctx.arc(tx, notchY, 34, 0, Math.PI * 2);
    ctx.arc(tx + tw, notchY, 34, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.setLineDash([14, 12]);
    ctx.strokeStyle = "rgba(94, 75, 64, 0.35)";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(tx + 54, notchY);
    ctx.lineTo(tx + tw - 54, notchY);
    ctx.stroke();
    ctx.restore();

    ctx.textAlign = "left";
    ctx.fillStyle = "#7a5e4c";
    ctx.font = "700 26px 'IBM Plex Mono', monospace";
    ctx.fillText("BOARDING PASS · 2026", tx + 58, ty + 84);
    ctx.textAlign = "right";
    ctx.fillText(DATA.profile.trainCode, tx + tw - 58, ty + 84);

    const statY = ty + 145;
    const boxW = (tw - 116 - 36) / 3;
    [
      { val: String(STATS.totalEvents), lbl: "งานทั้งปี" },
      { val: `${STATS.activeStationsCount}/12`, lbl: "สถานีที่แวะ" },
      { val: STATS.busiestMonth.meta.short, lbl: "คึกคักสุด" }
    ].forEach((sc, i) => {
      const bx = tx + 58 + i * (boxW + 18);
      roundRectPath(ctx, bx, statY, boxW, 180, 24);
      ctx.fillStyle = "rgba(44, 30, 62, 0.08)";
      ctx.fill();
      ctx.textAlign = "center";
      ctx.fillStyle = "#b0472a";
      ctx.font = "700 66px 'IBM Plex Mono', monospace";
      ctx.fillText(sc.val, bx + boxW / 2, statY + 96);
      ctx.fillStyle = "#4b3930";
      ctx.font = "600 28px 'Noto Sans Thai', sans-serif";
      ctx.fillText(sc.lbl, bx + boxW / 2, statY + 148);
    });

    const top1 = DATA.topWorks[0];
    const fY = statY + 230;
    roundRectPath(ctx, tx + 58, fY, tw - 116, 460, 28);
    const goldBox = ctx.createLinearGradient(tx + 58, fY, tx + tw - 58, fY + 460);
    goldBox.addColorStop(0, "#231938");
    goldBox.addColorStop(1, "#4c2642");
    ctx.fillStyle = goldBox;
    ctx.fill();

    roundRectPath(ctx, tx + 96, fY + 38, 305, 54, 27);
    ctx.fillStyle = chosenMeta.accent;
    ctx.fill();
    ctx.textAlign = "left";
    ctx.fillStyle = "#1c130e";
    ctx.font = "800 26px 'Prompt', sans-serif";
    ctx.fillText("★ ปลายทาง · งานแห่งปี #1", tx + 118, fY + 75);

    ctx.fillStyle = "#fff9ed";
    ctx.font = "700 44px 'Prompt', 'Noto Sans Thai', sans-serif";
    const nextY = drawWrappedText(ctx, top1 ? top1.title : "", tx + 96, fY + 154, tw - 192, 58, 3);

    ctx.fillStyle = "rgba(255, 238, 212, 0.88)";
    ctx.font = "400 29px 'Noto Sans Thai', sans-serif";
    drawWrappedText(ctx, top1 ? top1.reason : "", tx + 96, nextY + 22, tw - 192, 44, 4);

    ctx.textAlign = "left";
    ctx.fillStyle = "#221814";
    ctx.font = "700 36px 'Prompt', 'Noto Sans Thai', sans-serif";
    ctx.fillText("แล้วเจอกันใหม่ปี 2027", tx + 58, notchY + 95);
    ctx.fillStyle = "#5e4b40";
    ctx.font = "500 26px 'Noto Sans Thai', sans-serif";
    ctx.fillText(DATA.profile.creditLine, tx + 58, notchY + 144);

    const widths = [7, 3, 10, 4, 3, 8, 5, 11, 3, 7, 4, 9, 3, 7, 5, 10, 4, 8, 3, 9, 6];
    ctx.fillStyle = "#221814";
    let cx = tx + tw - 335;
    widths.forEach((bw, idx) => {
      ctx.fillRect(cx, notchY + 58, bw, 92);
      cx += bw + (idx % 2 === 0 ? 5 : 4);
    });

    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(255, 246, 232, 0.8)";
    ctx.font = "500 26px 'Noto Sans Thai', sans-serif";
    ctx.fillText("ทำด้วยรักจากแฟนคลับ · Praew BNK48 Year in Review 2026", W / 2, 1785);

    return canvas.toDataURL("image/png");
  }

  function triggerDownload(url) {
    try {
      const a = document.createElement("a");
      a.href = url;
      a.download = "praew-bnk48-year-in-review-2026.png";
      document.body.appendChild(a);
      a.click();
      a.remove();
      showToast("กำลังดาวน์โหลดการ์ดสรุป 1080×1920 PNG");
    } catch (_) {
      showToast("แตะค้างที่ภาพในหน้าต่างเพื่อบันทึกได้เลย");
    }
  }

  async function handleShare() {
    const top1 = DATA.topWorks[0]?.title || "";
    const text = `ร่วมนั่งรถไฟย้อนความทรงจำปี 2026 ของ ${DATA.profile.name} (${STATS.totalEvents} หมุดหมายแห่งปี · งานแห่งปี #1: ${top1})`;
    if (navigator.share) {
      try {
        await navigator.share({ title: `${DATA.profile.name} · Year in Review ${DATA.profile.year}`, text, url: window.location.href });
        showToast("แชร์เรื่องราวเรียบร้อยแล้ว");
        return;
      } catch (err) {
        if (err && err.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${window.location.href}`);
      showToast("คัดลอกลิงก์และข้อความสรุปแล้ว");
    } catch (_) {
      showToast("คัดลอก URL จากแถบเบราว์เซอร์เพื่อแชร์ได้เลย");
    }
  }

  /* ==========================================================================
     เฟส B — 1) ฉากเปิดขึ้นรถไฟ (Boarding Intro กดค้าง 0.8 วิ + ไฟ + ประตูเปิด + Clip-Path)
     ========================================================================== */
  const BoardingIntro = (() => {
    const SESSION_KEY = "praew2026_boarded_v1";
    const HOLD_DURATION_MS = 800;
    let active = false;
    let holding = false;
    let completed = false;
    let progress = 0;
    let rafId = null;
    let lastTs = 0;

    function hasSeenInSession() {
      try {
        return sessionStorage.getItem(SESSION_KEY) === "1";
      } catch (_) {
        return false;
      }
    }

    function markSeenInSession() {
      try {
        sessionStorage.setItem(SESSION_KEY, "1");
      } catch (_) {}
    }

    function setRingPos(x, y) {
      const ring = document.getElementById("punchCursorRing");
      if (ring) ring.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    }

    function updateRingFill() {
      const fill = document.getElementById("punchRingFill");
      if (fill) fill.style.strokeDashoffset = String((100 - progress * 100).toFixed(1));
    }

    function tickHold(now) {
      if (!active || completed) return;
      const dt = Math.max(0, now - lastTs);
      lastTs = now;

      if (holding) {
        progress = Math.min(1, progress + dt / HOLD_DURATION_MS);
        updateRingFill();
        if (progress >= 1) {
          completePunchSequence();
          return;
        }
        rafId = requestAnimationFrame(tickHold);
      } else if (progress > 0) {
        // ปล่อยก่อนครบ -> ย้อนกลับอย่างนุ่มนวล
        progress = Math.max(0, progress - (dt / (HOLD_DURATION_MS * 0.5)));
        updateRingFill();
        if (progress > 0) {
          rafId = requestAnimationFrame(tickHold);
        } else {
          document.getElementById("punchCursorRing")?.classList.remove("active");
          rafId = null;
        }
      } else {
        rafId = null;
      }
    }

    function beginHold(clientX, clientY) {
      if (!active || completed) return;
      holding = true;
      const btn = document.getElementById("holdPunchBtn");
      const shell = document.getElementById("boardingTicketShell");
      const ring = document.getElementById("punchCursorRing");
      btn?.classList.add("holding");
      shell?.classList.add("holding");
      if (ring) {
        setRingPos(clientX, clientY);
        ring.classList.add("active");
      }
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

    function completePunchSequence() {
      completed = true;
      holding = false;
      markSeenInSession();

      const overlay = document.getElementById("boardingIntro");
      const shell = document.getElementById("boardingTicketShell");
      const hole = document.getElementById("punchHoleCircle");
      const lbl = document.getElementById("holdPunchLabel");

      document.getElementById("punchCursorRing")?.classList.remove("active");
      document.getElementById("holdPunchBtn")?.classList.remove("holding");
      shell?.classList.remove("holding");
      shell?.classList.add("punched");
      if (hole) hole.setAttribute("r", "18");
      if (lbl) lbl.textContent = "ปั๊มตั๋วเรียบร้อย! กำลังเปิดประตู...";

      vibrateSoft(20);
      SoundEngine.playPunchStamp();

      // ไฟชานชาลา 4 ดวงติดไล่ลำดับ
      const lamps = overlay.querySelectorAll(".platform-lamp");
      lamps.forEach((lamp, i) => {
        setTimeout(() => lamp.classList.add("lit"), 220 + i * 165);
      });

      // ประตูรถไฟเลื่อนเปิด + ภาพหน้าแรกขยายเต็มจอด้วย clip-path
      setTimeout(() => {
        SoundEngine.playChime(true);
        overlay.classList.add("doors-opening");
        document.body.classList.remove("hero-clip-init");
        document.body.classList.add("hero-clip-reveal");
      }, 980);

      // จบฉากเปิดภายใน ~2.1 วินาที (ไม่เกิน 4 วินาที)
      setTimeout(() => finishAndHide(), 2050);
    }

    function finishAndHide() {
      active = false;
      completed = true;
      const overlay = document.getElementById("boardingIntro");
      if (overlay) {
        overlay.hidden = true;
        overlay.classList.remove("doors-opening");
      }
      document.body.classList.remove("hero-clip-init", "hero-clip-reveal");
      document.getElementById("punchCursorRing")?.classList.remove("active");
      markSeenInSession();
    }

    function init() {
      const overlay = document.getElementById("boardingIntro");
      if (!overlay) return;
      if (prefersReducedMotion() || hasSeenInSession()) {
        overlay.hidden = true;
        return;
      }

      active = true;
      overlay.hidden = false;
      document.body.classList.add("hero-clip-init");

      const btn = document.getElementById("holdPunchBtn");
      const skipBtn = document.getElementById("boardingSkipBtn");

      skipBtn?.addEventListener("click", finishAndHide);

      btn?.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        beginHold(e.clientX, e.clientY);
      });
      window.addEventListener("pointermove", (e) => {
        if (holding) setRingPos(e.clientX, e.clientY);
      }, { passive: true });
      window.addEventListener("pointerup", releaseHold);
      window.addEventListener("pointercancel", releaseHold);

      // รองรับคีย์บอร์ด (กดค้าง Enter / Space บนปุ่มปั๊มตั๋ว หรือกด Esc เพื่อข้าม)
      btn?.addEventListener("keydown", (e) => {
        if ((e.key === "Enter" || e.code === "Space") && !e.repeat) {
          e.preventDefault();
          const r = btn.getBoundingClientRect();
          beginHold(r.left + r.width / 2, r.top + r.height / 2);
        }
      });
      btn?.addEventListener("keyup", (e) => {
        if (e.key === "Enter" || e.code === "Space") releaseHold();
      });
      overlay.addEventListener("keydown", (e) => {
        trapFocusInModal(overlay, e);
        if (e.key === "Escape") finishAndHide();
      });
      setTimeout(() => btn?.focus(), 60);
    }

    return { init, isActive: () => active };
  })();

  /* ==========================================================================
     เฟส B — 2) ตัวสุ่มเงาเสาไฟผ่านหน้าต่างนานๆ ครั้ง (ทุก 8-14 วิ ไม่เกิน 3Hz)
     ========================================================================== */
  const PoleShadowScheduler = (() => {
    let timer = null;

    function scheduleNext() {
      const delay = 8000 + Math.random() * 6000; // สุ่ม 8–14 วินาที
      timer = setTimeout(() => {
        if (!document.hidden && !prefersReducedMotion() && !document.body.classList.contains("reduced-effects")) {
          const activeMonth = JourneyController.getActiveMonth();
          if (activeMonth >= 0 && activeMonth <= 11) {
            const pole = document.querySelector(`[data-pole-shadow="${activeMonth}"]`);
            if (pole) {
              pole.classList.remove("sweep");
              void pole.offsetWidth;
              pole.classList.add("sweep");
            }
          }
        }
        scheduleNext();
      }, delay);
    }

    function init() {
      if (prefersReducedMotion() || document.body.classList.contains("reduced-effects")) return;
      scheduleNext();
    }

    return { init };
  })();

  /* ==========================================================================
     เฟส C — 3) ป้ายสถิติ Split-Flap 3D แท้ (rotateX, stagger 40ms, เฉพาะตัวเลข/สัญลักษณ์)
     ========================================================================== */
  const SplitFlapController = (() => {
    let triggered = false;
    const CHARS = "0123456789";

    function flipCellTo(cell, nextChar) {
      const topStatic = cell.querySelector(".top-static span");
      const botStatic = cell.querySelector(".bot-static span");
      const leafTop = cell.querySelector(".leaf-top span");
      const leafBot = cell.querySelector(".leaf-bot span");
      const prevChar = topStatic ? topStatic.textContent : "0";

      if (leafTop) leafTop.textContent = prevChar;
      if (topStatic) topStatic.textContent = nextChar;
      if (leafBot) leafBot.textContent = nextChar;

      cell.classList.remove("flipping");
      void cell.offsetWidth;
      cell.classList.add("flipping");
      SoundEngine.playFlapTick();

      setTimeout(() => {
        if (botStatic) botStatic.textContent = nextChar;
      }, 220);
    }

    function trigger() {
      if (triggered) return;
      triggered = true;
      const cells = Array.from(document.querySelectorAll("#board .flap-tile-3d"));
      if (prefersReducedMotion()) {
        cells.forEach(cell => {
          const finalChar = cell.dataset.flapChar || "0";
          cell.querySelectorAll("span > span").forEach(s => { s.textContent = finalChar; });
        });
        return;
      }

      cells.forEach((cell, idx) => {
        const finalChar = cell.dataset.flapChar || "0";
        const totalFlips = 6 + (idx % 3); // 6–8 ครั้งแล้วหยุดที่ค่าจริง
        const startDelay = idx * 40;      // stagger ~40ms

        for (let step = 1; step <= totalFlips; step++) {
          setTimeout(() => {
            const isLast = step === totalFlips;
            const ch = isLast ? finalChar : CHARS[Math.floor(Math.random() * CHARS.length)];
            flipCellTo(cell, ch);
          }, startDelay + step * 88);
        }
      });
    }

    return { trigger };
  })();

  /* ==========================================================================
     เฟส C — 7) ตราประทับประจำสถานี, ลิ้นชักสมุดตั๋ว & การ์ดโฮโลแกรม 3D
     ========================================================================== */
  const StampCollector = (() => {
    const STORAGE_KEY = "praew2026_stamps_v1";
    const collected = new Set();

    function load() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const arr = JSON.parse(raw);
          if (Array.isArray(arr)) {
            arr.forEach(n => {
              if (Number.isInteger(n) && n >= 0 && n <= 11) collected.add(n);
            });
          }
        }
      } catch (_) {}
    }

    function save() {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(collected).sort((a, b) => a - b)));
      } catch (_) {}
    }

    function applyInitialVisuals() {
      collected.forEach(mIdx => {
        document.querySelector(`[data-station-stamp="${mIdx}"]`)?.classList.add("stamped");
      });
      syncUi();
    }

    function collect(monthIdx) {
      if (monthIdx < 0 || monthIdx > 11) return;
      const seal = document.querySelector(`[data-station-stamp="${monthIdx}"]`);
      if (seal && !seal.classList.contains("stamped")) {
        seal.classList.add("stamped");
      }
      if (collected.has(monthIdx)) return;

      collected.add(monthIdx);
      save();

      // แรงสั่นเบาๆ ของตั๋วและเครื่องเมื่อประทับตราใหม่
      const card = document.querySelector(`[data-stamp-card="${monthIdx}"]`);
      if (card && !prefersReducedMotion()) {
        card.classList.remove("stamped-shake");
        void card.offsetWidth;
        card.classList.add("stamped-shake");
      }
      vibrateSoft(12);
      SoundEngine.playPunchStamp();
      syncUi();

      if (collected.size === 12) {
        showToast("สะสมครบ 12 สถานีแล้ว! ปลดล็อกการ์ดโฮโลแกรมในหน้าปิดท้าย");
      }
    }

    function syncUi() {
      const count = collected.size;
      const pill = document.getElementById("hudStampCount");
      if (pill) pill.textContent = `${count}/12`;

      const progTxt = document.getElementById("drawerProgressText");
      const statusTxt = document.getElementById("drawerUnlockStatus");
      const bar = document.getElementById("drawerBarFill");
      if (progTxt) progTxt.textContent = `สะสมแล้ว ${count} / 12 สถานี`;
      if (statusTxt) statusTxt.textContent = count >= 12 ? "ปลดล็อกโฮโลแกรมแล้ว!" : `ขาดอีก ${12 - count} ดวง`;
      if (bar) bar.style.transform = `scaleX(${(count / 12).toFixed(4)})`;

      renderStampBookGrid();
      renderHoloShowcase();
    }

    function renderStampBookGrid() {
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
          const mIdx = Number(btn.dataset.bookJump);
          closeAllModals();
          JourneyController.stopAutoCruise(true);
          JourneyController.jumpToMonth(mIdx, true);
        });
      });
    }

    function renderHoloShowcase() {
      const host = document.getElementById("holoShowcase");
      if (!host) return;
      const count = collected.size;

      if (count < 12) {
        host.innerHTML = `
          <div class="holo-locked-box">
            <span class="eyebrow-mono">HOLOGRAPHIC COLLECTOR CARD</span>
            <p style="margin:0;font-size:13.5px;color:var(--text-soft);">
              สะสมตราประทับแล้ว <strong style="color:var(--warm-gold);">${count} / 12 สถานี</strong> — เดินทางผ่านครบทั้ง 12 สถานีเพื่อปลดล็อกการ์ดโฮโลแกรมพิเศษ!
            </p>
            <button type="button" class="btn-ghost" id="holoOpenBookBtn" style="min-height:44px;padding:8px 18px;font-size:13px;">
              เปิดสมุดตั๋วดูสถานีที่ยังขาด
            </button>
          </div>
        `;
        document.getElementById("holoOpenBookBtn")?.addEventListener("click", () => {
          openAccessibleModal(document.getElementById("ticketBookDrawer"));
        });
        return;
      }

      // ปลดล็อกการ์ดโฮโลแกรม 3D เอียงตามเมาส์/นิ้ว
      const top1 = DATA.topWorks[0];
      host.innerHTML = `
        <div class="holo-card-stage">
          <div class="holo-card" id="holoCard" aria-label="การ์ดโฮโลแกรมพิเศษสะสมครบ 12 สถานี ลากนิ้วหรือขยับเมาส์เพื่อเอียงการ์ด">
            <div class="holo-sheen" aria-hidden="true"></div>
            <div class="holo-card-inner">
              <div class="eyebrow-mono">★ ALL 12 STATIONS COMPLETE ★</div>
              <h3 style="font-family:var(--font-head);font-size:22px;font-weight:800;margin:8px 0 4px;">
                ${escapeHtml(DATA.profile.name)} · 2026
              </h3>
              <p style="font-size:12.5px;color:rgba(255,248,236,0.9);margin:0 0 10px;">
                ${escapeHtml(top1 ? top1.title : DATA.profile.songTheme)}
              </p>
              <div style="font-family:var(--font-mono);font-size:11px;padding:5px 12px;border-radius:999px;display:inline-block;background:rgba(16,15,34,0.45);border:1px solid rgba(255,232,186,0.5);">
                GOLD PASSENGER · 12/12 STAMPS
              </div>
              <p style="font-size:11px;color:rgba(255,245,230,0.75);margin:10px 0 0;">ขยับเมาส์หรือลากนิ้วบนการ์ดเพื่อชมแสงโฮโลแกรม</p>
            </div>
          </div>
        </div>
      `;
      bindHoloCardTilt(document.getElementById("holoCard"));
    }

    function bindHoloCardTilt(card) {
      if (!card || prefersReducedMotion()) return;
      const updateTilt = (clientX, clientY) => {
        const rect = card.getBoundingClientRect();
        const px = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
        const py = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
        const ry = (px - 0.5) * 20;
        const rx = (0.5 - py) * 18;
        card.style.setProperty("--mx", `${(px * 100).toFixed(1)}%`);
        card.style.setProperty("--my", `${(py * 100).toFixed(1)}%`);
        card.style.setProperty("--rx", `${rx.toFixed(1)}deg`);
        card.style.setProperty("--ry", `${ry.toFixed(1)}deg`);
      };
      const resetTilt = () => {
        card.style.setProperty("--mx", "50%");
        card.style.setProperty("--my", "50%");
        card.style.setProperty("--rx", "0deg");
        card.style.setProperty("--ry", "0deg");
      };
      card.addEventListener("pointermove", (e) => updateTilt(e.clientX, e.clientY));
      card.addEventListener("pointerleave", resetTilt);
      card.addEventListener("pointerup", resetTilt);
    }

    function init() {
      load();
      applyInitialVisuals();
      const drawer = document.getElementById("ticketBookDrawer");
      document.getElementById("ticketBookBtn")?.addEventListener("click", () => {
        openAccessibleModal(drawer);
      });
      document.getElementById("ticketBookCloseBtn")?.addEventListener("click", closeAllModals);
      drawer?.addEventListener("click", (e) => {
        if (e.target === drawer) closeAllModals();
      });
      drawer?.addEventListener("keydown", (e) => {
        trapFocusInModal(drawer, e);
        if (e.key === "Escape") closeAllModals();
      });
    }

    return { init, collect, getCount: () => collected.size };
  })();

  /* ==========================================================================
     เฟส D — 1) ตัวควบคุมไฮไลต์รีล (สลับอัตโนมัติทุก 2.6 วิ เฉพาะเมื่ออยู่ในจอ)
     ========================================================================== */
  const HighlightReelController = (() => {
    const SLIDE_MS = 2600;
    let current = 0;
    let inView = false;
    let userPaused = false;
    let elapsed = 0;
    let lastTs = performance.now();

    function getSlides() {
      return Array.from(document.querySelectorAll("#reelSlides .reel-slide"));
    }

    function showSlide(nextIdx) {
      const slides = getSlides();
      if (slides.length === 0) return;
      current = (nextIdx + slides.length) % slides.length;
      elapsed = 0;

      slides.forEach((s, i) => {
        const isAct = i === current;
        s.classList.toggle("active", isAct);
        const vid = s.querySelector("video");
        if (vid) {
          if (isAct && inView && !userPaused && !prefersReducedMotion()) {
            vid.currentTime = 0;
            vid.play().catch(() => {});
          } else {
            vid.pause();
          }
        }
      });

      const active = slides[current];
      const mEl = document.getElementById("reelCaptionMonth");
      const tEl = document.getElementById("reelCaptionTitle");
      if (mEl) mEl.textContent = active.dataset.reelMonth || "";
      if (tEl) tEl.textContent = active.dataset.reelTitle || "";
      updateProgress(0);
    }

    function updateProgress(ratio) {
      document.querySelectorAll("[data-reel-seg]").forEach((seg, i) => {
        const fill = seg.querySelector(".reel-seg-fill");
        if (!fill) return;
        if (i < current) {
          seg.classList.add("done");
          fill.style.transform = "scaleX(1)";
        } else if (i === current) {
          seg.classList.remove("done");
          fill.style.transform = `scaleX(${Math.max(0, Math.min(1, ratio)).toFixed(3)})`;
        } else {
          seg.classList.remove("done");
          fill.style.transform = "scaleX(0)";
        }
      });
    }

    function syncPauseBtn() {
      const btn = document.getElementById("reelPlayPauseBtn");
      const pSvg = document.getElementById("reelPauseSvg");
      const plSvg = document.getElementById("reelPlaySvg");
      if (!btn) return;
      btn.setAttribute("aria-pressed", String(userPaused));
      if (pSvg) pSvg.style.display = userPaused ? "none" : "block";
      if (plSvg) plSvg.style.display = userPaused ? "block" : "none";
    }

    function tick(now) {
      const dt = Math.min(50, now - lastTs);
      lastTs = now;
      if (inView && !userPaused && !document.hidden && !prefersReducedMotion()) {
        elapsed += dt;
        updateProgress(elapsed / SLIDE_MS);
        if (elapsed >= SLIDE_MS) {
          showSlide(current + 1);
        }
      }
      requestAnimationFrame(tick);
    }

    function init() {
      if (prefersReducedMotion()) {
        userPaused = true;
        syncPauseBtn();
      }
      document.getElementById("reelPrevBtn")?.addEventListener("click", () => showSlide(current - 1));
      document.getElementById("reelNextBtn")?.addEventListener("click", () => showSlide(current + 1));
      document.getElementById("reelPlayPauseBtn")?.addEventListener("click", () => {
        userPaused = !userPaused;
        syncPauseBtn();
        showSlide(current);
      });
      showSlide(0);
      lastTs = performance.now();
      requestAnimationFrame(tick);
    }

    function setInView(flag) {
      inView = Boolean(flag);
      if (inView) showSlide(current);
      else getSlides().forEach(s => s.querySelector("video")?.pause());
    }

    return { init, setInView };
  })();

  // แบ่งข้อความตั๋วลับออกเป็นบรรทัดอ่านสวยโดยคงเนื้อความเดิมครบทุกตัวอักษร (ห้ามพิมพ์ทีละตัว)
  function splitSecretMessageIntoLines(rawText) {
    const explicit = String(rawText || "").split(/\n+/).map(s => s.trim()).filter(Boolean);
    if (explicit.length > 1) return explicit;
    // แบ่งตามวรรค/เครื่องหมายคำพูดให้เผยทีละบรรทัดอย่างนุ่มนวล โดยไม่ตัดหรือแก้คำเดิมเลย
    const parts = rawText.split(/(?<=[!:”])\s+|\s+(?=“|ไม่ว่าจะ|และพวกเรา)/).map(s => s.trim()).filter(Boolean);
    return parts.length > 0 ? parts : [rawText];
  }

  /* ==========================================================================
     11) ผูกเหตุการณ์ปุ่มควบคุมทั้งหมดและเริ่มต้นระบบ
     ========================================================================== */
  function bindGlobalUi() {
    document.getElementById("heroStartBtn")?.addEventListener("click", () => {
      JourneyController.jumpToStop(1);
    });
    document.getElementById("heroCruiseBtn")?.addEventListener("click", () => {
      JourneyController.toggleAutoCruise();
    });
    document.getElementById("autoScrollBtn")?.addEventListener("click", () => {
      JourneyController.toggleAutoCruise();
    });
    document.getElementById("soundBtn")?.addEventListener("click", () => {
      const on = SoundEngine.setEnabled(!SoundEngine.isEnabled());
      showToast(on ? "เปิดเสียงเอฟเฟกต์รถไฟแล้ว" : "ปิดเสียงเอฟเฟกต์แล้ว");
    });

    // Easter Egg: แตะระฆังสถานี 5 ครั้ง
    let bellCount = 0;
    let bellTimer = null;
    const bellBtn = document.getElementById("whistleBtn");
    const openSecret = () => {
      const linesHost = document.getElementById("secretMessageLines");
      if (linesHost) {
        const lines = splitSecretMessageIntoLines(DATA.secretMessage);
        linesHost.innerHTML = lines.map((line, idx) =>
          `<span class="secret-line" style="--sdelay:${260 + idx * 320}ms;">${escapeHtml(line)}</span>`
        ).join("");
      }
      const modal = document.getElementById("secretModal");
      modal?.classList.remove("closing-fade");
      openAccessibleModal(modal);
    };

    bellBtn?.addEventListener("click", () => {
      bellCount += 1;
      bellBtn.classList.remove("ping");
      void bellBtn.offsetWidth;
      bellBtn.classList.add("ping");
      SoundEngine.playChime(true);
      if (bellTimer) clearTimeout(bellTimer);
      bellTimer = setTimeout(() => { bellCount = 0; }, 4000);

      if (bellCount >= CONFIG.whistleTapTarget) {
        bellCount = 0;
        SoundEngine.playWhistle();
        openSecret();
      } else if (bellCount >= 2) {
        showToast(`แตะระฆังอีก ${CONFIG.whistleTapTarget - bellCount} ครั้งเพื่อปลดล็อกตั๋วลับ`);
      }
    });

    document.getElementById("openSecretBtn")?.addEventListener("click", openSecret);
    document.getElementById("mosaicSecretBtn")?.addEventListener("click", openSecret);
    document.getElementById("replayBtn")?.addEventListener("click", () => {
      JourneyController.stopAutoCruise(true);
      JourneyController.jumpToStop(0);
    });
    document.getElementById("shareBtn")?.addEventListener("click", handleShare);

    // เลือกภาพสถานีสำหรับ Ticket Card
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

    // ปิดโมดัลด้วยปุ่ม / นอกกรอบ / Esc (รองรับกด Esc จากทุกจุดทั่วหน้าต่าง) + Focus Trap
    document.getElementById("modalCloseBtn")?.addEventListener("click", closeAllModals);
    document.getElementById("secretCloseBtn")?.addEventListener("click", closeAllModals);
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && document.querySelector(".modal-backdrop.open, .lightbox-backdrop.open, .drawer-backdrop.open")) {
        e.preventDefault();
        closeAllModals();
      }
    });
    document.querySelectorAll(".modal-backdrop").forEach(modal => {
      modal.addEventListener("click", (e) => {
        if (e.target === modal) closeAllModals();
      });
      modal.addEventListener("keydown", (e) => {
        trapFocusInModal(modal, e);
      });
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    // ตรวจอุปกรณ์ประหยัดเน็ต/สเปกเบาเพื่อลดชั้นเอฟเฟกต์ให้ลื่นใกล้ 60fps
    if (isSaveDataEnabled() || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4 && window.innerWidth < 1024)) {
      document.body.classList.add("reduced-effects");
    }

    renderAllSections();
    PlaceholderCanvasEngine.initAll();
    StampCollector.init();
    JourneyController.init();
    HighlightReelController.init();
    initManagedVideos();
    Lightbox.init();
    bindGlobalUi();
    BoardingIntro.init();
    PoleShadowScheduler.init();
  });
})();
