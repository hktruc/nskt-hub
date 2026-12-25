import { Layout } from "../layout";

/** Trang admin điều khiển đồng hồ hẹn giờ của màn hình chấm chéo từ xa (vd. bằng điện thoại). */
export function StageTimerPage(props: { endMs: number | null; summary: boolean; now: Date; error?: string }) {
  const end = props.endMs && props.endMs > props.now.getTime() ? new Date(props.endMs) : null;
  const hhmm = end && new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).format(end);
  return (
    <Layout title="Điều khiển màn hình chấm chéo">
      <h1>Điều khiển màn hình chấm chéo</h1>
      <h2>Bảng tổng kết</h2>
      <p>{props.summary ? "Đang cho hiện bảng tổng kết trên màn hình chiếu." : "Bảng tổng kết tự hiện khoảng 30 giây, cứ 5 phút một lần. Bấm nút để hiện hẳn."}</p>
      <div class="pick-row" style="display:flex;flex-wrap:wrap;gap:8px;margin:12px 0">
        <form method="post" action="/quan-tri/hen-gio">
          <input type="hidden" name="tongket" value="hien" />
          <button type="submit">🏆 Hiện tổng kết</button>
        </form>
        <form method="post" action="/quan-tri/hen-gio">
          <input type="hidden" name="tongket" value="an" />
          <button type="submit">Đóng tổng kết</button>
        </form>
      </div>
      <h2>Đồng hồ</h2>
      <p>
        {end ? (
          <>
            Đang đếm ngược, kết thúc lúc <b>{hhmm}</b> (còn khoảng {Math.ceil((end.getTime() - props.now.getTime()) / 60_000)} phút).
          </>
        ) : (
          "Chưa hẹn giờ. Màn hình tự đếm tới giờ hết buổi."
        )}
      </p>
      {props.error ? <p class="warn small">{props.error}</p> : null}
      <form method="post" action="/quan-tri/hen-gio" class="auth-form" autocomplete="off">
        <label>
          Số phút hoặc giờ kết thúc
          <input name="gio" maxlength={10} placeholder="25 hoặc 20:30" required />
        </label>
        <button type="submit">Bắt đầu</button>
      </form>
      <div class="pick-row" style="display:flex;flex-wrap:wrap;gap:8px;margin:12px 0">
        {["5", "10", "25"].map((m) => (
          <form method="post" action="/quan-tri/hen-gio">
            <input type="hidden" name="gio" value={m} />
            <button type="submit">{m} phút</button>
          </form>
        ))}
        <form method="post" action="/quan-tri/hen-gio">
          <input type="hidden" name="dung" value="1" />
          <button type="submit">Dừng</button>
        </form>
      </div>
      <p class="muted small">Màn hình đang chiếu nhận lệnh sau khoảng 3 giây. Bấm vào màn hình chiếu một lần để trình duyệt cho phép phát chuông.</p>
    </Layout>
  );
}
