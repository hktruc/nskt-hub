import { afterEach, describe, expect, it, vi } from "vitest";
import app from "../src/app";
import { buildDay, buildRoster, lastPhase1Day, loadSource, parseLog, participation, resetSourceCache, roundDay, sessionOf } from "../src/chamcheo/live";
import { createTestDb } from "./helpers/d1";
import { json, testEnv } from "./helpers/fixtures";
import { parseTimerInput, readSummary, readTimer, writeTimer } from "../src/chamcheo/timer";
import { createUser } from "../src/users/accounts";

// Dữ liệu GIẢ, cùng cấu trúc với trang CHAM_CHEO_LOG thật (theo bản bàn giao của màn hình cũ).
const HEAD = ["Thời gian gửi", "Cập nhật lúc", "Số lần sửa", "Mã đợt", "Tên đợt", "Thôn", "Mã người chấm", "Người chấm", "Mã người được chấm", "Người được chấm",
  "Tóm tắt", "Sơ đồ", "Nhận xét sơ đồ", "Thuyết phục", "Nhận xét thuyết phục", "Phản biện", "Nhận xét phản biện", "Đặt câu hỏi", "Nhận xét đặt câu hỏi", "Điểm TB", "", "", "", "", "Khoá", "Đội nhận"];
const row = (over: Record<number, string>) => {
  const r = Array.from({ length: 26 }, () => "");
  Object.assign(r, { 0: "20/11/2026 19:10:00", 1: "20/11/2026 19:11:34", 2: "1", 3: "CC-20261120", 4: "Buổi 8", 5: "T01", 6: "T0101", 7: "Người Một", 8: "T0102", 9: "Người Hai",
    10: "Hay lắm", 11: "4", 12: "Gọn", 13: "5", 14: "Thuyết phục", 15: "4", 16: "Sắc", 17: "4", 18: "Mở", 19: "4.3", 24: "K1", 25: "T01" }, over);
  return r;
};
const LOG = [
  HEAD,
  row({}),
  row({ 24: "K2", 6: "T0103", 7: "Người Ba", 8: "T0405", 9: "Người Năm", 5: "T01", 25: "T04" }), // liên đội: đội lấy từ mã người
  row({ 24: "K1", 10: "Đã sửa", 2: "2", 1: "20/11/2026 19:30:00" }), // cùng khoá: bản mới nhất
  row({ 24: "K3", 8: "T0101", 9: "Tự chấm" }), // tự chấm
  row({ 24: "K4", 6: "BTC01", 7: "Dòng thử", 8: "T0101", 9: "Người Một" }), // đội không hợp lệ
  row({ 24: "K5", 7: "" }), // thiếu tên
  row({ 24: "K6", 3: "CC-T1", 0: "02/10/2026 19:00:00", 1: "" }), // buổi 1
  row({ 24: "K7", 3: "", 0: "13/11/2026 19:00:00", 1: "" }), // không có mã đợt: lấy ngày từ giờ gửi
  Array.from({ length: 26 }, () => ""), // dòng trống
];
const CHECK_IN = [
  ["Mã Thôn", "Mã Cư Dân", "Họ và Tên", "Khu Vực", "KHAI GIANG", "20-11"],
  ["T01", "T0101", "Người Một", "Hà Nội", "✅", "✅"],
  ["T01", "T0102", "Người Hai", "HCM", "✅", "❌"],
  ["T01", "T0103", "Người Ba", "HCM", "✅", ""],
  ["T04", "T0405", "Người Năm", "Hà Nội", "✅", "M"],
];

// Trang CHAM_CHEO_LOG_C2 (chặng 2): đầu bảng đúng như file thật ngày 25/12/2026, nội dung giả.
const HEAD2 = [...HEAD.slice(0, 10), ...["Khung tư duy", "Nguyên lý", "Sơ đồ hoá", "Trình bày", "Phản biện", "Đặt câu hỏi"].flatMap((t) => [`${t} (★)`, `${t} — nhận xét`]),
  "Điểm TB", "Mã thiết bị", "Trình duyệt", "community_id", "cohort", "Khoá", "Thôn người được chấm"];
const LOG2 = [
  HEAD2,
  ["25/12/2026 19:10:00", "25/12/2026 19:11:00", "1", "CC-20261225", "Buổi", "T01", "T0101", "Người Một", "T0405", "Người Năm",
    "5", "NX1", "4", "NX2", "3", "NX3", "5", "NX4", "4", "", "5", "NX6", "4.3", "MAY-BI-MAT", "TRINH-DUYET", "44", "K", "C2-1", "T04"],
];

