/* ============================================================================
   js/data.js — ข้อมูลทั้งหมดของเว็บ "แพรว BNK48 · Year in Review 2026"
   PART 3: Apple-style Vertical Sticky Scroll Storytelling (A / B / C / D / E / F)
   แก้ข้อมูลงานรายเดือน, รูป/วิดีโอ (มือถือ+คอม), Video Scrub, จุดโฟกัสใบหน้า,
   ข้อความ 2–4 จังหวะ, สีเด่น, ข้อความแฟนคลับ และข้อความตั๋วลับได้ที่ไฟล์นี้จุดเดียว
   ============================================================================ */

window.PRAEW_CONFIG = {
  // ระยะเวลาการไหลของเฟรมภาพในแต่ละสถานี (มิลลิวินาที — โหมดเฟรมเดียวไม่ต้องเลื่อนลง)
  stationDurationMs: 7600,
  climaxDurationMs: 9400,
  restDurationMs: 5400,
  sceneAutoDelayMs: 4600,
  transitionDurationMs: 720,

  // จำนวนอนุภาค/คอนเฟตติสูงสุด (คุมประสิทธิภาพ 60fps บนมือถือ)
  maxParticles: 32,
  maxConfetti: 38,

  // เสียงเอฟเฟกต์ปิดเป็นค่าเริ่มต้นเสมอ (เคารพนโยบาย autoplay)
  soundDefaultOn: false,
  whistleTapTarget: 5,

  // แสดงคำแนะนำตำแหน่งวางไฟล์สื่อในโหมดตัวอย่าง (เปลี่ยนเป็น true หากต้องการดูชื่อไฟล์บนภาพตัวอย่าง)
  showPlaceholderHints: false
};

/* ============================================================================
   ข้อมูลสื่อหน้า Hero (รองรับ Video Scrub / Image Sequence / Poster Fallback) และเสียง
   ============================================================================ */
window.PRAEW_MEDIA_CONFIG = {
  hero: {
    // 1) ตัวเลือกแนะนำ: Video Scrub (ต้อง encode keyframe ทุกเฟรมด้วย -g 1 ดูคำสั่งใน README.md)
    scrubVideoSrc: "",       // ตัวอย่าง: "assets/videos/hero-scrub-keyframe.mp4"
    // 2) ตัวเลือกสำรอง: Image Sequence (60-120 เฟรม WebP)
    sequence: {
      enabled: false,
      frameCount: 0,         // เช่น 72
      desktopPattern: "",    // เช่น "assets/videos/hero-seq/frame-{000}.webp"
      mobilePattern: ""      // เช่น "assets/videos/hero-seq-sm/frame-{000}.webp"
    },
    // 3) วิดีโอเล่นวนปกติ หรือภาพนิ่ง Poster (ใส่ภาพตัวอย่างเริ่มต้นให้แล้ว เปลี่ยนได้ในหน้าแอดมิน admin.html)
    videoSrc: "",
    videoWebm: "",
    poster: "assets/photos/sample-hero.svg",
    mobilePoster: "",        // ภาพแนวตั้งสำหรับมือถือ (ถ้ามี)
    alt: "บรรยากาศขบวนรถไฟปี 2026 ของ แพรว BNK48",
    focalPoint: { x: 50, y: 36 }
  },
  audio: {
    // ปล่อยว่างไว้ได้ ระบบจะใช้ Web Audio API สังเคราะห์แทนโดยไม่ error
    railLoop: "",            // ตัวอย่าง: "assets/audio/rail-loop.mp3"
    chime: "",               // ตัวอย่าง: "assets/audio/chime.mp3"
    stamp: ""                // ตัวอย่าง: "assets/audio/stamp.mp3"
  }
};

/* ============================================================================
   พาเลตสี + รูปแบบการเปลี่ยนภาพ (storyMode) + กรอบหน้าต่าง (useWindowOverlay) ประจำ 12 สถานี
   storyMode ที่ผสมสลับกันไม่ซ้ำติดกัน:
     - "crossfade"   (รูปแบบ A: Crossfade + Ken Burns scale 1.00 -> 1.12)
     - "mask-circle" (รูปแบบ B1: วงกลม clip-path ขยายจากจุดโฟกัสใบหน้าแพรว)
     - "mask-wipe"   (รูปแบบ B2: แถบกวาดตามแนวทางรถไฟ)
     - "mask-window" (รูปแบบ B3: กรอบหน้าต่างโค้งขยายเต็มจอ)
     - "zoom-through"(รูปแบบ C: ซูมเข้าทะลุเฟรมเก่าแล้วถอยออกจากเฟรมใหม่)
     - "focus-pull"  (รูปแบบ E: เบลอ/มืดแล้วดึงโฟกัสชัดขึ้นพร้อมข้อความ)
     - "video-scrub" (รูปแบบ F: Scrub วิดีโอตาม p พร้อม fallback เป็น A/C อัตโนมัติ)
   ============================================================================ */
