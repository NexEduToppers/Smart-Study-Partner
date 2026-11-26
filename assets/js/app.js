const $ = (id) => document.getElementById(id);
const views = ["welcomeView", "parentView", "childView"];
function showView(id) {
  views.forEach(view => $(view).classList.toggle("hidden", view !== id));
  if (id === "parentView" || id === "childView") renderTimetable();
  window.scrollTo({top:0, behavior:"smooth"});
}
$("parentEntry").addEventListener("click", () => showView("parentView"));
$("childEntry").addEventListener("click", () => showView("childView"));
document.querySelectorAll("[data-home]").forEach(btn => btn.addEventListener("click", () => showView("welcomeView")));
$("brandHome").addEventListener("click", e => { e.preventDefault(); showView("welcomeView"); });
$("helpBtn").addEventListener("click", () => alert("Phase 3 preview: parent work assignment and child task viewing are available in this browser. Automatic topic selection will be enabled after the Class 4 syllabus database is prepared. Cross-device sync and secure account linking still require Firebase setup."));

const childDialog = $("childDialog");
const qrDialog = $("qrDialog");
const taskDialog = $("taskDialog");
let children = [];
try { children = JSON.parse(localStorage.getItem("ssp_demo_children") || "[]"); } catch { children = []; }
function saveChildren() { localStorage.setItem("ssp_demo_children", JSON.stringify(children)); }
function renderChildren() {
  $("childrenList").innerHTML = "";
  $("emptyChildren").classList.toggle("hidden", children.length > 0);
  children.forEach((child, index) => {
    const row = document.createElement("div"); row.className = "child-row";
    const avatar = document.createElement("div"); avatar.className = "avatar"; avatar.textContent = "🧒";
    const meta = document.createElement("div"); meta.className = "child-meta";
    const name = document.createElement("strong"); name.textContent = child.name;
    const cls = document.createElement("small"); cls.textContent = child.className + " · Profile " + (index + 1);
    meta.append(name, cls);
    const link = document.createElement("button"); link.className = "small-btn"; link.textContent = "Link device";
    link.addEventListener("click", () => showLinkPreview(child));
    row.append(avatar, meta, link); $("childrenList").append(row);
  });
}
$("addChildBtn").addEventListener("click", () => childDialog.showModal());
$("childForm").addEventListener("submit", event => {
  if (event.submitter && event.submitter.value === "cancel") return;
  event.preventDefault();
  const name = $("childName").value.trim(); if (!name) return;
  children.push({id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()), name, className: $("childClass").value});
  saveChildren(); renderChildren(); childDialog.close(); $("childForm").reset();
});
function showLinkPreview(child) {
  $("qrChildName").textContent = "Link " + child.name + "'s device";
  $("linkCode").textContent = "DEMO-" + Math.floor(100000 + Math.random() * 900000);
  qrDialog.showModal();
}

