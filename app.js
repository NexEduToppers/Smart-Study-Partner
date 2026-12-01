
const $ = (id) => document.getElementById(id);
const auth = window.sspAuth;
const db = window.sspDb;
const CLOUD_ENABLED = !!(auth && db);
const CHILD_LINK_KEY = "ssp_child_link_v1";
let cloudRole = null;
let cloudFamily = null;
let cloudChildId = null;
let cloudUnsubscribers = [];
let childCloudUnsubscribers = [];
let cloudReady = false;
let applyingCloudSnapshot = false;
let authStateReadyResolve;

const authStateReady = new Promise(resolve => {
  authStateReadyResolve = resolve;
});

let childResumePromise = null;

function clearCloudListeners() {
  cloudUnsubscribers.forEach(unsub => { try { unsub(); } catch {} });
  cloudUnsubscribers = [];
  clearChildCloudListeners();
}
function clearChildCloudListeners() {
  childCloudUnsubscribers.forEach(unsub => { try { unsub(); } catch {} });
  childCloudUnsubscribers = [];
}

function childDoc(parentUid, childId) {
  return db.collection("families").doc(parentUid).collection("children").doc(childId);
}
function childCollection(parentUid, childId, name) {
  return childDoc(parentUid, childId).collection(name);
}
function cloudError(error, context) {
  console.error("Smart Study Partner cloud error:", context, error);
  alert(context + "\n\n" + (error.code || error.message || "Unknown Firebase error") +
    "\n\nFirebase Console में Firestore Database और Security Rules की setup जाँचें।");
}
function makeSecureCode() {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => b.toString(16).padStart(2,"0")).join("").toUpperCase();
}
function linkedChildInfo() {
  try { return JSON.parse(localStorage.getItem(CHILD_LINK_KEY) || "null"); }
  catch { return null; }
}
function setLinkedChildInfo(value) {
  localStorage.setItem(CHILD_LINK_KEY, JSON.stringify(value));
}

async function resumeApprovedChildSession() {
  if (childResumePromise) {
    return childResumePromise;
  }

  childResumePromise = (async () => {
    const user = auth.currentUser;

    if (!user || !user.isAnonymous) {
      return false;
    }

    const info = linkedChildInfo();

    if (
      !info ||
      !info.parentUid ||
      !info.childId ||
      info.status !== "approved"
    ) {
      return false;
    }

    cloudRole = "child";
    cloudFamily = info.parentUid;
    cloudChildId = info.childId;

    try {
      const activated = await activateChildCloud();

      if (activated === true) {
        return true;
      }

      return null;
    } catch (error) {
      console.error("Child session restore error:", error);
      return null;
    }
  })();

  try {
    return await childResumePromise;
  } finally {
    childResumePromise = null;
  }
}

function activeParentUid() {
  return cloudRole === "parent" && auth.currentUser ? auth.currentUser.uid : null;
}
function activeChildPath() {
  return cloudFamily && cloudChildId ? {parentUid:cloudFamily, childId:cloudChildId} : null;
}


const views = [
  "welcomeView",
  "parentLoginView",
  "parentRegisterView",
  "parentVerifyView",
  "parentForgotView",
  "parentView",
  "childView"
];

function showView(id) {
  if (id === "parentView") {
    const user = auth && auth.currentUser;
    if (!user || !user.emailVerified) {
      id = user ? "parentVerifyView" : "parentLoginView";
    }
  }

  views.forEach(view => {
    const element = $(view);
    if (element) element.classList.toggle("hidden", view !== id);
  });

  if (id === "parentView" || id === "childView") renderTimetable();
  window.scrollTo({top:0, behavior:"smooth"});
}

function setMessage(id, message, type = "error") {
  const element = $(id);
  if (!element) return;
  element.textContent = message;
  element.className = "auth-message " + type;
}

function clearAuthMessages() {
  ["loginMessage", "registerMessage", "verifyMessage", "forgotMessage"]
    .forEach(id => setMessage(id, ""));
}

function friendlyAuthError(error) {
  const messages = {
    "auth/email-already-in-use": "यह Email पहले से registered है। कृपया Login करें।",
    "auth/invalid-email": "कृपया सही Email address डालें।",
    "auth/weak-password": "Password कम से कम 6 characters का होना चाहिए।",
    "auth/user-not-found": "इस Email से कोई account नहीं मिला।",
    "auth/wrong-password": "Password सही नहीं है।",
    "auth/invalid-credential": "Email या Password सही नहीं है।",
    "auth/too-many-requests": "कई बार प्रयास किया गया है। कुछ समय बाद फिर कोशिश करें।",
    "auth/network-request-failed": "Internet connection जाँचकर दोबारा कोशिश करें।",
    "auth/operation-not-allowed": "Firebase में आवश्यक Sign-in provider enabled नहीं है। Email/Password और Anonymous दोनों जाँचें।",
    "auth/requires-recent-login": "सुरक्षा के लिए दोबारा Login करें।"
  };
  return messages[error.code] || error.message || "कुछ समस्या हुई। कृपया दोबारा कोशिश करें।";
}

function setButtonBusy(buttonId, busy, busyText, normalText) {
  const button = $(buttonId);
  if (!button) return;
  button.disabled = busy;
  button.textContent = busy ? busyText : normalText;
}

function requireFirebase() {
  if (auth) return true;
  alert("Firebase Authentication load नहीं हुआ। Internet connection और Firebase SDK scripts जाँचें।");
  return false;
}

// Welcome and navigation
$("parentEntry").addEventListener("click", () => {
  clearAuthMessages();
  showView("parentLoginView");
});