window.MONTH_META = [
  {
    num: 1, short: "ม.ค.", name: "มกราคม", code: "01-jan",
    storyMode: "crossfade", useWindowOverlay: true,
    accent: "#e88b5a", top: "#141326", mid: "#3a2748", bot: "#8c4a46",
    sky1: "#1c2547", sky2: "#d98b66", stripe: "#e88b5a",
    scene: "winterDawn", coach: "ตู้ 1 · ที่นั่ง 01A",
    scrubVideoSrc: "",
    placeholderFrames: [
      { tag: "OPENING STAGE", sub: "17 ม.ค. 2026 · Paradise Park", c1: "#1b2447", c2: "#b86b56", motif: "stage" },
      { tag: "FIRST SMILE",   sub: "เปิดศักราชใหม่พร้อมแฟนคลับ",    c1: "#2a1f45", c2: "#e08a58", motif: "sun"   },
      { tag: "ROADSHOW 20TH", sub: "Masaka no Confession",            c1: "#1e1a3a", c2: "#c96f6b", motif: "track" }
    ]
  },
  {
    num: 2, short: "ก.พ.", name: "กุมภาพันธ์", code: "02-feb",
    storyMode: "mask-circle", useWindowOverlay: false,
    accent: "#e36d8b", top: "#141326", mid: "#4b2342", bot: "#964660",
    sky1: "#2d1a3d", sky2: "#db7c92", stripe: "#e36d8b",
    scene: "roseDusk", coach: "ตู้ 1 · ที่นั่ง 02B",
    scrubVideoSrc: "",
    placeholderFrames: [
      { tag: "PRESS PREMIERE", sub: "24 ก.พ. 2026 · เปิดตัวซีรีส์",   c1: "#30193f", c2: "#c95b7e", motif: "film"  },
      { tag: "MINTRA ROLE",    sub: "รับบทนำ มินตรา · Shock Me Girls", c1: "#421e47", c2: "#e8869a", motif: "spark" },
      { tag: "SHOCK ME DATE",  sub: "โมเมนต์อบอุ่นเดือนแห่งความรัก",  c1: "#241736", c2: "#d46c86", motif: "heart" }
    ]
  },
  {
    num: 3, short: "มี.ค.", name: "มีนาคม", code: "03-mar",
    storyMode: "focus-pull", useWindowOverlay: true,
    accent: "#f09c56", top: "#141326", mid: "#452b42", bot: "#9c5c42",
    sky1: "#252044", sky2: "#e89c63", stripe: "#f09c56",
    scene: "sakuraHills", coach: "ตู้ 2 · ที่นั่ง 03A",
    scrubVideoSrc: "",
    placeholderFrames: [
      { tag: "SPECIAL SINGLE", sub: "27 มี.ค. 2026 · ไทย-ญี่ปุ่น",     c1: "#261f47", c2: "#d9884e", motif: "vinyl" },
      { tag: "1 OF 8 BNK48",   sub: "เซ็มบัตสึจากผลโหวตแฟนคลับ",      c1: "#3d2542", c2: "#f0a960", motif: "sun"   },
      { tag: "KIMI GA IRU",    sub: "แค่เพียงมีเธอ (2026 Ver.)",        c1: "#1f1d3d", c2: "#c97654", motif: "spark" }
    ]
  },
  {
    num: 4, short: "เม.ย.", name: "เมษายน", code: "04-apr",
    storyMode: "crossfade", useWindowOverlay: true,
    accent: "#8c9be0", top: "#101224", mid: "#1c2345", bot: "#2c3461",
    sky1: "#0c1124", sky2: "#26325e", stripe: "#8c9be0",
    scene: "starlitRest", coach: "ตู้พักผ่อน · 04C",
    scrubVideoSrc: "",
    samplePhotos: [
      { src: "assets/photos/sample-04-apr-01.svg", alt: "สถานีพักผ่อนใต้แสงดาว · เมษายน 2026 (ตัวอย่าง 1)", focalPoint: { x: 50, y: 35 } },
      { src: "assets/photos/sample-04-apr-02.svg", alt: "สถานีพักผ่อนใต้แสงดาว · เมษายน 2026 (ตัวอย่าง 2)", focalPoint: { x: 50, y: 35 } }
    ],
    placeholderFrames: [
      { tag: "STARLIT PAUSE",  sub: "สถานีพักผ่อนใต้แสงดาว",           c1: "#0c1126", c2: "#24305c", motif: "moon"  },
      { tag: "QUIET CABIN",    sub: "เติมพลังใจก่อนสถานีถัดไป",        c1: "#101733", c2: "#334075", motif: "stars" }
    ]
  },
  {
    num: 5, short: "พ.ค.", name: "พฤษภาคม", code: "05-may",
    storyMode: "zoom-through", useWindowOverlay: false,
    accent: "#f5b04f", top: "#141326", mid: "#4d2c40", bot: "#a36339",
    sky1: "#281e42", sky2: "#efa958", stripe: "#f5b04f",
    scene: "goldenCity", coach: "ตู้ 3 · ที่นั่ง 05A",
    scrubVideoSrc: "",
    placeholderFrames: [
      { tag: "ON CLOUD 9",     sub: "ฉลองครบรอบ 9 ปี BNK48 & CGM48",   c1: "#2a1f45", c2: "#c47144", motif: "stage" },
      { tag: "PROMOTION DAY",  sub: "30 พ.ค. 2026 · ประกาศเลื่อนขั้น",  c1: "#45243b", c2: "#f5b04f", motif: "badge" },
      { tag: "TEAM BIII",      sub: "เมมเบอร์รุ่น 6 กลุ่มแรกขึ้นทีมหลัก", c1: "#1f1838", c2: "#e09543", motif: "spark" }
    ]
  },
  {
    num: 6, short: "มิ.ย.", name: "มิถุนายน", code: "06-jun",
    storyMode: "mask-wipe", useWindowOverlay: true,
    accent: "#56b3be", top: "#111829", mid: "#21364d", bot: "#4d5968",
    sky1: "#16243d", sky2: "#5a768a", stripe: "#56b3be",
    scene: "rainyTrack", coach: "ตู้ 3 · ที่นั่ง 06B",
    scrubVideoSrc: "",
    placeholderFrames: [
      { tag: "ROADSHOW 6TH",   sub: "7 มิ.ย. 2026 · เซ็นทรัล มหาชัย",  c1: "#15253d", c2: "#447e8c", motif: "track" },
      { tag: "BACC STAGE",     sub: "28 มิ.ย. 2026 · POPCYCLE SHOWS",  c1: "#1b304a", c2: "#56b3be", motif: "stage" },
      { tag: "T-POP CANVAS",   sub: "เสน่ห์ไอดอลกลางหอศิลปกรุงเทพฯ",  c1: "#132036", c2: "#4a8a94", motif: "spark" }
    ]
  },
  {
    num: 7, short: "ก.ค.", name: "กรกฎาคม", code: "07-jul",
    storyMode: "zoom-through", useWindowOverlay: false,
    accent: "#ee714d", top: "#141326", mid: "#49223a", bot: "#9c4738",
    sky1: "#221536", sky2: "#d86442", stripe: "#ee714d",
    scene: "festivalNight", coach: "ตู้ 4 · ที่นั่ง 07A",
    scrubVideoSrc: "",
    placeholderFrames: [
      { tag: "BON ODORI 2026", sub: "24–26 ก.ค. 2026 · แฟชั่นไอส์แลนด์", c1: "#241538", c2: "#bd4b3e", motif: "lantern" },
      { tag: "BIG SURPRISE",   sub: "วินาทีประกาศซิงเกิลพิเศษ",         c1: "#3e1c38", c2: "#ee714d", motif: "spark"   },
      { tag: "W-CENTER CALL",  sub: "จุดเริ่มต้นขบวน “อยากจะไปกับเธอ”", c1: "#1f1430", c2: "#e88a4f", motif: "track"   }
    ]
  },
  {
    num: 8, short: "ส.ค.", name: "สิงหาคม", code: "08-aug",
    storyMode: "focus-pull", useWindowOverlay: true,
    accent: "#52b09a", top: "#111a29", mid: "#223b47", bot: "#7c5b4a",
    sky1: "#182b3e", sky2: "#b6855c", stripe: "#52b09a",
    scene: "coastalDusk", coach: "ตู้ 4 · ที่นั่ง 08B",
    scrubVideoSrc: "",
    placeholderFrames: [
      { tag: "MAIN STAGE",     sub: "28–30 ส.ค. 2026 · NIPPON HAKU",    c1: "#172b3d", c2: "#408f82", motif: "stage" },
      { tag: "FULL TEAM",      sub: "รวมพลังสมาชิก BNK48 ครบทีม",      c1: "#203647", c2: "#b6855c", motif: "sun"   },
      { tag: "SUMMER GLOW",    sub: "เวทีมหกรรมญี่ปุ่นสุดยิ่งใหญ่",    c1: "#142333", c2: "#52b09a", motif: "spark" }
    ]
  },
  {
    num: 9, short: "ก.ย.", name: "กันยายน", code: "09-sep",
    storyMode: "mask-window", useWindowOverlay: false,
    accent: "#b67dd1", top: "#141326", mid: "#3b2754", bot: "#855061",
    sky1: "#241b45", sky2: "#b8767d", stripe: "#b67dd1",
    scene: "twilightBridge", coach: "ตู้ 5 · ที่นั่ง 09A",
    scrubVideoSrc: "",
    placeholderFrames: [
      { tag: "SIAM PARAGON",   sub: "5 ก.ย. 2026 · Praew Charity 2026", c1: "#241a45", c2: "#8f549e", motif: "heart" },
      { tag: "POWER OF US",    sub: "ส่งต่อพลังแห่งการให้บนเวทีการกุศล", c1: "#352152", c2: "#c97b8a", motif: "spark" },
      { tag: "AUTUMN TWILIGHT",sub: "แสงยามเย็นก่อนเดือนแห่งขบวนพิเศษ", c1: "#1d173b", c2: "#a86ec2", motif: "sun"   }
    ]
  },
  {
    // สถานีต้นแบบ (เฟส 1) + รองรับ Video Scrub (รูปแบบ F) + 4 เฟรม Crossfade & Ken Burns
    num: 10, short: "ต.ค.", name: "ตุลาคม", code: "10-oct",
    storyMode: "crossfade", useWindowOverlay: true, isPrototypeClimax: true,
    accent: "#f47948", top: "#141326", mid: "#59223a", bot: "#ad5337",
    sky1: "#301433", sky2: "#ea8544", stripe: "#f47948",
    scene: "sunsetExpress", coach: "ตู้พิเศษ · ที่นั่ง 10A",
    scrubVideoSrc: "", // วางไฟล์ assets/videos/10-oct-scrub.mp4 เพื่อเปิด Video Scrub อัตโนมัติ
    placeholderFrames: [
      { tag: "DEPARTURE 10.03", sub: "3 ต.ค. 2026 · ขบวนพิเศษออกเดินทาง",   c1: "#2c1433", c2: "#d6603e", motif: "track" },
      { tag: "DOUBLE CENTER",   sub: "อยากจะไปกับเธอ · MV Premiere",         c1: "#4a1b39", c2: "#f47948", motif: "vinyl" },
      { tag: "FIRST STAGE",     sub: "BNK48 & CGM48 Fan Festival 2026",     c1: "#3d1e3d", c2: "#f7a859", motif: "stage" },
      { tag: "GOLDEN SUNSET",   sub: "ช่วงเวลาที่เปล่งประกายที่สุดแห่งปี",   c1: "#23122d", c2: "#e87846", motif: "sun"   }
    ]
  },
  {
    // สถานีคึกคักที่สุด 4 งาน + รองรับ Video Scrub (รูปแบบ F) + Zoom-Through 4 เฟรม
    num: 11, short: "พ.ย.", name: "พฤศจิกายน", code: "11-nov",
    storyMode: "zoom-through", useWindowOverlay: false, isPrototypeClimax: true,
    accent: "#f2b052", top: "#131229", mid: "#35214d", bot: "#8f4e48",
    sky1: "#171638", sky2: "#995054", stripe: "#f2b052",
    scene: "nightConcert", coach: "ตู้ 6 · ที่นั่ง 11A",
    scrubVideoSrc: "", // วางไฟล์ assets/videos/11-nov-scrub.mp4 เพื่อเปิด Video Scrub อัตโนมัติ
    placeholderFrames: [
      { tag: "STREAMING LIVE",   sub: "1 พ.ย. 2026 · ปล่อยสตรีมมิ่งทั่วโลก",   c1: "#1a173d", c2: "#9e4d57", motif: "vinyl" },
      { tag: "JOURNEY OF DREAMS",sub: "14 พ.ย. 2026 · คอนเสิร์ตใหญ่ประจำปี",    c1: "#2d1d4a", c2: "#d6774d", motif: "stage" },
      { tag: "SHOCK ME GIRLS 2", sub: "28 พ.ย. 2026 · กลับมาสานต่อซีซัน 2",     c1: "#1e1b42", c2: "#c26269", motif: "film"  },
      { tag: "RANK #22 · GE6",   sub: "Under Girls · 28,319.84 Tokens",        c1: "#26183d", c2: "#f2b052", motif: "badge" }
    ]
  },
  {
    num: 12, short: "ธ.ค.", name: "ธันวาคม", code: "12-dec",
    storyMode: "focus-pull", useWindowOverlay: true,
    accent: "#e8bd74", top: "#101326", mid: "#202747", bot: "#4d405c",
    sky1: "#0d1329", sky2: "#313a61", stripe: "#e8bd74",
    scene: "winterNight", coach: "ตู้สุดท้าย · 12A",
    scrubVideoSrc: "",
    placeholderFrames: [
      { tag: "WINTER NIGHT",     sub: "ธันวาคม 2026 · แสงไฟท้ายขบวน",         c1: "#0d1329", c2: "#333f69", motif: "moon"  },
      { tag: "BIRTHDAY FANMEET", sub: "20 ธ.ค. 2026 · The Bazaar Hotel",       c1: "#1b2042", c2: "#9c7258", motif: "heart" },
      { tag: "SEE YOU 2027",     sub: "ปิดท้ายปีด้วยรอยยิ้มและคำขอบคุณ",       c1: "#12152e", c2: "#d6a45c", motif: "stars" }
    ]
  }
];

