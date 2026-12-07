/* ============================================================================
   js/data.js — ข้อมูลทั้งหมดของเว็บ "แพรว BNK48 · Year in Review 2026"
   แก้ข้อมูลงานรายเดือน, รูปภาพ/วิดีโอ, จุดโฟกัสใบหน้า, สีเด่น, ข้อความแฟนคลับ
   และข้อความตั๋วลับได้ที่ไฟล์นี้ไฟล์เดียว
   ============================================================================ */

window.PRAEW_CONFIG = {
  // ความเร็วเลื่อนอัตโนมัติของปุ่ม "อ่านต่อเนื่อง" (พิกเซลต่อวินาที)
  autoScrollPxPerSecDesktop: 240,
  autoScrollPxPerSecMobile: 165,

  // ระยะเวลานับตัวเลขด้วย easeOutExpo (มิลลิวินาที)
  counterMs: 950,
  typingCharMs: 32,

  // จำนวนอนุภาค/คอนเฟตติสูงสุด (คุมประสิทธิภาพ 60fps บนมือถือ)
  maxParticles: 34,
  maxConfetti: 38,

  // เสียงเอฟเฟกต์ปิดเป็นค่าเริ่มต้นเสมอ (เคารพนโยบาย autoplay)
  soundDefaultOn: false,
  whistleTapTarget: 5,

  // เปิด/ปิดป้ายแนะนำตำแหน่งวางไฟล์สื่อในโหมดตัวอย่าง (เปลี่ยนเป็น false เมื่อใส่รูปจริงครบ)
  showPlaceholderHints: true
};

/* ============================================================================
   ข้อมูลสื่อหน้า Hero และไฟล์เสียงเสริม (ปล่อยว่างไว้ได้ ระบบมี fallback สวยๆ อัตโนมัติ)
   ============================================================================ */
window.PRAEW_MEDIA_CONFIG = {
  hero: {
    // วางไฟล์ใน assets/videos/ และ assets/posters/ แล้วใส่ชื่อไฟล์ด้านล่าง
    videoSrc: "",      // ตัวอย่าง: "assets/videos/hero-train.mp4"
    videoWebm: "",     // ตัวอย่าง: "assets/videos/hero-train.webm"
    poster: "",        // ตัวอย่าง: "assets/posters/hero-poster.jpg"
    alt: "บรรยากาศขบวนรถไฟปี 2026 ของ แพรว BNK48",
    focalPoint: { x: 50, y: 35 }
  },
  audio: {
    // หากยังไม่มีไฟล์เสียง ปล่อยว่างไว้ ระบบจะใช้เสียงสังเคราะห์ Web Audio API แทนโดยไม่ error
    railLoop: "",      // ตัวอย่าง: "assets/audio/rail-loop.mp3"
    chime: "",         // ตัวอย่าง: "assets/audio/chime.mp3"
    stamp: ""          // ตัวอย่าง: "assets/audio/stamp.mp3"
  }
};

/* ============================================================================
   พาเลตสีและบรรยากาศประจำทั้ง 12 สถานี (ฐาน #141326 ไล่โทนอบอุ่นยามเย็น-กลางคืน)
   หมายเหตุ: เมื่อใส่รูปจริงในสถานีนั้น ระบบจะดึงสีเด่นจากรูปด้วย Canvas 16×16 มาปรับ
   --accent อัตโนมัติ และใช้ค่า accent ด้านล่างเป็น fallback เสมอ
   ============================================================================ */