$("childEntry").addEventListener("click", () => joinChildDevice());

document.querySelectorAll("[data-home]").forEach(btn =>
  btn.addEventListener("click", () => showView("welcomeView"))
);

$("brandHome").addEventListener("click", e => {
  e.preventDefault();
  showView("welcomeView");
});

$("helpBtn").addEventListener("click", () =>
  alert("Parent account Firebase Authentication से चलता है। अलग Parent और Child devices के लिए Firestore sync तथा secure one-time linking आवश्यक है। WhatsApp photo स्वयं WhatsApp पर भेजी जाती है; app केवल button-use और submission status रिकॉर्ड करता है।")
);

// Authentication navigation
$("openRegister").addEventListener("click", () => {
  clearAuthMessages();
  $("registerForm").reset();
  showView("parentRegisterView");
});

$("openLogin").addEventListener("click", () => {
  clearAuthMessages();
  showView("parentLoginView");
});

$("forgotPasswordLink").addEventListener("click", () => {
  clearAuthMessages();
  $("forgotEmail").value = $("loginEmail").value.trim();
  showView("parentForgotView");
});

$("forgotBackToLogin").addEventListener("click", () => {
  clearAuthMessages();
  showView("parentLoginView");
});

$("verifyBackToLogin").addEventListener("click", async () => {
  if (auth && auth.currentUser) {
    try {
      await auth.signOut();
    } catch (error) {
      setMessage("verifyMessage", friendlyAuthError(error));
      return;
    }
  }
  clearAuthMessages();
  showView("parentLoginView");
});

// Parent registration
$("registerForm").addEventListener("submit", async event => {
  event.preventDefault();
  if (!requireFirebase()) return;

  const name = $("registerName").value.trim();
  const email = $("registerEmail").value.trim();
  const password = $("registerPassword").value;
  const confirmPassword = $("confirmPassword").value;

  if (!name) {
    setMessage("registerMessage", "कृपया Parent name डालें।");
    return;
  }

  if (password.length < 6) {
    setMessage("registerMessage", "Password कम से कम 6 characters का होना चाहिए।");
    return;
  }

  if (password !== confirmPassword) {
    setMessage("registerMessage", "दोनों Password एक जैसे नहीं हैं।");
    return;
  }

  setButtonBusy("registerBtn", true, "Creating account...", "Create Account");
  setMessage("registerMessage", "");

  try {
    const credential = await auth.createUserWithEmailAndPassword(email, password);

    await credential.user.updateProfile({
      displayName: name
    });

    await credential.user.sendEmailVerification();

    $("verifyEmailAddress").textContent = email;
    $("registerForm").reset();
    setMessage("verifyMessage", "Verification email भेज दिया गया है। अपना Inbox और Spam folder जाँचें।", "success");
    showView("parentVerifyView");
  } catch (error) {
    setMessage("registerMessage", friendlyAuthError(error));
  } finally {
    setButtonBusy("registerBtn", false, "Creating account...", "Create Account");
  }
});

// Parent login
$("loginForm").addEventListener("submit", async event => {
  event.preventDefault();
  if (!requireFirebase()) return;

  const email = $("loginEmail").value.trim();
  const password = $("loginPassword").value;

  setButtonBusy("loginBtn", true, "Signing in...", "Login");
  setMessage("loginMessage", "");

  try {
    const credential = await auth.signInWithEmailAndPassword(email, password);

    if (!credential.user.emailVerified) {
      $("verifyEmailAddress").textContent = credential.user.email || email;
      setMessage("verifyMessage", "आपका Email अभी verify नहीं हुआ है। Email में भेजे गए verification link पर क्लिक करें।");
      showView("parentVerifyView");
      return;
    }

    showView("parentView");
  } catch (error) {
    setMessage("loginMessage", friendlyAuthError(error));
  } finally {
    setButtonBusy("loginBtn", false, "Signing in...", "Login");
  }
});

// Check whether email has been verified
$("checkVerificationBtn").addEventListener("click", async () => {
  if (!requireFirebase()) return;

  const user = auth.currentUser;
  if (!user) {
    setMessage("verifyMessage", "आपका Login session नहीं मिला। कृपया फिर Login करें।");
    showView("parentLoginView");
    return;
  }

  setButtonBusy("checkVerificationBtn", true, "Checking...", "I Have Verified – Continue");
  setMessage("verifyMessage", "");

  try {
    await user.reload();

    const refreshedUser = auth.currentUser;
    if (refreshedUser && refreshedUser.emailVerified) {
      setMessage("verifyMessage", "Email successfully verified!", "success");
      showView("parentView");
    } else {
      setMessage("verifyMessage", "अभी verification नहीं मिला। Email में verification link खोलकर फिर यहाँ कोशिश करें।");
    }
  } catch (error) {
    setMessage("verifyMessage", friendlyAuthError(error));
  } finally {
    setButtonBusy("checkVerificationBtn", false, "Checking...", "I Have Verified – Continue");
  }
});

// Resend verification email
$("resendVerificationBtn").addEventListener("click", async () => {
  if (!requireFirebase()) return;

  const user = auth.currentUser;
  if (!user) {
    setMessage("verifyMessage", "पहले अपने account में Login करें।");
    showView("parentLoginView");
    return;
  }

  setButtonBusy("resendVerificationBtn", true, "Sending...", "Resend Verification Email");

  try {
    await user.sendEmailVerification();
    setMessage("verifyMessage", "Verification email दोबारा भेज दिया गया है। Inbox और Spam folder जाँचें।", "success");
  } catch (error) {
    setMessage("verifyMessage", friendlyAuthError(error));
  } finally {
    setButtonBusy("resendVerificationBtn", false, "Sending...", "Resend Verification Email");
  }
});

