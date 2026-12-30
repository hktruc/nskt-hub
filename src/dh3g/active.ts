// Học viên còn trên dh3g. Mỗi lần gọi, dh3g trả về đủ mọi thành viên của cộng đồng, nên `learners.last_seen_at` của người còn
// tài khoản luôn mới. Tài khoản dh3g đã xóa hoặc đã gộp (ví dụ một người có hai tài khoản) không được trả về nữa, nhưng dòng cũ
// vẫn nằm trong D1 (không xóa gì) và làm một người hiện hai lần trên bảng xếp hạng.
// So với lần đồng bộ mới nhất chứ không so với giờ hiện tại: dh3g ngừng trả lời nhiều ngày thì không ai bị ẩn oan.

export const GONE_AFTER_DAYS = 3;

/** Điều kiện SQL "còn trên dh3g" cho bảng `learners` với bí danh `l`. */
export const ON_DH3G_SQL = `julianday(l.last_seen_at) >= (SELECT julianday(MAX(last_seen_at)) FROM learners) - ${GONE_AFTER_DAYS}`;