window.MONTH_META = [
  { num: 1,  short: "ม.ค.", name: "มกราคม",    code: "01-jan", accent: "#e88b5a", top: "#141326", mid: "#3a2748", bot: "#8c4a46", sky1: "#1c2547", sky2: "#d98b66", stripe: "#e88b5a", scene: "winterDawn",     particle: "sparkle", coach: "ตู้ 1 · ที่นั่ง 01A" },
  { num: 2,  short: "ก.พ.", name: "กุมภาพันธ์", code: "02-feb", accent: "#e36d8b", top: "#141326", mid: "#4b2342", bot: "#964660", sky1: "#2d1a3d", sky2: "#db7c92", stripe: "#e36d8b", scene: "roseDusk",       particle: "petal",   coach: "ตู้ 1 · ที่นั่ง 02B" },
  { num: 3,  short: "มี.ค.", name: "มีนาคม",    code: "03-mar", accent: "#f09c56", top: "#141326", mid: "#452b42", bot: "#9c5c42", sky1: "#252044", sky2: "#e89c63", stripe: "#f09c56", scene: "sakuraHills",    particle: "blossom", coach: "ตู้ 2 · ที่นั่ง 03A" },
  { num: 4,  short: "เม.ย.", name: "เมษายน",    code: "04-apr", accent: "#8c9be0", top: "#101224", mid: "#1c2345", bot: "#2c3461", sky1: "#0c1124", sky2: "#26325e", stripe: "#8c9be0", scene: "starlitRest",    particle: "star",    coach: "ตู้พักผ่อน · 04C" },
  { num: 5,  short: "พ.ค.", name: "พฤษภาคม",   code: "05-may", accent: "#f5b04f", top: "#141326", mid: "#4d2c40", bot: "#a36339", sky1: "#281e42", sky2: "#efa958", stripe: "#f5b04f", scene: "goldenCity",     particle: "firefly", coach: "ตู้ 3 · ที่นั่ง 05A" },
  { num: 6,  short: "มิ.ย.", name: "มิถุนายน",  code: "06-jun", accent: "#56b3be", top: "#111829", mid: "#21364d", bot: "#4d5968", sky1: "#16243d", sky2: "#5a768a", stripe: "#56b3be", scene: "rainyTrack",     particle: "rain",    coach: "ตู้ 3 · ที่นั่ง 06B" },
  { num: 7,  short: "ก.ค.", name: "กรกฎาคม",   code: "07-jul", accent: "#ee714d", top: "#141326", mid: "#49223a", bot: "#9c4738", sky1: "#221536", sky2: "#d86442", stripe: "#ee714d", scene: "festivalNight",  particle: "lantern", coach: "ตู้ 4 · ที่นั่ง 07A" },
  { num: 8,  short: "ส.ค.", name: "สิงหาคม",   code: "08-aug", accent: "#52b09a", top: "#111a29", mid: "#223b47", bot: "#7c5b4a", sky1: "#182b3e", sky2: "#b6855c", stripe: "#52b09a", scene: "coastalDusk",    particle: "sparkle", coach: "ตู้ 4 · ที่นั่ง 08B" },
  { num: 9,  short: "ก.ย.", name: "กันยายน",   code: "09-sep", accent: "#b67dd1", top: "#141326", mid: "#3b2754", bot: "#855061", sky1: "#241b45", sky2: "#b8767d", stripe: "#b67dd1", scene: "twilightBridge", particle: "rain",    coach: "ตู้ 5 · ที่นั่ง 09A" },
  { num: 10, short: "ต.ค.", name: "ตุลาคม",    code: "10-oct", accent: "#f47948", top: "#141326", mid: "#59223a", bot: "#ad5337", sky1: "#301433", sky2: "#ea8544", stripe: "#f47948", scene: "sunsetExpress",  particle: "leaf",    coach: "ตู้พิเศษ · ที่นั่ง 10A" },
  { num: 11, short: "พ.ย.", name: "พฤศจิกายน", code: "11-nov", accent: "#f2b052", top: "#131229", mid: "#35214d", bot: "#8f4e48", sky1: "#171638", sky2: "#995054", stripe: "#f2b052", scene: "nightConcert",   particle: "sparkle", coach: "ตู้ 6 · ที่นั่ง 11A" },
  { num: 12, short: "ธ.ค.", name: "ธันวาคม",   code: "12-dec", accent: "#e8bd74", top: "#101326", mid: "#202747", bot: "#4d405c", sky1: "#0d1329", sky2: "#313a61", stripe: "#e8bd74", scene: "winterNight",    particle: "snow",    coach: "ตู้สุดท้าย · 12A" }
];

