// Players pick the better of two videos until all of them are ranked. Then the models are revealed, from last place to
// first. The file names are random, and the model names are only in reveal.json, which isn't loaded until the reveal.
const IDS = ["0935c320", "19a45775", "6384aee1", "6f4dc065", "8bebf4c3", "a158374b", "a2811e22", "a39b7e3f", "a6d4bc03", "a9847911", "b8e5c93b", "ed36738e", "ed9ba0aa"];
const $ = (id) => document.getElementById(id);
let game = null;  // { order: video ids, picks: "new" or "old", revealed: how many names are showing }. Never saved, so a refresh starts over.
let names = null;     // loaded from reveal.json once the ranking is final
let busy = false;
const watched = new Set(); // videos played to the end in this game

// Rebuild the ranking from the picks. Each new video finds its place with a binary search, so
// undoing a pick only means dropping the last one.
function replay({ order, picks }) {
  const ranked = [order[0]], seen = new Set();
  let used = 0;
  for (let i = 1; i < order.length; i++) {
    let low = 0, high = ranked.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (used === picks.length) return { ranked, seen, used, done: false, index: i, challenger: order[i], rival: ranked[middle] };
      seen.add(order[i]).add(ranked[middle]);
      if (picks[used++] === "new") high = middle; else low = middle + 1;
    }
    ranked.splice(low, 0, order[i]);
  }
  return { ranked, seen, used, done: true };
}
function mostPicks(count) {
  let total = 0;
  for (let i = 1; i < count; i++) total += Math.ceil(Math.log2(i + 1));
  return total;
}
function shuffle(list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}
const number = (id) => `Video ${game.order.indexOf(id) + 1}`;
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const source = (id) => `/game/videos/${id}.mp4`;
const cover = (id) => `/game/videos/${id}.webp`;
function pauseAll() { document.querySelectorAll("video").forEach((video) => video.pause()); }
function show(screen) {
  pauseAll();
  for (const id of ["start", "play", "reveal"]) $(id).hidden = id !== screen;
}
function focusTop(id) { scrollTo(0, 0); $(id).focus({ preventScroll: true }); }

// Only one video plays at a time, so the voices never overlap.
document.addEventListener("play", (event) => {
  document.querySelectorAll("video").forEach((video) => { if (video !== event.target) video.pause(); });
  event.target.closest(".side")?.classList.add("playing");
}, true);
for (const type of ["pause", "ended", "emptied"]) { // "emptied" is when a video is swapped for another
  document.addEventListener(type, (event) => event.target.closest(".side")?.classList.remove("playing"), true);
}
// In a round, the new videos play one after the other. Ones you've already seen wait for you to press play.
const pair = () => ["left", "right"].map((side) => $(side).querySelector("video"));
function playNext() {
  const { seen } = replay(game);
  const video = pair().find(({ dataset: { id } }) => !seen.has(id) && !watched.has(id));
  if (!video) return;
  video.play().catch(() => { /* the browser wants the player to press play first */ });
  if (video.getBoundingClientRect().bottom > innerHeight) video.scrollIntoView({ block: "center", behavior: "smooth" });
}
for (const video of pair()) {
  video.addEventListener("ended", () => { watched.add(video.dataset.id); if (!$("play").hidden) playNext(); });
}

function begin() {
  game = { order: shuffle(IDS), picks: [], revealed: 0 };
  watched.clear();
  pair().forEach((video) => { delete video.dataset.id; }); // reload the videos from the beginning
  $("ranks").replaceChildren();
  $("problem").hidden = true;
  nextRound();
}
function focusCurrent() { focusTop($("play").hidden ? "revealtitle" : "playtitle"); }

