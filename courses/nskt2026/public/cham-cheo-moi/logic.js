// Màn hình chấm chéo (lớp offline thứ Sáu): phần xử lý thuần, không đụng tới trang web, có kiểm thử riêng.
// Dựng lại theo cách màn hình chấm chéo cũ hoạt động, có sửa một lỗi đo độ dài khi chia trang (xem `paginate`).

export const TEAM_IDS = Array.from({ length: 12 }, (_, i) => `T${String(i + 1).padStart(2, "0")}`);
export const COLORS = {
  T01: "#f4cf9b", T02: "#f0aaa8", T03: "#c7b7ea", T04: "#9ecbf0", T05: "#9edfc5", T06: "#d8dc94",
  T07: "#f2bd84", T08: "#d5a7cf", T09: "#94d8d8", T10: "#b5d59b", T11: "#f2c5a8", T12: "#aebbe6",
};
/** Số chữ tối đa trên một trang nhận xét. */
export const PAGE_LIMIT = 720;

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** "20/11/2026 19:48:05" (giờ trong Google Sheet) hoặc chuỗi ISO → mili giây; không đọc được thì 0. */
export function parseTime(s) {
  const v = String(s || "");
  const m = v.match(/(\d\d)\/(\d\d)\/(\d{4}) (\d\d):(\d\d):(\d\d)/);
  if (m) return Date.UTC(+m[3], +m[2] - 1, +m[1], +m[4], +m[5], +m[6]);
  const t = Date.parse(v);
  return Number.isFinite(t) ? t : 0;
}

/**
 * Một lượt chấm hợp lệ: { khoa, gui, nguoiCham:{id,ten,doi}, nguoiNhan:{id,ten,doi}, tomTat, tieuChi:[{ten,diem,nhanXet}], diemTB }.
 * Đội phải là T01…T12, hai người khác nhau, có tên và có khoá nhận dạng.
 */
export function validRecord(r) {
  return !!r && typeof r.khoa === "string" && r.khoa !== "" &&
    TEAM_IDS.includes(r.nguoiCham?.doi) && TEAM_IDS.includes(r.nguoiNhan?.doi) &&
    r.nguoiCham.id !== r.nguoiNhan.id && !!r.nguoiCham.ten && !!r.nguoiNhan.ten;
}

/** Lọc lượt hợp lệ, gộp lượt cùng khoá (lấy bản mới nhất, giữ vị trí cũ), xếp theo giờ gửi rồi theo thứ tự nguồn. */
export function normalizeRecords(list) {
  const m = new Map();
  (list || []).forEach((r, sourceIndex) => {
    if (!validRecord(r)) return;
    const timestamp = parseTime(r.gui);
    const prev = m.get(r.khoa);
    m.set(r.khoa, { ...r, timestamp, sourceIndex: prev ? prev.sourceIndex : sourceIndex });
  });
  return [...m.values()].sort((a, b) => {
    if (a.timestamp && b.timestamp) return a.timestamp - b.timestamp || a.sourceIndex - b.sourceIndex;
    if (a.timestamp) return -1;
    if (b.timestamp) return 1;
    return a.sourceIndex - b.sourceIndex;
  });
}

/** Các mục chữ của một lượt: tóm tắt, từng tiêu chí (kèm điểm), điểm trung bình. Mục trống bị bỏ. */
export function fieldsOf(r) {
  const out = [];
  const tomTat = String(r.tomTat || "").trim();
  if (tomTat) out.push({ label: "Nhận xét tổng hợp", text: tomTat });
  for (const c of r.tieuChi || []) {
    const nhanXet = String(c.nhanXet || "").trim();
    const diem = String(c.diem ?? "").trim();
    if (nhanXet || diem) out.push({ label: String(c.ten || "Tiêu chí").trim(), text: `${diem ? `${diem} điểm · ` : ""}${nhanXet}`.trim() });
  }
  const tb = String(r.diemTB ?? "").trim();
  if (tb) out.push({ label: "Điểm trung bình", text: tb });
  return out;
}

const pieceLen = (f) => `${f.label}: ${f.text}`.length;
const pageLen = (page) => page.reduce((n, f) => n + pieceLen(f), 0) + 3 * Math.max(0, page.length - 1);

/**
 * Chia các mục chữ thành từng trang tối đa `limit` chữ, giữ nguyên văn, không cắt ý.
 * Mục dài hơn một trang được cắt theo từ, trang tiếp theo ghi "(tiếp)".
 * (Bản cũ đo độ dài các mục đã xếp bằng cách nối đối tượng thành chữ "[object Object]", nên trang có thể dài hơn giới hạn; bản này đo đúng.)
 */