window.CATEGORY_META = {
  "เพลง/MV":                  { color: "#e05a3f", short: "เพลง/MV" },
  "คอนเสิร์ต/อีเวนต์/แฟนมีต": { color: "#c7417b", short: "คอนเสิร์ต/อีเวนต์" },
  "ละคร/ซีรีส์/รายการ":       { color: "#188c8c", short: "ละคร/ซีรีส์" },
  "โฆษณา/แบรนด์/นิตยสาร":     { color: "#b87a14", short: "แบรนด์/นิตยสาร" },
  "อื่นๆ":                    { color: "#6d55c9", short: "โมเมนต์สำคัญอื่นๆ" }
};

/* ============================================================================
   ข้อมูลหลักของปี 2026 (YEAR_REVIEW_DATA) — คงข้อความและคำบรรยายเดิมครบทั้งหมด
   ============================================================================
   วิธีใส่รูปและวิดีโอในแต่ละงาน:
   - photos: อาร์เรย์ของรูปภาพ (ใส่ได้หลายรูป! ถ้ามี 2+ รูปจะแสดงเป็นคอลลาจโพลารอยด์)
     ตัวอย่าง:
     photos: [
       {
         src: "assets/photos/10-oct-01.jpg",
         webp: "assets/photos/10-oct-01.webp",  // ตัวเลือกเสริม (ถ้ามี)
         avif: "",                              // ตัวเลือกเสริม (ถ้ามี)
         srcset: "",                            // ตัวเลือกเสริม เช่น "...-800.jpg 800w, ...-1600.jpg 1600w"
         alt: "แพรว BNK48 ในงานเปิดตัวเพลง อยากจะไปกับเธอ",
         focalPoint: { x: 50, y: 28 }           // จุดโฟกัสใบหน้าแพรว (0-100%)
       }
     ]
   - video: { src: "assets/videos/10-oct-01.mp4", webm: "", poster: "assets/posters/10-oct-01.jpg" }
   - focalPoint: { x: 50, y: 30 }  // จุดโฟกัสหลักของงานนี้ (ใช้กำหนด object-position)
   - image: ""                     // ช่องเดิมสำหรับ Data URI หรือ path รูปเดี่ยว (ยังรองรับย้อนหลังครบ)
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
      photos: [],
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
      photos: [],
      video: { src: "", webm: "", poster: "" },
      focalPoint: { x: 50, y: 26 }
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
      focalPoint: { x: 50, y: 30 }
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
      photos: [],
      video: { src: "", webm: "", poster: "" },
      focalPoint: { x: 50, y: 28 }
    },

    // --- เดือน 4: เมษายน (สถานีพักผ่อน — หากมีภาพบรรยากาศหรือกิจกรรมเพิ่มเติม ใส่เพิ่มที่นี่ได้เลย) ---

    // --- เดือน 5: พฤษภาคม ---
    {
      month: 5,
      title: "เลื่อนขั้นสู่ “BNK48 Team BIII” อย่างเป็นทางการ",
      type: "อื่นๆ",
      date: "30 พ.ค. 2026",
      desc: "ก้าวสำคัญอันน่าภาคภูมิใจในงานฉลองครบรอบ 9 ปี เมื่อแพรวได้รับประกาศเลื่อนขั้นเป็นหนึ่งในเมมเบอร์รุ่น 6 กลุ่มแรกของ Team BIII",
      featured: true,
      image: "",
      photos: [],
      video: { src: "", webm: "", poster: "" },
      focalPoint: { x: 50, y: 26 }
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
      focalPoint: { x: 50, y: 30 }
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
      photos: [],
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
      focalPoint: { x: 50, y: 30 }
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
      photos: [],
      video: { src: "", webm: "", poster: "" },
      focalPoint: { x: 50, y: 26 }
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
      photos: [],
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
      photos: [],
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
      photos: [],
      video: { src: "", webm: "", poster: "" },
      focalPoint: { x: 50, y: 26 }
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
      focalPoint: { x: 50, y: 30 }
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
      photos: [],
      video: { src: "", webm: "", poster: "" },
      focalPoint: { x: 50, y: 26 }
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
      focalPoint: { x: 50, y: 30 }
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
      focalPoint: { x: 50, y: 30 }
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
      focalPoint: { x: 50, y: 30 }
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
      photos: [],
      video: { src: "", webm: "", poster: "" },
      focalPoint: { x: 50, y: 28 }
    }
  ],

  // งานแห่งปี 3 ชิ้น (แสดงเรียง #3 -> #2 -> #1)
  topWorks: [
    {
      rank: 1,
      title: "Double Center เพลง “อยากจะไปกับเธอ (Kimi to Doko ka e Ikitai)”",
      type: "เพลง/MV",
      date: "ตุลาคม 2026",
      reason: "เพราะเป็นก้าวที่เปล่งประกายที่สุดในปี 2026 ที่แพรวได้รับหน้าที่ดับเบิ้ลเซ็นเตอร์ซิงเกิลพิเศษ พาทุกคนออกเดินทางไปด้วยกันในบรรยากาศสุดอบอุ่น",
      image: "",
      focalPoint: { x: 50, y: 26 }
    },
    {
      rank: 2,
      title: "คว้าอันดับ 22 (Under Girls) งานเลือกตั้ง General Election 2026",
      type: "อื่นๆ",
      date: "14 พฤศจิกายน 2026",
      reason: "เพราะทุกคะแนน 28,319.84 Tokens คือบทพิสูจน์ความรักและความตั้งใจของแพรวที่เติบโตจนแฟนคลับพร้อมโอบกอดและเดินเคียงข้าง",
      image: "",
      focalPoint: { x: 50, y: 26 }
    },
    {
      rank: 3,
      title: "เลื่อนขั้นสู่ BNK48 Team BIII อย่างเป็นทางการ",
      type: "อื่นๆ",
      date: "30 พฤษภาคม 2026",
      reason: "เพราะเป็นหนึ่งในเมมเบอร์รุ่น 6 กลุ่มแรกที่ได้รับความไว้วางใจขึ้นทีมหลัก เปิดประตูสู่เวทีและโอกาสใหม่ๆ ตลอดทั้งปี",
      image: "",
      focalPoint: { x: 50, y: 26 }
    }
  ],

  // ข้อความจากแฟนคลับถึงแพรว (คงข้อความเดิมครบ)
  fanMessage:
    "ขอบคุณแพรวที่ตั้งใจและเปล่งประกายตลอดปี 2026 นะ\n\n" +
    "ตั้งแต่วันที่ได้เห็นแพรวในซีรีส์ วันที่ได้เลื่อนขั้นสู่ Team BIII ไปจนถึงวันที่แพรวยืนเป็นเซ็นเตอร์เพลง “อยากจะไปกับเธอ” และคว้าอันดับ 22 ใน GE6 ทุกสถานีที่ผ่านมาเต็มไปด้วยรอยยิ้มและความภูมิใจของพวกเราเสมอ\n\n" +
    "ไม่ว่าปี 2027 รถไฟขบวนนี้จะพาไปไกลแค่ไหน ขอให้รู้ไว้ว่ายังมีพวกเรานั่งอยู่ข้างหน้าต่าง คอยโบกมือและเดินทางไปกับแพรวเสมอนะ",

  // ข้อความลับจากนายสถานี (คงข้อความเดิมครบ)
  secretMessage:
    "ปู๊น~ ปู๊น! คุณพบตั๋วลับของขบวนพิเศษแล้ว! แฟนคลับทุกคนฝากนายสถานีมากระซิบว่า: “ไม่ว่าจะสถานีที่คึกคักหรือสถานีพักผ่อน แพรวเก่งที่สุดเสมอ และพวกเราก็ดีใจมากที่ได้ขึ้นรถไฟขบวนปี 2026 มาพร้อมกับเธอนะ”"
};
