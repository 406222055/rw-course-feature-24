const http = require("http");
const fs = require("fs");
const path = require("path");
const { randomUUID } = require("crypto");

const PORT = Number(process.env.PORT || 3310);
const rootDir = path.resolve(__dirname, "..");
const frontendDir = path.join(rootDir, "frontend");
const dataPath = path.join(__dirname, "data.json");

const defaultData = {
  courses: [
    {
      id: "course-ops",
      title: "运营主管训练营",
      date: "2026-07-06",
      capacity: 8,
      description: "面向一线组长，覆盖排班、复盘、风险升级和现场沟通。"
    },
    {
      id: "course-data",
      title: "数据看板实战课",
      date: "2026-07-10",
      capacity: 6,
      description: "从指标定义到异常追踪，帮助业务团队独立读懂日报。"
    },
    {
      id: "course-service",
      title: "客户服务闭环课",
      date: "2026-07-16",
      capacity: 5,
      description: "处理投诉、补偿申请和回访记录，强调可追踪交付。"
    }
  ],
  registrations: [
    {
      id: "reg-seed-1",
      courseId: "course-ops",
      name: "Lina Chen",
      department: "华东运营组",
      phone: "13800000001",
      reason: "下季度负责新班组，希望先补齐排班和复盘方法。",
      status: "approved",
      remark: "名额确认",
      createdAt: "2026-06-18T09:20:00.000Z",
      reviewedAt: "2026-06-18T09:42:00.000Z"
    },
    {
      id: "reg-seed-2",
      courseId: "course-data",
      name: "Ming Zhao",
      department: "交付管理部",
      phone: "13800000002",
      reason: "负责周报汇总，需要统一指标口径和看板维护方式。",
      status: "pending",
      remark: "",
      createdAt: "2026-06-18T10:05:00.000Z",
      reviewedAt: ""
    }
  ]
};

const statusText = {
  pending: "待审批",
  approved: "已通过",
  rejected: "已驳回",
  waitlisted: "候补"
};

function ensureDataFile() {
  if (!fs.existsSync(dataPath)) {
    fs.writeFileSync(dataPath, JSON.stringify(defaultData, null, 2), "utf8");
  }
}

function readData() {
  ensureDataFile();
  return JSON.parse(fs.readFileSync(dataPath, "utf8"));
}

function writeData(data) {
  fs.writeFileSync(dataPath, JSON.stringify(data, null, 2), "utf8");
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body)
  });
  res.end(body);
}

function sendText(res, statusCode, message) {
  res.writeHead(statusCode, { "Content-Type": "text/plain; charset=utf-8" });
  res.end(message);
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", chunk => {
      body += chunk;
      if (body.length > 1024 * 1024) {
        reject(new Error("请求体过大"));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!body) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(body));
      } catch (error) {
        reject(new Error("JSON 格式错误"));
      }
    });
  });
}

function approvedCount(data, courseId) {
  return data.registrations.filter(item => item.courseId === courseId && item.status === "approved").length;
}

function decorate(data) {
  const courseMap = new Map(data.courses.map(course => [course.id, course]));
  const registrations = data.registrations
    .map(item => ({
      ...item,
      courseTitle: courseMap.get(item.courseId)?.title || "未知课程",
      statusText: statusText[item.status] || item.status
    }))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));

  const courses = data.courses.map(course => {
    const approved = approvedCount(data, course.id);
    const pending = data.registrations.filter(item => item.courseId === course.id && item.status === "pending").length;
    return {
      ...course,
      approved,
      pending,
      remaining: Math.max(course.capacity - approved, 0)
    };
  });

  const summary = {
    total: data.registrations.length,
    pending: data.registrations.filter(item => item.status === "pending").length,
    approved: data.registrations.filter(item => item.status === "approved").length,
    rejected: data.registrations.filter(item => item.status === "rejected").length,
    waitlisted: data.registrations.filter(item => item.status === "waitlisted").length
  };

  return { courses, registrations, summary };
}

