const API = "https://fastgpa-backend.onrender.com";
const WEB = "https://fastgpa.com";
const desk = window.fastgpaDesktop;
const $ = (id) => document.getElementById(id);

let userState = {
  user_id: null,
  device_uuid: null,
  email: null,
  is_premium: false,
  remaining_today: 5,
  daily_limit: 5,
  plan: "free",
};
let style = "casual";
let typos = "off";
let authMode = "signin";
let localCache = {};
let attachedPhoto = null;
let agreementAccepted = false;

const SUN_SVG =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>';
const MOON_SVG =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>';

function setMsg(text) {
  $("statusMsg").textContent = text || "";
}

function applyTheme(theme) {
  const next = theme === "light" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);
  $("btnTheme").innerHTML = next === "dark" ? SUN_SVG : MOON_SVG;
  $("btnTheme").title = next === "dark" ? "Switch to Cream Notebook light mode" : "Switch to Ink-Black dark mode";
}

function updatePinUi(pinned) {
  $("btnPin").textContent = pinned ? "Float: On" : "Float: Off";
  $("btnPin").classList.toggle("btn-active", Boolean(pinned));
}

function updatePill() {
  const pill = $("statusPill");
  const promo = $("adPromoBox");
  if (userState.email) {
    $("acctLabel").textContent = userState.email;
    $("btnToggleLogin").textContent = "Sign out";
  } else {
    $("acctLabel").textContent = "Guest mode · 5 free questions/day";
    $("btnToggleLogin").textContent = "Log in / Sign up";
  }

  if (userState.is_premium) {
    pill.className = "pill pro";
    pill.textContent = `${(userState.plan || "Pass").toUpperCase()} · Unlimited`;
    promo.classList.add("hidden");
  } else {
    const rem = userState.remaining_today ?? 5;
    pill.className = "pill" + (rem === 0 ? " warn" : "");
    pill.textContent = `${rem}/${userState.daily_limit || 5} free`;
    promo.classList.remove("hidden");
  }
}

/* ---------- User Agreement Gate ---------- */
function requireAgreement(onAccepted) {
  if (agreementAccepted) {
    onAccepted();
    return;
  }
  const modal = $("uaBackdrop");
  const chk = $("uaCheck");
  chk.checked = false;
  modal.classList.add("show");

  $("uaCancel").onclick = () => modal.classList.remove("show");
  $("uaAccept").onclick = async () => {
    if (!chk.checked) {
      setMsg("Please check the box to accept the User Agreement first.");
      return;
    }
    agreementAccepted = true;
    await desk.setState({ agreementAcceptedAt: new Date().toISOString(), agreementVersion: "1.0" });
    modal.classList.remove("show");
    onAccepted();
  };
}

/* ---------- Local History Rendering ---------- */
function renderHistory() {
  const card = $("historyCard");
  const list = $("historyList");
  const items = Object.entries(localCache)
    .map(([k, v]) => ({ key: k, q: v.question || k, answer: v.answer || "", explanation: v.explanation || "", ts: v.ts || 0 }))
    .sort((a, b) => b.ts - a.ts)
    .slice(0, 6);

  if (!items.length) {
    card.classList.add("hidden");
    list.innerHTML = "";
    return;
  }
  card.classList.remove("hidden");
  list.innerHTML = "";
  for (const item of items) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "hist-item";
    const qDiv = document.createElement("div");
    qDiv.className = "hist-q";
    qDiv.textContent = item.q;
    const aDiv = document.createElement("div");
    aDiv.className = "hist-a";
    aDiv.textContent = item.answer;
    btn.appendChild(qDiv);
    btn.appendChild(aDiv);
    btn.onclick = () => {
      $("qInput").value = item.q;
      showResult(item.answer, item.explanation, "✓ SOLVED · LOCAL CACHE");
      setMsg("Loaded instantly from your local notebook cache.");
    };
    list.appendChild(btn);
  }
}

/* ---------- Client-Side Photo Compression (Matches fastgpa.com) ---------- */
function compressImageFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Unsupported image format."));
      img.onload = () => {
        const maxDim = 1280;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.84);
        resolve({
          base64: dataUrl.split(",")[1],
          mime: "image/jpeg",
          dataUrl,
          name: file.name || "Pasted screenshot.jpg",
        });
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

