# แพรว BNK48 · Year in Review 2026 (`praew-recap-2026`)

เว็บของขวัญจากแฟนคลับในธีมการเดินทางหนึ่งปีบนรถไฟ **“อยากจะไปกับเธอ”** — สร้างด้วย Vanilla HTML/CSS/JS ล้วน (ไม่มี framework และไม่มี build step) รองรับทั้งมือถือและเดสก์ท็อปเต็มจอ

## โครงสร้างโฟลเดอร์
```text
praew-recap-2026/
├── index.html          # หน้าเว็บหลักแบบรถไฟเฟรมเดียว (100dvh ไม่ต้องเลื่อนลง)
├── admin.html          # ★ หน้าแอดมินจัดการรูปภาพ (อัปโหลด/จัดลำดับ/จิ้มจุดโฟกัสในเว็บได้เลย)
├── css/
│   ├── style.css       # ดีไซน์ Single-Frame Train, Ambient Glow, Transitions, Lightbox
│   └── admin.css       # สไตล์หน้าแอดมิน Media Studio
├── js/
│   ├── data.js         # ★ ข้อมูลงานรายเดือน รูปตัวอย่าง วิดีโอ จุดโฟกัส สี และข้อความ
│   ├── media-store.js  # ระบบเก็บและบีบอัดรูปในเบราว์เซอร์ (IndexedDB) ใช้ร่วมกันทั้งเว็บ
│   ├── app.js          # ตัวควบคุมรถไฟเฟรมเดียว (TrainDeck JS), 6 ท่าเปลี่ยนภาพ, และการ์ด PNG
│   └── admin.js        # ตัวควบคุมหน้าแอดมิน + ส่งออก data.js และรูปสำหรับอัปขึ้น Vercel
├── assets/
│   ├── photos/         # รูปภาพของแพรว + ชุดภาพตัวอย่าง 27 ภาพ (sample-*.svg)
│   ├── videos/         # คลิปวิดีโอสั้น (.mp4 H.264 + .webm ถ้ามี)
│   ├── posters/        # ภาพปกวิดีโอ และภาพปกแชร์ลิงก์ og-cover.svg / og-cover.jpg
│   └── audio/          # ไฟล์เสียงเอฟเฟกต์เสริม (ถ้าไม่ใส่ ระบบใช้ Web Audio API สังเคราะห์ให้)
└── README.md
```

---

## วิธีใส่รูปภาพของแพรว (ง่ายที่สุดผ่านหน้าแอดมินในเว็บ!)
1. เปิดหน้าเว็บแล้วกดปุ่ม **“จัดการรูป”** ที่มุมขวาบน (หรือเข้า `admin.html` โดยตรง)
2. เลือกอัปโหลดรูปหรือลากวางได้ครบทั้ง **16 จุด**:
   - **หน้าแรก Hero (1 รูป)** — พื้นหลังเต็มจอชานชาลาต้นทาง
   - **12 สถานีรายเดือน (สถานีละ 1–4 รูป+)** — ไหลต่อกันอัตโนมัติในสถานี + เชื่อมไปแกลเลอรี, ไฮไลต์รีล, โมเสก 24 ช่อง, Lightbox และการ์ดสรุป 1080×1920
   - **Top 3 งานแห่งปี (3 รูป)** — ภาพประกอบบนการ์ดรางวัลอันดับ #1, #2 และ #3
3. คลิกตรงใบหน้าแพรวบนภาพพรีวิวเพื่อตั้ง **จุดโฟกัส (`focalPoint`)** และจัดลำดับรูปได้ทันที — กด **“เปิดดูหน้าเว็บจริง”** จะเห็นผลทันที!
4. หากต้องการเผยแพร่รูปจริงให้แฟนคลับทุกคนเห็นบน Vercel ด้วย กดปุ่ม **“ส่งออกสำหรับ Vercel”** ในหน้าแอดมิน เพื่อดาวน์โหลดรูปที่ตั้งชื่อไฟล์ให้ตรงอัตโนมัติ (วางลง `assets/photos/`) และไฟล์ `data.js` ใหม่ (วางทับ `js/data.js`) แล้ว `git push` ขึ้น GitHub ได้เลย

---