// Existing 12 timetable activities are intentionally preserved exactly as supplied in Phase 2.
const activities = [
  ["2:00–2:30 PM","School homework","Homework"],
  ["2:30–3:00 PM","Mathematics","Mathematics"],
  ["3:00–3:15 PM","Short break","Break"],
  ["3:15–3:45 PM","English","English"],
  ["3:45–4:15 PM","Hindi","Hindi"],
  ["4:15–4:30 PM","Snack & refresh","Break"],
  ["4:30–5:00 PM","EVS & General Knowledge","EVS & GK"],
  ["5:00–5:30 PM","Reading practice","Reading"],
  ["5:30–5:45 PM","Play / movement break","Break"],
  ["5:45–6:15 PM","Writing practice","Writing"],
  ["6:15–7:00 PM","Practice worksheet / revision","Practice"],
  ["7:00–8:00 PM","Creative learning & daily recap","Revision"]
];
const STORE_KEY = "ssp_phase2_daily_progress";
const WHATSAPP_KEY = "ssp_parent_whatsapp";
const TASKS_KEY = "ssp_study_tasks_v1";
const AUTO_TASKS_KEY = "ssp_auto_tasks_v1";
function localDateKey(date = new Date()) {
  const y = date.getFullYear(), m = String(date.getMonth()+1).padStart(2,"0"), d = String(date.getDate()).padStart(2,"0");
  return `${y}-${m}-${d}`;
}
const todayKey = localDateKey();
let studyTasks = {}, automaticTasks = {};
try { studyTasks = JSON.parse(localStorage.getItem(TASKS_KEY) || "{}"); if (!studyTasks || typeof studyTasks !== "object" || Array.isArray(studyTasks)) studyTasks = {}; } catch { studyTasks = {}; }
try { automaticTasks = JSON.parse(localStorage.getItem(AUTO_TASKS_KEY) || "{}"); if (!automaticTasks || typeof automaticTasks !== "object" || Array.isArray(automaticTasks)) automaticTasks = {}; } catch { automaticTasks = {}; }
function saveTasks() { localStorage.setItem(TASKS_KEY, JSON.stringify(studyTasks)); }
function saveAutomaticTasks() { localStorage.setItem(AUTO_TASKS_KEY, JSON.stringify(automaticTasks)); }
function taskKey(date,index) { return `${date}__${index}`; }
function getParentTask(date,index) { return studyTasks[taskKey(date,index)] || null; }
function getEffectiveTask(date,index) {
  const parentTask = getParentTask(date,index);
  if (parentTask) return {...parentTask, source:"parent"};
  const automaticTask = automaticTasks[taskKey(date,index)];
  if (automaticTask) return {...automaticTask, source:"automatic"};
  // Automatic tasks are intentionally not fabricated; the syllabus-based planner will populate this store.
  return null;
}
function freshProgress() {
  return {date:todayKey, items:activities.map(() => ({status:"pending", elapsedMs:0, startedAt:null, whatsappUsedAt:null, submittedAt:null, verifiedAt:null})), stars:0};
}
function loadProgress() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
    if (saved && saved.date === todayKey && Array.isArray(saved.items) && saved.items.length === activities.length) {
      saved.items = saved.items.map(item => ({
        status:item.status === "completed" ? "verified" : (item.status || "pending"),
        elapsedMs:Number(item.elapsedMs)||0, startedAt:item.startedAt||null,
        whatsappUsedAt:item.whatsappUsedAt||null, submittedAt:item.submittedAt||null, verifiedAt:item.verifiedAt||null
      }));
      return saved;
    }
  } catch {}
  return freshProgress();
}
let progress = loadProgress();
function saveProgress() { localStorage.setItem(STORE_KEY, JSON.stringify(progress)); }
function getParentWhatsapp() { return localStorage.getItem(WHATSAPP_KEY) || ""; }
function normalizeWhatsapp(value) {
  let digits = String(value||"").replace(/\D/g, "");
  if (digits.length === 10) digits = "91" + digits;
  return /^91[6-9]\d{9}$/.test(digits) ? digits : "";
}
$("parentWhatsapp").value = getParentWhatsapp();
$("saveWhatsapp").addEventListener("click", () => {
  const raw = $("parentWhatsapp").value.trim(); const normalized = normalizeWhatsapp(raw);
  if (!normalized) { $("whatsappSaveNote").textContent = "Please enter a valid 10-digit Indian mobile number."; $("whatsappSaveNote").style.color = "#b43c3c"; return; }
  localStorage.setItem(WHATSAPP_KEY, normalized); $("parentWhatsapp").value = normalized;
  $("whatsappSaveNote").textContent = "WhatsApp number saved in this browser."; $("whatsappSaveNote").style.color = "#16865b"; renderTimetable();
});
function formatDuration(ms) {
  const total = Math.floor(ms/1000), m = Math.floor(total/60), s = total%60;
  return m ? `${m} min ${String(s).padStart(2,"0")} sec` : `${s} sec`;
}
function elapsedFor(item) { return item.elapsedMs + (item.status === "running" && item.startedAt ? Date.now()-item.startedAt : 0); }
function totalStudyMs() { return progress.items.reduce((sum,item,i) => sum + (activities[i][2] === "Break" ? 0 : elapsedFor(item)),0); }
function submittedCount() { return progress.items.filter(item => ["submitted","verified"].includes(item.status)).length; }
function startActivity(index) {
  const alreadyRunning = progress.items.findIndex(item => item.status === "running");
  if (alreadyRunning !== -1 && alreadyRunning !== index) { alert("पहले चल रही गतिविधि को पूरा करें।"); return; }
  const item = progress.items[index]; if (!["pending","needsCorrection"].includes(item.status)) return;
  item.status = "running"; item.startedAt = Date.now(); item.whatsappUsedAt = null; item.submittedAt = null;
  saveProgress(); renderTimetable();
}
function openWhatsappForActivity(index) {
  const item = progress.items[index]; if (item.status !== "running") return;
  const number = normalizeWhatsapp(getParentWhatsapp());
  if (!number) { alert("Parent Dashboard में पहले अपना WhatsApp number save करें।"); showView("parentView"); $("parentWhatsapp").focus(); return; }
  const [time,name] = activities[index];
  const date = new Date().toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric"});
  const message = `Smart Study Partner\nHomework: ${name}\nTime: ${time}\nDate: ${date}\nI am sending my work photo for parent verification.`;
  window.open(`https://wa.me/${number}?text=${encodeURIComponent(message)}`, "_blank", "noopener,noreferrer");
  item.whatsappUsedAt = Date.now(); saveProgress(); renderTimetable();
}
function completeActivity(index) {
  const item = progress.items[index]; if (item.status !== "running" || !item.whatsappUsedAt) return;
  if (item.startedAt) item.elapsedMs += Date.now()-item.startedAt;
  item.startedAt = null; item.status = "submitted"; item.submittedAt = Date.now(); saveProgress(); renderTimetable();
}
function verifyActivity(index) {
  const item = progress.items[index]; if (item.status !== "submitted") return;
  item.status = "verified"; item.verifiedAt = Date.now(); progress.stars += 1; saveProgress(); renderTimetable();
}
function requestCorrection(index) {
  const item = progress.items[index]; if (item.status !== "submitted") return;
  item.status = "needsCorrection"; item.whatsappUsedAt = null; item.submittedAt = null; saveProgress(); renderTimetable();
}
function statusLabel(status) {
  return ({pending:"Not started",running:"In progress",submitted:"Awaiting parent verification",verified:"Verified",needsCorrection:"Needs correction"})[status] || "Not started";
}

