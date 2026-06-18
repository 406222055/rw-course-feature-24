CREATE TABLE courses (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  course_date TEXT NOT NULL,
  capacity INTEGER NOT NULL CHECK (capacity > 0),
  description TEXT NOT NULL DEFAULT ''
);

CREATE TABLE registrations (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL,
  name TEXT NOT NULL,
  department TEXT NOT NULL,
  phone TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'waitlisted')),
  remark TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  reviewed_at TEXT NOT NULL DEFAULT '',
  FOREIGN KEY (course_id) REFERENCES courses(id)
);

CREATE UNIQUE INDEX idx_registrations_course_phone_active
ON registrations(course_id, phone)
WHERE status <> 'rejected';

CREATE INDEX idx_registrations_course_status
ON registrations(course_id, status);

INSERT INTO courses (id, title, course_date, capacity, description) VALUES
('course-ops', '运营主管训练营', '2026-07-06', 8, '面向一线组长，覆盖排班、复盘、风险升级和现场沟通。'),
('course-data', '数据看板实战课', '2026-07-10', 6, '从指标定义到异常追踪，帮助业务团队独立读懂日报。'),
('course-service', '客户服务闭环课', '2026-07-16', 5, '处理投诉、补偿申请和回访记录，强调可追踪交付。');
