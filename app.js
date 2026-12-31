(() => {
  "use strict";

  const STORAGE_KEY = "minato_pocket_creds_v1";
  const SEEN_STATE_KEY = "minato_pocket_seen_v1";
  const DEFAULT_REPO = "garg69448-oss/minato-autopost-cloud";

  const state = {
    repo: DEFAULT_REPO,
    token: "",
    branch: "main",
    queueSha: null,
    posts: [],
    runs: [],
    filter: "all",
    radarDay: 0,
    radarInit: false,
    cachedDays: [],
  };

  // DOM
  const screenAuth = document.getElementById("screen-auth");
  const screenApp = document.getElementById("screen-app");
  const authForm = document.getElementById("auth-form");
  const inpRepo = document.getElementById("inp-repo");
  const inpToken = document.getElementById("inp-token");
  const btnTogglePw = document.getElementById("btn-toggle-pw");
  const authError = document.getElementById("auth-error");
  const btnAuthConnect = document.getElementById("btn-auth-connect");

  const toastEl = document.getElementById("toast");
  const topSyncTime = document.getElementById("top-sync-time");
  const btnAlerts = document.getElementById("btn-alerts");
  const btnRefresh = document.getElementById("btn-refresh");
  const alertBanner = document.getElementById("alert-banner");
  const abTitle = document.getElementById("ab-title");
  const abText = document.getElementById("ab-text");
  const abClose = document.getElementById("ab-close");
  const alertsStatusText = document.getElementById("alerts-status-text");
  const btnTestAlert = document.getElementById("btn-test-alert");

  const tabs = {
    home: document.getElementById("tab-home"),
    radar: document.getElementById("tab-radar"),
    queue: document.getElementById("tab-queue"),
    runs: document.getElementById("tab-runs"),
  };
  const dockButtons = Array.from(document.querySelectorAll(".dock-btn"));
  const dockBadge = document.getElementById("dock-badge");

  const kScheduled = document.getElementById("k-scheduled");
  const kLocked = document.getElementById("k-locked");
  const heroWfState = document.getElementById("hero-wf-state");
  const pYtNum = document.getElementById("p-yt-num");
  const pIgNum = document.getElementById("p-ig-num");
  const pYtPct = document.getElementById("p-yt-pct");
  const pIgPct = document.getElementById("p-ig-pct");
  const pYtBar = document.getElementById("p-yt-bar");
  const pIgBar = document.getElementById("p-ig-bar");

  const nextCountdown = document.getElementById("next-countdown");
  const nextTitle = document.getElementById("next-title");
  const nextMeta = document.getElementById("next-meta");
  const homeList = document.getElementById("home-list");

  const radarWeekPill = document.getElementById("radar-week-pill");
  const radarBars = document.getElementById("radar-bars");
  const radarDetail = document.getElementById("radar-detail");

  const queueList = document.getElementById("queue-list");
  const filterButtons = Array.from(document.querySelectorAll(".f-btn"));
  const runsList = document.getElementById("runs-list");
  const runsRepoLabel = document.getElementById("runs-repo-label");

  const btnRunCloud = document.getElementById("btn-run-cloud");
  const btnTriggerWf = document.getElementById("btn-trigger-wf");
  const btnSignOut = document.getElementById("btn-sign-out");

  let toastTimer = null;

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.hidden = true; }, 4200);
  }

  function showAlertBanner(title, text, isError = false) {
    if (!alertBanner) return;
    abTitle.textContent = title;
    abText.textContent = text;
    alertBanner.classList.toggle("is-err", Boolean(isError));
    alertBanner.hidden = false;
  }

  if (abClose) {
    abClose.addEventListener("click", () => { alertBanner.hidden = true; });
  }

  function updateAlertsUI() {
    const supported = "Notification" in window;
    const perm = supported ? Notification.permission : "unsupported";
    if (btnAlerts) {
      btnAlerts.classList.toggle("is-on", perm === "granted");
      btnAlerts.title = perm === "granted" ? "Phone alerts ON" : "Enable upload alerts";
    }
    if (alertsStatusText) {
      if (!supported) alertsStatusText.textContent = "Browser notifications unavailable here (in-app alerts active)";
      else if (perm === "granted") alertsStatusText.textContent = "Active — alerts fire on upload success & errors";
      else if (perm === "denied") alertsStatusText.textContent = "Blocked in browser settings — allow notifications to enable";
      else alertsStatusText.textContent = "Tap bell icon or Test Alert to enable native alerts";
    }
  }

  async function ensureNotificationPermission() {
    if (!("Notification" in window)) {
      showToast("In-app alert banners are active on this device.");
      updateAlertsUI();
      return false;
    }
    if (Notification.permission === "granted") {
      updateAlertsUI();
      return true;
    }
    if (Notification.permission === "denied") {
      showToast("Notifications are blocked in your browser settings for this site.");
      updateAlertsUI();
      return false;
    }
    try {
      const res = await Notification.requestPermission();
      updateAlertsUI();
      if (res === "granted") {
        showToast("Upload success & error alerts enabled!");
        return true;
      }
    } catch {}
    return false;
  }

  async function pushLocalNotification(title, body, { isError = false, url = "" } = {}) {
    showAlertBanner(title, body, isError);
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    const opts = {
      body,
      icon: "./icon-192.png",
      badge: "./icon-192.png",
      tag: isError ? "minato-err" : "minato-ok",
      renotify: true,
      data: { url: url || "./" },
    };
    try {
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.ready;
        if (reg && reg.showNotification) {
          await reg.showNotification(title, opts);
          return;
        }
      }
      new Notification(title, opts);
    } catch {}
  }

  function checkAndNotifyTransitions(posts, runs) {
    let prev = null;
    try {
      prev = JSON.parse(localStorage.getItem(SEEN_STATE_KEY) || "null");
    } catch {}

    const nextMap = {};
    for (const p of posts) {
      nextMap[p.id] = {
        status: p.status,
        yt: p.youtube?.state || "",
        ig: p.instagram?.state || "",
      };
    }
    const latestRunId = runs?.[0]?.id || null;
    const latestRunStatus = runs?.[0] ? `${runs[0].status}:${runs[0].conclusion || ""}` : "";

    if (prev && prev.posts) {
      for (const p of posts) {
        const old = prev.posts[p.id];
        if (!old) continue;
        const name = postTitle(p);
        const igErr = p.instagram?.error;
        const ytErr = p.youtube?.error;

        if ((p.instagram?.state === "published" && old.ig !== "published") || (p.youtube?.state === "published" && old.yt !== "published")) {
          const plat = p.instagram?.state === "published" && old.ig !== "published" ? "Instagram Reel" : "YouTube Short";
          const link = p.instagram?.live_url || p.youtube?.live_url || "";
          pushLocalNotification(`Uploaded: ${name}`, `${plat} is now LIVE!`, { isError: false, url: link });
        } else if (
          (p.status === "failed" && old.status !== "failed") ||
          (p.instagram?.state === "failed" && old.ig !== "failed") ||
          (p.youtube?.state === "failed" && old.yt !== "failed")
        ) {
          const reason = igErr || ytErr || "Upload failed — check Cloud logs.";
          pushLocalNotification(`Upload Failed: ${name}`, reason, { isError: true });
        }
      }

      if (latestRunId && latestRunId !== prev.latestRunId && runs[0]?.conclusion === "failure") {
        pushLocalNotification(
          "Cloud Runner Failed",
          `Run at ${fmtClock(runs[0].created_at)} exited with an error — check Queue / Cloud tab.`,
          { isError: true }
        );
      } else if (latestRunId && latestRunId === prev.latestRunId && prev.latestRunStatus !== latestRunStatus && runs[0]?.conclusion === "failure") {
        pushLocalNotification(
          "Cloud Runner Failed",
          `Run at ${fmtClock(runs[0].created_at)} exited with an error — check Queue / Cloud tab.`,
          { isError: true }
        );
      }
    } else {
      // First load: surface any existing failed drops right away so errors are never missed
      const failedPost = posts.find((p) => p.status === "failed" || p.instagram?.state === "failed" || p.youtube?.state === "failed");
      if (failedPost) {
        const reason = failedPost.instagram?.error || failedPost.youtube?.error || "Check Cloud tab for details.";
        showAlertBanner(`Upload Error: ${postTitle(failedPost)}`, reason, true);
      }
    }

    try {
      localStorage.setItem(SEEN_STATE_KEY, JSON.stringify({ posts: nextMap, latestRunId, latestRunStatus }));
    } catch {}
  }

  function esc(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function ghHeaders() {
    return {
      Authorization: `Bearer ${state.token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    };
  }

  function localDateKey(d) {
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function fmtIST(utcIso) {
    try {
      return new Intl.DateTimeFormat("en-IN", {
        timeZone: "Asia/Kolkata",
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(utcIso));
    } catch {
      return utcIso;
    }
  }

  function fmtClock(utcIso) {
    try {
      return new Intl.DateTimeFormat("en-IN", {
        timeZone: "Asia/Kolkata",
        timeStyle: "short",
      }).format(new Date(utcIso));
    } catch {
      return utcIso;
    }
  }

  function formatCountdown(targetDate) {
    const diffMs = targetDate.getTime() - Date.now();
    if (diffMs <= 0) return "Due now";
    const mins = Math.floor(diffMs / 60000);
    const days = Math.floor(mins / 1440);
    const hrs = Math.floor((mins % 1440) / 60);
    const remM = mins % 60;
    if (days > 0) return `in ${days}d ${hrs}h`;
    if (hrs > 0) return `in ${hrs}h ${remM}m`;
    return `in ${remM}m`;
  }

  // Decode UTF-8 base64 safely (handles emojis & quotes)
  function b64ToUtf8(b64) {
    const bin = atob(b64.replace(/\s/g, ""));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder("utf-8").decode(bytes);
  }

  function utf8ToB64(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = "";
    bytes.forEach((b) => { bin += String.fromCharCode(b); });
    return btoa(bin);
  }

  // Tab switching
  function switchTab(name) {
    if (!tabs[name]) return;
    Object.entries(tabs).forEach(([k, el]) => {
      if (k === name) {
        el.hidden = false;
        el.classList.remove("is-visible");
        requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add("is-visible")));
      } else {
        el.classList.remove("is-visible");
        el.hidden = true;
      }
    });
    dockButtons.forEach((b) => {
      const act = b.getAttribute("data-tab") === name;
      b.classList.toggle("is-active", act);
      b.setAttribute("aria-selected", String(act));
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-tab]");
    if (t) switchTab(t.getAttribute("data-tab"));
  });

  // Renderers
  function statusBadge(p) {
    if (p.status === "published") return `<span class="pill p-green">Locked / Live</span>`;
    if (p.status === "scheduled") return `<span class="pill p-blue">Queued</span>`;
    if (p.status === "partial") return `<span class="pill p-amber">Partial</span>`;
    if (p.status === "failed") return `<span class="pill p-red">Failed</span>`;
    return `<span class="pill p-muted">${esc(p.status)}</span>`;
  }

  function postTitle(p) {
    const raw = (p.title || p.instagram_caption || p.caption || "").trim();
    if (!raw) return "Untitled Drop";
    const firstLine = raw.split(/\r?\n/)[0].trim();
    return firstLine.length > 84 ? firstLine.slice(0, 81) + "..." : firstLine;
  }

  function renderDropCard(p, allowDelete = false) {
    const title = postTitle(p);
    const pills = [];
    if (p.youtube?.enabled) {
      const st = p.youtube.state === "scheduled_native" ? "Scheduled YT" : p.youtube.state;
      pills.push(`<span class="pill p-muted">YT: ${esc(st)}</span>`);
    }
    if (p.instagram?.enabled) {
      const st = p.instagram.state === "pending" && p.remote_video_url ? "PC-Off Ready" : p.instagram.state;
      pills.push(`<span class="pill p-muted">IG: ${esc(st)}</span>`);
    }

    const ytLink = p.youtube?.live_url
      ? `<a class="dc-link" href="${esc(p.youtube.live_url)}" target="_blank" rel="noopener">Open YT &nearr;</a>`
      : "";
    const igLink = p.instagram?.live_url
      ? `<a class="dc-link" href="${esc(p.instagram.live_url)}" target="_blank" rel="noopener">Open IG &nearr;</a>`
      : "";
    const delBtn = allowDelete
      ? `<button type="button" class="dc-del" data-del-id="${esc(p.id)}">Remove</button>`
      : "";

    const errs = [
      p.youtube?.error ? `YouTube error: ${p.youtube.error}` : "",
      p.instagram?.error ? `Instagram error: ${p.instagram.error}` : "",
    ].filter(Boolean);
    const errHtml = errs.length ? `<div class="dc-err">${esc(errs.join(" · "))}</div>` : "";

    return `
      <div class="drop-card">
        <div class="dc-top">
          <h3 class="dc-title">${esc(title)}</h3>
          ${statusBadge(p)}
        </div>
        <div class="dc-time">${esc(fmtIST(p.scheduled_at_utc))}</div>
        <div class="dc-row">${pills.join("")}</div>
        ${errHtml}
        ${ytLink || igLink || delBtn ? `<div class="dc-actions">${ytLink}${igLink}${delBtn}</div>` : ""}
      </div>
    `;
  }

  function renderHome() {
    const scheduled = state.posts.filter((p) => p.status === "scheduled").length;
    const locked = state.posts.filter((p) => p.status === "published").length;
    kScheduled.textContent = String(scheduled);
    kLocked.textContent = String(locked);

    if (scheduled > 0) {
      dockBadge.textContent = String(scheduled);
      dockBadge.hidden = false;
    } else {
      dockBadge.hidden = true;
    }

    const ytCnt = state.posts.filter((p) => p.youtube?.enabled).length;
    const igCnt = state.posts.filter((p) => p.instagram?.enabled).length;
    const ytPct = Math.min(100, Math.round((ytCnt / 7) * 100));
    const igPct = Math.min(100, Math.round((igCnt / 7) * 100));
    pYtNum.textContent = String(ytCnt);
    pIgNum.textContent = String(igCnt);
    pYtPct.textContent = `${ytPct}%`;
    pIgPct.textContent = `${igPct}%`;
    pYtBar.style.width = `${Math.max(8, ytPct)}%`;
    pIgBar.style.width = `${Math.max(8, igPct)}%`;

    // Next upcoming drop
    const now = Date.now();
    const upcoming = state.posts
      .filter((p) => new Date(p.scheduled_at_utc).getTime() > now)
      .sort((a, b) => new Date(a.scheduled_at_utc) - new Date(b.scheduled_at_utc));

    if (upcoming.length) {
      const nxt = upcoming[0];
      const plats = [nxt.youtube?.enabled ? "YouTube Shorts" : "", nxt.instagram?.enabled ? "Instagram Reels" : ""].filter(Boolean).join(" + ");
      nextCountdown.textContent = formatCountdown(new Date(nxt.scheduled_at_utc));
      nextTitle.textContent = postTitle(nxt);
      nextMeta.textContent = `${fmtIST(nxt.scheduled_at_utc)} · ${plats}`;
    } else {
      nextCountdown.textContent = "All clear";
      nextTitle.textContent = "No future drops queued";
      nextMeta.textContent = "Add your next batch from Minato AutoPost Studio on PC.";
    }

    const preview = upcoming.length ? upcoming.slice(0, 4) : state.posts.slice(0, 4);
    homeList.innerHTML = preview.length
      ? preview.map((p) => renderDropCard(p, false)).join("")
      : `<div class="empty-txt">No drops in queue yet.</div>`;
  }

  function renderRadarDetail() {
    const day = state.cachedDays[state.radarDay] || state.cachedDays[0];
    if (!day) return;
    const yt = day.posts.filter((p) => p.youtube?.enabled);
    const ig = day.posts.filter((p) => p.instagram?.enabled);

    const row = (p, isYt) => {
      const plat = isYt ? p.youtube : p.instagram;
      const st = plat.state === "scheduled_native" ? "Scheduled YT" : plat.state === "pending" ? "PC-Off Ready" : plat.state;
      const link = plat.live_url
        ? ` &middot; <a href="${esc(plat.live_url)}" target="_blank" rel="noopener" style="color:#82bfff;text-decoration:none;">Open &nearr;</a>`
        : "";
      return `<div style="font-size:0.78rem;color:#fff;font-weight:700;">${esc(postTitle(p))}</div><div style="font-family:var(--font-mono);font-size:0.69rem;color:#a1a9b8;">${esc(fmtClock(p.scheduled_at_utc))} &middot; ${esc(st)}${link}</div>`;
    };

    radarDetail.innerHTML = `
      <div class="rd-title">${esc(day.fullDate)} &middot; ${day.posts.length} drop${day.posts.length === 1 ? "" : "s"}</div>
      <div class="rd-block">
        <div class="rd-head rd-head-yt"><span>YouTube Shorts (${yt.length})</span><span>@ImMinatOo</span></div>
        ${yt.length ? yt.map((p) => row(p, true)).join("") : `<div style="font-size:0.75rem;color:#70798b;">No Short scheduled</div>`}
      </div>
      <div class="rd-block">
        <div class="rd-head rd-head-ig"><span>Instagram Reels (${ig.length})</span><span>@imminato0</span></div>
        ${ig.length ? ig.map((p) => row(p, false)).join("") : `<div style="font-size:0.75rem;color:#70798b;">No Reel scheduled</div>`}
      </div>
    `;
  }

  function renderRadar() {
    const names = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
    const today = new Date();
    const byKey = {};
    for (const p of state.posts) {
      const d = new Date(p.scheduled_at_utc);
      if (!Number.isNaN(d.getTime())) {
        const k = localDateKey(d);
        (byKey[k] ||= []).push(p);
      }
    }

    const days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(today);
      d.setDate(today.getDate() + i);
      const list = byKey[localDateKey(d)] || [];
      return {
        i,
        label: i === 0 ? "NOW" : names[d.getDay()],
        num: d.getDate(),
        fullDate: new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short" }).format(d),
        posts: list,
        yt: list.some((p) => p.youtube?.enabled),
        ig: list.some((p) => p.instagram?.enabled),
      };
    });

    if (!state.radarInit) {
      const first = days.find((d) => d.posts.length > 0);
      state.radarDay = first ? first.i : 0;
      state.radarInit = true;
    }

    const total = days.reduce((s, d) => s + d.posts.length, 0);
    const max = Math.max(2, ...days.map((d) => d.posts.length));
    radarWeekPill.textContent = `${total} this week`;
    state.cachedDays = days;

    radarBars.innerHTML = days
      .map((d) => {
        const cnt = d.posts.length;
        const pct = cnt === 0 ? 12 : Math.max(28, Math.round((cnt / max) * 100));
        return `
          <button type="button" class="r-col ${cnt === 0 ? "is-empty" : ""} ${d.i === state.radarDay ? "is-selected" : ""}" data-i="${d.i}">
            <span class="r-cnt">${cnt}</span>
            <span class="r-track"><span class="r-fill" style="height:${pct}%"></span></span>
            <span class="r-day">${d.label}</span>
            <span class="r-num">${d.num}</span>
            <span class="r-dots"><i class="rd ${d.yt ? "rd-yt" : "rd-off"}"></i><i class="rd ${d.ig ? "rd-ig" : "rd-off"}"></i></span>
          </button>
        `;
      })
      .join("");

    renderRadarDetail();
  }

  radarBars.addEventListener("click", (e) => {
    const col = e.target.closest(".r-col");
    if (!col) return;
    state.radarDay = Number(col.getAttribute("data-i"));
    radarBars.querySelectorAll(".r-col").forEach((el) => {
      el.classList.toggle("is-selected", Number(el.getAttribute("data-i")) === state.radarDay);
    });
    renderRadarDetail();
  });

  function renderQueue() {
    const list = state.filter === "all" ? state.posts : state.posts.filter((p) => p.status === state.filter);
    queueList.innerHTML = list.length
      ? list.map((p) => renderDropCard(p, true)).join("")
      : `<div class="empty-txt">No ${esc(state.filter === "all" ? "" : state.filter + " ")}drops found.</div>`;
  }

  filterButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      state.filter = btn.getAttribute("data-filter") || "all";
      filterButtons.forEach((b) => b.classList.toggle("is-active", b === btn));
      renderQueue();
    });
  });

  function renderRuns() {
    runsRepoLabel.textContent = state.repo;
    if (state.runs.length && heroWfState) {
      const latest = state.runs[0];
      const st = latest.status === "completed" ? (latest.conclusion === "success" ? "OK" : latest.conclusion || "Done") : latest.status;
      heroWfState.textContent = `Last ${st} · ${fmtClock(latest.created_at)}`;
    }
    if (!state.runs.length) {
      runsList.innerHTML = `<div class="empty-txt">No cloud runs logged yet — runs automatically every 30 min.</div>`;
      return;
    }
    runsList.innerHTML = state.runs
      .slice(0, 10)
      .map((r) => {
        const st = r.status === "completed" ? r.conclusion || "done" : r.status;
        const cls = st === "success" ? "p-green" : st === "in_progress" || st === "queued" ? "p-blue" : "p-red";
        return `
          <div class="run-row">
            <div class="run-left">
              <strong>${esc(r.event === "schedule" ? "30m Auto-Check" : "Manual Cloud Run")}</strong>
              <span>${esc(fmtIST(r.created_at))}</span>
            </div>
            <span class="pill ${cls}">${esc(st)}</span>
          </div>
        `;
      })
      .join("");
  }

  // GitHub Cloud Data Fetch
  async function syncAll() {
    btnRefresh.classList.add("is-spinning");
    try {
      const [qResp, rResp] = await Promise.all([
        fetch(`https://api.github.com/repos/${state.repo}/contents/schedule_queue.json?ref=${encodeURIComponent(state.branch)}&_=${Date.now()}`, { headers: ghHeaders() }),
        fetch(`https://api.github.com/repos/${state.repo}/actions/runs?per_page=10&_=${Date.now()}`, { headers: ghHeaders() }),
      ]);

      if (!qResp.ok) throw new Error(`Cloud sync failed (HTTP ${qResp.status})`);
      const qJson = await qResp.json();
      state.queueSha = qJson.sha;
      const decoded = JSON.parse(b64ToUtf8(qJson.content || ""));
      state.posts = (decoded.posts || []).sort((a, b) => a.scheduled_at_utc.localeCompare(b.scheduled_at_utc));

      if (rResp.ok) {
        const rJson = await rResp.json();
        state.runs = rJson.workflow_runs || [];
      }

      renderHome();
      renderRadar();
      renderQueue();
      renderRuns();
      checkAndNotifyTransitions(state.posts, state.runs);

      const nowStr = new Intl.DateTimeFormat("en-IN", { timeStyle: "short" }).format(new Date());
      topSyncTime.textContent = `Live · synced ${nowStr}`;
    } catch (err) {
      const msg = err.message || "Could not reach GitHub Cloud.";
      showToast(msg);
      showAlertBanner("Cloud Sync Error", msg, true);
    } finally {
      btnRefresh.classList.remove("is-spinning");
    }
  }

  // Trigger GitHub Actions cloud check straight from phone!
  async function triggerCloudCheck(btn) {
    if (btn) btn.disabled = true;
    try {
      const resp = await fetch(
        `https://api.github.com/repos/${state.repo}/actions/workflows/autopost.yml/dispatches`,
        {
          method: "POST",
          headers: { ...ghHeaders(), "Content-Type": "application/json" },
          body: JSON.stringify({ ref: state.branch, inputs: { dry_run: "" } }),
        }
      );
      if (!resp.ok) throw new Error(`Could not start cloud check (HTTP ${resp.status})`);
      showToast("Cloud runner triggered! Checking for completion...");
      setTimeout(syncAll, 12000);
      setTimeout(syncAll, 45000);
      setTimeout(syncAll, 80000);
    } catch (err) {
      showToast(err.message);
      pushLocalNotification("Cloud Trigger Error", err.message, { isError: true });
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  // Cancel / delete a scheduled drop directly from phone
  queueList.addEventListener("click", async (e) => {
    const delBtn = e.target.closest("[data-del-id]");
    if (!delBtn) return;
    const id = delBtn.getAttribute("data-del-id");
    const target = state.posts.find((p) => p.id === id);
    const label = target ? postTitle(target) : id;
    if (!target || !confirm(`Remove "${label}" from cloud queue?`)) return;

    delBtn.disabled = true;
    delBtn.textContent = "Removing...";
    try {
      const remaining = state.posts.filter((p) => p.id !== id);
      const payloadStr = JSON.stringify({ version: 1, posts: remaining }, null, 2) + "\n";
      const resp = await fetch(`https://api.github.com/repos/${state.repo}/contents/schedule_queue.json`, {
        method: "PUT",
        headers: { ...ghHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({
          message: `chore(mobile): remove ${id}`,
          content: utf8ToB64(payloadStr),
          branch: state.branch,
          sha: state.queueSha,
        }),
      });
      if (!resp.ok) throw new Error(`Remove failed (HTTP ${resp.status})`);
      showToast(`Removed "${label}" from cloud queue.`);
      await syncAll();
    } catch (err) {
      showToast(err.message);
      delBtn.disabled = false;
      delBtn.textContent = "Remove";
    }
  });

  function cleanToken(raw) {
    let t = String(raw || "").trim();
    t = t.replace(/^GITHUB_TOKEN\s*=\s*/i, "").trim();
    t = t.replace(/^["'`]+|["'`]+$/g, "").replace(/\s+/g, "");
    return t;
  }

  if (btnTogglePw) {
    btnTogglePw.addEventListener("click", () => {
      const showing = inpToken.type === "text";
      inpToken.type = showing ? "password" : "text";
      btnTogglePw.textContent = showing ? "Show" : "Hide";
    });
  }

  async function connectWithCredentials(repoRaw, tokenRaw) {
    authError.hidden = true;
    const repo = String(repoRaw || "").trim().replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/i, "").replace(/\/+$/, "");
    const token = cleanToken(tokenRaw);
    inpRepo.value = repo;
    inpToken.value = token;

    if (!repo.includes("/") || !token) {
      authError.textContent = "Enter both your repo (owner/name) and GitHub token.";
      authError.hidden = false;
      return;
    }
    btnAuthConnect.disabled = true;
    btnAuthConnect.querySelector("span").textContent = "Connecting...";
    try {
      const check = await fetch(`https://api.github.com/repos/${repo}`, {
        headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
      });
      if (check.status === 401) {
        throw new Error("Token rejected by GitHub (HTTP 401). Double-check for typos or scan the QR from your PC Studio.");
      }
      if (!check.ok) throw new Error(`Access denied (HTTP ${check.status}). Check repo name & token.`);
      const rinfo = await check.json();
      state.repo = repo;
      state.token = token;
      state.branch = rinfo.default_branch || "main";
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ repo: state.repo, token: state.token, branch: state.branch }));
      enterApp();
    } catch (err) {
      authError.textContent = err.message;
      authError.hidden = false;
    } finally {
      btnAuthConnect.disabled = false;
      btnAuthConnect.querySelector("span").textContent = "Unlock Studio";
    }
  }

  // Auth Flow
  authForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    await connectWithCredentials(inpRepo.value, inpToken.value);
  });

  function enterApp() {
    screenAuth.hidden = true;
    screenApp.hidden = false;
    syncAll();
  }

  btnRefresh.addEventListener("click", syncAll);
  btnRunCloud.addEventListener("click", () => triggerCloudCheck(btnRunCloud));
  btnTriggerWf.addEventListener("click", () => triggerCloudCheck(btnTriggerWf));

  if (btnAlerts) {
    btnAlerts.addEventListener("click", async () => {
      const ok = await ensureNotificationPermission();
      if (ok) {
        pushLocalNotification("Alerts Enabled", "Minato Pocket will notify you on upload success or errors.", { isError: false });
      }
    });
  }
  if (btnTestAlert) {
    btnTestAlert.addEventListener("click", async () => {
      await ensureNotificationPermission();
      pushLocalNotification("Upload Alert Ready", "You'll see alerts like this when Reels/Shorts go live or hit an error.", { isError: false });
    });
  }

  // Keep countdown & cloud status alerts fresh every 60s while app is open
  setInterval(() => {
    if (!screenApp.hidden) {
      syncAll();
    }
  }, 60000);

  updateAlertsUI();

  btnSignOut.addEventListener("click", () => {
    localStorage.removeItem(STORAGE_KEY);
    state.token = "";
    screenApp.hidden = true;
    screenAuth.hidden = false;
    inpToken.value = "";
    showToast("Disconnected from this phone.");
  });

  // Register Service Worker for true standalone PWA install
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }

  // Boot: check 1-scan local QR hash (#t=... or #pair=...) first, then saved localStorage
  inpRepo.value = DEFAULT_REPO;
  let pairedFromHash = false;
  if (window.location.hash && window.location.hash.startsWith("#t=")) {
    const tok = decodeURIComponent(window.location.hash.slice(3));
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    if (tok) {
      pairedFromHash = true;
      connectWithCredentials(DEFAULT_REPO, tok);
    }
  } else if (window.location.hash && window.location.hash.startsWith("#pair=")) {
    try {
      let b64 = window.location.hash.slice(6).replace(/-/g, "+").replace(/_/g, "/");
      while (b64.length % 4) b64 += "=";
      const parsed = JSON.parse(b64ToUtf8(b64));
      // Immediately clear the hash from the URL bar & history
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
      if (parsed && parsed.repo && parsed.token) {
        pairedFromHash = true;
        connectWithCredentials(parsed.repo, parsed.token);
      }
    } catch {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
  }
  if (!pairedFromHash) {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (saved && saved.token && saved.repo) {
        state.repo = saved.repo;
        state.token = saved.token;
        state.branch = saved.branch || "main";
        enterApp();
      }
    } catch {}
  }
})();
