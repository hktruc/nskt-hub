// Màn hình chấm chéo bản mới (/cham-cheo-moi): đọc bảng tính "NSKT2026 - CHẤM CHÉO BÀI TẬP"
// (chặng 1: trang CHAM_CHEO_LOG, 4 tiêu chí + tóm tắt; chặng 2 từ 25/12/2026: trang CHAM_CHEO_LOG_C2, 6 tiêu chí)
// và danh sách đội từ trang CHECK_IN, rồi trả cho màn hình. CHỈ ĐỌC: không ghi gì vào D1 hay vào bảng tính.
// Cách đọc dựa trên bản bàn giao của màn hình cũ (cột, khoá nhận dạng, kiểm tra đầu bảng).

import { CHECKIN_RANGE, parseCheckIn } from "../attendance/offline";
import { COURSE } from "../course";
import type { Env } from "../env";
import { accessToken, parseServiceAccount, readRange, SheetsError } from "../google/sheets";

const HEADERS = ["Thời gian gửi", "Cập nhật lúc", "Số lần sửa", "Mã đợt", "Tên đợt", "Thôn", "Mã người chấm", "Người chấm", "Mã người được chấm", "Người được chấm"];
export type Phase = 1 | 2;
/** Vị trí cột của từng chặng (đếm từ 0). 10 cột đầu giống nhau; mỗi tiêu chí gồm cột điểm rồi cột nhận xét. */
const LAYOUT: Record<Phase, { range: string; summary: number | null; criteria: string[]; first: number; avg: number; key: number }> = {
  1: { range: "CHAM_CHEO_LOG!A1:Z10000", summary: 10, criteria: ["Sơ đồ", "Thuyết phục", "Phản biện", "Đặt câu hỏi"], first: 11, avg: 19, key: 24 },
  2: { range: "CHAM_CHEO_LOG_C2!A1:AC10000", summary: null, criteria: ["Khung tư duy", "Nguyên lý", "Sơ đồ hoá", "Trình bày", "Phản biện", "Đặt câu hỏi"], first: 10, avg: 22, key: 27 },
};
/** Ngày học thuộc chặng nào (hồ sơ khóa). */
export const phaseOf = (day: string): Phase => (COURSE.chamCheo && day >= COURSE.chamCheo.stage2Day ? 2 : 1);
const TEAM_RE = /^T(0[1-9]|1[0-2])(?=\d)/;
const nfc = (s: unknown) => String(s ?? "").normalize("NFC").trim();

export type StagePerson = { id: string; ten: string; doi: string };
export type StageRecord = {
  khoa: string;
  gui: string;
  ngay: string;
  nguoiCham: StagePerson;
  nguoiNhan: StagePerson;
  tomTat: string;
  tieuChi: { ten: string; diem: string; nhanXet: string }[];
  diemTB: string;
};
export type ParsedLog = { records: StageRecord[]; total: number; dropped: { lyDo: string; soDong: number }[]; merged: number };

const teamOf = (id: string) => (id.toUpperCase().match(TEAM_RE) || [])[0] ?? "";

/** "dd/MM/yyyy …" → "yyyy-MM-dd". */
function dayOfTime(s: string): string {
  const m = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? `${m[3]}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}` : "";
}