describe("số cá chép chưa chấm và chưa được chấm", () => {
  const luot = (from: string, to: string) => ({ nguoiCham: { id: from, ten: "A", doi: "T01" }, nguoiNhan: { id: to, ten: "B", doi: "T04" } });
  it("có điểm danh: tính trên người có mặt, cộng người có lượt chấm dù bị ghi vắng", () => {
    expect(participation(CHECK_IN, "2026-11-20", [])).toEqual({ tong: 2, theoDiemDanh: true, chuaCham: 2, chuaDuocCham: 2 });
    expect(participation(CHECK_IN, "2026-11-20", [luot("T0102", "T0405")])).toEqual({ tong: 3, theoDiemDanh: true, chuaCham: 2, chuaDuocCham: 2 });
  });
  it("chưa có điểm danh thì tính cả danh sách; không có danh sách thì không báo số", () => {
    expect(participation(CHECK_IN, "2026-11-13", [luot("T0101", "T0405")])).toEqual({ tong: 4, theoDiemDanh: false, chuaCham: 3, chuaDuocCham: 3 });
    expect(participation(null, "2026-11-20", [])).toBeNull();
  });
  it("khách nhận được con số nhưng không biết ai vắng", () => {
    const d = buildDay({ log: LOG, checkIn: CHECK_IN }, "2026-11-20", false);
    expect(Object.keys(d.thamGia!)).toEqual(["tong", "theoDiemDanh", "chuaCham", "chuaDuocCham"]);
    expect(JSON.stringify(d)).not.toContain('"vang"');
  });
});

describe("chặng 2 (từ 25/12/2026)", () => {
  it("đọc đủ 6 tiêu chí đúng thứ tự, không lộ mã thiết bị", () => {
    const d = buildDay({ log: LOG2, checkIn: CHECK_IN }, "2026-12-25", false);
    expect(d.chang).toBe(2);
    expect(d.luot).toHaveLength(1);
    expect(d.luot[0]!.tieuChi.map((c) => [c.ten, c.diem, c.nhanXet])).toEqual([
      ["Khung tư duy", "5", "NX1"], ["Nguyên lý", "4", "NX2"], ["Sơ đồ hoá", "3", "NX3"], ["Trình bày", "5", "NX4"], ["Phản biện", "4", ""], ["Đặt câu hỏi", "5", "NX6"]]);
    expect(d.luot[0]).toMatchObject({ khoa: "C2-1", diemTB: "4.3", tomTat: "" });
    expect(JSON.stringify(d)).not.toMatch(/MAY-BI-MAT|TRINH-DUYET/);
  });
  it("chưa có lượt nào thì trả danh sách trống; đổi tên tiêu chí thì dừng", () => {
    expect(buildDay({ log: [HEAD2], checkIn: null }, "2026-12-25", false).luot).toEqual([]);
    expect(() => parseLog([HEAD2.map((h) => (h === "Nguyên lý (★)" ? "Khác (★)" : h))], 2)).toThrow(/đổi cột/);
  });
  it("ngày trước 25/12 vẫn là chặng 1; nút chặng 1 mở buổi cuối", () => {
    expect(buildDay({ log: LOG, checkIn: null }, "2026-11-20", false).chang).toBe(1);
    expect(lastPhase1Day(LOG)).toBe("2026-11-20");
    expect(lastPhase1Day([HEAD])).toBeNull();
  });
});