export function paginate(fields, limit = PAGE_LIMIT) {
  const pages = [];
  let current = [];
  for (const f of fields) {
    if (pieceLen(f) > limit) {
      if (current.length) { pages.push(current); current = []; }
      let first = true;
      let part = "";
      const label = () => (first ? f.label : `${f.label} (tiếp)`);
      for (const w of f.text.split(/\s+/).filter(Boolean)) {
        const next = part ? `${part} ${w}` : w;
        if (part && label().length + 2 + next.length > limit) {
          pages.push([{ label: label(), text: part }]);
          first = false;
          part = w;
        } else part = next;
      }
      if (part) current = [{ label: label(), text: part }];
      continue;
    }
    if (current.length && pageLen(current) + 3 + pieceLen(f) > limit) { pages.push(current); current = []; }
    current.push(f);
  }
  if (current.length) pages.push(current);
  return pages.length ? pages : [[{ label: "Nhận xét", text: "Không có nội dung chữ." }]];
}

/** Thời gian đọc một trang (mili giây): 3,5 giây + 28 ms mỗi chữ, trong khoảng 5–24 giây, nhân với hệ số tốc độ. */
export const readMs = (chars, speed = 1, max = 24000) => Math.max(5000, Math.min(max, 3500 + chars * 28)) * speed;
/** Chặng 2 hiện cả 6 câu trả lời cùng lúc nên cho đọc lâu hơn, tối đa 50 giây. */
export const READ_MAX_ALL = 50000;

export function formatDate(iso) {
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso || "—";
}

/** "20/11/2026 19:11:34" → "19:11" (hoặc "19:11:34" khi withSeconds); không đọc được thì trả nguyên chuỗi. */
export function shortTime(gui, withSeconds = false) {
  const m = String(gui || "").match(/(\d\d):(\d\d):(\d\d)/);
  return m ? (withSeconds ? `${m[1]}:${m[2]}:${m[3]}` : `${m[1]}:${m[2]}`) : String(gui || "");
}

/** "Đã cập nhật 3 giây trước" cho số giây đã qua kể từ lần lấy dữ liệu thành công. */
export function agoText(sec) {
  if (sec < 2) return "Đã cập nhật vừa xong";
  if (sec < 60) return `Đã cập nhật ${sec} giây trước`;
  return `Đã cập nhật ${Math.floor(sec / 60)} phút trước`;
}

/** Ngày hôm nay theo giờ Việt Nam, dạng YYYY-MM-DD. */
export function todayVN(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const p = (t) => parts.find((x) => x.type === t)?.value;
  return `${p("year")}-${p("month")}-${p("day")}`;
}

/** Giờ kết thúc buổi học (giờ Việt Nam) để đếm ngược; đổi tạm bằng đường dẫn `?het=20:30`. Chỉ hiện trong số giờ cuối trước khi hết buổi. */
export const CLASS_END_TIME = "21:00";
export const COUNTDOWN_WINDOW_H = 4;

/** Số giây từ bây giờ (giờ Việt Nam) đến giờ kết thúc `HH:MM` trong ngày; âm hoặc 0 nếu đã hết. Giờ sai định dạng thì dùng giờ mặc định. */
export function secondsToEnd(now = new Date(), end = CLASS_END_TIME) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(end).trim()) || /^(\d{1,2}):(\d{2})$/.exec(CLASS_END_TIME);
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const p = (t) => Number(parts.find((x) => x.type === t)?.value);
  return Number(m[1]) * 3600 + Number(m[2]) * 60 - (p("hour") * 3600 + p("minute") * 60 + p("second"));
}

/** "01:15:45" từ số giây còn lại. */
export function clockText(sec) {
  const s = Math.max(0, Math.floor(sec));
  const two = (n) => String(n).padStart(2, "0");
  return `${two(Math.floor(s / 3600))}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}`;
}

/** Chữ đồng hồ đếm ngược, hoặc null khi chưa tới giờ hiện (còn quá `COUNTDOWN_WINDOW_H` giờ) hoặc đã hết giờ. */
export function countdownText(now = new Date(), end = CLASS_END_TIME) {
  const sec = secondsToEnd(now, end);
  return sec > 0 && sec <= COUNTDOWN_WINDOW_H * 3600 ? clockText(sec) : null;
}

/** Còn bằng này giây thì phát chuông ngắn nhắc "còn 5 phút". */
export const WARN_SECONDS = 300;

/** Tạo bộ đếm: nếu ngay từ đầu chỉ còn ≤ 5 phút thì coi như đã nhắc, không phát chuông ngắn; đã hết giờ (mở trang muộn) thì không phát chuông dài. */
export function newTimer(endMs, nowMs) {
  return { endMs, warned: endMs - nowMs <= WARN_SECONDS * 1000, ended: endMs <= nowMs };
}

/**
 * Một nhịp của bộ đếm: số giây còn lại và chuông cần phát lúc này ("warn" = còn 5 phút, "end" = hết giờ), mỗi chuông chỉ một lần.
 * Trả về bộ đếm mới (không sửa bộ đếm cũ).
 */
