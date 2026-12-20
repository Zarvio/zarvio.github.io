import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getDatabase, ref, set, push, onValue, onChildAdded, serverTimestamp, query, limitToLast }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

const firebaseConfig = {
  apiKey: "AIzaSyDUefeJbHKIAs-l3zvFlGaas6VD63vv4kI",
  authDomain: "inspire4ever-c60ad.firebaseapp.com",
  databaseURL: "https://inspire4ever-c60ad-default-rtdb.firebaseio.com",
  projectId: "inspire4ever-c60ad",
  storageBucket: "inspire4ever-c60ad.appspot.com",
  messagingSenderId: "125014633127",
  appId: "1:125014633127:web:d29e4c37628ab637f40982"
};

const $ = id => document.getElementById(id);
const box = $("box"), chatEl = $("chat");
const BASE_TITLE = document.title;
const me = Math.random().toString(36).slice(2, 9);

let myName = "", roomId = "", db, stateRef, msgsRef, player;
let ready = false, applying = false, offsetKnown = false, syncStarted = false;
let offset = 0, lastCur = 0, curVideo = "", lastWriter = "", tick = 0, joinMark = 0;
let unread = 0, tabUnread = 0, toastTimer, hintTimer;

/* ---------- JOIN ---------- */
try { $("name").value = localStorage.getItem("wr_name") || ""; } catch (e) {}
$("name").addEventListener("keydown", e => { if (e.key === "Enter") $("go").click(); });

$("go").onclick = () => {
  myName = $("name").value.trim();
  if (!myName) { $("err").textContent = "Please enter your name."; return; }
  try { localStorage.setItem("wr_name", myName); } catch (e) {}
  roomId = location.hash.slice(1).replace(/[^a-zA-Z0-9]/g, "") || Math.random().toString(36).slice(2, 8);
  location.hash = roomId;
  db = getDatabase(initializeApp(firebaseConfig));
  stateRef = ref(db, "rooms/" + roomId + "/state");
  msgsRef = ref(db, "rooms/" + roomId + "/messages");
  $("code").textContent = "Room " + roomId;
  $("join").classList.add("hide");
  $("room").classList.remove("hide");
  buildChatUI();
  watchServerTime();
  loadYouTube();
};

$("copy").onclick = async () => {
  try { await navigator.clipboard.writeText(location.href); $("copy").textContent = "Link copied"; }
  catch { prompt("Share this link:", location.href); }
  setTimeout(() => $("copy").textContent = "Copy invite link", 1800);
};

function hint(t) {
  $("hint").textContent = t;
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => $("hint").textContent = "", 4000);
}

/* ---------- CHAT ---------- */
function buildChatUI() {
  ["❤️", "😂", "🔥", "😭", "👏"].forEach(e => {
    const b = document.createElement("button");
    b.textContent = e;
    b.setAttribute("aria-label", "Send " + e);
    b.onclick = () => sendMsg(e, true);
    $("emo").appendChild(b);
  });
  sys("You joined as " + myName);
  $("sendBtn").onclick = () => sendMsg($("txt").value.trim(), false);
  $("txt").onkeydown = e => { if (e.key === "Enter") sendMsg($("txt").value.trim(), false); };
}

// Messages that arrive after we joined count as "new" (used for notifications)
function watchServerTime() {
  onValue(ref(db, ".info/serverTimeOffset"), o => {
    offset = o.val() || 0;
    offsetKnown = true;
    if (!joinMark) { joinMark = Date.now() + offset; listenChat(); }
    startSync();
  });
}

function listenChat() {
  onChildAdded(query(msgsRef, limitToLast(100)), snap => {
    const m = snap.val();
    render(m);
    if (m.by !== me && m.ts > joinMark) notify(m);
  });
}

