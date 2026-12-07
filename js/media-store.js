/* ============================================================================
   js/media-store.js — ตัวจัดการคลังรูปภาพบนเบราว์เซอร์ (IndexedDB) สำหรับหน้าหลักและหน้าแอดมิน
   - เก็บภาพที่ผู้ใช้อัปโหลดจากหน้า admin.html ลง IndexedDB (จุได้หลายร้อย MB ไม่ติดขีดจำกัด 5MB)
   - บีบอัดภาพอัตโนมัติ (กว้างสุด 1920px, คุณภาพ 0.86) เพื่อให้โหลดลื่น 60fps ทั้งมือถือและคอม
   - เชื่อมข้อมูลกลับเข้า YEAR_REVIEW_DATA และ PRAEW_MEDIA_CONFIG อัตโนมัติตอนเปิดเว็บ
   ============================================================================ */

window.PraewMediaStore = (() => {
  "use strict";

  const DB_NAME = "praew2026_media_db";
  const DB_VERSION = 1;
  const STORE_NAME = "mediaSlots";

  function openDb() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === "undefined") {
        reject(new Error("เบราว์เซอร์นี้ไม่รองรับ IndexedDB"));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "slotKey" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error("ไม่สามารถเปิดฐานข้อมูลรูปภาพได้"));
    });
  }

  async function getAllSlots() {
    try {
      const db = await openDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
        req.onerror = () => reject(req.error);
      });
    } catch (_) {
      return [];
    }
  }

  async function getSlot(slotKey) {
    try {
      const db = await openDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const req = tx.objectStore(STORE_NAME).get(slotKey);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    } catch (_) {
      return null;
    }
  }

  async function saveSlot(record) {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put({
        ...record,
        updatedAt: Date.now()
      });
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function deleteSlot(slotKey) {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(slotKey);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function clearAllSlots() {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }

  // บีบอัดภาพฝั่งเบราว์เซอร์ให้คมชัดและโหลดเร็ว (กว้างไม่เกิน 1920px, JPEG 0.86)
  function compressImageFile(file, maxEdge = 1920, quality = 0.86) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("อ่านไฟล์ภาพไม่สำเร็จ"));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("ไฟล์นี้ไม่ใช่รูปภาพที่รองรับ"));
        img.onload = () => {
          let w = img.naturalWidth || img.width;
          let h = img.naturalHeight || img.height;
          if (w > maxEdge || h > maxEdge) {
            const scale = maxEdge / Math.max(w, h);
            w = Math.round(w * scale);
            h = Math.round(h * scale);
          }
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL("image/jpeg", quality);
          resolve({
            dataUrl,
            width: w,
            height: h,
            approxBytes: Math.round((dataUrl.length * 3) / 4)
          });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  // โหลดภาพทั้งหมดจาก IndexedDB มาผสานทับข้อมูลภาพตัวอย่างใน window.YEAR_REVIEW_DATA & window.PRAEW_MEDIA_CONFIG
  async function applySavedMediaToData() {
    const slots = await getAllSlots();
    if (!slots || slots.length === 0) return { appliedCount: 0, slots: [] };

    const DATA = window.YEAR_REVIEW_DATA;
    const MEDIA_CFG = window.PRAEW_MEDIA_CONFIG;
    const MONTH_META = window.MONTH_META || [];
    let appliedCount = 0;

    // เก็บพื้นที่รูปเสริมสำหรับสถานีที่ไม่มีงาน (เช่น เมษายน - สถานีพักผ่อน)
    window.PRAEW_STATION_CUSTOM_PHOTOS = window.PRAEW_STATION_CUSTOM_PHOTOS || {};

    slots.forEach(slot => {
      if (!slot || !slot.slotKey) return;

      // 1) Hero
      if (slot.slotKey === "hero" && slot.src && MEDIA_CFG?.hero) {
        MEDIA_CFG.hero.poster = slot.src;
        MEDIA_CFG.hero.mobilePoster = "";
        if (slot.focalPoint) MEDIA_CFG.hero.focalPoint = slot.focalPoint;
        if (slot.alt) MEDIA_CFG.hero.alt = slot.alt;
        appliedCount++;
        return;
      }

      // 2) สถานี 01-12
      const mMatch = /^station-(\d{2})$/.exec(slot.slotKey);
      if (mMatch && Array.isArray(slot.photos) && slot.photos.length > 0 && DATA?.events) {
        const monthNum = Number(mMatch[1]);
        const meta = MONTH_META[monthNum - 1];
        const formatted = slot.photos.map((p, idx) => ({
          src: p.src,
          mobileSrc: "",
          webp: "",
          avif: "",
          alt: p.alt || `${DATA.profile?.name || "แพรว BNK48"} — สถานี${meta?.name || monthNum} (${idx + 1})`,
          focalPoint: p.focalPoint || { x: 50, y: 28 },
          isCustom: Boolean(p.isCustom)
        }));

        const monthEvents = DATA.events.filter(ev => Number(ev.month) === monthNum);
        const targetEv = monthEvents.find(ev => ev.featured) || monthEvents[0];
        if (targetEv) {
          // เคลียร์รูปจากงานรองเดิมเพื่อไม่ให้ซ้ำซ้อน แล้วใส่ชุดรูปที่จัดเรียงจากหน้าแอดมินลงในงานเด่น
          monthEvents.forEach(ev => { ev.photos = []; ev.image = ""; });
          targetEv.photos = formatted;
        } else {
          // กรณีสถานีพักผ่อน (เดือนเมษายน) เก็บในช่องพิเศษเพื่อแสดงในสถานีและแกลเลอรีได้เช่นกัน!
          window.PRAEW_STATION_CUSTOM_PHOTOS[monthNum] = formatted;
        }
        appliedCount += formatted.length;
        return;
      }

      // 3) Top 3 งานแห่งปี
      const tMatch = /^top-(\d)$/.exec(slot.slotKey);
      if (tMatch && slot.src && Array.isArray(DATA?.topWorks)) {
        const rankNum = Number(tMatch[1]);
        const work = DATA.topWorks.find(w => Number(w.rank) === rankNum);
        if (work) {
          work.image = slot.src;
          if (slot.focalPoint) work.focalPoint = slot.focalPoint;
          appliedCount++;
        }
      }
    });

    return { appliedCount, slots };
  }

  async function estimateStorageBytes() {
    const slots = await getAllSlots();
    try {
      return new Blob([JSON.stringify(slots)]).size;
    } catch (_) {
      return JSON.stringify(slots).length;
    }
  }

  async function exportBackupJson() {
    const slots = await getAllSlots();
    return JSON.stringify({
      version: 1,
      project: "praew-recap-2026",
      exportedAt: new Date().toISOString(),
      slots
    }, null, 2);
  }

  async function importBackupJson(rawText) {
    const parsed = JSON.parse(rawText);
    const list = Array.isArray(parsed?.slots) ? parsed.slots : (Array.isArray(parsed) ? parsed : []);
    if (list.length === 0) throw new Error("ไม่พบข้อมูลรูปภาพในไฟล์สำรองนี้");
    for (const item of list) {
      if (item && item.slotKey) await saveSlot(item);
    }
    return list.length;
  }

  return {
    getAllSlots,
    getSlot,
    saveSlot,
    deleteSlot,
    clearAllSlots,
    compressImageFile,
    applySavedMediaToData,
    estimateStorageBytes,
    exportBackupJson,
    importBackupJson
  };
})();
