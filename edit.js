const loginSection = document.querySelector(".admin-login");
const dashboard = document.querySelector(".admin-dashboard");
const loginForm = document.querySelector(".admin-login__form");
const loginStatus = document.querySelector(".admin-login .admin-status");
const logoutButton = document.querySelector(".admin-logout");
const contentForm = document.querySelector("#content-form");
const contentStatus = document.querySelector(".content-status");
const responsesStatus = document.querySelector(".responses-status");
const responseList = document.querySelector(".response-list");
const responseSearch = document.querySelector("#response-search");
const responseFilter = document.querySelector("#response-filter");
const contentTab = document.querySelector("#content-tab");
const responsesTab = document.querySelector("#responses-tab");
const contentPanel = document.querySelector("#content-panel");
const responsesPanel = document.querySelector("#responses-panel");

let invitationContent = structuredClone(window.WEDDING_DEFAULTS);
let responses = [];

async function api(path, options = {}) {
  const response = await fetch(`/api/${path}`, {
    credentials: "same-origin",
    ...options,
    headers: {
      "content-type": "application/json",
      ...options.headers
    }
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "The request could not be completed.");
  return result;
}

function setStatus(element, message, isError = false) {
  element.textContent = message;
  element.classList.toggle("is-error", isError);
}

function labelFor(path) {
  return path
    .split(".")
    .at(-1)
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/^./, (letter) => letter.toUpperCase());
}

function collectFields(value, path = []) {
  return Object.entries(value).flatMap(([key, child]) => {
    const nextPath = [...path, key];
    return typeof child === "string"
      ? [{ path: nextPath, value: child }]
      : collectFields(child, nextPath);
  });
}

function renderContentForm(content) {
  contentForm.replaceChildren();
  for (const [sectionName, sectionValue] of Object.entries(content)) {
    const fieldset = document.createElement("fieldset");
    fieldset.className = "content-group";
    const legend = document.createElement("legend");
    legend.textContent = labelFor(sectionName);
    fieldset.append(legend);

    for (const field of collectFields({ [sectionName]: sectionValue })) {
      const path = field.path.join(".");
      const label = document.createElement("label");
      label.className = "content-field";
      label.htmlFor = `field-${path.replaceAll(".", "-")}`;
      const title = document.createElement("span");
      title.textContent = labelFor(path);
      label.append(title);

      const multiline = field.value.includes("\n") || field.value.length > 100;
      const input = document.createElement(multiline ? "textarea" : "input");
      input.id = label.htmlFor;
      input.name = path;
      input.value = field.value;
      if (multiline) input.rows = Math.min(8, Math.max(3, field.value.split("\n").length + 1));
      label.append(input);
      fieldset.append(label);
    }
    contentForm.append(fieldset);
  }
}

function updateContentValue(content, path, value) {
  const keys = path.split(".");
  let current = content;
  for (const key of keys.slice(0, -1)) current = current[key];
  current[keys.at(-1)] = value;
}

function switchTab(tab) {
  const showingContent = tab === "content";
  contentPanel.hidden = !showingContent;
  responsesPanel.hidden = showingContent;
  contentTab.classList.toggle("is-active", showingContent);
  responsesTab.classList.toggle("is-active", !showingContent);
  contentTab.setAttribute("aria-selected", String(showingContent));
  responsesTab.setAttribute("aria-selected", String(!showingContent));
  if (!showingContent) loadResponses();
}

async function loadResponses() {
  setStatus(responsesStatus, "Loading responses…");
  try {
    responses = await api("admin/responses");
    renderResponses();
    setStatus(responsesStatus, responses.length ? "" : "No RSVPs have been received yet.");
  } catch (error) {
    setStatus(responsesStatus, error.message, true);
  }
}