// Forgot password
$("forgotForm").addEventListener("submit", async event => {
  event.preventDefault();
  if (!requireFirebase()) return;

  const email = $("forgotEmail").value.trim();
  setButtonBusy("resetPasswordBtn", true, "Sending...", "Send Reset Link");
  setMessage("forgotMessage", "");

  try {
    await auth.sendPasswordResetEmail(email);
    setMessage("forgotMessage", "यदि यह registered Email है, तो Password reset link भेज दिया गया है। Inbox और Spam folder जाँचें।", "success");
  } catch (error) {
    setMessage("forgotMessage", friendlyAuthError(error));
  } finally {
    setButtonBusy("resetPasswordBtn", false, "Sending...", "Send Reset Link");
  }
});

// Logout
$("logoutBtn").addEventListener("click", async () => {
  if (!requireFirebase()) return;

  try {
    await auth.signOut();
    clearAuthMessages();
    showView("welcomeView");
  } catch (error) {
    alert(friendlyAuthError(error));
  }
});


// Firebase session monitoring
if (auth) {
  auth.onAuthStateChanged(async user => {

    // Firebase की पहली Auth स्थिति मिलने पर प्रतीक्षा पूरी करें
    if (authStateReadyResolve) {
      const resolveAuth = authStateReadyResolve;
      authStateReadyResolve = null;
      resolveAuth(user);
    }

    if (!user) {
      cloudRole = null;
      cloudFamily = null;
      cloudChildId = null;
      cloudReady = false;
      clearCloudListeners();

      if ($("parentView") && !$("parentView").classList.contains("hidden")) {
        showView("welcomeView");
      }
      return;
    }

    if (user.isAnonymous) {
      const resumed = await resumeApprovedChildSession();

      if (resumed === true) {
        showView("childView");
      } else if (resumed === false) {
        showView("welcomeView");
      }
      return;
    }

    if (user.emailVerified) {
      cloudRole = "parent";
      activateParentCloud().then(() => showView("parentView"));
    } else {
      $("verifyEmailAddress").textContent = user.email || "";
      showView("parentVerifyView");
    }
  });
}

// Existing child profile functions
const childDialog = $("childDialog");
const qrDialog = $("qrDialog");
const taskDialog = $("taskDialog");

let children = [];
try {
  children = JSON.parse(localStorage.getItem("ssp_demo_children") || "[]");
} catch {
  children = [];
}

function saveChildren() {
  localStorage.setItem("ssp_demo_children", JSON.stringify(children));
}

function renderChildren() {
  $("childrenList").innerHTML = "";
  $("emptyChildren").classList.toggle("hidden", children.length > 0);

  children.forEach((child, index) => {
    const row = document.createElement("div");
    row.className = "child-row";

    const avatar = document.createElement("div");
    avatar.className = "avatar";
    avatar.textContent = "🧒";

    const meta = document.createElement("div");
    meta.className = "child-meta";

    const name = document.createElement("strong");
    name.textContent = child.name;

    const cls = document.createElement("small");
    cls.textContent = child.className + " · Profile " + (index + 1);

    meta.append(name, cls);

    const link = document.createElement("button");
    link.className = "small-btn";
    link.textContent = child.childUid ? "Re-link device" : "Link device";
    link.addEventListener("click", () => showLinkPreview(child));
    const status = document.createElement("small");
    status.className = "child-cloud-status";
    status.textContent = child.childUid ? "Device linked" : "Not linked";
    row.append(avatar, meta, status, link);
    $("childrenList").append(row);
  });
}

$("addChildBtn").addEventListener("click", () => childDialog.showModal());

$("childForm").addEventListener("submit", event => {
  if (event.submitter && event.submitter.value === "cancel") return;
  event.preventDefault();

  const name = $("childName").value.trim();
  if (!name) return;

  children.push({
    id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
    name,
    className: $("childClass").value
  });

  saveChildren();
  renderChildren();
  if (activeParentUid()) {
    const child = children[children.length - 1];
    if (!cloudChildId) cloudChildId = child.id;
    childDoc(activeParentUid(), child.id).set({
      id:child.id, name:child.name, className:child.className,
      parentUid:activeParentUid(), parentWhatsapp:getParentWhatsapp(),
      childUid:child.childUid || null, createdAt:firebase.firestore.FieldValue.serverTimestamp(), updatedAt:firebase.firestore.FieldValue.serverTimestamp()
    }, {merge:true}).then(() => {
      if (cloudRole === "parent" && cloudChildId === child.id) activateChildCloud();
    }).catch(error => cloudError(error,"Child profile cloud में save नहीं हो पाया।"));
  }
  childDialog.close();
  $("childForm").reset();
});

async function showLinkPreview(child) {
  if (!CLOUD_ENABLED || !activeParentUid()) {
    alert("Device link code बनाने के लिए Parent का verified Firebase login और Firestore जरूरी है।");
    return;
  }
  try {
    const code = makeSecureCode();
    const expiresAt = firebase.firestore.Timestamp.fromDate(new Date(Date.now() + 10 * 60 * 1000));
    await db.collection("linkCodes").doc(code).set({
      parentUid:activeParentUid(), childId:child.id, childName:child.name,
      status:"open", expiresAt, createdAt:firebase.firestore.FieldValue.serverTimestamp()
    });
    $("qrChildName").textContent = "Link " + child.name + "'s device";
    $("linkCode").textContent = code;
    const description = qrDialog.querySelector("form p");
    if (description) description.textContent = "Child के device पर I am a Child दबाकर यह one-time code दर्ज करें। Code 10 मिनट में expire होगा।";
    qrDialog.showModal();
  } catch (error) { cloudError(error,"Secure link code नहीं बन पाया।"); }
}


