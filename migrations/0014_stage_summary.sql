-- Lệnh mở / đóng màn hình tổng kết chấm chéo từ xa. Chỉ có một dòng (id = 1).
-- src/chamcheo/timer.ts tự tạo bảng này khi admin bấm lần đầu, nên chưa chạy tệp này thì vẫn dùng được.
CREATE TABLE IF NOT EXISTS stage_summary (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  open_ms INTEGER,          -- NULL = đã đóng
  set_by TEXT,
  set_at TEXT NOT NULL
);