function render(m) {
  const mine = m.by === me;
  const d = document.createElement("div");
  d.className = "m" + (mine ? " me" : "") + (m.big ? " big" : "");
  const who = document.createElement("span");
  who.className = "who";
  who.textContent = mine ? "You" : m.name;
  d.append(who, document.createTextNode(m.text));
  const list = $("msgs");
  const nearEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 90;
  list.appendChild(d);
  if (nearEnd || mine) list.scrollTop = list.scrollHeight;
}

function sendMsg(text, big) {
  if (!text) return;
  push(msgsRef, { name: myName, by: me, text, big, ts: serverTimestamp() });
  if (big) floatEmoji(text); else $("txt").value = "";
}

function sys(t) {
  const d = document.createElement("div");
  d.className = "sys"; d.textContent = t;
  $("msgs").appendChild(d);
}

/* ---------- NOTIFICATIONS ---------- */
function notify(m) {
  if (m.big) floatEmoji(m.text);
  const hidden = box.classList.contains("fs") && chatEl.classList.contains("collapsed");
  if (hidden) { unread++; updateBadge(); showToast(m); }
  if (document.hidden) { tabUnread++; document.title = "(" + tabUnread + ") " + BASE_TITLE; }
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) { tabUnread = 0; document.title = BASE_TITLE; }
});

function updateBadge() {
  $("badge").textContent = unread > 9 ? "9+" : unread;
  $("badge").classList.toggle("hide", unread === 0);
}

function showToast(m) {
  const t = $("toast");
  t.textContent = "";
  const b = document.createElement("b");
  b.textContent = m.name + ": ";
  t.append(b, m.text);
  t.classList.remove("hide");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add("hide"), 4500);
}
$("toast").onclick = () => setCollapsed(false);

function floatEmoji(e) {
  const f = document.createElement("span");
  f.className = "float";
  f.textContent = e;
  f.style.left = (8 + Math.random() * 50) + "%";
  $("floaters").appendChild(f);
  setTimeout(() => f.remove(), 2600);
}

/* ---------- YOUTUBE SYNC ---------- */
function loadYouTube() {
  window.onYouTubeIframeAPIReady = () => {
    player = new YT.Player("player", {
      width: "100%", height: "100%",
      playerVars: { playsinline: 1, rel: 0, fs: 0, modestbranding: 1 },
      events: { onReady: () => { ready = true; startSync(); fitPlayer(); }, onStateChange: onStateChange }
    });
  };
  const s = document.createElement("script");
  s.src = "https://www.youtube.com/iframe_api";
  document.head.appendChild(s);
}

// On some phones and in DevTools emulation, YouTube keeps the video small inside the box.
// Nudging the iframe width by 2px makes it re-measure and fill the box.
function nudge() {
  const f = document.querySelector("#pwrap iframe");
  if (!f) return;
  f.style.width = "calc(100% - 2px)";
  requestAnimationFrame(() => requestAnimationFrame(() => { f.style.width = ""; }));
}
function fitPlayer() { [300, 1200, 2500].forEach(ms => setTimeout(nudge, ms)); }
let resizeT;
window.addEventListener("resize", () => { clearTimeout(resizeT); resizeT = setTimeout(nudge, 250); });

// Starts once BOTH the player is ready and the server clock offset is known
function startSync() {
  if (!ready || !offsetKnown || syncStarted) return;
  syncStarted = true;
  onValue(stateRef, snap => {
    const s = snap.val();
    if (!s) return;
    lastWriter = s.by;
    if (s.by !== me) applyRemote(s);
  });
  // Every 0.5s: detect seeks. Every 3s: whoever is controlling re-sends the exact time.
  setInterval(() => {
    if (!curVideo) return;
    const cur = player.getCurrentTime();
    if (applying) { lastCur = cur; return; }
    const playing = player.getPlayerState() === 1;
    const expected = lastCur + (playing ? 0.5 : 0);
    lastCur = cur;
    if (Math.abs(cur - expected) > 1.2) { pushState(); return; }
    if (playing && lastWriter === me && ++tick % 6 === 0) pushState();
  }, 500);
}

