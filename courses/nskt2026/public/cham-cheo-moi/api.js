// Nối màn hình với máy chủ nskt-hub (chỉ đọc, trừ datGio của admin). Địa chỉ và dạng dữ liệu: xem stage.js.
export const api = {
  async phien() {
    const r = await fetch("/cham-cheo-moi/api/phien", { cache: "no-store" });
    return r.ok ? r.json() : { vaiTro: "khach" };
  },
  /** Giờ kết thúc đang hẹn (ai cũng đọc được): { ketThuc: số | null, bayGio: số } theo đồng hồ máy chủ. */
  async henGio() {
    const r = await fetch("/cham-cheo-moi/api/hen-gio", { cache: "no-store" });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  },
  /** Chỉ admin: { gio: "10" | "20:30" } hoặc { dung: true }. Trả về như henGio(), hoặc { loi }. */
  async datGio(body) {
    const r = await fetch("/cham-cheo-moi/api/hen-gio", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return r.json().catch(() => ({ loi: "Không đặt được giờ, hãy thử lại." }));
  },
  /** Ngày gần nhất của chặng 1 có lượt chấm: { ngay: "YYYY-MM-DD" | null }. */
  async chang1() {
    const r = await fetch("/cham-cheo-moi/api/chang-1", { cache: "no-store" });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  },
  async ketQua(ngay, signal) {
    const u = new URL("/cham-cheo-moi/api/ket-qua", location.origin);
    u.searchParams.set("ngay", ngay);
    const r = await fetch(u, { cache: "no-store", headers: { Accept: "application/json" }, signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  },
};