async function attachPhotoFile(file) {
  if (!file || !file.type || !file.type.startsWith("image/")) {
    setMsg("Please choose or drop an image file (PNG, JPG, WebP).");
    return;
  }
  try {
    setMsg("Optimizing image...");
    attachedPhoto = await compressImageFile(file);
    $("photoThumb").src = attachedPhoto.dataUrl;
    $("photoName").textContent = attachedPhoto.name;
    $("photoPreview").classList.add("show");
    setMsg("Photo attached — click Get Answer.");
  } catch (err) {
    setMsg(err.message || "Could not load photo.");
  }
}

function clearAttachedPhoto() {
  attachedPhoto = null;
  $("photoInput").value = "";
  $("photoPreview").classList.remove("show");
  $("photoThumb").src = "";
}

/* ---------- Auth & Startup ---------- */
async function initAuth() {
  const isMac = desk.platform === "darwin";
  const mod = isMac ? "Option+Shift" : "Alt+Shift";
  $("hotkeyHint").innerHTML = `Shortcuts: <span class="kbd">${mod}+S</span> Snap · <span class="kbd">${mod}+H</span> Hide · <span class="kbd">${mod}+P</span> Curtain`;
  $("curtainHint").textContent = `Workspace hidden. Press ${mod}+P or click below to return to FastGPA.`;

  const stored = await desk.getState();
  applyTheme(stored.theme || "dark");
  agreementAccepted = Boolean(stored.agreementAcceptedAt);
  localCache = stored.cache || {};
  renderHistory();

  const pinned = await desk.getPin();
  updatePinUi(pinned);
  $("chkHotkeys").checked = stored.hotkeysEnabled !== false;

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
    device_uuid = crypto.randomUUID
      ? crypto.randomUUID()
      : "fgd-" + Math.random().toString(36).slice(2) + Date.now().toString(36);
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
    $("statusPill").textContent = "5/5 free";
    setMsg("Connecting to FastGPA cloud — try again in a few seconds.");
  }
}

function showResult(ans, exp, stampText) {
  $("solveStamp").textContent = stampText || "✓ SOLVED";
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
    body: JSON.stringify(
      Object.assign(
        {
          user_id: userState.user_id,
          device_uuid: userState.device_uuid,
          style,
          typos,
        },
        payload
      )
    ),
  });
  const d = await r.json();
  if (r.status === 429 && d.limit_reached) {
    userState.remaining_today = 0;
    updatePill();
    throw new Error(d.error || "Free daily limit reached — click Get Pass for unlimited.");
  }
  if (!d.ok) throw new Error(d.error || "Could not get answer.");

  userState.is_premium = d.is_premium;
  userState.remaining_today = d.remaining_today;
  userState.daily_limit = d.daily_limit || 5;
  updatePill();
  return d;
}

function setBusy(busy, label) {
  $("btnAsk").disabled = busy;
  $("btnSnap").disabled = busy;
  $("btnUpload").disabled = busy;
  $("btnAsk").textContent = busy ? label || "Solving..." : "Get Answer";
}