function validateRegistration(data, payload) {
  const course = data.courses.find(item => item.id === payload.courseId);
  if (!course) return "请选择有效课程";
  if (!String(payload.name || "").trim()) return "请填写姓名";
  if (!String(payload.department || "").trim()) return "请填写部门";
  if (!String(payload.phone || "").trim()) return "请填写联系方式";
  if (!String(payload.reason || "").trim()) return "请填写报名原因";

  const duplicate = data.registrations.find(item =>
    item.courseId === payload.courseId &&
    item.phone === String(payload.phone).trim() &&
    item.status !== "rejected"
  );
  if (duplicate) return "该联系方式已提交过本课程报名";
  return "";
}

function createRegistration(data, payload) {
  const error = validateRegistration(data, payload);
  if (error) {
    return { error };
  }

  const registration = {
    id: randomUUID(),
    courseId: String(payload.courseId).trim(),
    name: String(payload.name).trim(),
    department: String(payload.department).trim(),
    phone: String(payload.phone).trim(),
    reason: String(payload.reason).trim(),
    status: "pending",
    remark: "",
    createdAt: new Date().toISOString(),
    reviewedAt: ""
  };
  data.registrations.push(registration);
  writeData(data);
  return { registration };
}

function reviewRegistration(data, id, payload) {
  const registration = data.registrations.find(item => item.id === id);
  if (!registration) return { error: "报名记录不存在", statusCode: 404 };
  if (registration.status !== "pending" && payload.action !== "reset") {
    return { error: "只有待审批记录可以继续审批", statusCode: 409 };
  }

  if (payload.action === "approve") {
    const course = data.courses.find(item => item.id === registration.courseId);
    if (!course) return { error: "课程不存在", statusCode: 404 };
    if (approvedCount(data, course.id) >= course.capacity) {
      registration.status = "waitlisted";
      registration.remark = String(payload.remark || "名额已满，自动进入候补").trim();
    } else {
      registration.status = "approved";
      registration.remark = String(payload.remark || "审批通过").trim();
    }
  } else if (payload.action === "reject") {
    registration.status = "rejected";
    registration.remark = String(payload.remark || "审批驳回").trim();
  } else if (payload.action === "reset") {
    registration.status = "pending";
    registration.remark = String(payload.remark || "退回重新审批").trim();
  } else {
    return { error: "审批动作无效", statusCode: 400 };
  }

  registration.reviewedAt = new Date().toISOString();
  writeData(data);
  return { registration };
}

function serveStatic(req, res) {
  const requestPath = decodeURIComponent(new URL(req.url, `http://${req.headers.host}`).pathname);
  const relativePath = requestPath === "/" ? "index.html" : requestPath.slice(1);
  const filePath = path.resolve(frontendDir, relativePath);
  if (!filePath.startsWith(frontendDir)) {
    sendText(res, 403, "Forbidden");
    return;
  }
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    sendText(res, 404, "Not Found");
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  const contentTypes = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8"
  };
  res.writeHead(200, { "Content-Type": contentTypes[ext] || "application/octet-stream" });
  fs.createReadStream(filePath).pipe(res);
}

async function handleApi(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const data = readData();

  if (req.method === "GET" && url.pathname === "/api/overview") {
    sendJson(res, 200, decorate(data));
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/registrations") {
    const payload = await readRequestBody(req);
    const result = createRegistration(data, payload);
    if (result.error) {
      sendJson(res, 400, { error: result.error });
      return;
    }
    sendJson(res, 201, decorate(data));
    return;
  }

  const reviewMatch = url.pathname.match(/^\/api\/registrations\/([^/]+)\/review$/);
  if (req.method === "POST" && reviewMatch) {
    const payload = await readRequestBody(req);
    const result = reviewRegistration(data, reviewMatch[1], payload);
    if (result.error) {
      sendJson(res, result.statusCode || 400, { error: result.error });
      return;
    }
    sendJson(res, 200, decorate(data));
    return;
  }

  sendJson(res, 404, { error: "接口不存在" });
}

const server = http.createServer((req, res) => {
  if (req.url.startsWith("/api/")) {
    handleApi(req, res).catch(error => sendJson(res, 400, { error: error.message }));
    return;
  }
  serveStatic(req, res);
});

ensureDataFile();
server.listen(PORT, "127.0.0.1", () => {
  console.log(`rw-course server listening on http://127.0.0.1:${PORT}`);
});