function draw() {
  const state = replay(game);
  if (state.done) drawReveal(state); else drawPlay(state);
}
function drawPlay(state) {
  show("play");
  const total = game.order.length, { index, challenger, rival, seen, ranked } = state;
  $("status").textContent = `Placing video ${index + 1} of ${total}. Pick ${game.picks.length + 1} of up to ${mostPicks(total)}.`;
  $("progress").setAttribute("aria-valuemax", total);
  $("progress").setAttribute("aria-valuenow", index);
  $("progress").firstElementChild.style.width = `${(index / total) * 100}%`;
  // A new video keeps its side until it's placed, so it doesn't reload. Sides alternate between videos.
  const sides = index % 2 ? [["left", rival, "old"], ["right", challenger, "new"]] : [["left", challenger, "new"], ["right", rival, "old"]];
  for (const [side, id, pick] of sides) {
    const card = $(side), video = card.querySelector("video"), label = card.querySelector(".state"), button = card.querySelector(".pick");
    card.querySelector(".name").textContent = number(id);
    label.textContent = seen.has(id) ? "Seen" : "New";
    if (video.dataset.id !== id) { video.dataset.id = id; video.poster = cover(id); video.src = source(id); }
    video.setAttribute("aria-label", number(id));
    button.textContent = `${number(id)} is better`;
    button.onclick = () => { game.picks.push(pick); nextRound(); };
  }
  $("sofar").hidden = ranked.length < 2;
  $("chips").replaceChildren(...ranked.map((id) => el("li", "", number(id))));
  $("undo").disabled = !game.picks.length;
}
function nextRound() { draw(); focusCurrent(); if (!$("play").hidden) playNext(); }
function undo() {
  if (!game.picks.length || game.revealed) return;
  game.picks.pop(); nextRound();
}

function drawReveal({ ranked }, fresh = null) {
  const total = ranked.length, hiddenCount = total - game.revealed, complete = hiddenCount === 0;
  if ($("reveal").hidden) show("reveal");
  const rows = new Map([...$("ranks").children].map((row) => [row.dataset.id, row]));
  $("ranks").replaceChildren(...ranked.map((id, i) => {
    const known = i >= total - game.revealed, info = known ? names.models[id] : null;
    let row = rows.get(id);
    if (!row) { // keep existing rows, so a video that's playing isn't interrupted
      row = el("li"); row.dataset.id = id;
      const video = el("video");
      Object.assign(video, { controls: true, playsInline: true, preload: "none", poster: cover(id), width: 1920, height: 1080, src: source(id) });
      video.setAttribute("aria-label", number(id));
      row.append(el("div", "place"), video, el("div", "details"));
    }
    row.className = known && i === 0 ? "winner" : "";
    row.querySelector(".place").textContent = `#${i + 1}`;
    const details = row.querySelector(".details");
    details.replaceChildren(el("p", "name", known ? info.name : "???"), el("p", "small", known ? `${number(id)} · Made in ${info.side === "Claude" ? "Claude Code" : "Codex"}` : number(id)));
    if (known) {
      details.append(el("p", "small", `${clock(info.length)} video · ${info.words} words · ${clock(info.seconds)} working time · ${info.output.toLocaleString("en-US")} output tokens`));
      const script = el("a", "small", "See its script"); script.href = `/game/scripts/${id}.drawcast.json`; details.append(script);
    }
    return row;
  }));
  $("revealtitle").textContent = complete ? `Your winner: ${names.models[ranked[0]].name}` : "Your ranking is final";
  if (fresh != null) $("said").textContent = `#${fresh + 1} is ${names.models[ranked[fresh]].name}.`;
  else $("said").textContent = complete ? "Here's who made each video." : "Now find out who made each video, from last place to first.";
  $("next").hidden = $("everyone").hidden = complete;
  $("next").textContent = `Reveal #${hiddenCount}`;
  $("everyone").hidden ||= hiddenCount < 2;
  $("next").disabled = $("everyone").disabled = busy;
  $("change").hidden = game.revealed > 0;
  $("after").hidden = !complete;
  if (complete) $("notes").replaceChildren(...names.notes.map((note) => el("li", "", note)));
}
async function loadNames() {
  if (names) return true;
  if (busy) return false;
  busy = true; $("next").disabled = $("everyone").disabled = true; $("problem").hidden = true;
  try {
    const response = await fetch("/game/reveal.json");
    if (!response.ok) throw new Error(response.status);
    names = await response.json();
  } catch { $("problem").hidden = false; }
  busy = false; $("next").disabled = $("everyone").disabled = false;
  return Boolean(names);
}
async function reveal(everyone) {
  const current = game;
  if (!(await loadNames()) || game !== current || $("reveal").hidden) return;
  const state = replay(game), total = state.ranked.length;
  if (game.revealed < total) game.revealed = everyone ? total : game.revealed + 1;
 
  const place = total - game.revealed;
  drawReveal(state, everyone ? null : place);
  if (everyone) focusTop("revealtitle");
  else $("ranks").children[place].scrollIntoView({ block: "center", behavior: "smooth" });
}

$("undo").onclick = undo;
$("change").onclick = undo;
$("begin").onclick = begin;
$("again").onclick = () => { show("start"); scrollTo(0, 0); };
$("next").onclick = () => reveal(false);
$("everyone").onclick = () => reveal(true);