async function joinChildDevice() {
  if (!CLOUD_ENABLED) {
    alert("Firebase Firestore SDK load नहीं हुआ। Page refresh करें और Firebase setup जाँचें।");
    return;
  }

  try {
    if (window.sspAuthPersistence) {
      await window.sspAuthPersistence;
    }

    await authStateReady;

    let user = auth.currentUser;

    if (user && !user.isAnonymous) {
      alert("यह device Parent account में login है। Child linking के लिए अलग device या Parent से logout करके आगे बढ़ें।");
      return;
    }

    if (!user) {
      const credential = await auth.signInAnonymously();
      user = credential.user;
    }

    const resumed = await resumeApprovedChildSession();

    if (resumed === true) {
      showView("childView");
      return;
    }

    if (resumed === null) {
      alert("पहले से linked Child session की जाँच अभी पूरी नहीं हो पाई। Internet connection जाँचकर दोबारा प्रयास करें।");
      return;
    }

    const code = (window.prompt("Parent Dashboard से मिला 24-character one-time link code दर्ज करें:") || "").trim().toUpperCase();

    if (!code) return;

    if (!/^[A-F0-9]{24}$/.test(code)) {
      alert("Link code सही नहीं है। Parent से नया code लें।");
      return;
    }

    const inviteRef = db.collection("linkCodes").doc(code);
    const inviteSnap = await inviteRef.get();

    if (!inviteSnap.exists) {
      throw new Error("Link code नहीं मिला या expire हो चुका है।");
    }

    const invite = inviteSnap.data();

    if (
      invite.status !== "open" ||
      !invite.expiresAt ||
      invite.expiresAt.toDate() <= new Date()
    ) {
      throw new Error("यह link code expire या पहले इस्तेमाल हो चुका है। Parent से नया code लें।");
    }

    await db.collection("linkRequests").doc(user.uid).set({
      childUid: user.uid,
      parentUid: invite.parentUid,
      childId: invite.childId,
      childName: invite.childName,
      inviteCode: code,
      status: "pending",
      requestedAt: firebase.firestore.FieldValue.serverTimestamp()
    });

    setLinkedChildInfo({
      parentUid: invite.parentUid,
      childId: invite.childId,
      childName: invite.childName,
      status: "pending"
    });

    alert("Link request Parent को भेज दी गई है। Parent Dashboard में approval के बाद Child Dashboard खुलेगा।");

    watchChildLinkRequest(user.uid);

  } catch (error) {
    cloudError(error, "Child device link नहीं हो पाया।");
  }
}


function watchChildLinkRequest(uid) {
  clearCloudListeners();
  const unsub = db.collection("linkRequests").doc(uid).onSnapshot(async snap => {
    if (!snap.exists) return;
    const request = snap.data();

if (request.status === "approved") {
  const info = {
    parentUid: request.parentUid,
    childId: request.childId,
    childName: request.childName,
    status: "approved"
  };

  setLinkedChildInfo(info);
  clearCloudListeners();

  cloudRole = "child";
  cloudFamily = info.parentUid;
  cloudChildId = info.childId;

  const activated = await activateChildCloud();

  if (activated === true) {
    showView("childView");
  } else {
    alert("Parent ने linking approve कर दी है, लेकिन Child Dashboard अभी load नहीं हो पाया। Internet connection जाँचकर दोबारा प्रयास करें।");
  }
}
else if (request.status === "rejected") {
      localStorage.removeItem(CHILD_LINK_KEY);
      alert("Parent ने device linking request स्वीकार नहीं की। Parent से नया code लें।");
    }
  }, error => cloudError(error,"Link approval status नहीं मिल पाया।"));
  cloudUnsubscribers.push(unsub);
}

function watchParentLinkRequests() {
  if (!activeParentUid()) return;
  const unsub = db.collection("linkRequests").where("parentUid","==",activeParentUid())
    .onSnapshot(snapshot => {
      snapshot.docChanges().forEach(change => {
        if (change.type !== "added") return;
        const req = change.doc.data();
        if (req.status !== "pending") return;
        const accept = window.confirm(`${req.childName || "Child"} ने device link करने की request भेजी है।\nक्या आप इसे approve करते हैं?`);
        if (accept) approveChildLink(change.doc.id, req).catch(error => cloudError(error,"Child link approve नहीं हो पाया।"));
        else change.doc.ref.update({status:"rejected", reviewedAt:firebase.firestore.FieldValue.serverTimestamp()})
          .catch(error => cloudError(error,"Link request reject नहीं हो पाई।"));
      });
    }, error => cloudError(error,"Pending link requests load नहीं हो सकीं।"));
  cloudUnsubscribers.push(unsub);
}

