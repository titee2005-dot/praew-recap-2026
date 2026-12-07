/* ============================================================================
   js/admin.js — ตัวควบคุมหน้าแอดมินจัดการรูปภาพ แพรว BNK48 Year in Review 2026
   - อัปโหลดรูปหลายใบพร้อมกัน / ลากวาง (Drag & Drop) / บีบอัดอัตโนมัติลง IndexedDB
   - คลิกบนรูปเพื่อตั้งจุดโฟกัสใบหน้า (focalPoint x%, y%) แบบเรียลไทม์
   - เรียงลำดับรูป, ลบรูป, คืนค่าภาพตัวอย่าง, สำรอง/นำเข้า JSON, และส่งออก data.js + รูปสำหรับ Vercel
   ============================================================================ */

(() => {
  "use strict";

  const Store = window.PraewMediaStore;
  const DATA = window.YEAR_REVIEW_DATA;
  const MEDIA_CFG = window.PRAEW_MEDIA_CONFIG;
  const MONTH_META = window.MONTH_META;

  // เก็บสำเนาเริ่มต้นของภาพตัวอย่างไว้เผื่อผู้ใช้กดรีเซ็ต
  const DEFAULT_HERO = {
    src: MEDIA_CFG.hero.poster || "assets/photos/sample-hero.svg",
    focalPoint: { ...(MEDIA_CFG.hero.focalPoint || { x: 50, y: 36 }) },
    alt: MEDIA_CFG.hero.alt || "ภาพหน้าแรก แพรว BNK48 2026"
  };

  const DEFAULT_STATIONS = MONTH_META.map((meta) => {
    const monthEvents = (DATA.events || []).filter(e => Number(e.month) === meta.num);
    const featured = monthEvents.find(e => e.featured) || monthEvents[0] || null;
    const photos = [];
    monthEvents.forEach(ev => {
      if (Array.isArray(ev.photos)) {
        ev.photos.forEach(p => {
          if (p && p.src) {
            photos.push({
              src: p.src,
              alt: p.alt || `${DATA.profile.name} — ${ev.title}`,
              focalPoint: { ...(p.focalPoint || ev.focalPoint || { x: 50, y: 34 }) },
              isCustom: false
            });
          }
        });
      }
    });
    if (photos.length === 0 && Array.isArray(meta.samplePhotos)) {
      meta.samplePhotos.forEach(p => {
        photos.push({
          src: p.src,
          alt: p.alt || `สถานี${meta.name}`,
          focalPoint: { ...(p.focalPoint || { x: 50, y: 34 }) },
          isCustom: false
        });
      });
    }
    return {
      monthNum: meta.num,
      slotKey: `station-${String(meta.num).padStart(2, "0")}`,
      meta,
      featuredTitle: featured ? featured.title : `สถานีพักผ่อน (${meta.name})`,
      eventCount: monthEvents.length,
      defaultPhotos: photos
    };
  });

  const DEFAULT_TOP_WORKS = (DATA.topWorks || []).map(w => ({
    rank: w.rank,
    slotKey: `top-${w.rank}`,
    title: w.title,
    date: w.date,
    defaultSrc: w.image || "assets/photos/sample-10-oct-01.svg",
    defaultFocal: { ...(w.focalPoint || { x: 50, y: 34 }) }
  }));

  let savedMap = new Map();
  let activeFilter = "all";
  let toastTimer = null;

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function showToast(msg) {
    const el = document.getElementById("admToast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2800);
  }

  async function reloadSavedMap() {
    const all = await Store.getAllSlots();
    savedMap = new Map(all.map(item => [item.slotKey, item]));
  }

  async function refreshStats() {
    let customPhotoCount = 0;
    let customSlotCount = 0;

    const heroSaved = savedMap.get("hero");
    if (heroSaved && heroSaved.src) {
      customPhotoCount += 1;
      customSlotCount += 1;
    }

    DEFAULT_STATIONS.forEach(st => {
      const saved = savedMap.get(st.slotKey);
      if (saved && Array.isArray(saved.photos) && saved.photos.length > 0) {
        const customs = saved.photos.filter(p => p.isCustom !== false);
        if (customs.length > 0) {
          customPhotoCount += customs.length;
          customSlotCount += 1;
        }
      }
    });

    DEFAULT_TOP_WORKS.forEach(tw => {
      const saved = savedMap.get(tw.slotKey);
      if (saved && saved.src) {
        customPhotoCount += 1;
        customSlotCount += 1;
      }
    });

    const bytes = await Store.estimateStorageBytes();
    const mb = (bytes / (1024 * 1024)).toFixed(2);
    document.getElementById("statCustomPhotos").textContent = String(customPhotoCount);
    document.getElementById("statCustomSlots").textContent = `${customSlotCount} / 16`;
    document.getElementById("statStorageUsed").textContent = `${mb} MB`;
  }

  // ช่วยผูก Drag & Drop ให้การ์ดแต่ละจุด
  function bindDropzone(cardEl, onFiles) {
    ["dragenter", "dragover"].forEach(ev => {
      cardEl.addEventListener(ev, (e) => {
        e.preventDefault();
        cardEl.classList.add("drag-over");
      });
    });
    ["dragleave", "drop"].forEach(ev => {
      cardEl.addEventListener(ev, (e) => {
        e.preventDefault();
        cardEl.classList.remove("drag-over");
      });
    });
    cardEl.addEventListener("drop", (e) => {
      const files = Array.from(e.dataTransfer?.files || []).filter(f => f.type.startsWith("image/"));
      if (files.length > 0) onFiles(files);
    });
  }

  // ช่วยผูกการคลิกตั้งจุดโฟกัสใบหน้าบนภาพพรีวิว
  function bindFocalClick(stageEl, onPick) {
    stageEl.addEventListener("click", (e) => {
      const rect = stageEl.getBoundingClientRect();
      const x = Math.max(5, Math.min(95, Math.round(((e.clientX - rect.left) / rect.width) * 100)));
      const y = Math.max(5, Math.min(95, Math.round(((e.clientY - rect.top) / rect.height) * 100)));
      const dot = stageEl.querySelector(".focal-dot");
      const img = stageEl.querySelector("img");
      const hint = stageEl.querySelector(".focal-hint");
      if (dot) { dot.style.left = `${x}%`; dot.style.top = `${y}%`; }
      if (img) img.style.objectPosition = `${x}% ${y}%`;
      if (hint) hint.textContent = `โฟกัส ${x}%, ${y}%`;
      onPick({ x, y });
    });
  }

  /* ============================ 1) HERO SLOT ============================ */
  function renderHeroSlot() {
    const host = document.getElementById("heroSlotHost");
    const saved = savedMap.get("hero");
    const isCustom = Boolean(saved && saved.src);
    const src = isCustom ? saved.src : DEFAULT_HERO.src;
    const fp = (saved && saved.focalPoint) || DEFAULT_HERO.focalPoint;

    host.innerHTML = `
      <div class="hero-slot-card" id="heroCard">
        <div class="card-topbar">
          <div class="station-badge-row">
            <span class="st-code" style="background:var(--gold);">HERO</span>
            <span class="st-name">ชานชาลาต้นทาง · ภาพปกเต็มจอ</span>
          </div>
          <span class="status-tag ${isCustom ? "custom" : ""}">${isCustom ? "ใช้รูปที่อัปโหลดแล้ว" : "ภาพตัวอย่าง"}</span>
        </div>

        <div class="hero-slot-layout">
          <div class="focal-stage" id="heroFocalStage" title="คลิกบนภาพเพื่อตั้งจุดโฟกัสใบหน้า">
            <img src="${escapeHtml(src)}" alt="ตัวอย่างภาพหน้าแรก" style="object-position:${fp.x}% ${fp.y}%;" />
            <span class="focal-dot" style="left:${fp.x}%;top:${fp.y}%;"></span>
            <span class="focal-hint">คลิกตั้งจุดโฟกัส · ${fp.x}%, ${fp.y}%</span>
          </div>

          <div style="display:flex;flex-direction:column;gap:12px;">
            <p class="card-event-title" style="margin:0;">
              ภาพนี้จะแสดงเต็มหน้าจอในฉากเปิด <strong>“แพรว 2026”</strong> รองรับทั้งแนวนอนและแนวตั้ง —
              คลิกตรงใบหน้าแพรวบนภาพด้านซ้ายเพื่อกำหนดจุดโฟกัสไม่ให้โดนครอปบนมือถือครับ
            </p>
            <div class="dropzone-bar">
              <span class="dropzone-text">ลากรูปมาวาง หรือกดเลือกไฟล์ (.jpg, .png, .webp)</span>
              <div class="dropzone-actions">
                <label class="adm-btn primary" for="heroFileInput" style="cursor:pointer;">เปลี่ยนภาพหน้าแรก</label>
                <input type="file" id="heroFileInput" accept="image/*" hidden />
                ${isCustom ? `<button type="button" class="adm-btn danger" id="heroResetBtn">คืนภาพตัวอย่าง</button>` : ""}
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    const handleHeroFile = async (files) => {
      try {
        showToast("กำลังบีบอัดและบันทึกภาพหน้าแรก...");
        const compressed = await Store.compressImageFile(files[0]);
        await Store.saveSlot({
          slotKey: "hero",
          src: compressed.dataUrl,
          focalPoint: fp,
          filename: "custom-hero.jpg",
          isCustom: true
        });
        await reloadSavedMap();
        renderHeroSlot();
        await refreshStats();
        showToast("บันทึกภาพหน้าแรกแล้ว! เปิดหน้าเว็บหลักเพื่อดูผลได้เลย");
      } catch (err) {
        showToast(`อัปโหลดไม่สำเร็จ: ${err.message}`);
      }
    };

    document.getElementById("heroFileInput")?.addEventListener("change", (e) => {
      if (e.target.files?.length) handleHeroFile(e.target.files);
    });
    document.getElementById("heroResetBtn")?.addEventListener("click", async () => {
      await Store.deleteSlot("hero");
      await reloadSavedMap();
      renderHeroSlot();
      await refreshStats();
      showToast("คืนภาพตัวอย่างหน้าแรกแล้ว");
    });

    bindDropzone(document.getElementById("heroCard"), handleHeroFile);
    bindFocalClick(document.getElementById("heroFocalStage"), async (nextFp) => {
      if (isCustom) {
        await Store.saveSlot({ ...saved, focalPoint: nextFp });
        await reloadSavedMap();
        showToast(`อัปเดตจุดโฟกัสหน้าแรกเป็น ${nextFp.x}%, ${nextFp.y}%`);
      } else {
        showToast("อัปโหลดรูปจริงก่อน แล้วคลิกตั้งจุดโฟกัสใบหน้าได้เลยครับ");
      }
    });
  }

  /* ============================ 2) 12 STATIONS ============================ */
  function renderStationsGrid() {
    const host = document.getElementById("stationsGridHost");
    const cardsHtml = DEFAULT_STATIONS.map(st => {
      const saved = savedMap.get(st.slotKey);
      const hasCustom = Boolean(saved && Array.isArray(saved.photos) && saved.photos.some(p => p.isCustom !== false));
      if (activeFilter === "custom" && !hasCustom) return "";
      if (activeFilter === "sample" && hasCustom) return "";

      const photos = (saved && Array.isArray(saved.photos) && saved.photos.length > 0)
        ? saved.photos
        : st.defaultPhotos;
      const numStr = String(st.monthNum).padStart(2, "0");

      return `
        <article class="station-admin-card" data-station-card="${st.slotKey}">
          <div class="card-topbar">
            <div class="station-badge-row">
              <span class="st-code" style="background:${st.meta.accent};">ST.${numStr}</span>
              <span class="st-name">สถานี${escapeHtml(st.meta.name)}</span>
              <span class="status-tag ${hasCustom ? "custom" : ""}">
                ${hasCustom ? `อัปโหลดแล้ว ${photos.length} รูป` : `ภาพตัวอย่าง (${photos.length} รูป)`}
              </span>
            </div>
            <a href="index.html#station-${numStr}" class="mini-link">ดูสถานี ↗</a>
          </div>
          <p class="card-event-title">${escapeHtml(st.featuredTitle)} · ท่าเปลี่ยนภาพ: <code>${escapeHtml(st.meta.storyMode)}</code></p>

          <div class="station-photos-grid">
            ${photos.map((p, pIdx) => {
              const fp = p.focalPoint || { x: 50, y: 34 };
              return `
                <div class="photo-item-card" data-photo-wrap="${st.slotKey}" data-photo-idx="${pIdx}">
                  <div class="focal-stage" data-station-focal="${st.slotKey}" data-photo-idx="${pIdx}" title="คลิกที่ใบหน้าแพรวเพื่อตั้งจุดโฟกัส">
                    <img src="${escapeHtml(p.src)}" alt="${escapeHtml(p.alt || st.meta.name)}" style="object-position:${fp.x}% ${fp.y}%;" />
                    <span class="focal-dot" style="left:${fp.x}%;top:${fp.y}%;"></span>
                    <span class="focal-hint">#${pIdx + 1} · ${fp.x}%,${fp.y}%</span>
                  </div>
                  <div class="photo-item-controls">
                    <span style="font-family:var(--font-mono);font-size:10px;color:${p.isCustom ? "#8bf0c2" : "var(--dim)"};">
                      ${p.isCustom ? "รูปจริง" : "ตัวอย่าง"}
                    </span>
                    <div style="display:flex;gap:3px;">
                      <button type="button" class="tiny-btn" data-move-left="${st.slotKey}:${pIdx}" ${pIdx === 0 || !hasCustom ? "disabled" : ""} title="เลื่อนไปก่อนหน้า">◀</button>
                      <button type="button" class="tiny-btn" data-move-right="${st.slotKey}:${pIdx}" ${pIdx === photos.length - 1 || !hasCustom ? "disabled" : ""} title="เลื่อนไปถัดไป">▶</button>
                      <button type="button" class="tiny-btn del" data-del-photo="${st.slotKey}:${pIdx}" ${!hasCustom ? "disabled" : ""} title="ลบรูปนี้">✕</button>
                    </div>
                  </div>
                </div>
              `;
            }).join("")}
          </div>

          <div class="dropzone-bar">
            <span class="dropzone-text">ลากรูปมาวาง หรือเลือกได้หลายรูปพร้อมกัน (แนะนำ 2–4 รูป/สถานี)</span>
            <div class="dropzone-actions">
              <label class="adm-btn primary" for="input-${st.slotKey}" style="cursor:pointer;">+ เพิ่มรูปสถานี${escapeHtml(st.meta.short)}</label>
              <input type="file" id="input-${st.slotKey}" data-station-input="${st.slotKey}" accept="image/*" multiple hidden />
              ${hasCustom ? `<button type="button" class="adm-btn danger" data-reset-station="${st.slotKey}">คืนตัวอย่าง</button>` : ""}
            </div>
          </div>
        </article>
      `;
    }).join("");

    host.innerHTML = cardsHtml || `<div class="overview-card" style="text-align:center;color:var(--dim);">ไม่มีสถานีที่ตรงกับตัวกรองนี้</div>`;

    // ผูก event ให้ทุกการ์ดสถานี
    DEFAULT_STATIONS.forEach(st => {
      const cardEl = host.querySelector(`[data-station-card="${st.slotKey}"]`);
      if (!cardEl) return;

      const handleStationFiles = async (fileList) => {
        const files = Array.from(fileList).filter(f => f.type.startsWith("image/"));
        if (files.length === 0) return;
        try {
          showToast(`กำลังบีบอัด ${files.length} รูปสำหรับสถานี${st.meta.name}...`);
          const saved = savedMap.get(st.slotKey);
          // ถ้าย้งไม่มีรูปจริงมาก่อน ให้แทนที่ภาพตัวอย่างด้วยรูปจริงชุดแรกทันที ถ้ามีอยู่แล้วให้ต่อท้าย
          const existingCustom = (saved && Array.isArray(saved.photos))
            ? saved.photos.filter(p => p.isCustom !== false)
            : [];

          const nextPhotos = [...existingCustom];
          for (let i = 0; i < files.length; i++) {
            const comp = await Store.compressImageFile(files[i]);
            const seq = String(nextPhotos.length + 1).padStart(2, "0");
            nextPhotos.push({
              id: `${st.slotKey}-${Date.now()}-${i}`,
              src: comp.dataUrl,
              alt: `${DATA.profile.name} — สถานี${st.meta.name} (${seq})`,
              focalPoint: { x: 50, y: 28 },
              filename: `custom-${st.meta.code}-${seq}.jpg`,
              isCustom: true
            });
          }

          await Store.saveSlot({ slotKey: st.slotKey, photos: nextPhotos });
          await reloadSavedMap();
          renderStationsGrid();
          await refreshStats();
          showToast(`เพิ่ม ${files.length} รูปในสถานี${st.meta.name} เรียบร้อยแล้ว!`);
        } catch (err) {
          showToast(`อัปโหลดไม่สำเร็จ: ${err.message}`);
        }
      };

      cardEl.querySelector(`[data-station-input="${st.slotKey}"]`)?.addEventListener("change", (e) => {
        if (e.target.files?.length) handleStationFiles(e.target.files);
      });
      cardEl.querySelector(`[data-reset-station="${st.slotKey}"]`)?.addEventListener("click", async () => {
        await Store.deleteSlot(st.slotKey);
        await reloadSavedMap();
        renderStationsGrid();
        await refreshStats();
        showToast(`คืนภาพตัวอย่างสถานี${st.meta.name}แล้ว`);
      });

      bindDropzone(cardEl, handleStationFiles);

      // จิ้มจุดโฟกัสใบหน้าของแต่ละรูปในสถานี
      cardEl.querySelectorAll(`[data-station-focal="${st.slotKey}"]`).forEach(stageEl => {
        const pIdx = Number(stageEl.dataset.photoIdx);
        bindFocalClick(stageEl, async (nextFp) => {
          const saved = savedMap.get(st.slotKey);
          if (!saved || !Array.isArray(saved.photos) || !saved.photos[pIdx]) {
            showToast("อัปโหลดรูปจริงก่อน แล้วคลิกจิ้มใบหน้าแพรวเพื่อตั้งจุดโฟกัสได้ทันทีครับ");
            return;
          }
          saved.photos[pIdx].focalPoint = nextFp;
          await Store.saveSlot(saved);
          await reloadSavedMap();
          showToast(`บันทึกจุดโฟกัสรูป #${pIdx + 1} (${nextFp.x}%, ${nextFp.y}%)`);
        });
      });

      // เลื่อนลำดับ & ลบรูป
      cardEl.querySelectorAll("[data-move-left]").forEach(btn => {
        btn.addEventListener("click", async () => {
          const idx = Number(btn.dataset.moveLeft.split(":")[1]);
          const saved = savedMap.get(st.slotKey);
          if (!saved || idx <= 0) return;
          [saved.photos[idx - 1], saved.photos[idx]] = [saved.photos[idx], saved.photos[idx - 1]];
          await Store.saveSlot(saved);
          await reloadSavedMap();
          renderStationsGrid();
        });
      });
      cardEl.querySelectorAll("[data-move-right]").forEach(btn => {
        btn.addEventListener("click", async () => {
          const idx = Number(btn.dataset.moveRight.split(":")[1]);
          const saved = savedMap.get(st.slotKey);
          if (!saved || idx >= saved.photos.length - 1) return;
          [saved.photos[idx + 1], saved.photos[idx]] = [saved.photos[idx], saved.photos[idx + 1]];
          await Store.saveSlot(saved);
          await reloadSavedMap();
          renderStationsGrid();
        });
      });
      cardEl.querySelectorAll("[data-del-photo]").forEach(btn => {
        btn.addEventListener("click", async () => {
          const idx = Number(btn.dataset.delPhoto.split(":")[1]);
          const saved = savedMap.get(st.slotKey);
          if (!saved) return;
          saved.photos.splice(idx, 1);
          if (saved.photos.length === 0) await Store.deleteSlot(st.slotKey);
          else await Store.saveSlot(saved);
          await reloadSavedMap();
          renderStationsGrid();
          await refreshStats();
          showToast("ลบรูปเรียบร้อยแล้ว");
        });
      });
    });
  }

  /* ============================ 3) TOP 3 WORKS ============================ */
  function renderTopWorksGrid() {
    const host = document.getElementById("topWorksGridHost");
    host.innerHTML = DEFAULT_TOP_WORKS.map(tw => {
      const saved = savedMap.get(tw.slotKey);
      const isCustom = Boolean(saved && saved.src);
      const src = isCustom ? saved.src : tw.defaultSrc;
      const fp = (saved && saved.focalPoint) || tw.defaultFocal;

      return `
        <article class="topwork-admin-card" data-top-card="${tw.slotKey}">
          <div class="card-topbar">
            <div class="station-badge-row">
              <span class="st-code" style="background:var(--gold);">TOP #${tw.rank}</span>
              <span class="status-tag ${isCustom ? "custom" : ""}">${isCustom ? "รูปจริงแล้ว" : "ภาพตัวอย่าง"}</span>
            </div>
          </div>
          <p class="card-event-title"><strong>${escapeHtml(tw.title)}</strong></p>

          <div class="focal-stage" data-top-focal="${tw.slotKey}" style="margin-bottom:12px;" title="คลิกเพื่อตั้งจุดโฟกัสใบหน้า">
            <img src="${escapeHtml(src)}" alt="${escapeHtml(tw.title)}" style="object-position:${fp.x}% ${fp.y}%;" />
            <span class="focal-dot" style="left:${fp.x}%;top:${fp.y}%;"></span>
            <span class="focal-hint">โฟกัส ${fp.x}%, ${fp.y}%</span>
          </div>

          <div class="dropzone-bar">
            <div class="dropzone-actions" style="width:100%;justify-content:space-between;">
              <label class="adm-btn primary" for="input-${tw.slotKey}" style="cursor:pointer;flex:1;">อัปโหลดรูป #${tw.rank}</label>
              <input type="file" id="input-${tw.slotKey}" data-top-input="${tw.slotKey}" accept="image/*" hidden />
              ${isCustom ? `<button type="button" class="adm-btn danger" data-reset-top="${tw.slotKey}">คืนตัวอย่าง</button>` : ""}
            </div>
          </div>
        </article>
      `;
    }).join("");

    DEFAULT_TOP_WORKS.forEach(tw => {
      const cardEl = host.querySelector(`[data-top-card="${tw.slotKey}"]`);
      if (!cardEl) return;

      const handleFile = async (files) => {
        try {
          showToast(`กำลังบันทึกรูปอันดับ #${tw.rank}...`);
          const comp = await Store.compressImageFile(files[0]);
          await Store.saveSlot({
            slotKey: tw.slotKey,
            src: comp.dataUrl,
            focalPoint: { x: 50, y: 28 },
            filename: `custom-top-${tw.rank}.jpg`,
            isCustom: true
          });
          await reloadSavedMap();
          renderTopWorksGrid();
          await refreshStats();
          showToast(`บันทึกรูป Top #${tw.rank} เรียบร้อย!`);
        } catch (err) {
          showToast(`อัปโหลดไม่สำเร็จ: ${err.message}`);
        }
      };

      cardEl.querySelector(`[data-top-input="${tw.slotKey}"]`)?.addEventListener("change", (e) => {
        if (e.target.files?.length) handleFile(e.target.files);
      });
      cardEl.querySelector(`[data-reset-top="${tw.slotKey}"]`)?.addEventListener("click", async () => {
        await Store.deleteSlot(tw.slotKey);
        await reloadSavedMap();
        renderTopWorksGrid();
        await refreshStats();
        showToast(`คืนภาพตัวอย่าง Top #${tw.rank} แล้ว`);
      });

      bindDropzone(cardEl, handleFile);
      bindFocalClick(cardEl.querySelector(`[data-top-focal="${tw.slotKey}"]`), async (nextFp) => {
        const saved = savedMap.get(tw.slotKey);
        if (!saved) {
          showToast("อัปโหลดรูปจริงก่อน แล้วคลิกตั้งจุดโฟกัสได้เลยครับ");
          return;
        }
        await Store.saveSlot({ ...saved, focalPoint: nextFp });
        await reloadSavedMap();
        showToast(`บันทึกจุดโฟกัส Top #${tw.rank} (${nextFp.x}%, ${nextFp.y}%)`);
      });
    });
  }

  /* ============================ 4) EXPORT FOR VERCEL ============================ */
  function collectCustomFilesForDeploy() {
    const files = [];
    const heroSaved = savedMap.get("hero");
    if (heroSaved && heroSaved.src) {
      files.push({ filename: "custom-hero.jpg", dataUrl: heroSaved.src, label: "Hero หน้าแรก" });
    }
    DEFAULT_STATIONS.forEach(st => {
      const saved = savedMap.get(st.slotKey);
      if (saved && Array.isArray(saved.photos)) {
        saved.photos.forEach((p, idx) => {
          if (p.isCustom !== false && p.src) {
            const fn = p.filename || `custom-${st.meta.code}-${String(idx + 1).padStart(2, "0")}.jpg`;
            files.push({ filename: fn, dataUrl: p.src, label: `สถานี${st.meta.name} #${idx + 1}` });
          }
        });
      }
    });
    DEFAULT_TOP_WORKS.forEach(tw => {
      const saved = savedMap.get(tw.slotKey);
      if (saved && saved.src) {
        files.push({ filename: `custom-top-${tw.rank}.jpg`, dataUrl: saved.src, label: `Top #${tw.rank}` });
      }
    });
    return files;
  }

  function buildUpdatedDataJsSource() {
    const clonedCfg = JSON.parse(JSON.stringify(window.PRAEW_CONFIG));
    const clonedMedia = JSON.parse(JSON.stringify(window.PRAEW_MEDIA_CONFIG));
    const clonedMeta = JSON.parse(JSON.stringify(window.MONTH_META));
    const clonedCats = JSON.parse(JSON.stringify(window.CATEGORY_META));
    const clonedData = JSON.parse(JSON.stringify(window.YEAR_REVIEW_DATA));

    const heroSaved = savedMap.get("hero");
    if (heroSaved && heroSaved.src) {
      clonedMedia.hero.poster = "assets/photos/custom-hero.jpg";
      if (heroSaved.focalPoint) clonedMedia.hero.focalPoint = heroSaved.focalPoint;
    }

    DEFAULT_STATIONS.forEach((st, idx) => {
      const saved = savedMap.get(st.slotKey);
      if (saved && Array.isArray(saved.photos) && saved.photos.length > 0) {
        const mapped = saved.photos.map((p, pIdx) => ({
          src: p.isCustom !== false
            ? `assets/photos/${p.filename || `custom-${st.meta.code}-${String(pIdx + 1).padStart(2, "0")}.jpg`}`
            : p.src,
          alt: p.alt || `${clonedData.profile.name} — สถานี${st.meta.name}`,
          focalPoint: p.focalPoint || { x: 50, y: 28 }
        }));
        const monthEvents = clonedData.events.filter(ev => Number(ev.month) === st.monthNum);
        const feat = monthEvents.find(ev => ev.featured) || monthEvents[0];
        if (feat) {
          monthEvents.forEach(ev => { ev.photos = []; ev.image = ""; });
          feat.photos = mapped;
        } else {
          clonedMeta[idx].samplePhotos = mapped;
        }
      }
    });

    DEFAULT_TOP_WORKS.forEach(tw => {
      const saved = savedMap.get(tw.slotKey);
      if (saved && saved.src) {
        const target = clonedData.topWorks.find(w => Number(w.rank) === tw.rank);
        if (target) {
          target.image = `assets/photos/custom-top-${tw.rank}.jpg`;
          if (saved.focalPoint) target.focalPoint = saved.focalPoint;
        }
      }
    });

    return `/* สร้างอัตโนมัติจากหน้า Admin Media Studio (${new Date().toLocaleString("th-TH")}) */\n\n` +
      `window.PRAEW_CONFIG = ${JSON.stringify(clonedCfg, null, 2)};\n\n` +
      `window.PRAEW_MEDIA_CONFIG = ${JSON.stringify(clonedMedia, null, 2)};\n\n` +
      `window.MONTH_META = ${JSON.stringify(clonedMeta, null, 2)};\n\n` +
      `window.CATEGORY_META = ${JSON.stringify(clonedCats, null, 2)};\n\n` +
      `window.YEAR_REVIEW_DATA = ${JSON.stringify(clonedData, null, 2)};\n`;
  }

  function triggerDownloadFile(filename, contentOrUrl, isDataUrl = false) {
    const a = document.createElement("a");
    if (isDataUrl) {
      a.href = contentOrUrl;
    } else {
      const blob = new Blob([contentOrUrl], { type: "text/plain;charset=utf-8" });
      a.href = URL.createObjectURL(blob);
    }
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function openDeployModal() {
    const modal = document.getElementById("deployModal");
    const listEl = document.getElementById("deployFilesList");
    const files = collectCustomFilesForDeploy();
    if (files.length === 0) {
      listEl.innerHTML = `<div style="color:var(--dim);">ยังไม่มีรูปที่อัปโหลดเอง (ตอนนี้กำลังใช้ชุดภาพตัวอย่างทั้ง 16 จุด) — ลองอัปโหลดรูปจริงก่อนแล้วค่อยส่งออกได้เลยครับ</div>`;
    } else {
      listEl.innerHTML = files.map((f, i) => `
        <div class="deploy-file-row">
          <span>${i + 1}. assets/photos/${escapeHtml(f.filename)} (${escapeHtml(f.label)})</span>
          <button type="button" class="tiny-btn" data-dl-one="${i}">โหลดรูปนี้</button>
        </div>
      `).join("");
      listEl.querySelectorAll("[data-dl-one]").forEach(btn => {
        btn.addEventListener("click", () => {
          const item = files[Number(btn.dataset.dlOne)];
          if (item) triggerDownloadFile(item.filename, item.dataUrl, true);
        });
      });
    }
    modal.classList.add("open");
  }

  function bindGlobalActions() {
    document.querySelectorAll("#stationFilters .filter-pill").forEach(btn => {
      btn.addEventListener("click", () => {
        activeFilter = btn.dataset.filter || "all";
        document.querySelectorAll("#stationFilters .filter-pill").forEach(b => b.classList.toggle("active", b === btn));
        renderStationsGrid();
      });
    });

    document.getElementById("exportBackupBtn")?.addEventListener("click", async () => {
      const json = await Store.exportBackupJson();
      triggerDownloadFile(`praew-2026-media-backup-${new Date().toISOString().slice(0, 10)}.json`, json, false);
      showToast("ดาวน์โหลดไฟล์สำรอง (.json) เรียบร้อย");
    });

    document.getElementById("importBackupInput")?.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const count = await Store.importBackupJson(text);
        await reloadSavedMap();
        renderAll();
        showToast(`นำเข้าข้อมูลรูปภาพ ${count} จุดเรียบร้อย!`);
      } catch (err) {
        showToast(`นำเข้าไฟล์สำรองไม่สำเร็จ: ${err.message}`);
      }
      e.target.value = "";
    });

    document.getElementById("resetAllBtn")?.addEventListener("click", async () => {
      if (!window.confirm("ต้องการล้างรูปที่อัปโหลดทั้งหมดแล้วกลับไปใช้ภาพตัวอย่างใช่หรือไม่?")) return;
      await Store.clearAllSlots();
      await reloadSavedMap();
      renderAll();
      showToast("รีเซ็ตกลับเป็นภาพตัวอย่างทั้งหมดเรียบร้อย");
    });

    document.getElementById("exportDeployBtn")?.addEventListener("click", openDeployModal);
    document.getElementById("deployModalCloseBtn")?.addEventListener("click", () => {
      document.getElementById("deployModal").classList.remove("open");
    });
    document.getElementById("deployModal")?.addEventListener("click", (e) => {
      if (e.target.id === "deployModal") e.target.classList.remove("open");
    });
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") document.getElementById("deployModal")?.classList.remove("open");
    });

    document.getElementById("downloadDataJsBtn")?.addEventListener("click", () => {
      triggerDownloadFile("data.js", buildUpdatedDataJsSource(), false);
      showToast("ดาวน์โหลดไฟล์ data.js แล้ว นำไปวางทับในโฟลเดอร์ js/ ได้เลย");
    });

    document.getElementById("downloadAllImagesBtn")?.addEventListener("click", () => {
      const files = collectCustomFilesForDeploy();
      if (files.length === 0) {
        showToast("ยังไม่มีรูปที่อัปโหลดเองให้ดาวน์โหลด");
        return;
      }
      files.forEach((f, idx) => {
        setTimeout(() => triggerDownloadFile(f.filename, f.dataUrl, true), idx * 240);
      });
      showToast(`กำลังดาวน์โหลดรูปทั้งหมด ${files.length} ไฟล์...`);
    });
  }

  async function renderAll() {
    renderHeroSlot();
    renderStationsGrid();
    renderTopWorksGrid();
    await refreshStats();
  }

  document.addEventListener("DOMContentLoaded", async () => {
    await reloadSavedMap();
    await renderAll();
    bindGlobalActions();
  });
})();