/** Mã đợt → ngày học. "CC-T1" là buổi thứ Sáu đầu tiên (02/10/2026); "CC-YYYYMMDD" là ngày ghi sẵn trong mã. */
export function roundDay(round: string): string {
  if (round === "CC-T1") return "2026-10-02";
  const m = round.match(/^CC-(\d{4})(\d{2})(\d{2})$/);
  if (!m) return "";
  const day = `${m[1]}-${m[2]}-${m[3]}`;
  const t = Date.parse(`${day}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === day ? day : "";
}

export function parseLog(rows: string[][], phase: Phase = 1): ParsedLog {
  const L = LAYOUT[phase];
  const header = rows[0] ?? [];
  if (HEADERS.some((h, i) => nfc(header[i]) !== h) || nfc(header[L.key]) !== "Khoá" ||
    // Chặng 2: kiểm cả tên 6 tiêu chí, để không ghép nhầm câu trả lời với tiêu chí khác.
    (phase === 2 && (L.criteria.some((ten, i) => nfc(header[L.first + i * 2]) !== `${ten} (★)`) || nfc(header[L.avg]) !== "Điểm TB"))) {
    throw new SheetsError("Bảng chấm chéo đã đổi cột đầu bảng nên màn hình tạm dừng đọc để khỏi hiện sai. Hãy báo người phụ trách.");
  }
  const drop = new Map<string, number>();
  const bad = (why: string) => drop.set(why, (drop.get(why) ?? 0) + 1);
  const byKey = new Map<string, StageRecord>();
  let total = 0;
  let merged = 0;
  for (const r of rows.slice(1)) {
    if (!r.some((c) => nfc(c))) continue;
    total++;
    const fromId = nfc(r[6]).toUpperCase(), toId = nfc(r[8]).toUpperCase();
    const fromName = nfc(r[7]), toName = nfc(r[9]);
    if (!fromId || !toId || !fromName || !toName) { bad("Thiếu mã hoặc tên người chấm / người được chấm"); continue; }
    if (fromId === toId) { bad("Tự chấm chính mình"); continue; }
    const fromTeam = teamOf(fromId), toTeam = teamOf(toId);
    if (!fromTeam || !toTeam) { bad("Mã đội không hợp lệ (ví dụ dòng thử của BTC)"); continue; }
    const round = nfc(r[3]);
    const gui = nfc(r[1]) || nfc(r[0]);
    const khoa = nfc(r[L.key]) || `${round}|${fromId}|${toId}`;
    const rec: StageRecord = {
      khoa,
      gui,
      ngay: roundDay(round) || dayOfTime(gui) || dayOfTime(nfc(r[0])),
      nguoiCham: { id: fromId, ten: fromName, doi: fromTeam },
      nguoiNhan: { id: toId, ten: toName, doi: toTeam },
      tomTat: L.summary === null ? "" : nfc(r[L.summary]),
      tieuChi: L.criteria.map((ten, i) => ({ ten, diem: nfc(r[L.first + i * 2]), nhanXet: nfc(r[L.first + 1 + i * 2]) })),
      diemTB: nfc(r[L.avg]),
    };
    if (byKey.has(khoa)) merged++;
    byKey.set(khoa, rec); // cùng khoá: lấy bản mới nhất
  }
  return { records: [...byKey.values()], total, dropped: [...drop].map(([lyDo, soDong]) => ({ lyDo, soDong })), merged };
}

export type StageRoster = { ma: string; thanhVien: { id: string; ten: string; vang?: boolean }[] }[];

/** Danh sách đội từ trang CHECK_IN. Với BTC: đánh dấu người vắng ở buổi `day` (chỉ khi cột ngày đó đã có người điểm danh). */
export function buildRoster(checkIn: string[][] | null, day: string, withAbsent: boolean): StageRoster {
  if (!checkIn) return [];
  let parsed: ReturnType<typeof parseCheckIn>;
  try { parsed = parseCheckIn(checkIn); } catch { return []; }
  const dayRecords = parsed.records.filter((x) => x.day === day);
  const present = new Map(dayRecords.map((x) => [x.resident, x.code]));
  const teams = new Map<string, { id: string; ten: string; vang?: boolean }[]>();
  for (const id of new Set(parsed.residents)) {
    const team = teamOf(id);
    if (!team) continue;
    const code = present.get(id);
    const member: { id: string; ten: string; vang?: boolean } = { id, ten: parsed.names.get(id) ?? id };
    if (withAbsent && dayRecords.length > 0 && (!code || code === "VANG" || code === "P")) member.vang = true;
    teams.set(team, [...(teams.get(team) ?? []), member]);
  }
  return [...teams].sort(([a], [b]) => a.localeCompare(b)).map(([ma, thanhVien]) => ({ ma, thanhVien }));
}

/**
 * Số cá chép chưa chấm ai và chưa được ai chấm trong ngày, chỉ trả về con số (không nêu tên) nên khách cũng xem được.
 * Đã có điểm danh buổi đó: tính trên người có mặt (cộng người có lượt chấm dù chưa điểm danh). Chưa có điểm danh: tính trên cả danh sách.
 */
export function participation(checkIn: string[][] | null, day: string, luot: Pick<StageRecord, "nguoiCham" | "nguoiNhan">[]) {
  const all = buildRoster(checkIn, day, true).flatMap((d) => d.thanhVien);
  if (!all.length) return null;
  const theoDiemDanh = all.some((m) => m.vang);
  const gave = new Set(luot.map((r) => r.nguoiCham.id));
  const got = new Set(luot.map((r) => r.nguoiNhan.id));
  const base = new Set([...all.filter((m) => !m.vang).map((m) => m.id), ...gave, ...got]);
  return {
    tong: base.size,
    theoDiemDanh,
    chuaCham: [...base].filter((id) => !gave.has(id)).length,
    chuaDuocCham: [...base].filter((id) => !got.has(id)).length,
  };
}

/** Buổi học thứ mấy: đếm theo tuần kể từ buổi đầu (hồ sơ khóa). Không phải đúng thứ trong tuần thì để trống. */
export function sessionOf(day: string): { so: number; tuan: number } | null {
  const first = COURSE.chamCheo?.firstSessionDay;
  if (!first) return null;
  const diff = (Date.parse(`${day}T00:00:00Z`) - Date.parse(`${first}T00:00:00Z`)) / 86_400_000;
  return diff >= 0 && Number.isInteger(diff) && diff % 7 === 0 ? { so: diff / 7 + 1, tuan: diff / 7 + 1 } : null;
}

export type StageSource = { log: string[][]; checkIn: string[][] | null };

/** Câu trả lời cho màn hình. `nguon` (kiểm nguồn) và `vang` chỉ dành cho BTC. */
export function buildDay(source: StageSource, day: string, btc: boolean) {
  const phase = phaseOf(day);
  const parsed = parseLog(source.log, phase);
  const luot = parsed.records.filter((r) => r.ngay === day).map(({ ngay: _ngay, ...r }) => r);
  return {
    chang: phase,
    buoi: sessionOf(day),
    doi: buildRoster(source.checkIn, day, btc),
    luot,
    thamGia: participation(source.checkIn, day, luot),
    ...(btc
      ? { nguon: { tongDong: parsed.total, hienThi: parsed.records.length, bo: parsed.total - parsed.records.length - parsed.merged, lyDo: parsed.dropped, gop: parsed.merged, trongNgay: luot.length } }
      : {}),
  };
}

/** Ngày gần nhất của chặng 1 có lượt chấm (để nút "Chấm chéo chặng 1" mở đúng buổi cuối). */
export function lastPhase1Day(log: string[][]): string | null {
  return parseLog(log, 1).records.map((r) => r.ngay).filter((d) => d && phaseOf(d) === 1).sort().at(-1) ?? null;
}

// ---- Đọc nguồn, có đệm ngắn để nhiều máy cùng hỏi (mỗi 10 giây) không làm quá tải Google ----
const TTL_MS = 8000;
const cache = new Map<Phase, { at: number; value: StageSource }>();
const inflight = new Map<Phase, Promise<StageSource>>();
let token: { value: string; until: number } | null = null;

export type SourceResult = { status: "chua-cau-hinh" } | { status: "ok"; value: StageSource };

export async function loadSource(env: Env, now: Date, fetchImpl: typeof fetch = fetch, phase: Phase = 1): Promise<SourceResult> {
  const sa = parseServiceAccount(env.GOOGLE_SERVICE_ACCOUNT_JSON);
  if (!sa || !env.SHEET_CHAMCHEO_ID) return { status: "chua-cau-hinh" };
  const hit = cache.get(phase);
  if (hit && now.getTime() - hit.at < TTL_MS && now.getTime() >= hit.at) return { status: "ok", value: hit.value };
  let job = inflight.get(phase);
  if (!job) {
    job = (async () => {
      if (!token || token.until <= now.getTime()) token = { value: await accessToken(sa, now, fetchImpl), until: now.getTime() + 50 * 60_000 };
      const t = token.value;
      const [log, checkIn] = await Promise.all([
        readRange(t, env.SHEET_CHAMCHEO_ID!, LAYOUT[phase].range, fetchImpl),
        // Danh sách đội lấy từ file điểm danh; không đọc được thì màn hình vẫn chạy, chỉ thiếu danh sách đội.
        env.SHEET_ATTENDANCE_ID ? readRange(t, env.SHEET_ATTENDANCE_ID, CHECKIN_RANGE, fetchImpl).catch(() => null) : Promise.resolve(null),
      ]);
      const value = { log, checkIn };
      cache.set(phase, { at: now.getTime(), value });
      return value;
    })().catch((e) => { token = null; throw e; }).finally(() => { inflight.delete(phase); });
    inflight.set(phase, job);
  }
  return { status: "ok", value: await job };
}

/** Dùng trong kiểm thử: xoá đệm giữa các lần thử. */
export function resetSourceCache() { cache.clear(); inflight.clear(); token = null; }
