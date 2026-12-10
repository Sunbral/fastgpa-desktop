const API = "https://fastgpa-backend.onrender.com";
const WEB = "https://fastgpa.com";
const desk = window.fastgpaDesktop;
const $ = (id) => document.getElementById(id);

let userState = { user_id: null, device_uuid: null, email: null, is_premium: false, remaining_today: 5, daily_limit: 5, plan: "free" };
let style = "casual";
let typos = "off";
let localCache = {};

function setMsg(t) {
  $("statusMsg").textContent = t || "";
}

function applyTheme(theme) {
  const isDark = theme === "dark";
  document.body.classList.toggle("dark", isDark);
  $("btnTheme").textContent = isDark ? "Light" : "Dark";
}

function updatePill() {
  const pill = $("statusPill");
  const promo = $("adPromoBox");
  if (userState.email) {
    $("acctLabel").textContent = userState.email;
    $("btnToggleLogin").textContent = "Sign out";
  } else {
    $("acctLabel").textContent = "Guest device";
    $("btnToggleLogin").textContent = "Sign in";
  }
  if (userState.is_premium) {
    pill.className = "pill pro";
    pill.textContent = `${(userState.plan || "Pro").toUpperCase()} · Unlimited`;
    promo.classList.add("hidden");
  } else {
    const rem = userState.remaining_today ?? 5;
    pill.className = "pill" + (rem === 0 ? " warn" : "");
    pill.textContent = `${rem}/${userState.daily_limit || 5} free left`;
    promo.classList.remove("hidden");
  }
}

async function initAuth() {
  const isMac = desk.platform === "darwin";
  const mod = isMac ? "Option+Shift" : "Alt+Shift";
  $("hotkeyHint").textContent = `Hotkeys: ${mod}+S Snap Screen · ${mod}+H Hide/Show`;

  const stored = await desk.getState();
  applyTheme(stored.theme || "light");
  localCache = stored.cache || {};

  if (stored.token) {
    try {
      const r = await fetch(API + "/api/auth/me", {
        headers: { Authorization: "Bearer " + stored.token },
      });
      const d = await r.json();
      if (d.ok) {
        userState = d;
        await desk.setState({ user_id: d.user_id, email: d.email || "" });
        updatePill();
        return;
      }
      await desk.setState({ token: "", email: "" });
    } catch (_) {}
  }

  let device_uuid = stored.device_uuid;
  if (!device_uuid) {
    device_uuid = crypto.randomUUID ? crypto.randomUUID() : "fgd-" + Math.random().toString(36).slice(2) + Date.now().toString(36);
    await desk.setState({ device_uuid });
  }
  try {
    const r = await fetch(API + "/api/auth/device", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ device_uuid }),
    });
    const d = await r.json();
    if (d.ok) {
      userState = d;
      await desk.setState({ device_uuid: d.device_uuid, user_id: d.user_id, email: d.email || "" });
      updatePill();
    }
  } catch (_) {
    $("statusPill").textContent = "Offline";
    setMsg("Server waking up — try again in a few seconds.");
  }
}

function showResult(ans, exp) {
  $("ansText").textContent = ans || "";
  $("expText").textContent = exp || "";
  $("resultCard").classList.remove("hidden");
}

async function sendToBackend(payload) {
  if (!userState.user_id) await initAuth();
  const stored = await desk.getState();
  const headers = { "Content-Type": "application/json" };
  if (stored.token) headers.Authorization = "Bearer " + stored.token;

  const r = await fetch(API + "/api/answer", {
    method: "POST",
    headers,
    body: JSON.stringify(Object.assign({
      user_id: userState.user_id,
      device_uuid: userState.device_uuid,
      style,
      typos,
    }, payload)),
  });
  const d = await r.json();
  if (r.status === 429 && d.limit_reached) {
    userState.remaining_today = 0;
    updatePill();
    throw new Error(d.error || "Free daily limit reached — click Upgrade for unlimited.");
  }
  if (!d.ok) throw new Error(d.error || "Could not get answer.");

  userState.is_premium = d.is_premium;
  userState.remaining_today = d.remaining_today;
  userState.daily_limit = d.daily_limit || 5;
  updatePill();
  return d;
}