export function timerStep(timer, nowMs) {
  const remaining = Math.max(0, Math.ceil((timer.endMs - nowMs) / 1000));
  let ring = null;
  const next = { ...timer };
  if (remaining <= 0) {
    if (!timer.ended) ring = "end";
    next.ended = true;
    next.warned = true;
  } else if (!timer.warned && remaining <= WARN_SECONDS) {
    ring = "warn";
    next.warned = true;
  }
  return { remaining, ring, timer: next };
}

/** Số lượt đang chờ chiếu của mỗi đội nhận, tính từ vị trí `from`. */
export function pendingOf(records, from = 0) {
  const m = new Map();
  for (let i = from; i < records.length; i++) m.set(records[i].nguoiNhan.doi, (m.get(records[i].nguoiNhan.doi) || 0) + 1);
  return m;
}

/**
 * Nội dung hướng dẫn chiếu khi hôm nay chưa có lượt chấm (theo slide "Tranh biện nhóm" chặng 2 của BTC, 25/12/2026).
 * Chuỗi HTML tin cậy, viết cố định ở đây; <em> là phần nhấn mạnh (chữ đỏ), <i> là ghi chú nghiêng.
 */
export const GUIDE_HTML =
  '<div class="g-text">' +
  '<h2>TRANH BIỆN NHÓM</h2>' +
  '<p class="g-sub"><b>Khó tính</b> (có quan sát tâm) <b>để nâng mình &amp; người cùng tốt lên</b></p>' +
  '<p><span class="g-h">Mục đích:</span> Tranh biện nhóm có Chánh kiến (tranh biện dựa trên những gì đã học)</p>' +
  '<p class="g-h">Cách thức:</p>' +
  '<p>1. Chia nhóm <em>3 người</em> (ko cùng đội)</p>' +
  '<p>2. Trình bày và phản biện (<em>25p/lượt</em>)</p>' +
  '<p class="g-in">+ Trình bày: lần lượt mỗi thành viên <em>trình bày slide “Quan sát để thấy”</em> của mình (10p/lượt) <i>(chậm rãi, điềm đạm, thở bụng)</i></p>' +
  '<p class="g-in">+ Hỏi: các thành viên còn lại lắng nghe &amp; lần lượt <em>đặt tối thiểu 1 câu hỏi theo các khung tư duy Chánh kiến</em> đã học (5p/câu) <i>(lắng nghe sâu, có Chánh kiến)</i></p>' +
  '<p>3. <em>Chấm điểm chéo</em> theo khung mới (quét QRcode, 5p/lượt)</p>' +
  '</div>';

/** "4,25" hoặc "4.25" → 4.25; không phải số thì null. */
const num = (s) => { const v = String(s ?? "").trim().replace(",", "."); return /^\d+(\.\d+)?$/.test(v) ? Number(v) : null; };

/** Điểm trung bình của một lượt: lấy cột "Điểm TB"; cột đó trống thì tự tính từ các tiêu chí có điểm. */
export function scoreOf(r) {
  const tb = num(r.diemTB);
  if (tb !== null) return tb;
  const list = (r.tieuChi || []).map((c) => num(c.diem)).filter((n) => n !== null);
  return list.length ? list.reduce((a, b) => a + b, 0) / list.length : null;
}

/**
 * Tổng kết một buổi: xếp hạng người ĐƯỢC CHẤM theo trung bình các lượt nhận được (làm tròn 2 số lẻ).
 * Bằng điểm thì ai được nhiều lượt chấm hơn xếp trên, rồi theo tên. `cuoi` không bao giờ trùng người với `dau`.
 * `dauCung` / `cuoiCung`: số người cùng điểm với vị trí sát ngoài nhóm nhưng không đủ chỗ hiện.
 */
export function rankReceived(records, size = 3) {
  const m = new Map();
  for (const r of records) {
    const d = scoreOf(r);
    if (d === null) continue;
    const p = m.get(r.nguoiNhan.id) || { ...r.nguoiNhan, luot: 0, tong: 0 };
    p.luot++;
    p.tong += d;
    m.set(p.id, p);
  }
  const all = [...m.values()]
    .map(({ tong, ...p }) => ({ ...p, diem: Math.round((tong / p.luot) * 100) / 100 }))
    .sort((a, b) => b.diem - a.diem || b.luot - a.luot || a.ten.localeCompare(b.ten, "vi") || a.id.localeCompare(b.id))
    .map((p, i) => ({ ...p, hang: i + 1 }));
  const dau = all.slice(0, size);
  const cuoi = all.slice(Math.max(size, all.length - size));
  const rest = all.slice(size, Math.max(size, all.length - size));
  return {
    tong: all.length,
    dau,
    cuoi,
    dauCung: dau.length ? [...rest, ...cuoi].filter((p) => p.diem === dau.at(-1).diem).length : 0,
    cuoiCung: cuoi.length ? [...dau, ...rest].filter((p) => p.diem === cuoi[0].diem).length : 0,
  };
}