async function approveChildLink(uid, req) {
  const inviteRef = db.collection("linkCodes").doc(req.inviteCode);
  await db.runTransaction(async tx => {
    const inviteSnap = await tx.get(inviteRef);
    const profileRef = childDoc(req.parentUid, req.childId);
    const profileSnap = await tx.get(profileRef);
    if (!inviteSnap.exists || inviteSnap.data().status !== "open" || inviteSnap.data().expiresAt.toDate() <= new Date()) {
      throw new Error("Link code expire हो चुका है। नया code बनाकर दोबारा कोशिश करें।");
    }
    tx.set(profileRef, {
      id:req.childId, parentUid:req.parentUid, childUid:uid,
      name:req.childName, linkedAt:firebase.firestore.FieldValue.serverTimestamp(), updatedAt:firebase.firestore.FieldValue.serverTimestamp()
    }, {merge:true});
    tx.update(inviteRef,{status:"used", childUid:uid, usedAt:firebase.firestore.FieldValue.serverTimestamp()});
    tx.update(db.collection("linkRequests").doc(uid),{status:"approved", reviewedAt:firebase.firestore.FieldValue.serverTimestamp()});
  });
  const local = children.find(c => c.id === req.childId);
  if (local) { local.childUid = uid; saveChildren(); renderChildren(); }
}


// Existing 12 timetable activities are intentionally preserved exactly as supplied.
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
  const y = date.getFullYear();
  const m = String(date.getMonth()+1).padStart(2,"0");
  const d = String(date.getDate()).padStart(2,"0");
  return `${y}-${m}-${d}`;
}

const todayKey = localDateKey();

let studyTasks = {};
let automaticTasks = {};

try {
  studyTasks = JSON.parse(localStorage.getItem(TASKS_KEY) || "{}");
  if (!studyTasks || typeof studyTasks !== "object" || Array.isArray(studyTasks)) studyTasks = {};
} catch {
  studyTasks = {};
}

try {
  automaticTasks = JSON.parse(localStorage.getItem(AUTO_TASKS_KEY) || "{}");
  if (!automaticTasks || typeof automaticTasks !== "object" || Array.isArray(automaticTasks)) automaticTasks = {};
} catch {
  automaticTasks = {};
}

function saveTasks() {
  localStorage.setItem(TASKS_KEY, JSON.stringify(studyTasks));
  if (!applyingCloudSnapshot && cloudReady && activeParentUid() && cloudChildId) {
    const path = activeChildPath();
    Object.entries(studyTasks).forEach(([key, task]) => {
      const [date,index] = key.split("__");
      childCollection(path.parentUid,path.childId,"studyTasks").doc(key).set({date,index:Number(index),...task,updatedAt:firebase.firestore.FieldValue.serverTimestamp()},{merge:true})
        .catch(error => cloudError(error,"Assigned work cloud में save नहीं हुआ।"));
    });
  }
}

function saveAutomaticTasks() {
  localStorage.setItem(AUTO_TASKS_KEY, JSON.stringify(automaticTasks));
}

function taskKey(date,index) {
  return `${date}__${index}`;
}

function getParentTask(date,index) {
  return studyTasks[taskKey(date,index)] || null;
}

function getEffectiveTask(date,index) {
  const parentTask = getParentTask(date,index);
  if (parentTask) return {...parentTask,source:"parent"};

  const automaticTask = automaticTasks[taskKey(date,index)];
  if (automaticTask) return {...automaticTask,source:"automatic"};

  return null;
}

function freshProgress() {
  return {
    date:todayKey,
    items:activities.map(() => ({
      status:"pending",
      elapsedMs:0,
      startedAt:null,
      whatsappUsedAt:null,
      submittedAt:null,
      verifiedAt:null
    })),
    stars:0
  };
}

function loadProgress() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || "null");

    if (saved && saved.date === todayKey && Array.isArray(saved.items) && saved.items.length === activities.length) {
      saved.items = saved.items.map(item => ({
        status:item.status === "completed" ? "verified" : (item.status || "pending"),
        elapsedMs:Number(item.elapsedMs)||0,
        startedAt:item.startedAt||null,
        whatsappUsedAt:item.whatsappUsedAt||null,
        submittedAt:item.submittedAt||null,
        verifiedAt:item.verifiedAt||null
      }));
      return saved;
    }
  } catch {}

  return freshProgress();
}

let progress = loadProgress();

function saveProgress() {
  localStorage.setItem(STORE_KEY, JSON.stringify(progress));
  if (!applyingCloudSnapshot && cloudReady && activeChildPath()) {
    const path = activeChildPath();
    childCollection(path.parentUid,path.childId,"dailyProgress").doc(todayKey).set({
      date:todayKey, items:progress.items, stars:progress.stars || 0,
      updatedAt:firebase.firestore.FieldValue.serverTimestamp()
    },{merge:true}).catch(error => cloudError(error,"Study progress cloud में save नहीं हुआ।"));
  }
}

function getParentWhatsapp() {
  return localStorage.getItem(WHATSAPP_KEY) || "";
}

function normalizeWhatsapp(value) {
  let digits = String(value||"").replace(/\D/g, "");
  if (digits.length === 10) digits = "91" + digits;
  return /^91[6-9]\d{9}$/.test(digits) ? digits : "";
}

$("parentWhatsapp").value = getParentWhatsapp();

$("saveWhatsapp").addEventListener("click", () => {
  const raw = $("parentWhatsapp").value.trim();
  const normalized = normalizeWhatsapp(raw);

  if (!normalized) {
    $("whatsappSaveNote").textContent = "Please enter a valid 10-digit Indian mobile number.";
    $("whatsappSaveNote").style.color = "#b43c3c";
    return;
  }

  localStorage.setItem(WHATSAPP_KEY, normalized);
  if (activeParentUid()) {
    children.forEach(child => childDoc(activeParentUid(),child.id).set({parentWhatsapp:normalized,updatedAt:firebase.firestore.FieldValue.serverTimestamp()},{merge:true})
      .catch(error => cloudError(error,"WhatsApp number cloud में save नहीं हुआ।")));
  }
  $("parentWhatsapp").value = normalized;
  $("whatsappSaveNote").textContent = "WhatsApp number saved in this browser.";
  $("whatsappSaveNote").style.color = "#16865b";
  renderTimetable();
});

