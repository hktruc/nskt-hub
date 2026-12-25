-- Đồng hồ hẹn giờ của màn hình chấm chéo: admin đặt từ xa, mọi máy đang chiếu cùng đọc. Chỉ có một dòng (id = 1).
-- src/chamcheo/timer.ts tự tạo bảng này khi admin đặt giờ lần đầu, nên chưa chạy tệp này thì đồng hồ vẫn dùng được.
CREATE TABLE IF NOT EXISTS stage_timer (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  end_ms INTEGER,           -- NULL = đã dừng
  set_by TEXT,
  set_at TEXT NOT NULL
);
