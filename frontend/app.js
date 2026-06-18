const state = {
  courses: [],
  registrations: [],
  summary: {}
};

const courseSelect = document.querySelector("#courseSelect");
const registrationForm = document.querySelector("#registrationForm");
const formMessage = document.querySelector("#formMessage");
const summaryCards = document.querySelector("#summaryCards");
const courseGrid = document.querySelector("#courseGrid");
const registrationRows = document.querySelector("#registrationRows");
const lastUpdated = document.querySelector("#lastUpdated");

const summaryLabels = [
  ["total", "报名总数"],
  ["pending", "待审批"],
  ["approved", "已通过"],
  ["rejected", "已驳回"],
  ["waitlisted", "候补"]
];

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...options
  });
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.error || "请求失败");
  }
  return payload;
}

async function loadOverview() {
  const data = await requestJson("/api/overview");
  setState(data);
}

function setState(data) {
  state.courses = data.courses || [];
  state.registrations = data.registrations || [];
  state.summary = data.summary || {};
  render();
}

function render() {
  renderCourses();
  renderSummary();
  renderRows();
  lastUpdated.textContent = `最近刷新 ${new Date().toLocaleTimeString("zh-CN", { hour12: false })}`;
}

function renderCourses() {
  courseSelect.innerHTML = state.courses
    .map(course => `<option value="${escapeHtml(course.id)}">${escapeHtml(course.title)}，剩余 ${course.remaining}/${course.capacity}</option>`)
    .join("");

  courseGrid.innerHTML = state.courses
    .map(course => {
      const ratio = course.capacity ? Math.min((course.approved / course.capacity) * 100, 100) : 0;
      return `
        <article class="course-card">
          <div>
            <h3>${escapeHtml(course.title)}</h3>
            <p>${escapeHtml(course.date)}</p>
          </div>
          <p>${escapeHtml(course.description)}</p>
          <div class="quota">
            <span>已通过 ${course.approved}/${course.capacity}</span>
            <span>待审批 ${course.pending}</span>
          </div>
          <div class="bar"><span style="width:${ratio}%"></span></div>
        </article>
      `;
    })
    .join("");
}

function renderSummary() {
  summaryCards.innerHTML = summaryLabels
    .map(([key, label]) => `
      <article class="metric-card">
        <strong>${Number(state.summary[key] || 0)}</strong>
        <span>${label}</span>
      </article>
    `)
    .join("");
}

function renderRows() {
  if (!state.registrations.length) {
    registrationRows.innerHTML = `<tr><td colspan="6">暂无报名记录</td></tr>`;
    return;
  }

  registrationRows.innerHTML = state.registrations
    .map(item => `
      <tr>
        <td>
          <strong>${escapeHtml(item.name)}</strong><br />
          <span class="status-line">${escapeHtml(item.phone)}</span>
        </td>
        <td>${escapeHtml(item.courseTitle)}</td>
        <td>${escapeHtml(item.department)}</td>
        <td>
          <span class="tag ${escapeHtml(item.status)}">${escapeHtml(item.statusText)}</span>
          ${item.remark ? `<br /><span class="status-line">${escapeHtml(item.remark)}</span>` : ""}
        </td>
        <td class="reason-cell">${escapeHtml(item.reason)}</td>
        <td>
          <div class="actions">
            <button ${item.status !== "pending" ? "disabled" : ""} data-action="approve" data-id="${escapeHtml(item.id)}">通过</button>
            <button class="reject-btn" ${item.status !== "pending" ? "disabled" : ""} data-action="reject" data-id="${escapeHtml(item.id)}">驳回</button>
            <button class="reset-btn" ${item.status === "pending" ? "disabled" : ""} data-action="reset" data-id="${escapeHtml(item.id)}">重审</button>
          </div>
        </td>
      </tr>
    `)
    .join("");
}

let isSubmitting = false;

function showConfirmModal(payload) {
  const course = state.courses.find(c => c.id === payload.courseId);
  const courseTitle = course ? course.title : "未知课程";
  
  const modal = document.createElement("div");
  modal.className = "confirm-modal";
  modal.innerHTML = `
    <div class="modal-overlay" onclick="closeModal()"></div>
    <div class="modal-content">
      <h3>确认报名信息</h3>
      <div class="confirm-info">
        <div>
          <span class="label">课程名称</span>
          <span class="value">${escapeHtml(courseTitle)}</span>
        </div>
        <div>
          <span class="label">姓名</span>
          <span class="value">${escapeHtml(payload.name)}</span>
        </div>
        <div>
          <span class="label">部门</span>
          <span class="value">${escapeHtml(payload.department)}</span>
        </div>
        <div>
          <span class="label">联系方式</span>
          <span class="value">${escapeHtml(payload.phone)}</span>
        </div>
      </div>
      <div class="modal-actions">
        <button class="cancel-btn" onclick="closeModal()">返回修改</button>
        <button class="confirm-btn" onclick="confirmSubmit()">确认提交</button>
      </div>
    </div>
  `;
  
  document.body.appendChild(modal);
  
  window.confirmSubmit = async () => {
    if (isSubmitting) return;
    isSubmitting = true;
    
    try {
      const data = await requestJson("/api/registrations", {
        method: "POST",
        body: JSON.stringify(payload)
      });
      registrationForm.reset();
      setState(data);
      formMessage.textContent = "报名已提交，等待审批。";
    } catch (error) {
      formMessage.textContent = error.message;
    } finally {
      isSubmitting = false;
      closeModal();
    }
  };
  
  window.closeModal = () => {
    document.body.removeChild(modal);
    delete window.confirmSubmit;
    delete window.closeModal;
  };
}

registrationForm.addEventListener("submit", event => {
  event.preventDefault();
  formMessage.textContent = "";
  
  if (isSubmitting) return;
  
  const formData = new FormData(registrationForm);
  const payload = Object.fromEntries(formData.entries());
  
  showConfirmModal(payload);
});

registrationRows.addEventListener("click", async event => {
  const button = event.target.closest("button[data-action]");
  if (!button || button.disabled) return;
  const remarkByAction = {
    approve: "名额确认",
    reject: "不符合本期报名条件",
    reset: "退回重新审批"
  };

  try {
    const data = await requestJson(`/api/registrations/${button.dataset.id}/review`, {
      method: "POST",
      body: JSON.stringify({
        action: button.dataset.action,
        remark: remarkByAction[button.dataset.action]
      })
    });
    setState(data);
  } catch (error) {
    formMessage.textContent = error.message;
  }
});

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

loadOverview().catch(error => {
  formMessage.textContent = error.message;
  lastUpdated.textContent = "加载失败";
});