function formatDuration(ms) {
  const total = Math.floor(ms/1000);
  const m = Math.floor(total/60);
  const s = total%60;
  return m ? `${m} min ${String(s).padStart(2,"0")} sec` : `${s} sec`;
}

function elapsedFor(item) {
  return item.elapsedMs + (item.status === "running" && item.startedAt ? Date.now()-item.startedAt : 0);
}

function totalStudyMs() {
  return progress.items.reduce((sum,item,i) =>
    sum + (activities[i][2] === "Break" ? 0 : elapsedFor(item)),0);
}

function submittedCount() {
  return progress.items.filter(item => ["submitted","verified"].includes(item.status)).length;
}

function startActivity(index) {
  const alreadyRunning = progress.items.findIndex(item => item.status === "running");

  if (alreadyRunning !== -1 && alreadyRunning !== index) {
    alert("पहले चल रही गतिविधि को पूरा करें।");
    return;
  }

  const item = progress.items[index];
  if (!["pending","needsCorrection"].includes(item.status)) return;

  item.status = "running";
  item.startedAt = Date.now();
  item.whatsappUsedAt = null;
  item.submittedAt = null;

  saveProgress();
  renderTimetable();
}

function openWhatsappForActivity(index) {
  const item = progress.items[index];
  if (item.status !== "running") return;

  const number = normalizeWhatsapp(getParentWhatsapp());

  if (!number) {
    alert("Parent Dashboard में पहले अपना WhatsApp number save करें।");
    showView("parentView");
    $("parentWhatsapp").focus();
    return;
  }

  const [time,name] = activities[index];
  const date = new Date().toLocaleDateString("en-IN",{
    day:"numeric",
    month:"short",
    year:"numeric"
  });

  const message = `Smart Study Partner\nHomework: ${name}\nTime: ${time}\nDate: ${date}\nI am sending my work photo for parent verification.`;

  window.open(`https://wa.me/${number}?text=${encodeURIComponent(message)}`,"_blank","noopener,noreferrer");

  item.whatsappUsedAt = Date.now();
  saveProgress();
  renderTimetable();
}

function completeActivity(index) {
  const item = progress.items[index];
  if (item.status !== "running" || !item.whatsappUsedAt) return;

  if (item.startedAt) item.elapsedMs += Date.now()-item.startedAt;

  item.startedAt = null;
  item.status = "submitted";
  item.submittedAt = Date.now();

  saveProgress();
  renderTimetable();
}

function verifyActivity(index) {
  const item = progress.items[index];
  if (item.status !== "submitted") return;

  item.status = "verified";
  item.verifiedAt = Date.now();
  progress.stars += 1;

  saveProgress();
  renderTimetable();
}

function requestCorrection(index) {
  const item = progress.items[index];
  if (item.status !== "submitted") return;

  item.status = "needsCorrection";
  item.whatsappUsedAt = null;
  item.submittedAt = null;

  saveProgress();
  renderTimetable();
}

function statusLabel(status) {
  return ({
    pending:"Not started",
    running:"In progress",
    submitted:"Awaiting parent verification",
    verified:"Verified",
    needsCorrection:"Needs correction"
  })[status] || "Not started";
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

  if (rawLink) {
    try {
      const u = new URL(rawLink);
      if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error();
    } catch {
      alert("कृपया सही http या https Learning Link डालें।");
      return;
    }
  }

  studyTasks[taskKey(date,editingTaskIndex)] = {
    title,
    instructions,
    link:rawLink,
    updatedAt:Date.now()
  };

  saveTasks();
  taskDialog.close();
  renderTimetable();
});

$("removeTaskBtn").addEventListener("click", () => {
  if (editingTaskIndex === null) return;

  const date = $("taskDate").value || todayKey;
  const removeKey = taskKey(date,editingTaskIndex);
  delete studyTasks[removeKey];
  if (activeParentUid() && cloudChildId) childCollection(activeParentUid(),cloudChildId,"studyTasks").doc(removeKey).delete()
    .catch(error => cloudError(error,"Assigned work cloud से remove नहीं हुआ।"));

  saveTasks();
  taskDialog.close();
  renderTimetable();
});

function openTaskDetails(index) {
  const task = getEffectiveTask(todayKey,index);
  const [time,name,subject] = activities[index];

  if (task) {
    const lines = [
      `${name} · ${time}`,
      `Source: ${task.source === "parent" ? "Parent assigned" : "Automatic plan"}`,
      `Topic: ${task.title}`,
      task.instructions
    ];

    if (task.link) lines.push(`Learning link: ${task.link}`);

    alert(lines.join("\n\n"));

    if (task.link && confirm("क्या आप इस Learning Link को खोलना चाहते हैं?")) {
      window.open(task.link,"_blank","noopener,noreferrer");
    }
  } else if (subject === "Break") {
    alert(`${name}\nयह समय आराम / खेल के लिए है। इस Box में पढ़ाई का Task निर्धारित नहीं है।`);
  } else {
    alert(`${name}\n\nआज के लिए अभी कोई Parent-assigned काम नहीं है। Automatic Study Plan, Class 4 के Syllabus और Topic Database तैयार होने के बाद यहाँ दिखाई देगा।`);
  }
}

function addActionButton(parent,text,className,onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.textContent = text;
  button.addEventListener("click",onClick);
  parent.append(button);
  return button;
}