window.CATEGORY_META = {
  "เพลง/MV":                  { color: "#e05a3f", short: "เพลง/MV" },
  "คอนเสิร์ต/อีเวนต์/แฟนมีต": { color: "#c7417b", short: "คอนเสิร์ต/อีเวนต์" },
  "ละคร/ซีรีส์/รายการ":       { color: "#188c8c", short: "ละคร/ซีรีส์" },
  "โฆษณา/แบรนด์/นิตยสาร":     { color: "#b87a14", short: "แบรนด์/นิตยสาร" },
  "อื่นๆ":                    { color: "#6d55c9", short: "โมเมนต์สำคัญอื่นๆ" }
};

/* ============================================================================
   ข้อมูลหลักของปี 2026 (YEAR_REVIEW_DATA) — คงข้อความและคำบรรยายจริงเดิมครบทั้งหมด
   ============================================================================
   วิธีใส่รูปหลายใบ (3–4 รูปต่อสถานี) และ art direction แยกมือถือ/คอม:
   photos: [
     {
       src: "assets/photos/10-oct-01.jpg",         // ภาพแนวนอนสำหรับคอม (กว้าง ≤2000px)
       mobileSrc: "assets/photos/10-oct-01-m.jpg", // ตัวเลือกเสริม: ภาพแนวตั้งสำหรับมือถือ
       webp: "assets/photos/10-oct-01.webp",
       avif: "",
       alt: "แพรว BNK48 ในงานเปิดตัวเพลง อยากจะไปกับเธอ",
       focalPoint: { x: 50, y: 28 }                // จุดโฟกัสใบหน้าแพรว (0-100%)
     }
   ]
   ============================================================================ */