function onStateChange(e) {
  if (e.data === 1 || e.data === 2) pushState();   // playing or paused
}

function pushState() {
  if (!ready || applying || !curVideo) return;
  lastWriter = me;
  set(stateRef, {
    videoId: curVideo,
    playing: player.getPlayerState() === 1,
    time: player.getCurrentTime(),
    ts: serverTimestamp(),
    by: me
  });
}

function applyRemote(s) {
  applying = true;
  $("empty").classList.add("hide");
  const target = s.time + (s.playing ? (Date.now() + offset - s.ts) / 1000 : 0);
  if (s.videoId !== curVideo) {
    curVideo = s.videoId;
    player.loadVideoById({ videoId: s.videoId, startSeconds: target });
    fitPlayer();
    if (!s.playing) setTimeout(() => player.pauseVideo(), 800);
  } else {
    if (Math.abs(player.getCurrentTime() - target) > 0.7) player.seekTo(target, true);
    if (s.playing) { if (player.getPlayerState() !== 1) player.playVideo(); }
    else player.pauseVideo();
  }
  lastCur = target;
  setTimeout(() => applying = false, 2000);
}

$("load").onclick = () => {
  const id = getVideoId($("yt").value.trim());
  if (!id) { hint("That doesn't look like a valid YouTube link."); return; }
  if (!ready) { hint("The player is still loading. Try again in a moment."); return; }
  curVideo = id;
  $("empty").classList.add("hide");
  player.loadVideoById(id);
  fitPlayer();
  sys(myName + " started a new video");
  setTimeout(pushState, 1200);
  $("yt").value = "";
};
$("yt").addEventListener("keydown", e => { if (e.key === "Enter") $("load").click(); });

function getVideoId(u) {
  const m = u.match(/(?:youtu\.be\/|v=|embed\/|shorts\/|live\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : (/^[A-Za-z0-9_-]{11}$/.test(u) ? u : null);
}

/* ---------- FULL SCREEN WITH COLLAPSIBLE CHAT ---------- */
function setCollapsed(c) {
  chatEl.classList.toggle("collapsed", c);
  if (!c) {
    unread = 0; updateBadge();
    $("toast").classList.add("hide");
    $("msgs").scrollTop = $("msgs").scrollHeight;
  }
}

function enterFs() {
  box.classList.add("fs");
  document.body.classList.add("noscroll");
  box.appendChild(chatEl);
  setCollapsed(false);
  $("chatPill").classList.remove("hide");
  $("fsBtn").textContent = "Exit full screen";
  fitPlayer();
  try {
    const p = box.requestFullscreen ? box.requestFullscreen()
            : box.webkitRequestFullscreen ? box.webkitRequestFullscreen() : null;
    Promise.resolve(p).then(() => {
      try { screen.orientation.lock("landscape").catch(() => {}); } catch (e) {}
    }).catch(() => {});   // if the browser refuses (some iPhones), page-level full screen still works
  } catch (e) {}
}

function exitFs() {
  box.classList.remove("fs");
  document.body.classList.remove("noscroll");
  chatEl.classList.remove("collapsed");
  $("room").appendChild(chatEl);
  $("chatPill").classList.add("hide");
  $("toast").classList.add("hide");
  unread = 0; updateBadge();
  $("fsBtn").textContent = "Full screen";
  fitPlayer();
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  try { screen.orientation.unlock(); } catch (e) {}
  $("msgs").scrollTop = $("msgs").scrollHeight;
}

$("fsBtn").onclick = () => box.classList.contains("fs") ? exitFs() : enterFs();
$("chatPill").onclick = () => setCollapsed(!chatEl.classList.contains("collapsed"));
$("chatHide").onclick = () => setCollapsed(true);
document.addEventListener("fullscreenchange", () => {
  if (!document.fullscreenElement && box.classList.contains("fs")) exitFs();
});