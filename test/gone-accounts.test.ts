import { describe, expect, it } from "vitest";
import app from "../src/app";
import { syncOfflineAttendance } from "../src/attendance/offline";
import { syncMemberHistory } from "../src/members/history";
import { loadRoster } from "../src/reports/data";
import { loadLeaderboard, loadLearnerDetail } from "../src/scoring/leaderboard";
import { createTestDb } from "./helpers/d1";
import { json, testEnv } from "./helpers/fixtures";

// Dữ liệu GIẢ. Một người có hai tài khoản dh3g: tài khoản cũ (số đúng hồ sơ) đã bị dh3g bỏ, tài khoản còn lại mang số khác.
const NOW = new Date("2026-12-30T01:00:00Z");
const TODAY = "2026-12-30T08:00:00";
const FRESH = "2026-12-30T00:00:00Z";
const OLD = 29, KEPT = 33;

async function fakeServiceAccount() {
  const kp = (await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  const der = new Uint8Array((await crypto.subtle.exportKey("pkcs8", kp.privateKey)) as ArrayBuffer);
  const b64 = btoa(String.fromCharCode(...der)).replace(/(.{64})/g, "$1\n");
  return JSON.stringify({ client_email: "doc-diem-danh@du-an-gia.iam.gserviceaccount.com", private_key: `-----BEGIN PRIVATE KEY-----\n${b64}\n-----END PRIVATE KEY-----\n` });
}

const google = (async (input: RequestInfo | URL) => {
  const url = decodeURIComponent(String(input));
  if (url.includes("oauth2")) return json({ access_token: "gia", expires_in: 3600 });
  if (url.includes("FILE-DIEM-DANH")) return json({ values: [["Mã Cư Dân", "Họ và Tên", "Khu vực", "18-12", "25-12"], ["T0701", "Người Hai Tài Khoản", "HN", "✅", "✅"]] });
  if (url.includes("FILE-CHIA-THON")) return json({ values: [["Mã Cư Dân", "SĐT"], ["T0701", "0900000029"]] });
  if (url.includes("FILE-KY-LUAT")) return json({ values: [["Khoá", "Mã Cư Dân", "Họ và Tên", "Thôn", "Vào lúc", "Rời lúc"], ["0900000029", "T0701", "Người Hai Tài Khoản", "T07", "2026-10-06 09:00", ""]] });
  return json({}, 404);
}) as typeof fetch;

async function setup(oldSeen: string) {
  const { d1, raw } = createTestDb();
  raw.prepare("INSERT INTO teams (id, name, first_seen_at, last_seen_at) VALUES (7, 'Đội Cá Chép 07', ?, ?)").run(FRESH, FRESH);
  const learner = raw.prepare("INSERT INTO learners (id, full_name, phone, team_id, first_seen_at, last_seen_at) VALUES (?, ?, ?, 7, ?, ?)");
  learner.run(OLD, "Người hai tài khoản", "0900000029", oldSeen, oldSeen);
  learner.run(KEPT, "Người Hai Tài Khoản", "0900000033", FRESH, FRESH);
  const score = raw.prepare(
    "INSERT INTO scores (learner_id, assignment_id, due_at, earned, max, on_time_videos, hours_early, provisional, flags_json, detail_json, computed_at) VALUES (?, ?, ?, ?, 10, 0, NULL, 0, '[]', '[]', ?)",
  );
  score.run(OLD, 1, "2026-12-20T23:00:00", 0, FRESH);
  score.run(KEPT, 1, "2026-12-20T23:00:00", 8, FRESH);
  score.run(KEPT, 2, "2026-10-02T23:00:00", 0, FRESH); // trước ngày vào lớp: không tính
  const env = testEnv(d1, { SHEET_ATTENDANCE_ID: "FILE-DIEM-DANH", SHEET_ROSTER_ID: "FILE-CHIA-THON", SHEET_KYLUAT_ID: "FILE-KY-LUAT", GOOGLE_SERVICE_ACCOUNT_JSON: await fakeServiceAccount() });
  const att = await syncOfflineAttendance(env, NOW, google);
  await syncMemberHistory(env, NOW, google);
  return { d1, env, att };
}

describe("tài khoản dh3g đã xóa hoặc gộp", () => {
  it("chỉ còn một dòng: bài tập của tài khoản còn lại, điểm danh và ngày vào lớp của cùng người", async () => {
    const { d1, env, att } = await setup("2026-12-02T00:00:00Z");
    expect(att).toMatchObject({ status: "ok", matched: 1, byName: ["T0701"] });
    const { ranked, late } = await loadLeaderboard(d1, TODAY);
    expect(ranked).toHaveLength(1);
    expect(ranked[0]).toMatchObject({ learnerId: KEPT, studyPercent: 80, attendancePercent: 100, percent: 90, color: "xanh" });
    expect(late[KEPT]?.joinedDay).toBe("2026-10-06");
    expect(await loadLearnerDetail(d1, OLD, TODAY)).toBeNull();
    expect((await loadRoster(d1)).map((l) => l.id)).toEqual([KEPT]);
    const html = await (await app.fetch(new Request("https://nskt-hub.invalid/bang-xep-hang"), env)).text();
    expect(html).not.toContain(`/hv/${OLD}`);
  });

  it("vắng trong lần đồng bộ gần đây chưa quá 3 ngày thì vẫn giữ", async () => {
    const { d1 } = await setup("2026-12-28T00:00:00Z");
    expect((await loadLeaderboard(d1, TODAY)).ranked.map((r) => r.learnerId).sort()).toEqual([OLD, KEPT]);
  });
});