describe("đồng hồ hẹn giờ do admin đặt", () => {
  const at = (hh: number, mm: number, ss = 0) => new Date(Date.UTC(2026, 11, 25, hh - 7, mm, ss));
  it("hiểu số phút và giờ kết thúc theo giờ Việt Nam", () => {
    const now = at(19, 44, 15);
    for (const t of ["10", "10p", "10 phút", " 10 Phút "]) expect(parseTimerInput(t, now)).toEqual({ endMs: now.getTime() + 600000 });
    for (const t of ["20:30", "20h30", "20H30"]) expect(parseTimerInput(t, now)).toEqual({ endMs: at(20, 30).getTime() });
    expect(parseTimerInput("21h", now)).toEqual({ endMs: at(21, 0).getTime() });
    for (const t of ["", "abc", "0", "601", "25:00", "20:75", "19:44", "19:00", undefined]) expect(parseTimerInput(t, now)).toHaveProperty("error");
    expect(parseTimerInput("7:30", at(6, 0))).toEqual({ endMs: at(7, 30).getTime() }); // trước 7 giờ sáng: vẫn đúng ngày Việt Nam
  });
  it("chưa có bảng thì coi như chưa hẹn; đặt lần đầu tự tạo bảng; lỗi khác không bị nuốt", async () => {
    const { d1, raw } = createTestDb();
    raw.exec("DROP TABLE stage_timer");
    const now = at(19, 0);
    expect(await readTimer(d1, now)).toBeNull();
    await writeTimer(d1, now.getTime() + 60000, "test", now);
    expect(await readTimer(d1, now)).toBe(now.getTime() + 60000);
    expect(await readTimer(d1, at(19, 3))).toBeNull(); // hết giờ quá 1 phút
    const broken = { prepare: () => { throw new Error("D1 bận"); } } as unknown as D1Database;
    await expect(readTimer(broken, now)).rejects.toThrow("D1 bận");
  });
  it("ai cũng đọc được; chỉ admin đặt và dừng được, khách và coach bị từ chối", async () => {
    const { d1 } = createTestDb();
    const env = testEnv(d1, { ACCESS_TEAM_DOMAIN: "nhom-gia.cloudflareaccess.com", ACCESS_AUD: "aud-gia" });
    const O = "https://nskt-hub.invalid", U = `${O}/cham-cheo-moi/api/hen-gio`;
    const loginAs = async (phone: string, role: string) => {
      const code = await createUser(d1, { phone, name: "Giả", role }, "test", new Date());
      const r = await app.request(`${O}/kich-hoat`, { method: "POST", headers: { Origin: O, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ sdt: phone, ma: code, mk: "matkhau-gia-1", mk2: "matkhau-gia-1" }).toString() }, env);
      return (r.headers.get("set-cookie") ?? "").split(";")[0]!;
    };
    const post = (body: unknown, cookie = "", origin = O) => app.request(U, { method: "POST", headers: { Origin: origin, Cookie: cookie, "Content-Type": "application/json" }, body: JSON.stringify(body) }, env);
    const get = async () => ((await (await app.request(U, {}, env)).json()) as { ketThuc: number | null }).ketThuc;
    const admin = await loginAs("0900000333", "admin"), coach = await loginAs("0900000111", "coach");
    expect((await post({ gio: "10" })).status).toBe(403);
    expect((await post({ gio: "10" }, coach)).status).toBe(403);
    expect((await post({ gio: "10" }, admin, "https://la.invalid")).status).toBe(403);
    expect(await get()).toBeNull();
    expect((await post({ gio: "abc" }, admin)).status).toBe(400);
    expect((await post({ gio: "10" }, admin)).status).toBe(200);
    expect(await get()).toBeGreaterThan(Date.now() + 590_000);
    expect((await post({ dung: true }, coach)).status).toBe(403);
    expect((await post({ dung: true }, admin)).status).toBe(200);
    expect(await get()).toBeNull();
    // Trang điều khiển trong Quản trị
    const page = (cookie: string, init: RequestInit = {}) => app.request(`${O}/quan-tri/hen-gio`, { ...init, headers: { Origin: O, Cookie: cookie, "Content-Type": "application/x-www-form-urlencoded" } }, env);
    expect((await page(coach, { method: "POST", body: "gio=25" })).status).toBe(403);
    expect((await page(admin, { method: "POST", body: "gio=25" })).status).toBe(303);
    expect(await (await page(admin)).text()).toContain("Đang đếm ngược");
    // Mở / đóng bảng tổng kết từ xa: chỉ admin; khách đọc được lệnh
    const tongKet = async () => ((await (await app.request(U, {}, env)).json()) as { tongKet: number | null }).tongKet;
    expect(await tongKet()).toBeNull();
    expect((await page(coach, { method: "POST", body: "tongket=hien" })).status).toBe(403);
    expect((await page("", { method: "POST", body: "tongket=hien" })).status).not.toBe(303);
    expect(await tongKet()).toBeNull();
    expect((await page(admin, { method: "POST", body: "tongket=hien" })).status).toBe(303);
    expect(await tongKet()).toBeGreaterThan(Date.now() - 60_000);
    expect(await readSummary(d1, new Date(Date.now() + 4 * 3_600_000))).toBeNull(); // buổi sau không tự mở lại
    expect(await get()).not.toBeNull(); // không đụng tới đồng hồ
    expect((await page(admin, { method: "POST", body: "tongket=an" })).status).toBe(303);
    expect(await tongKet()).toBeNull();
    const phien = async (cookie: string) => (await app.request(`${O}/cham-cheo-moi/api/phien`, { headers: { Cookie: cookie } }, env)).json();
    expect(await phien(admin)).toMatchObject({ vaiTro: "btc", admin: true });
    expect(await phien(coach)).toMatchObject({ vaiTro: "btc", admin: false });
  });
});

