// Đồng hồ hẹn giờ của màn hình chấm chéo. Admin đặt từ xa; máy đang chiếu (chế độ khách) chỉ đọc và đếm theo.
// Giờ kết thúc tính theo đồng hồ máy chủ, nên máy chiếu hay điện thoại lệch giờ vẫn đếm đúng.

const CREATE = "CREATE TABLE IF NOT EXISTS stage_timer (id INTEGER PRIMARY KEY CHECK (id = 1), end_ms INTEGER, set_by TEXT, set_at TEXT NOT NULL)";
/** Hết giờ rồi vẫn báo cho màn hình thêm 1 phút (để nháy "00:00:00"), sau đó coi như không có hẹn giờ. */
export const KEEP_AFTER_END_MS = 60_000;

/**
 * Đọc giờ admin gõ: "10", "10p", "10 phút" = đếm ngược 10 phút; "20:30", "20h30", "20h" = tới giờ đó hôm nay (giờ Việt Nam).
 */
export function parseTimerInput(text: unknown, now: Date): { endMs: number } | { error: string } {
  const v = String(text ?? "").normalize("NFC").toLowerCase().replace(/\s+/g, "");
  const startMs = Math.floor(now.getTime() / 1000) * 1000;
  let m = /^(\d{1,3})(p|ph|phut|phút|')?$/.exec(v);
  if (m) {
    const min = Number(m[1]);
    return min >= 1 && min <= 600 ? { endMs: startMs + min * 60_000 } : { error: "Số phút từ 1 đến 600." };
  }
  m = /^(\d{1,2})[:h](\d{2})?$/.exec(v);
  if (!m) return { error: "Gõ số phút (VD 10) hoặc giờ (VD 20:30)." };
  const h = Number(m[1]), mi = Number(m[2] ?? 0);
  if (h > 23 || mi > 59) return { error: "Giờ không hợp lệ (VD 20:30)." };
  const VN = 7 * 3_600_000, DAY = 86_400_000;
  const midnight = Math.floor((now.getTime() + VN) / DAY) * DAY - VN;
  const endMs = midnight + (h * 60 + mi) * 60_000;
  return endMs > now.getTime() ? { endMs } : { error: "Giờ này đã qua, hãy gõ giờ sau bây giờ." };
}

export async function readTimer(db: D1Database, now: Date): Promise<number | null> {
  try {
    const r = await db.prepare("SELECT end_ms FROM stage_timer WHERE id = 1").first<{ end_ms: number | null }>();
    return r?.end_ms && now.getTime() - r.end_ms < KEEP_AFTER_END_MS ? r.end_ms : null;
  } catch (e) {
    // Chưa ai đặt giờ lần nào thì chưa có bảng. Lỗi khác phải báo ra, để màn hình giữ nguyên đồng hồ đang chạy.
    if (/no such table/i.test(String(e))) return null;
    throw e;
  }
}

export async function writeTimer(db: D1Database, endMs: number | null, by: string, now: Date): Promise<void> {
  await db.prepare(CREATE).run();
  await db
    .prepare("INSERT INTO stage_timer (id, end_ms, set_by, set_at) VALUES (1, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET end_ms = excluded.end_ms, set_by = excluded.set_by, set_at = excluded.set_at")
    .bind(endMs, by, now.toISOString())
    .run();
}

// ---- Mở / đóng màn hình tổng kết từ xa ----
const CREATE_SUMMARY = "CREATE TABLE IF NOT EXISTS stage_summary (id INTEGER PRIMARY KEY CHECK (id = 1), open_ms INTEGER, set_by TEXT, set_at TEXT NOT NULL)";
/** Lệnh mở có hiệu lực 3 giờ, để buổi sau không tự mở lại. */
export const SUMMARY_VALID_MS = 3 * 3_600_000;

/** Lúc admin bấm "Hiện tổng kết" (mili giây); null = không mở. */
export async function readSummary(db: D1Database, now: Date): Promise<number | null> {
  try {
    const r = await db.prepare("SELECT open_ms FROM stage_summary WHERE id = 1").first<{ open_ms: number | null }>();
    return r?.open_ms && now.getTime() - r.open_ms < SUMMARY_VALID_MS ? r.open_ms : null;
  } catch (e) {
    if (/no such table/i.test(String(e))) return null;
    throw e;
  }
}

export async function writeSummary(db: D1Database, open: boolean, by: string, now: Date): Promise<void> {
  await db.prepare(CREATE_SUMMARY).run();
  await db
    .prepare("INSERT INTO stage_summary (id, open_ms, set_by, set_at) VALUES (1, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET open_ms = excluded.open_ms, set_by = excluded.set_by, set_at = excluded.set_at")
    .bind(open ? now.getTime() : null, by, now.toISOString())
    .run();
}