function renderTimetable() {
  const completed = submittedCount();
  const percent = Math.round(completed/activities.length*100);

  $("childPlanned").textContent = activities.length;
  $("childCompleted").textContent = completed;
  $("childStars").textContent = progress.stars;

  $("parentPlanned").textContent = activities.length;
  $("parentCompleted").textContent = completed;
  $("parentStars").textContent = progress.stars;
  $("parentStudyTime").textContent = Math.floor(totalStudyMs()/60000) + " min";

  $("progressFill").style.width = percent + "%";
  $("progressLabel").textContent = percent + "% submitted";

  $("todayDate").textContent = new Date().toLocaleDateString("en-IN",{
    day:"numeric",
    month:"short",
    year:"numeric"
  });

  const childBox = $("childTimetable");
  childBox.innerHTML = "";

  const parentBox = $("parentTimetable");
  parentBox.innerHTML = "";

  activities.forEach(([time,name,subject], index) => {
    const item = progress.items[index];

    const card = document.createElement("article");
    card.className = "activity-card " + item.status;

    const top = document.createElement("div");
    top.className = "activity-top";

    const timeEl = document.createElement("time");
    timeEl.textContent = time;

    const state = document.createElement("span");
    state.className = "activity-state " + item.status;
    state.textContent = statusLabel(item.status);

    top.append(timeEl,state);

    const heading = document.createElement("h3");
    heading.textContent = name;

    const meta = document.createElement("p");
    meta.className = "activity-meta";

    const detail = item.status === "running"
      ? "Time: " + formatDuration(elapsedFor(item))
      : "Recorded time: " + formatDuration(item.elapsedMs);

    const waDetail = item.whatsappUsedAt
      ? " · WhatsApp button used at " + new Date(item.whatsappUsedAt).toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit"})
      : "";

    meta.textContent = subject + " · " + detail + waDetail;

    const controls = document.createElement("div");
    controls.className = "activity-controls";

    if (item.status === "pending") {
      addActionButton(controls,"Start","small-btn",() => startActivity(index));
    } else if (item.status === "running") {
      const started = document.createElement("button");
      started.type = "button";
      started.className = "small-btn";
      started.textContent = "Started";
      started.disabled = true;
      controls.append(started);

      addActionButton(
        controls,
        item.whatsappUsedAt ? "WhatsApp opened ✓" : "Send Photo on WhatsApp",
        "small-btn whatsapp-btn",
        () => openWhatsappForActivity(index)
      );

      const done = addActionButton(
        controls,
        "Complete",
        "primary-btn compact complete-btn",
        () => completeActivity(index)
      );

      done.disabled = !item.whatsappUsedAt;
    } else if (item.status === "needsCorrection") {
      addActionButton(controls,"Resubmit work","small-btn",() => startActivity(index));
    } else {
      const note = document.createElement("span");
      note.className = "activity-meta";
      note.textContent = item.status === "verified"
        ? "Parent verified ✓"
        : "Submitted · Waiting for parent";
      controls.append(note);
    }

    card.append(top,heading,meta,controls);

    const taskAction = document.createElement("div");
    taskAction.className = "task-action-row";

    const currentTask = getEffectiveTask(todayKey,index);

    addActionButton(
      taskAction,
      currentTask ? "आज का काम देखें ✓" : "आज क्या पढ़ना है?",
      "task-view-btn",
      () => openTaskDetails(index)
    );

    card.append(taskAction);
    childBox.append(card);

    const parentRow = document.createElement("div");

    const parentTime = document.createElement("time");
    parentTime.textContent = time;

    const parentName = document.createElement("span");
    parentName.textContent = name;

    const parentStatus = document.createElement("b");

    parentStatus.className = "status " + (
      item.status === "verified" ? "done" :
      item.status === "running" ? "active" :
      item.status === "submitted" ? "submitted" :
      item.status === "needsCorrection" ? "needsCorrection" :
      "pending"
    );

    parentStatus.textContent =
      item.status === "submitted" ? "Awaiting verify" :
      item.status === "verified" ? "Verified" :
      item.status === "needsCorrection" ? "Correction needed" :
      item.status === "running" ? "In progress" :
      "Upcoming";

    parentRow.append(parentTime,parentName,parentStatus);

    const taskStatus = document.createElement("small");
    taskStatus.className = "parent-task-state";
    taskStatus.textContent = getParentTask(todayKey,index)
      ? "Parent work assigned"
      : (subject === "Break" ? "No study task" : "No parent work");

    parentRow.append(taskStatus);

    addActionButton(
      parentRow,
      getParentTask(todayKey,index) ? "Edit work" : "Assign work",
      "small-btn parent-assign-btn",
      () => openTaskEditor(index)
    );

    if (item.status === "submitted") {
      const actions = document.createElement("div");
      actions.className = "parent-activity-actions";

      addActionButton(actions,"Verify","verify-btn",() => verifyActivity(index));
      addActionButton(actions,"Needs correction","correction-btn",() => requestCorrection(index));

      parentRow.append(actions);
    }

    parentBox.append(parentRow);
  });
}