describe("màn hình chấm chéo mới: đọc bảng tính", () => {
  it("mã đợt → ngày học, buổi thứ mấy", () => {
    expect([roundDay("CC-T1"), roundDay("CC-20261120"), roundDay("CC-20261399"), roundDay("abc")]).toEqual(["2026-10-02", "2026-11-20", "", ""]);
    expect([sessionOf("2026-10-02"), sessionOf("2026-11-20"), sessionOf("2026-11-21"), sessionOf("2026-09-25")]).toEqual([{ so: 1, tuan: 1 }, { so: 8, tuan: 8 }, null, null]);
  });

  it("lọc dòng sai, gộp cùng khoá, nêu rõ lý do bỏ", () => {
    const p = parseLog(LOG);
    expect(p.total).toBe(8);
    expect(p.records.map((r) => r.khoa)).toEqual(["K1", "K2", "K6", "K7"]);
    expect(p.merged).toBe(1);
    expect(Object.fromEntries(p.dropped.map((d) => [d.lyDo, d.soDong]))).toEqual({
      "Tự chấm chính mình": 1,
      "Mã đội không hợp lệ (ví dụ dòng thử của BTC)": 1,
      "Thiếu mã hoặc tên người chấm / người được chấm": 1,
    });
    const k1 = p.records[0]!;
    expect(k1.tomTat).toBe("Đã sửa");
    expect(k1.gui).toBe("20/11/2026 19:30:00");
    expect(k1.tieuChi.map((c) => [c.ten, c.diem])).toEqual([["Sơ đồ", "4"], ["Thuyết phục", "5"], ["Phản biện", "4"], ["Đặt câu hỏi", "4"]]);
    expect(p.records[1]!.nguoiNhan.doi).toBe("T04"); // đội lấy từ mã người, không từ cột Thôn
    expect(p.records[2]!.ngay).toBe("2026-10-02");
    expect(p.records[3]!.ngay).toBe("2026-11-13");
  });

  it("đổi đầu bảng thì dừng, không hiện sai", () => {
    const bad = [HEAD.map((h, i) => (i === 24 ? "Khác" : h)), row({})];
    expect(() => parseLog(bad)).toThrow(/đổi cột/);
    expect(() => parseLog([])).toThrow();
  });

  it("danh sách đội; vắng chỉ dành cho BTC và chỉ khi cột ngày đã có điểm danh", () => {
    const khach = buildRoster(CHECK_IN, "2026-11-20", false);
    expect(khach.map((d) => [d.ma, d.thanhVien.length])).toEqual([["T01", 3], ["T04", 1]]);
    expect(JSON.stringify(khach)).not.toContain("vang");
    const btc = buildRoster(CHECK_IN, "2026-11-20", true);
    expect(btc[0]!.thanhVien.filter((m) => m.vang).map((m) => m.id)).toEqual(["T0102", "T0103"]);
    expect(buildRoster(CHECK_IN, "2026-11-13", true).flatMap((d) => d.thanhVien).some((m) => m.vang)).toBe(false);
    expect(buildRoster(null, "2026-11-20", true)).toEqual([]);
  });

  it("câu trả lời: khách không thấy kiểm nguồn; BTC thấy", () => {
    const khach = buildDay({ log: LOG, checkIn: CHECK_IN }, "2026-11-20", false);
    expect(khach.luot.map((r) => r.khoa)).toEqual(["K1", "K2"]);
    expect("nguon" in khach).toBe(false);
    expect(khach.buoi).toEqual({ so: 8, tuan: 8 });
    const btc = buildDay({ log: LOG, checkIn: CHECK_IN }, "2026-11-20", true) as { nguon: { tongDong: number; hienThi: number; bo: number; gop: number; trongNgay: number } };
    expect(btc.nguon).toMatchObject({ tongDong: 8, hienThi: 4, bo: 3, gop: 1, trongNgay: 2 });
  });
});