let editingTaskIndex = null;
function openTaskEditor(index) {
  editingTaskIndex = index;
  const existing = getParentTask(todayKey,index);
  $("taskDialogHeading").textContent = existing ? "Edit assigned work" : "Assign today's work";
  $("taskDialogActivity").textContent = `${activities[index][0]} · ${activities[index][1]}`;
  $("taskDate").value = todayKey;
  $("taskTitle").value = existing?.title || "";
  $("taskInstructions").value = existing?.instructions || "";
  $("taskLink").value = existing?.link || "";
  $("removeTaskBtn").classList.toggle("hidden", !existing);
  $("taskSaveNote").textContent = "";
  taskDialog.showModal();
}
$("taskForm").addEventListener("submit", event => {
  if (event.submitter && event.submitter.value === "cancel") return;
  event.preventDefault();
  if (editingTaskIndex === null) return;
  const date = $("taskDate").value;
  const title = $("taskTitle").value.trim();
  const instructions = $("taskInstructions").value.trim();
  const rawLink = $("taskLink").value.trim();
  if (!date || !title || !instructions) return;
  if (rawLink) { try { const u = new URL(rawLink); if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error(); } catch { alert("कृपया सही http या https Learning Link डालें।"); return; } }
  studyTasks[taskKey(date,editingTaskIndex)] = {title,instructions,link:rawLink,updatedAt:Date.now()};
  saveTasks(); taskDialog.close(); renderTimetable();
});
$("removeTaskBtn").addEventListener("click", () => {
  if (editingTaskIndex === null) return;
  const date = $("taskDate").value || todayKey;
  delete studyTasks[taskKey(date,editingTaskIndex)]; saveTasks(); taskDialog.close(); renderTimetable();
});
function openTaskDetails(index) {
  const task = getEffectiveTask(todayKey,index);
  const [time,name,subject] = activities[index];
  if (task) {
    const lines = [`${name} · ${time}`, `Source: ${task.source === "parent" ? "Parent assigned" : "Automatic plan"}`, `Topic: ${task.title}`, task.instructions];
    if (task.link) lines.push(`Learning link: ${task.link}`);
    alert(lines.join("\n\n"));
    if (task.link && confirm("क्या आप इस Learning Link को खोलना चाहते हैं?")) window.open(task.link,"_blank","noopener,noreferrer");
  } else if (subject === "Break") {
    alert(`${name}\nयह समय आराम / खेल के लिए है। इस Box में पढ़ाई का Task निर्धारित नहीं है।`);
  } else {
    alert(`${name}\n\nआज के लिए अभी कोई Parent-assigned काम नहीं है। Automatic Study Plan, Class 4 के Syllabus और Topic Database तैयार होने के बाद यहाँ दिखाई देगा।`);
  }
}
function addActionButton(parent,text,className,onClick) {
  const button = document.createElement("button"); button.type = "button"; button.className = className; button.textContent = text; button.addEventListener("click",onClick); parent.append(button); return button;
}
function renderTimetable() {
  const completed = submittedCount(), percent = Math.round(completed/activities.length*100);
  $("childPlanned").textContent = activities.length; $("childCompleted").textContent = completed; $("childStars").textContent = progress.stars;
  $("parentPlanned").textContent = activities.length; $("parentCompleted").textContent = completed; $("parentStars").textContent = progress.stars;
  $("parentStudyTime").textContent = Math.floor(totalStudyMs()/60000) + " min";
  $("progressFill").style.width = percent + "%"; $("progressLabel").textContent = percent + "% submitted";
  $("todayDate").textContent = new Date().toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric"});
  const childBox = $("childTimetable"); childBox.innerHTML = "";
  const parentBox = $("parentTimetable"); parentBox.innerHTML = "";
  activities.forEach(([time,name,subject], index) => {
    const item = progress.items[index];
    const card = document.createElement("article"); card.className = "activity-card " + item.status;
    const top = document.createElement("div"); top.className = "activity-top";
    const timeEl = document.createElement("time"); timeEl.textContent = time;
    const state = document.createElement("span"); state.className = "activity-state " + item.status; state.textContent = statusLabel(item.status);
    top.append(timeEl,state);
    const heading = document.createElement("h3"); heading.textContent = name;
    const meta = document.createElement("p"); meta.className = "activity-meta";
    const detail = item.status === "running" ? "Time: " + formatDuration(elapsedFor(item)) : "Recorded time: " + formatDuration(item.elapsedMs);
    const waDetail = item.whatsappUsedAt ? " · WhatsApp button used at " + new Date(item.whatsappUsedAt).toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit"}) : "";
    meta.textContent = subject + " · " + detail + waDetail;
    const controls = document.createElement("div"); controls.className = "activity-controls";
    if (item.status === "pending") addActionButton(controls,"Start","small-btn",() => startActivity(index));
    else if (item.status === "running") {
      const started = document.createElement("button"); started.type="button"; started.className="small-btn"; started.textContent="Started"; started.disabled=true; controls.append(started);
      const wa = addActionButton(controls,item.whatsappUsedAt ? "WhatsApp opened ✓" : "Send Photo on WhatsApp","small-btn whatsapp-btn",() => openWhatsappForActivity(index));
      const done = addActionButton(controls,"Complete","primary-btn compact complete-btn",() => completeActivity(index)); done.disabled = !item.whatsappUsedAt;
    } else if (item.status === "needsCorrection") addActionButton(controls,"Resubmit work","small-btn",() => startActivity(index));
    else { const note = document.createElement("span"); note.className="activity-meta"; note.textContent=item.status === "verified" ? "Parent verified ✓" : "Submitted · Waiting for parent"; controls.append(note); }
    card.append(top,heading,meta,controls);
    const taskAction = document.createElement("div"); taskAction.className = "task-action-row";
    const currentTask = getEffectiveTask(todayKey,index);
    addActionButton(taskAction,currentTask ? "आज का काम देखें ✓" : "आज क्या पढ़ना है?","task-view-btn",() => openTaskDetails(index));
    card.append(taskAction);
    childBox.append(card);

    const parentRow = document.createElement("div");
    const parentTime = document.createElement("time"); parentTime.textContent = time;
    const parentName = document.createElement("span"); parentName.textContent = name;
    const parentStatus = document.createElement("b");
    parentStatus.className = "status " + (item.status === "verified" ? "done" : item.status === "running" ? "active" : item.status === "submitted" ? "submitted" : item.status === "needsCorrection" ? "needsCorrection" : "pending");
    parentStatus.textContent = item.status === "submitted" ? "Awaiting verify" : item.status === "verified" ? "Verified" : item.status === "needsCorrection" ? "Correction needed" : item.status === "running" ? "In progress" : "Upcoming";
    parentRow.append(parentTime,parentName,parentStatus);
    const taskStatus = document.createElement("small"); taskStatus.className = "parent-task-state"; taskStatus.textContent = getParentTask(todayKey,index) ? "Parent work assigned" : (subject === "Break" ? "No study task" : "No parent work"); parentRow.append(taskStatus);
    addActionButton(parentRow,getParentTask(todayKey,index) ? "Edit work" : "Assign work","small-btn parent-assign-btn",() => openTaskEditor(index));
    if (item.status === "submitted") {
      const actions = document.createElement("div"); actions.className = "parent-activity-actions";
      addActionButton(actions,"Verify","verify-btn",() => verifyActivity(index));
      addActionButton(actions,"Needs correction","correction-btn",() => requestCorrection(index));
      parentRow.append(actions);
    }
    parentBox.append(parentRow);
  });
}
renderChildren(); renderTimetable();
window.addEventListener("storage", event => {
  if (event.key === STORE_KEY) { progress = loadProgress(); renderTimetable(); }
  if (event.key === WHATSAPP_KEY) { $("parentWhatsapp").value = getParentWhatsapp(); renderTimetable(); }
  if (event.key === TASKS_KEY) { try { studyTasks = JSON.parse(localStorage.getItem(TASKS_KEY)||"{}"); } catch { studyTasks = {}; } renderTimetable(); }
  if (event.key === AUTO_TASKS_KEY) { try { automaticTasks = JSON.parse(localStorage.getItem(AUTO_TASKS_KEY)||"{}"); } catch { automaticTasks = {}; } renderTimetable(); }
});
setInterval(() => { if (progress.items.some(item => item.status === "running")) renderTimetable(); },1000);
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./service-worker.js").catch(() => {}));
}