## วิธีใส่รูปภาพและวิดีโอจริง (กรณีแก้ไฟล์เอง)
1. วางไฟล์รูปไว้ใน `assets/photos/` (แนะนำตั้งชื่อตามเดือน เช่น `01-jan-01.jpg`, `10-oct-01.jpg`, `10-oct-02.jpg`)
2. วางคลิปวิดีโอไว้ใน `assets/videos/` และภาพปกไว้ใน `assets/posters/`
3. เปิดไฟล์ **`js/data.js`** แล้วกรอกชื่อไฟล์ลงในงานของแต่ละเดือน:
   ```js
   photos: [
     {
       src: "assets/photos/10-oct-01.jpg",
       webp: "assets/photos/10-oct-01.webp", // ตัวเลือกเสริม
       alt: "แพรว BNK48 ในงานเปิดตัวเพลง อยากจะไปกับเธอ",
       focalPoint: { x: 50, y: 26 }         // จุดโฟกัสใบหน้าแพรว (0-100%)
     }
   ],
   video: {
     src: "assets/videos/10-oct-mv.mp4",
     poster: "assets/posters/10-oct-poster.jpg"
   }
   ```
   - หากสถานีใดมีรูป **2 รูปขึ้นไป** ระบบจะแสดงเป็นแถบคอลลาจโพลารอยด์ให้กดดูใน Lightbox ได้ทันที
   - หากใส่ **รูปแนวตั้ง** บนหน้าจอคอม ระบบจะสร้างพื้นหลังเบลอของรูปเดียวกันอัตโนมัติเพื่อไม่ให้ครอปใบหน้าขาด
   - เมื่อใส่รูปจริงในโดเมนเดียวกัน ระบบจะดึงสีเด่นจากรูป (Canvas 16×16) มาปรับแสง Ambient Glow ของสถานีนั้นโดยอัตโนมัติ
   - เมื่อใส่รูปครบแล้ว สามารถตั้ง `showPlaceholderHints: false` ใน `PRAEW_CONFIG` ที่ด้านบนของ `js/data.js`

---

## คู่มือย่อรูปและบีบอัดวิดีโอก่อนอัปขึ้นเว็บ
เพื่อให้เว็บโหลดไว (เป้าหมาย LCP ≤ 2.5 วิ และ Lighthouse มือถือ 85+):

### รูปภาพ (กว้างสุด 2000px · แนะนำไม่เกิน ~400KB ต่อรูป)
- **แบบง่ายบนเว็บ:** ใช้ [Squoosh.app](https://squoosh.app/) ปรับความกว้างไม่เกิน `2000px` แล้วบันทึกเป็น **WebP** (Quality 78–82) หรือ **JPG** (Quality 82)
- **แบบคำสั่ง CLI (ImageMagick):**
  ```bash
  magick input.jpg -auto-orient -resize "2000x2000>" -strip -quality 82 assets/photos/10-oct-01.jpg
  magick input.jpg -auto-orient -resize "2000x2000>" -strip -quality 80 assets/photos/10-oct-01.webp
  ```

### วิดีโอ (720p–1080p · H.264 MP4 · แนะนำไม่เกิน ~5–8MB ต่อคลิป)
- **วิดีโอเล่นวนทั่วไป (ด้วย FFmpeg):**
  ```bash
  ffmpeg -i raw.mp4 -vf "scale='min(1280,iw)':-2" -c:v libx264 -crf 24 -preset slow -movflags +faststart -an assets/videos/hero-train.mp4
  ```
- **วิดีโอแบบ Video Scrub ตามการเลื่อน (Part 3 — ต้อง encode keyframe ทุกเฟรม `-g 1` เพื่อไม่ให้กระตุก):**
  ```bash
  ffmpeg -i raw.mp4 -an -vf scale=1280:-2 -g 1 -crf 26 -pix_fmt yuv420p -movflags +faststart assets/videos/10-oct-scrub.mp4
  ```
  *(แนะนำคลิปสั้น 3–6 วินาที ขนาดไม่เกิน ~5–8MB แล้วระบุชื่อไฟล์ใน `scrubVideoSrc` ใน `js/data.js`)*
- **สร้างภาพปก Poster จากเฟรมแรกของวิดีโอ:**
  ```bash
  ffmpeg -i assets/videos/hero-train.mp4 -ss 00:00:01 -vframes 1 -q:v 3 assets/posters/hero-poster.jpg
  ```

---

## วิธีเปิดทดสอบในเครื่องและอัปขึ้นเว็บ (GitHub + Vercel)
- **เปิดในเครื่อง:** ดับเบิลคลิก `index.html` หรือรัน `npx serve .`
- **อัปเดตขึ้นเว็บจริง:**
  ```bash
  git add .
  git commit -m "update: add photos and media"
  git push origin main
  ```
  เมื่อ push ขึ้น branch `main` ระบบ Vercel จะอัปเดตหน้าเว็บ https://praew-recap-2026.vercel.app ให้อัตโนมัติทันที