async function fakeServiceAccount() {
  const kp = (await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const der = new Uint8Array((await crypto.subtle.exportKey("pkcs8", kp.privateKey)) as ArrayBuffer);
  const b64 = btoa(String.fromCharCode(...der)).replace(/(.{64})/g, "$1\n");
  return JSON.stringify({ client_email: "doc@du-an-gia.iam.gserviceaccount.com", private_key: `-----BEGIN PRIVATE KEY-----\n${b64}\n-----END PRIVATE KEY-----\n` });
}
function fakeGoogle(opts: { deny?: boolean } = {}) {
  const calls: { url: string; method: string }[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, method: init?.method ?? "GET" });
    if (url.startsWith("https://oauth2.googleapis.com/token")) return json({ access_token: "MA-GIA", expires_in: 3600 });
    if (opts.deny) return json({ error: { code: 403 } }, 403);
    if (url.includes("FILE-CHAM-CHEO")) return json({ values: LOG });
    if (url.includes("FILE-DIEM-DANH")) return json({ values: CHECK_IN });
    return json({}, 404);
  }) as typeof fetch;
  return { fetchImpl, calls };
}

afterEach(() => {
  vi.unstubAllGlobals();
  resetSourceCache();
});

describe("màn hình chấm chéo mới: đường dẫn dữ liệu", () => {
  const HUB = "https://nskt-hub.invalid";
  async function setup(extra = {}) {
    const { d1 } = await createTestDb();
    return testEnv(d1, { SHEET_CHAMCHEO_ID: "FILE-CHAM-CHEO", SHEET_ATTENDANCE_ID: "FILE-DIEM-DANH", GOOGLE_SERVICE_ACCOUNT_JSON: await fakeServiceAccount(), ...extra });
  }

  it("chỉ đọc: mọi lệnh gọi Google đều là GET hoặc lấy mã truy cập", async () => {
    const env = await setup();
    const g = fakeGoogle();
    const r = await loadSource(env, new Date("2026-11-20T12:00:00Z"), g.fetchImpl);
    expect(r.status).toBe("ok");
    expect(g.calls.filter((c) => !c.url.startsWith("https://oauth2.googleapis.com/token")).every((c) => c.method === "GET")).toBe(true);
  });

  it("đệm ngắn: hỏi liên tiếp chỉ đọc bảng tính một lần", async () => {
    const env = await setup();
    const g = fakeGoogle();
    const t = new Date("2026-11-20T12:00:00Z");
    await loadSource(env, t, g.fetchImpl);
    const n = g.calls.length;
    await loadSource(env, new Date(t.getTime() + 3000), g.fetchImpl);
    expect(g.calls.length).toBe(n);
    await loadSource(env, new Date(t.getTime() + 20000), g.fetchImpl);
    expect(g.calls.length).toBeGreaterThan(n);
  });

  it("chưa cấu hình: báo 503, không gọi Google", async () => {
    const env = await setup({ SHEET_CHAMCHEO_ID: undefined });
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const res = await app.request(`${HUB}/cham-cheo-moi/api/ket-qua?ngay=2026-11-20`, {}, env);
    expect(res.status).toBe(503);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("khách xem được không cần đăng nhập, không lộ kiểm nguồn; ngày sai bị từ chối", async () => {
    const env = await setup();
    vi.stubGlobal("fetch", fakeGoogle().fetchImpl);
    const ph = await (await app.request(`${HUB}/cham-cheo-moi/api/phien`, {}, env)).json();
    expect(ph).toEqual({ vaiTro: "khach", chang2Tu: "2026-12-25" });
    const res = await app.request(`${HUB}/cham-cheo-moi/api/ket-qua?ngay=2026-11-20`, {}, env);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    const body = (await res.json()) as { luot: unknown[]; nguon?: unknown };
    expect(body.luot).toHaveLength(2);
    expect(body.nguon).toBeUndefined();
    expect((await app.request(`${HUB}/cham-cheo-moi/api/ket-qua?ngay=hom-nay`, {}, env)).status).toBe(400);
  });

  it("nguồn lỗi: báo 502 bằng lời dễ hiểu, không lộ chi tiết", async () => {
    const env = await setup();
    vi.stubGlobal("fetch", fakeGoogle({ deny: true }).fetchImpl);
    const res = await app.request(`${HUB}/cham-cheo-moi/api/ket-qua?ngay=2026-11-20`, {}, env);
    expect(res.status).toBe(502);
    expect(JSON.stringify(await res.json())).toContain("chia sẻ");
  });
});