async function askQuestion() {
  const q = ($("qInput").value || "").trim();
  if (!q) { setMsg("Paste a question or click Snap Screen."); return; }

  const normKey = q.toLowerCase().replace(/\s+/g, " ").trim();
  if (localCache[normKey]) {
    showResult(localCache[normKey].answer, localCache[normKey].explanation);
    setMsg("Instant local cache hit.");
    return;
  }

  $("btnAsk").disabled = true;
  $("btnSnap").disabled = true;
  $("btnAsk").textContent = "Thinking...";
  setMsg("");
  try {
    const d = await sendToBackend({ question: q });
    showResult(d.answer, d.explanation);
    setMsg(d.cached ? "Instant shared cache hit." : "Answered via FastGPA.");
    localCache[normKey] = { answer: d.answer, explanation: d.explanation, ts: Date.now() };
    const keys = Object.keys(localCache);
    if (keys.length > 60) {
      keys.sort((a, b) => (localCache[a].ts || 0) - (localCache[b].ts || 0));
      delete localCache[keys[0]];
    }
    await desk.setState({ cache: localCache });
  } catch (err) {
    setMsg(err.message);
  } finally {
    $("btnAsk").disabled = false;
    $("btnSnap").disabled = false;
    $("btnAsk").textContent = "Get Answer";
  }
}

async function snapScreenAndSolve() {
  $("btnSnap").disabled = true;
  $("btnAsk").disabled = true;
  setMsg("Capturing screen...");
  try {
    const base64 = await desk.snapScreen();
    setMsg("Solving screenshot...");
    const prompt = ($("qInput").value || "").trim() || "Solve the question shown on screen and explain step-by-step.";
    const d = await sendToBackend({
      question: prompt,
      image_base64: base64,
      image_mime_type: "image/jpeg",
    });
    showResult(d.answer, d.explanation);
    setMsg("Solved from screen capture!");
  } catch (err) {
    setMsg(err.message || "Could not capture screen.");
  } finally {
    $("btnSnap").disabled = false;
    $("btnAsk").disabled = false;
  }
}

$("styleSeg").addEventListener("click", (e) => {
  if (e.target.tagName !== "BUTTON") return;
  style = e.target.dataset.v;
  $("styleSeg").querySelectorAll("button").forEach((b) => b.classList.toggle("active", b === e.target));
});
$("typoSeg").addEventListener("click", (e) => {
  if (e.target.tagName !== "BUTTON") return;
  typos = e.target.dataset.v;
  $("typoSeg").querySelectorAll("button").forEach((b) => b.classList.toggle("active", b === e.target));
});

$("btnTheme").onclick = async () => {
  const next = document.body.classList.contains("dark") ? "light" : "dark";
  applyTheme(next);
  await desk.setState({ theme: next });
};
$("btnAsk").onclick = askQuestion;
$("btnSnap").onclick = snapScreenAndSolve;
$("qInput").addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
    e.preventDefault();
    askQuestion();
  }
});

$("btnCopy").onclick = async () => {
  await desk.copyText($("ansText").textContent || "");
  setMsg("Answer copied.");
};
$("btnClearClip").onclick = async () => {
  await desk.clearClipboard();
  setMsg("Clipboard cleared.");
};
$("btnPin").onclick = async () => {
  const pinned = await desk.togglePin();
  $("btnPin").textContent = pinned ? "Pinned: On" : "Pinned: Off";
};
$("btnHide").onclick = () => desk.hideWindow();
$("btnUpgrade").onclick = () => desk.openExternal(WEB + "/#upgradeCard");
$("linkRegister").onclick = (e) => {
  e.preventDefault();
  desk.openExternal(WEB + "/login?mode=signup");
};

$("btnToggleLogin").onclick = async () => {
  if (userState.email) {
    await desk.setState({ token: "", user_id: "", email: "" });
    userState = { user_id: null, device_uuid: userState.device_uuid, email: null, is_premium: false, remaining_today: 5, daily_limit: 5, plan: "free" };
    $("loginBox").classList.add("hidden");
    setMsg("Signed out.");
    await initAuth();
    return;
  }
  $("loginBox").classList.toggle("hidden");
  if (!$("loginBox").classList.contains("hidden")) $("loginEmail").focus();
};
$("btnCancelLogin").onclick = () => $("loginBox").classList.add("hidden");

async function doLogin() {
  const email = ($("loginEmail").value || "").trim();
  const password = $("loginPass").value || "";
  if (!email || !password) { setMsg("Enter email and password."); return; }
  $("btnDoLogin").disabled = true;
  setMsg("Signing in...");
  try {
    const r = await fetch(API + "/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const d = await r.json();
    if (!d.ok) { setMsg(d.error || "Sign in failed."); return; }
    userState = d;
    await desk.setState({ user_id: d.user_id, email: d.email || "", token: d.token || "" });
    $("loginBox").classList.add("hidden");
    $("loginPass").value = "";
    updatePill();
    setMsg("Signed in & synced!");
  } catch (_) {
    setMsg("Could not reach FastGPA server.");
  } finally {
    $("btnDoLogin").disabled = false;
  }
}

$("btnDoLogin").onclick = doLogin;
$("loginPass").addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); doLogin(); }
});

desk.onTriggerSnap(() => snapScreenAndSolve());
initAuth();