function makeResponseCard(response) {
  const card = document.createElement("article");
  card.className = "response-card";
  const header = document.createElement("div");
  header.className = "response-card__header";
  const guestName = document.createElement("h3");
  guestName.textContent = response.name;
  const attendance = document.createElement("span");
  attendance.className = response.attendance === "Joyfully accepts"
    ? "response-badge response-badge--yes"
    : "response-badge response-badge--no";
  attendance.textContent = response.attendance;
  header.append(guestName, attendance);
  card.append(header);

  const details = document.createElement("p");
  const submittedAt = new Date(response.submittedAt);
  details.textContent = `${response.guestCount} seat${response.guestCount === 1 ? "" : "s"} · ${submittedAt.toLocaleString()}`;
  card.append(details);

  for (const [title, value] of [
    ["Contact", response.contact],
    ["Guests", response.guestNames],
    ["Message", response.message]
  ]) {
    if (!value) continue;
    const detail = document.createElement("p");
    const strong = document.createElement("strong");
    strong.textContent = `${title}: `;
    detail.append(strong, document.createTextNode(value));
    card.append(detail);
  }
  return card;
}

function renderResponses() {
  const accepted = responses.filter((response) => response.attendance === "Joyfully accepts");
  const declined = responses.filter((response) => response.attendance === "Regretfully declines");
  document.querySelector('[data-stat="total"]').textContent = String(responses.length);
  document.querySelector('[data-stat="accepted"]').textContent = String(accepted.length);
  document.querySelector('[data-stat="declined"]').textContent = String(declined.length);
  document.querySelector('[data-stat="guests"]').textContent = String(
    accepted.reduce((total, response) => total + response.guestCount, 0)
  );
  document.querySelector(".admin-tab__count").textContent = String(responses.length);

  const query = responseSearch.value.trim().toLocaleLowerCase();
  const attendance = responseFilter.value;
  const visible = responses.filter((response) => {
    const matchesAttendance = attendance === "all" || response.attendance === attendance;
    const searchable = [
      response.name,
      response.contact,
      response.guestNames,
      response.message,
      response.attendance
    ].join(" ").toLocaleLowerCase();
    return matchesAttendance && searchable.includes(query);
  });
  responseList.replaceChildren(...visible.map(makeResponseCard));
  if (responses.length && !visible.length) {
    const empty = document.createElement("p");
    empty.className = "response-empty";
    empty.textContent = "No responses match your search.";
    responseList.append(empty);
  }
}

function csvCell(value) {
  let text = String(value ?? "");
  if (/^[\s]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

function exportResponses() {
  const headings = ["Submitted", "Name", "Attendance", "Seats", "Contact", "Other guests", "Message"];
  const rows = responses.map((response) => [
    response.submittedAt,
    response.name,
    response.attendance,
    response.guestCount,
    response.contact,
    response.guestNames,
    response.message
  ]);
  const csv = [headings, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  link.download = "wedding-rsvp-responses.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1_000);
}

async function initializeDashboard() {
  invitationContent = await api("admin/content");
  renderContentForm(invitationContent);
  loginSection.hidden = true;
  dashboard.hidden = false;
  logoutButton.hidden = false;
  await loadResponses();
}

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const password = new FormData(loginForm).get("password");
  setStatus(loginStatus, "Signing in…");
  try {
    await api("login", { method: "POST", body: JSON.stringify({ password }) });
    await initializeDashboard();
  } catch (error) {
    setStatus(loginStatus, error.message, true);
  }
});

contentForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const updated = structuredClone(invitationContent);
  for (const [path, value] of new FormData(contentForm)) {
    updateContentValue(updated, path, String(value));
  }
  setStatus(contentStatus, "Saving changes…");
  try {
    await api("admin/content", { method: "PUT", body: JSON.stringify(updated) });
    invitationContent = updated;
    setStatus(contentStatus, "Your invitation has been updated.");
  } catch (error) {
    setStatus(contentStatus, error.message, true);
  }
});

logoutButton.addEventListener("click", async () => {
  try {
    await api("logout", { method: "POST", body: "{}" });
    dashboard.hidden = true;
    logoutButton.hidden = true;
    loginSection.hidden = false;
    loginForm.reset();
    setStatus(loginStatus, "You have signed out.");
  } catch (error) {
    setStatus(responsesStatus, error.message, true);
  }
});

contentTab.addEventListener("click", () => switchTab("content"));
responsesTab.addEventListener("click", () => switchTab("responses"));
responseSearch.addEventListener("input", renderResponses);
responseFilter.addEventListener("change", renderResponses);
document.querySelector(".admin-export").addEventListener("click", exportResponses);

initializeDashboard().catch((error) => {
  if (!error.message.includes("sign in")) {
    setStatus(loginStatus, error.message, true);
  }
});