function askQuestion() {
  requireAgreement(async () => {
    const q = ($("qInput").value || "").trim();
    if (!q && !attachedPhoto) {
      setMsg("Type or paste a question, upload a photo, or click Snap Screen.");
      return;
    }

    const normKey = q.toLowerCase().replace(/\s+/g, " ").trim();
    if (!attachedPhoto && localCache[normKey]) {
      showResult(localCache[normKey].answer, localCache[normKey].explanation, "✓ SOLVED · 0.01s CACHE");
      setMsg("Instant local cache hit (0 daily credits used).");
      return;
    }

    setBusy(true, attachedPhoto ? "Reading photo..." : "Solving...");
    setMsg("");
    const t0 = performance.now();
    try {
      const payload = attachedPhoto
        ? {
            question: q || "Solve the question shown in this image and explain step-by-step.",
            image_base64: attachedPhoto.base64,
            image_mime_type: attachedPhoto.mime,
          }
        : { question: q };

      const d = await sendToBackend(payload);
      const sec = Math.max(0.05, (performance.now() - t0) / 1000).toFixed(2);
      showResult(d.answer, d.explanation, d.cached ? "✓ SOLVED · CLOUD CACHE" : `✓ SOLVED · ${sec}s`);
      setMsg(d.cached ? "Instant shared cache hit." : "Answered via FastGPA.");

      if (!attachedPhoto && normKey) {
        localCache[normKey] = { question: q, answer: d.answer, explanation: d.explanation, ts: Date.now() };
        const keys = Object.keys(localCache);
        if (keys.length > 60) {
          keys.sort((a, b) => (localCache[a].ts || 0) - (localCache[b].ts || 0));
          delete localCache[keys[0]];
        }
        await desk.setState({ cache: localCache });
        renderHistory();
      }
      if (attachedPhoto) clearAttachedPhoto();
    } catch (err) {
      setMsg(err.message);
    } finally {
      setBusy(false);
    }
  });
}

function snapScreenAndSolve() {
  requireAgreement(async () => {
    setBusy(true, "Snapping...");
    setMsg("Capturing your screen...");
    const t0 = performance.now();
    try {
      const base64 = await desk.snapScreen();
      setMsg("Solving screenshot...");
      const prompt =
        ($("qInput").value || "").trim() ||
        "Solve the question shown on screen and explain step-by-step.";
      const d = await sendToBackend({
        question: prompt,
        image_base64: base64,
        image_mime_type: "image/jpeg",
      });
      const sec = Math.max(0.05, (performance.now() - t0) / 1000).toFixed(2);
      showResult(d.answer, d.explanation, `✓ SOLVED · SCREEN (${sec}s)`);
      setMsg("Solved from screen capture!");
    } catch (err) {
      setMsg(err.message || "Could not capture screen.");
    } finally {
      setBusy(false);
    }
  });
}

/* ---------- Auth Mode Switcher (Log In / Create Account) ---------- */
function setAuthMode(mode) {
  authMode = mode === "signup" ? "signup" : "signin";
  $("tabSignIn").classList.toggle("active", authMode === "signin");
  $("tabSignUp").classList.toggle("active", authMode === "signup");
  $("signupAgreementRow").classList.toggle("hidden", authMode !== "signup");
  $("btnDoAuth").textContent = authMode === "signup" ? "Create Account" : "Log In";
  $("authSubtitle").textContent =
    authMode === "signup"
      ? "Create a free FastGPA account to sync your passes & progress across every device."
      : "Log in to sync your FastGPA Pass across Windows, Mac, Chrome, iPhone & Android.";
}

async function doAuth() {
  const email = ($("loginEmail").value || "").trim();
  const password = $("loginPass").value || "";
  if (!email || !password) {
    setMsg("Enter your email and password.");
    return;
  }
  if (authMode === "signup") {
    if (password.length < 6) {
      setMsg("Password must be at least 6 characters.");
      return;
    }
    if (!$("signupAgreeCheck").checked) {
      setMsg("Please accept the User Agreement to create an account.");
      return;
    }
  }

  $("btnDoAuth").disabled = true;
  setMsg(authMode === "signup" ? "Creating account..." : "Signing in...");
  try {
    const endpoint = authMode === "signup" ? "/api/auth/register" : "/api/auth/login";
    const body =
      authMode === "signup"
        ? { email, password, device_uuid: userState.device_uuid }
        : { email, password };

    const r = await fetch(API + endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const d = await r.json();
    if (!d.ok) {
      setMsg(d.error || "Authentication failed.");
      return;
    }
    userState = d;
    if (authMode === "signup") {
      agreementAccepted = true;
      await desk.setState({ agreementAcceptedAt: new Date().toISOString(), agreementVersion: "1.0" });
    }
    await desk.setState({ user_id: d.user_id, email: d.email || "", token: d.token || "" });
    $("loginBox").classList.add("hidden");
    $("loginPass").value = "";
    updatePill();
    setMsg(authMode === "signup" ? "Account created & synced!" : "Signed in & synced!");
  } catch (_) {
    setMsg("Could not reach FastGPA server.");
  } finally {
    $("btnDoAuth").disabled = false;
  }
}

/* ---------- Privacy Curtain ---------- */
function toggleCurtain(force) {
  const el = $("privacyCurtain");
  if (typeof force === "boolean") el.classList.toggle("show", force);
  else el.classList.toggle("show");
}

/* ---------- Event Wiring ---------- */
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
  const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
  applyTheme(next);
  await desk.setState({ theme: next });
};