window.YEAR_REVIEW_DATA = {
  profile: {
    name: "แพรว BNK48",
    fullName: "แพรวา ศิริวัฒนศักดิกุล",
    team: "BNK48 Team BIII (รุ่นที่ 6)",
    year: 2026,
    songTheme: "อยากจะไปกับเธอ",
    trainCode: "EXP-PRW-2026",
    creditLine: "ของขวัญจากแฟนคลับถึงแพรว"
  },

  events: [
    // --- เดือน 1: มกราคม ---
    {
      month: 1,
      title: "Roadshow ซิงเกิล “Masaka no Confession” ณ Paradise Park",
      type: "คอนเสิร์ต/อีเวนต์/แฟนมีต",
      date: "17 ม.ค. 2026",
      desc: "เปิดศักราชปี 2026 ด้วยรอยยิ้มและพลังบนเวทีโรดโชว์ซิงเกิลที่ 20 พบปะแฟนคลับอย่างใกล้ชิดตั้งแต่ต้นปี",
      featured: true,
      image: "",
      photos: [
        { src: "assets/photos/sample-01-jan-01.svg", alt: "ตัวอย่างภาพสถานีมกราคม (มุมที่ 1)", focalPoint: { x: 50, y: 34 } },
        { src: "assets/photos/sample-01-jan-02.svg", alt: "ตัวอย่างภาพสถานีมกราคม (มุมที่ 2)", focalPoint: { x: 50, y: 34 } }
      ],
      video: { src: "", webm: "", poster: "" },
      focalPoint: { x: 50, y: 28 }
    },

    // --- เดือน 2: กุมภาพันธ์ ---
    {
      month: 2,
      title: "ซีรีส์ “Shock Me Girls รักช็อตใจ ยัยช็อตฟีล” (รับบท มินตรา)",
      type: "ละคร/ซีรีส์/รายการ",
      date: "24–28 ก.พ. 2026",
      desc: "งานแถลงข่าวเปิดตัวและออกอากาศตอนแรก ซีรีส์แนวตั้งเรื่องสำคัญที่แพรวรับบทนำถ่ายทอดเสน่ห์อีกมุมหนึ่งให้แฟนๆ ตกหลุมรัก",
      featured: true,
      image: "",
      photos: [
        { src: "assets/photos/sample-02-feb-01.svg", alt: "ตัวอย่างภาพสถานีกุมภาพันธ์ (มุมที่ 1)", focalPoint: { x: 50, y: 34 } },
        { src: "assets/photos/sample-02-feb-02.svg", alt: "ตัวอย่างภาพสถานีกุมภาพันธ์ (มุมที่ 2)", focalPoint: { x: 50, y: 34 } }
      ],
      video: { src: "", webm: "", poster: "" },
      focalPoint: { x: 50, y: 28 }
    },
    {
      month: 2,
      title: "คอนเทนต์พิเศษ “Shock Me Date” ต้อนรับเดือนแห่งความรัก",
      type: "ละคร/ซีรีส์/รายการ",
      date: "ก.พ. 2026",
      desc: "โมเมนต์น่ารักอบอุ่นต้อนรับวันวาเลนไทน์ เติมสีสันก่อนซีรีส์ออกอากาศ",
      featured: false,
      image: "",
      photos: [],
      video: { src: "", webm: "", poster: "" },
      focalPoint: { x: 50, y: 28 }
    },

    // --- เดือน 3: มีนาคม ---
    {
      month: 3,
      title: "ซิงเกิลพิเศษ “Kimi ga Iru Dake de – แค่เพียงมีเธอ”",
      type: "เพลง/MV",
      date: "27 มี.ค. 2026",
      desc: "โปรเจกต์พิเศษไทย-ญี่ปุ่นร่วมกับ Tatsuya Ishii และ ลำไย ไหทองคำ โดยแพรวเป็น 1 ใน 8 เซ็มบัตสึ BNK48 ที่แฟนคลับร่วมโหวตส่งเข้าสู่เพลงนี้",
      featured: true,
      image: "",
      photos: [
        { src: "assets/photos/sample-03-mar-01.svg", alt: "ตัวอย่างภาพสถานีมีนาคม (มุมที่ 1)", focalPoint: { x: 50, y: 34 } },
        { src: "assets/photos/sample-03-mar-02.svg", alt: "ตัวอย่างภาพสถานีมีนาคม (มุมที่ 2)", focalPoint: { x: 50, y: 34 } }
      ],
      video: { src: "", webm: "", poster: "" },
      focalPoint: { x: 50, y: 28 }
    },

    // --- เดือน 4: เมษายน (สถานีพักผ่อน) ---

    // --- เดือน 5: พฤษภาคม ---
    {
      month: 5,
      title: "เลื่อนขั้นสู่ “BNK48 Team BIII” อย่างเป็นทางการ",
      type: "อื่นๆ",
      date: "30 พ.ค. 2026",
      desc: "ก้าวสำคัญอันน่าภาคภูมิใจในงานฉลองครบรอบ 9 ปี เมื่อแพรวได้รับประกาศเลื่อนขั้นเป็นหนึ่งในเมมเบอร์รุ่น 6 กลุ่มแรกของ Team BIII",
      featured: true,
      image: "",
      photos: [
        { src: "assets/photos/sample-05-may-01.svg", alt: "ตัวอย่างภาพสถานีพฤษภาคม (มุมที่ 1)", focalPoint: { x: 50, y: 34 } },
        { src: "assets/photos/sample-05-may-02.svg", alt: "ตัวอย่างภาพสถานีพฤษภาคม (มุมที่ 2)", focalPoint: { x: 50, y: 34 } }
      ],
      video: { src: "", webm: "", poster: "" },
      focalPoint: { x: 50, y: 28 }
    },
    {
      month: 5,
      title: "BNK48 & CGM48: On Cloud 9 Festival –9th Anniversary–",
      type: "คอนเสิร์ต/อีเวนต์/แฟนมีต",
      date: "พ.ค. 2026",
      desc: "ร่วมฉลองครบรอบ 9 ปีของวงอย่างยิ่งใหญ่ ณ MCC Hall เดอะมอลล์ไลฟ์สโตร์ บางแค",
      featured: false,
      image: "",
      photos: [],
      video: { src: "", webm: "", poster: "" },
      focalPoint: { x: 50, y: 28 }
    },

    // --- เดือน 6: มิถุนายน ---
    {
      month: 6,
      title: "POPCYCLE SHOWS: The Canvas of T-Pop Sound ณ BACC",
      type: "คอนเสิร์ต/อีเวนต์/แฟนมีต",
      date: "28 มิ.ย. 2026",
      desc: "ขึ้นแสดงบนเวทีเทศกาลดนตรี T-Pop กลางหอศิลปวัฒนธรรมแห่งกรุงเทพมหานคร ถ่ายทอดเสน่ห์ไอดอลท่ามกลางบรรยากาศศิลปะ",
      featured: true,
      image: "",
      photos: [
        { src: "assets/photos/sample-06-jun-01.svg", alt: "ตัวอย่างภาพสถานีมิถุนายน (มุมที่ 1)", focalPoint: { x: 50, y: 34 } },
        { src: "assets/photos/sample-06-jun-02.svg", alt: "ตัวอย่างภาพสถานีมิถุนายน (มุมที่ 2)", focalPoint: { x: 50, y: 34 } }
      ],
      video: { src: "", webm: "", poster: "" },
      focalPoint: { x: 50, y: 28 }
    },
    {
      month: 6,
      title: "Roadshow อัลบั้มที่ 6 “Ponytail to Shushu” เซ็นทรัล มหาชัย",
      type: "คอนเสิร์ต/อีเวนต์/แฟนมีต",
      date: "7 มิ.ย. 2026",
      desc: "ส่งมอบความสดใสในกิจกรรมโรดโชว์อัลบั้มหลักประจำปีร่วมกับเพื่อนๆ เมมเบอร์",
      featured: false,
      image: "",
      photos: [],
      video: { src: "", webm: "", poster: "" },
      focalPoint: { x: 50, y: 28 }
    },

    // --- เดือน 7: กรกฎาคม ---
    {
      month: 7,
      title: "งาน Bon Odori 2026 & ประกาศ Double Center เพลง “อยากจะไปกับเธอ”",
      type: "คอนเสิร์ต/อีเวนต์/แฟนมีต",
      date: "24–26 ก.ค. 2026",
      desc: "จุดเริ่มต้นขบวนรถไฟแห่งปี! ร่วมงานวัดญี่ปุ่นที่แฟชั่นไอส์แลนด์ พร้อมข่าวดีที่ทำให้แฟนคลับทั้งฮอลล์เฮลั่นกับการรับตำแหน่งดับเบิ้ลเซ็นเตอร์",
      featured: true,
      image: "",
      photos: [
        { src: "assets/photos/sample-07-jul-01.svg", alt: "ตัวอย่างภาพสถานีกรกฎาคม (มุมที่ 1)", focalPoint: { x: 50, y: 34 } },
        { src: "assets/photos/sample-07-jul-02.svg", alt: "ตัวอย่างภาพสถานีกรกฎาคม (มุมที่ 2)", focalPoint: { x: 50, y: 34 } }
      ],
      video: { src: "", webm: "", poster: "" },
      focalPoint: { x: 50, y: 28 }
    },

    // --- เดือน 8: สิงหาคม ---
    {
      month: 8,
      title: "ขึ้นเวทีใหญ่ “NIPPON HAKU BANGKOK 2026”",
      type: "คอนเสิร์ต/อีเวนต์/แฟนมีต",
      date: "28–30 ส.ค. 2026",
      desc: "รวมพลังสมาชิก BNK48 ครบทีมโชว์จัดเต็มบน Main Stage มหกรรมญี่ปุ่นที่ใหญ่ที่สุดในไทย",
      featured: true,
      image: "",
      photos: [
        { src: "assets/photos/sample-08-aug-01.svg", alt: "ตัวอย่างภาพสถานีสิงหาคม (มุมที่ 1)", focalPoint: { x: 50, y: 34 } },
        { src: "assets/photos/sample-08-aug-02.svg", alt: "ตัวอย่างภาพสถานีสิงหาคม (มุมที่ 2)", focalPoint: { x: 50, y: 34 } }
      ],
      video: { src: "", webm: "", poster: "" },
      focalPoint: { x: 50, y: 28 }
    },

    // --- เดือน 9: กันยายน ---
    {
      month: 9,
      title: "งานการกุศล “Praew Charity 2026 : The Power of US”",
      type: "โฆษณา/แบรนด์/นิตยสาร",
      date: "5 ก.ย. 2026",
      desc: "ร่วมขึ้นโชว์ส่งต่อพลังแห่งการให้ในงานการกุศลประจำปีของนิตยสารแพรว ณ สยามพารากอน",
      featured: true,
      image: "",
      photos: [
        { src: "assets/photos/sample-09-sep-01.svg", alt: "ตัวอย่างภาพสถานีกันยายน (มุมที่ 1)", focalPoint: { x: 50, y: 34 } },
        { src: "assets/photos/sample-09-sep-02.svg", alt: "ตัวอย่างภาพสถานีกันยายน (มุมที่ 2)", focalPoint: { x: 50, y: 34 } }
      ],
      video: { src: "", webm: "", poster: "" },
      focalPoint: { x: 50, y: 28 }
    },

    // --- เดือน 10: ตุลาคม ---
    {
      month: 10,
      title: "MV Premiere & First Performance “อยากจะไปกับเธอ” (Double Center)",
      type: "เพลง/MV",
      date: "3 ต.ค. 2026",
      desc: "วันออกเดินทางอย่างเป็นทางการของซิงเกิลพิเศษ Kimi to Doko ka e Ikitai ที่แพรวยืนตำแหน่งดับเบิ้ลเซ็นเตอร์เปล่งประกายที่สุด",
      featured: true,
      image: "",
      photos: [
        { src: "assets/photos/sample-10-oct-01.svg", alt: "ตัวอย่างภาพสถานีตุลาคม (มุมที่ 1)", focalPoint: { x: 50, y: 34 } },
        { src: "assets/photos/sample-10-oct-02.svg", alt: "ตัวอย่างภาพสถานีตุลาคม (มุมที่ 2)", focalPoint: { x: 50, y: 34 } },
        { src: "assets/photos/sample-10-oct-03.svg", alt: "ตัวอย่างภาพสถานีตุลาคม (มุมที่ 3)", focalPoint: { x: 50, y: 34 } }
      ],
      video: { src: "", webm: "", poster: "" },
      focalPoint: { x: 50, y: 28 }
    },
    {
      month: 10,
      title: "BNK48 & CGM48 Fan Festival 2026 ณ MCC Hall บางกะปิ",
      type: "คอนเสิร์ต/อีเวนต์/แฟนมีต",
      date: "3 ต.ค. 2026",
      desc: "เวทีเปิดตัวการแสดงสดครั้งแรกของเพลง “อยากจะไปกับเธอ” ท่ามกลางเสียงเชียร์อบอุ่นจากแฟนคลับ",
      featured: false,
      image: "",
      photos: [],
      video: { src: "", webm: "", poster: "" },
      focalPoint: { x: 50, y: 28 }
    },

    // --- เดือน 11: พฤศจิกายน (สถานีที่คึกคักที่สุด 4 งาน!) ---
    {
      month: 11,
      title: "คว้าอันดับ 22 (Under Girls) — General Election 2026",
      type: "อื่นๆ",
      date: "14 พ.ย. 2026",
      desc: "อีกหนึ่งความสำเร็จครั้งใหญ่จากความพยายามตลอดปีและแรงเชียร์ 28,319.84 Tokens ที่ส่งแพรวติดอันดับ Under Girls",
      featured: true,
      image: "",
      photos: [
        { src: "assets/photos/sample-11-nov-01.svg", alt: "ตัวอย่างภาพสถานีพฤศจิกายน (มุมที่ 1)", focalPoint: { x: 50, y: 34 } },
        { src: "assets/photos/sample-11-nov-02.svg", alt: "ตัวอย่างภาพสถานีพฤศจิกายน (มุมที่ 2)", focalPoint: { x: 50, y: 34 } },
        { src: "assets/photos/sample-11-nov-03.svg", alt: "ตัวอย่างภาพสถานีพฤศจิกายน (มุมที่ 3)", focalPoint: { x: 50, y: 34 } }
      ],
      video: { src: "", webm: "", poster: "" },
      focalPoint: { x: 50, y: 28 }
    },
    {
      month: 11,
      title: "ปล่อยสตรีมมิ่งและอัลบั้ม “อยากจะไปกับเธอ” อย่างเป็นทางการ",
      type: "เพลง/MV",
      date: "1 พ.ย. 2026",
      desc: "ซิงเกิลพิเศษ BNK48 & CGM48 พร้อมให้ฟังทุกแพลตฟอร์มสตรีมมิ่งทั่วโลก",
      featured: false,
      image: "",
      photos: [],
      video: { src: "", webm: "", poster: "" },
      focalPoint: { x: 50, y: 28 }
    },
    {
      month: 11,
      title: "คอนเสิร์ตใหญ่ “JOURNEY OF DREAMS” BNK48 & CGM48 2026",
      type: "คอนเสิร์ต/อีเวนต์/แฟนมีต",
      date: "14 พ.ย. 2026",
      desc: "ขึ้นเวทีคอนเสิร์ตใหญ่แห่งปีร่วมสร้างความทรงจำอันงดงามคู่กับวันประกาศผลเลือกตั้ง",
      featured: false,
      image: "",
      photos: [],
      video: { src: "", webm: "", poster: "" },
      focalPoint: { x: 50, y: 28 }
    },
    {
      month: 11,
      title: "ซีรีส์ “Shock Me Girls ซีซัน 2” ออกอากาศตอนแรก",
      type: "ละคร/ซีรีส์/รายการ",
      date: "28 พ.ย. 2026",
      desc: "กลับมาสานต่อความสนุกในซีซันใหม่ให้แฟนๆ ติดตามกันต่อในช่วงปลายปี",
      featured: false,
      image: "",
      photos: [],
      video: { src: "", webm: "", poster: "" },
      focalPoint: { x: 50, y: 28 }
    },

    // --- เดือน 12: ธันวาคม ---
    {
      month: 12,
      title: "Praew & Wawa BNK48's Birthday Fanmeet",
      type: "คอนเสิร์ต/อีเวนต์/แฟนมีต",
      date: "20 ธ.ค. 2026",
      desc: "งานแฟนมีตติ้งฉลองวันเกิดสุดอบอุ่น ณ The Bazaar Hotel Bangkok ปิดท้ายขบวนปี 2026 ด้วยรอยยิ้มและคำขอบคุณจากหัวใจ",
      featured: true,
      image: "",
      photos: [
        { src: "assets/photos/sample-12-dec-01.svg", alt: "ตัวอย่างภาพสถานีธันวาคม (มุมที่ 1)", focalPoint: { x: 50, y: 34 } },
        { src: "assets/photos/sample-12-dec-02.svg", alt: "ตัวอย่างภาพสถานีธันวาคม (มุมที่ 2)", focalPoint: { x: 50, y: 34 } }
      ],
      video: { src: "", webm: "", poster: "" },
      focalPoint: { x: 50, y: 28 }
    }
  ],

  topWorks: [
    {
      rank: 1,
      title: "Double Center เพลง “อยากจะไปกับเธอ (Kimi to Doko ka e Ikitai)”",
      type: "เพลง/MV",
      date: "ตุลาคม 2026",
      reason: "เพราะเป็นก้าวที่เปล่งประกายที่สุดในปี 2026 ที่แพรวได้รับหน้าที่ดับเบิ้ลเซ็นเตอร์ซิงเกิลพิเศษ พาทุกคนออกเดินทางไปด้วยกันในบรรยากาศสุดอบอุ่น",
      image: "assets/photos/sample-10-oct-01.svg",
      focalPoint: { x: 50, y: 34 }
    },
    {
      rank: 2,
      title: "คว้าอันดับ 22 (Under Girls) งานเลือกตั้ง General Election 2026",
      type: "อื่นๆ",
      date: "14 พฤศจิกายน 2026",
      reason: "เพราะทุกคะแนน 28,319.84 Tokens คือบทพิสูจน์ความรักและความตั้งใจของแพรวที่เติบโตจนแฟนคลับพร้อมโอบกอดและเดินเคียงข้าง",
      image: "assets/photos/sample-11-nov-01.svg",
      focalPoint: { x: 50, y: 34 }
    },
    {
      rank: 3,
      title: "เลื่อนขั้นสู่ BNK48 Team BIII อย่างเป็นทางการ",
      type: "อื่นๆ",
      date: "30 พฤษภาคม 2026",
      reason: "เพราะเป็นหนึ่งในเมมเบอร์รุ่น 6 กลุ่มแรกที่ได้รับความไว้วางใจขึ้นทีมหลัก เปิดประตูสู่เวทีและโอกาสใหม่ๆ ตลอดทั้งปี",
      image: "assets/photos/sample-05-may-01.svg",
      focalPoint: { x: 50, y: 34 }
    }
  ],

  fanMessage:
    "ขอบคุณแพรวที่ตั้งใจและเปล่งประกายตลอดปี 2026 นะ\n\n" +
    "ตั้งแต่วันที่ได้เห็นแพรวในซีรีส์ วันที่ได้เลื่อนขั้นสู่ Team BIII ไปจนถึงวันที่แพรวยืนเป็นเซ็นเตอร์เพลง “อยากจะไปกับเธอ” และคว้าอันดับ 22 ใน GE6 ทุกสถานีที่ผ่านมาเต็มไปด้วยรอยยิ้มและความภูมิใจของพวกเราเสมอ\n\n" +
    "ไม่ว่าปี 2027 รถไฟขบวนนี้จะพาไปไกลแค่ไหน ขอให้รู้ไว้ว่ายังมีพวกเรานั่งอยู่ข้างหน้าต่าง คอยโบกมือและเดินทางไปกับแพรวเสมอนะ",

  secretMessage:
    "ปู๊น~ ปู๊น! คุณพบตั๋วลับของขบวนพิเศษแล้ว! แฟนคลับทุกคนฝากนายสถานีมากระซิบว่า: “ไม่ว่าจะสถานีที่คึกคักหรือสถานีพักผ่อน แพรวเก่งที่สุดเสมอ และพวกเราก็ดีใจมากที่ได้ขึ้นรถไฟขบวนปี 2026 มาพร้อมกับเธอนะ”"
};