async function activateParentCloud() {
  if (!activeParentUid()) return;
  cloudRole = "parent"; cloudFamily = activeParentUid(); cloudChildId = null;
  try {
    // Cloud profiles are the source of truth. Do not copy old browser-local demo profiles into a different Parent account.
    children = [];
    saveChildren(); renderChildren();
    const profileRef = db.collection("families").doc(cloudFamily);
    await profileRef.set({parentUid:cloudFamily,email:auth.currentUser.email || "",displayName:auth.currentUser.displayName || "",updatedAt:firebase.firestore.FieldValue.serverTimestamp()},{merge:true});
    watchParentLinkRequests();
    const childrenUnsub = db.collection("families").doc(cloudFamily).collection("children").onSnapshot(snapshot => {
      children = snapshot.docs.map(doc => ({id:doc.id,name:doc.data().name||"Child",className:doc.data().className||"Class 4",childUid:doc.data().childUid||null}));
      saveChildren(); renderChildren();
      if ((!cloudChildId || !children.some(child => child.id === cloudChildId)) && children.length) { cloudChildId=children[0].id; activateChildCloud(); }
      const first = snapshot.docs[0]?.data();
      if (first?.parentWhatsapp) { localStorage.setItem(WHATSAPP_KEY,first.parentWhatsapp); $("parentWhatsapp").value=first.parentWhatsapp; }
    }, error => cloudError(error,"Child profiles sync नहीं हो पाए।"));
    cloudUnsubscribers.push(childrenUnsub);
  } catch (error) { cloudError(error,"Parent cloud setup नहीं हो पाया।"); }
}


async function activateChildCloud() {
  const path = activeChildPath();

  if (!path) return false;

  clearChildCloudListeners();
  cloudReady = false;

  try {
    const profileSnap = await childDoc(path.parentUid, path.childId).get();
    const profileData = profileSnap.exists ? profileSnap.data() : {};

    const isParent =
      cloudRole === "parent" &&
      auth.currentUser?.uid === path.parentUid;

    const isLinkedChild =
      cloudRole === "child" &&
      profileData.childUid === auth.currentUser?.uid;

    if (!profileSnap.exists || (!isParent && !isLinkedChild)) {
      throw new Error("यह device इस Child profile से authorized नहीं है।");
    }

    const profile = profileSnap.data();

    if (profile.parentWhatsapp) {
      localStorage.setItem(WHATSAPP_KEY, profile.parentWhatsapp);
    }

    const profileUnsub = childDoc(path.parentUid, path.childId).onSnapshot(snapshot => {
      const latest = snapshot.data();

      if (latest?.parentWhatsapp) {
        localStorage.setItem(WHATSAPP_KEY, latest.parentWhatsapp);

        if (cloudRole === "parent") {
          $("parentWhatsapp").value = latest.parentWhatsapp;
        }
      }
    }, error => cloudError(error, "Child profile updates sync नहीं हो पाए।"));

    const taskUnsub = childCollection(path.parentUid, path.childId, "studyTasks").onSnapshot(snapshot => {
      applyingCloudSnapshot = true;

      const next = {};

      snapshot.forEach(doc => {
        const d = doc.data();

        next[doc.id] = {
          title: d.title || "",
          instructions: d.instructions || "",
          link: d.link || "",
          updatedAt: d.updatedAt?.toMillis?.() || Date.now()
        };
      });

      studyTasks = next;
      localStorage.setItem(TASKS_KEY, JSON.stringify(studyTasks));
      applyingCloudSnapshot = false;
      renderTimetable();

    }, error => cloudError(error, "Assigned work sync नहीं हो पाया।"));

    const progressUnsub = childCollection(path.parentUid, path.childId, "dailyProgress").doc(todayKey).onSnapshot(snapshot => {
      if (!snapshot.exists) return;

      const data = snapshot.data();

      if (!Array.isArray(data.items) || data.items.length !== activities.length) return;

      applyingCloudSnapshot = true;
      progress = {
        date: todayKey,
        items: data.items,
        stars: Number(data.stars) || 0
      };

      localStorage.setItem(STORE_KEY, JSON.stringify(progress));
      applyingCloudSnapshot = false;
      renderTimetable();

    }, error => cloudError(error, "Study progress sync नहीं हो पाया।"));

    childCloudUnsubscribers.push(profileUnsub, taskUnsub, progressUnsub);

    cloudReady = true;

    childCollection(path.parentUid, path.childId, "dailyProgress").doc(todayKey).get().then(snap => {
      if (!snap.exists) {
        return childCollection(path.parentUid, path.childId, "dailyProgress").doc(todayKey).set({
          date: todayKey,
          items: freshProgress().items,
          stars: 0,
          updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        });
      }
    }).catch(error => cloudError(error, "आज का progress document तैयार नहीं हुआ।"));

    if (cloudRole === "child") {
      $("childView").querySelector(".page-heading h1").textContent =
        "Hello, " + (profile.name || "Learner") + "! 👋";
    }

    renderTimetable();

    return true;

  } catch (error) {
    clearChildCloudListeners();
    cloudReady = false;
    cloudError(error, "Child profile load नहीं हो पाया।");
    return false;
  }
}

renderChildren();
renderTimetable();

window.addEventListener("storage", event => {
  if (event.key === STORE_KEY) {
    progress = loadProgress();
    renderTimetable();
  }

  if (event.key === WHATSAPP_KEY) {
    $("parentWhatsapp").value = getParentWhatsapp();
    renderTimetable();
  }

  if (event.key === TASKS_KEY) {
    try {
      studyTasks = JSON.parse(localStorage.getItem(TASKS_KEY)||"{}");
    } catch {
      studyTasks = {};
    }
    renderTimetable();
  }

  if (event.key === AUTO_TASKS_KEY) {
    try {
      automaticTasks = JSON.parse(localStorage.getItem(AUTO_TASKS_KEY)||"{}");
    } catch {
      automaticTasks = {};
    }
    renderTimetable();
  }
});

setInterval(() => {
  if (progress.items.some(item => item.status === "running")) renderTimetable();
},1000);

// Existing PWA service worker registration retained.
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () =>
    navigator.serviceWorker.register("./service-worker.js").catch(() => {})
  );
}