$("btnAsk").onclick = askQuestion;
$("btnSnap").onclick = snapScreenAndSolve;
$("btnUpload").onclick = () => $("photoInput").click();
$("btnClearPhoto").onclick = clearAttachedPhoto;
$("photoInput").onchange = (e) => {
  const file = e.target.files && e.target.files[0];
  if (file) attachPhotoFile(file);
};

// Drag-and-drop & paste image directly into the solver card
const solverCard = $("solverCard");
solverCard.addEventListener("dragover", (e) => {
  e.preventDefault();
  solverCard.classList.add("drop-active");
});
solverCard.addEventListener("dragleave", () => solverCard.classList.remove("drop-active"));
solverCard.addEventListener("drop", (e) => {
  e.preventDefault();
  solverCard.classList.remove("drop-active");
  const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
  if (file) attachPhotoFile(file);
});
$("qInput").addEventListener("paste", (e) => {
  const items = e.clipboardData && e.clipboardData.items;
  if (!items) return;
  for (const item of items) {
    if (item.type && item.type.startsWith("image/")) {
      const file = item.getAsFile();
      if (file) attachPhotoFile(file);
      break;
    }
  }
});
$("qInput").addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
    e.preventDefault();
    askQuestion();
  }
});

$("btnCopy").onclick = async () => {
  await desk.copyText($("ansText").textContent || "");
  setMsg("Answer copied to clipboard.");
};
$("btnClearClip").onclick = async () => {
  await desk.clearClipboard();
  setMsg("Clipboard cleared.");
};
$("btnClearHistory").onclick = async () => {
  localCache = {};
  await desk.setState({ cache: {} });
  renderHistory();
  setMsg("Local cache cleared.");
};
$("btnPin").onclick = async () => {
  const pinned = await desk.togglePin();
  updatePinUi(pinned);
};
$("btnHide").onclick = () => desk.hideWindow();
$("btnCurtain").onclick = () => toggleCurtain(true);
$("btnCurtainReturn").onclick = () => toggleCurtain(false);
$("btnUpgrade").onclick = () => desk.openExternal(WEB + "/pricing");
$("btnOpenWeb").onclick = () => desk.openExternal(WEB);

$("chkHotkeys").onchange = async (e) => {
  const enabled = await desk.setHotkeysEnabled(e.target.checked);
  setMsg(enabled ? "Global shortcuts enabled." : "Global shortcuts paused.");
};

document.querySelectorAll("[data-ext]").forEach((el) => {
  el.addEventListener("click", (e) => {
    e.preventDefault();
    desk.openExternal(el.getAttribute("data-ext"));
  });
});

$("tabSignIn").onclick = () => setAuthMode("signin");
$("tabSignUp").onclick = () => setAuthMode("signup");
$("btnDoAuth").onclick = doAuth;
$("loginPass").addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    doAuth();
  }
});

$("btnToggleLogin").onclick = async () => {
  if (userState.email) {
    await desk.setState({ token: "", user_id: "", email: "" });
    userState = {
      user_id: null,
      device_uuid: userState.device_uuid,
      email: null,
      is_premium: false,
      remaining_today: 5,
      daily_limit: 5,
      plan: "free",
    };
    $("loginBox").classList.add("hidden");
    setMsg("Signed out.");
    await initAuth();
    return;
  }
  setAuthMode("signin");
  $("loginBox").classList.toggle("hidden");
  if (!$("loginBox").classList.contains("hidden")) $("loginEmail").focus();
};
$("btnCancelLogin").onclick = () => $("loginBox").classList.add("hidden");

desk.onTriggerSnap(() => snapScreenAndSolve());
desk.onToggleCurtain(() => toggleCurtain());
initAuth();
