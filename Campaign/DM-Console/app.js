import { suggest, applyEvent } from "./tracking.js";
import { saveChunk, readRecording } from "./audio-store.js";

const key = "fallbrook-campaign-v1";
const $ = id => document.getElementById(id);
const uid = () => crypto.randomUUID();
const timestamp = () => new Date().toISOString();
const session = () => state.sessions.find(item => item.id === state.selected);
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let capture;
let playbackUrl;
let state = {
  version: 1, selected: "", location: "Fallbrook", situation: "", roster: [], sessions: [],
};

function notice(message = "") {
  $("notice").textContent = message;
  $("notice").hidden = !message;
}

function save() {
  try {
    localStorage.setItem(key, JSON.stringify(state));
  } catch (error) {
    notice("Campaign could not be saved. Export it now to preserve your changes.");
  }
}

function addSession() {
  const item = { id: uid(), title: state.sessions.length ? "Session " + (state.sessions.length + 1) : "The Fallbrook Muster", lines: [], events: [], recordings: [] };
  state.sessions.push(item);
  state.selected = item.id;
}

const string = value => typeof value === "string";
const idList = items => Array.isArray(items) && items.every(item => item && string(item.id)) &&
  new Set(items.map(item => item.id)).size === items.length;
const validState = data => data?.version === 1 && string(data.location) && string(data.situation) &&
  idList(data.roster) && data.roster.every(item => [item.name, item.player, item.notes].every(string) && Number.isSafeInteger(item.xp) && item.xp >= 0) &&
  idList(data.sessions) && data.sessions.some(item => item.id === data.selected) && data.sessions.every(item =>
    string(item.title) && Array.isArray(item.recordings) && item.recordings.every(string) &&
    Array.isArray(item.lines) && item.lines.every(line => line && string(line.text) && string(line.at)) &&
    Array.isArray(item.events) && item.events.every(event => event && string(event.at) &&
      ["pending", "applied", "dismissed"].includes(event.status) &&
      ((event.kind === "note" && string(event.text)) ||
      (event.kind === "xp" && string(event.name) && Number.isSafeInteger(event.amount) && event.amount > 0))));

try {
  const stored = JSON.parse(localStorage.getItem(key));
  if (validState(stored)) state = stored;
  else if (stored) notice("The saved campaign could not be loaded. Import a campaign backup to recover it.");
} catch {
  notice("Browser storage is unavailable or could not be read.");
}
if (!state.sessions.length) addSession();

function el(tag, text) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  return element;
}

function button(text, action) {
  const element = el("button", text);
  element.type = "button";
  element.onclick = action;
  return element;
}

function option(text, value) {
  const element = el("option", text);
  element.value = value;
  return element;
}

function renderLine(line) {
  const row = el("article");
  row.append(el("time", new Date(line.at).toLocaleTimeString() + (line.focused ? " · DM focus" : "")), el("p", line.text));
  $("transcript").append(row);
}

function renderEvents() {
  $("events").replaceChildren();
  for (const event of session().events) {
    const row = el("article");
    const label = event.kind === "xp" ? event.name + " +" + event.amount + " XP" : event.text;
    const detail = [new Date(event.at).toLocaleTimeString(), event.category, event.focused && "DM focus", event.status].filter(Boolean);
    row.append(el("time", detail.join(" · ")), el("p", label));
    if (event.status === "pending") {
      const actions = el("div");
      actions.className = "actions";
      actions.append(button("Apply", () => {
        try {
          applyEvent(event, state.roster);
          save();
          renderEvents();
          renderRoster();
        } catch (error) {
          notice(error.message);
        }
      }), button("Dismiss", () => {
        event.status = "dismissed";
        save();
        renderEvents();
      }));
      row.append(actions);
    }
    $("events").append(row);
  }
}

function rosterField(label, value, update, type = "text") {
  const wrapper = el("label", label);
  const field = el(type === "textarea" ? "textarea" : "input");
  field.value = value;
  if (type !== "textarea") field.type = type;
  if (type === "number") field.min = "0";
  field.onchange = () => {
    const next = type === "number" ? field.valueAsNumber : field.value.trim();
    if ((type === "number" && (!Number.isSafeInteger(next) || next < 0)) || (!next && type === "text")) {
      field.value = value;
      return;
    }
    update(next);
    value = next;
    save();
  };
  wrapper.append(field);
  return wrapper;
}

function renderRoster() {
  $("roster").replaceChildren();
  for (const character of state.roster) {
    const card = el("article");
    card.append(
      rosterField("Player", character.player, value => { character.player = value; }),
      rosterField("Character", character.name, value => { character.name = value; }),
      rosterField("XP", character.xp, value => { character.xp = value; }, "number"),
      rosterField("Gear, conditions and notes", character.notes, value => { character.notes = value; }, "textarea"),
    );
    $("roster").append(card);
  }
}

function clearPlayback() {
  $("audio").pause();
  $("audio").removeAttribute("src");
  $("audio").hidden = true;
  if (playbackUrl) URL.revokeObjectURL(playbackUrl);
  playbackUrl = undefined;
}

function renderControls() {
  for (const id of ["start", "new-session", "sessions", "live", "restore"]) $(id).disabled = Boolean(capture);
  $("stop").disabled = !capture?.recorder || capture.stopping;
  $("dm-focus").disabled = !capture?.recorder || capture.stopping || !$("live").checked || !Recognition;
  $("dm-focus").setAttribute("aria-pressed", String(Boolean(capture?.focused)));
  for (const id of ["playback", "audio-download"]) $(id).disabled = Boolean(capture) || !session().recordings.length;
}

function render() {
  clearPlayback();
  $("sessions").replaceChildren(...state.sessions.map(item => option(item.title, item.id)));
  $("sessions").value = state.selected;
  $("title").value = session().title;
  $("location").value = state.location;
  $("situation").value = state.situation;
  $("transcript").replaceChildren();
  session().lines.forEach(renderLine);
  renderEvents();
  renderRoster();
  renderControls();
}

function addLine(text, focused = false) {
  const line = { at: timestamp(), text, focused };
  session().lines.push(line);
  const event = suggest(text, state.roster, focused);
  const recent = session().events.slice(-10);
  const duplicateNote = event?.kind === "note" && recent.some(previous =>
    previous.kind === "note" && previous.text.toLowerCase() === event.text.toLowerCase() &&
    Date.parse(line.at) - Date.parse(previous.at) < 15000);
  if (event && !duplicateNote) session().events.push({ ...event, at: line.at, focused, status: "pending" });
  save();
  renderLine(line);
  $("transcript").scrollTop = $("transcript").scrollHeight;
  if (event && !duplicateNote) renderEvents();
}

function transcribe(run) {
  if (!$("live").checked || !Recognition) return;
  const recognition = new Recognition();
  run.recognition = recognition;
  recognition.lang = "en-US";
  recognition.continuous = true;
  recognition.interimResults = true;
  const focusedResults = new Map();
  recognition.onresult = event => {
    if (capture !== run) return;
    const interim = [];
    for (let index = event.resultIndex; index < event.results.length; index++) {
      const result = event.results[index];
      const text = result[0].transcript.trim();
      const focused = focusedResults.get(index) || run.focused;
      if (result.isFinal) {
        if (text) addLine(text, Boolean(focused));
        focusedResults.delete(index);
      } else {
        focusedResults.set(index, focused);
      }
      if (!result.isFinal) interim.push(text);
    }
    $("interim").textContent = interim.join(" ");
  };
  recognition.onerror = event => {
    if (event.error === "no-speech" || run.stopping) return;
    run.speechFailed = true;
    $("status").textContent = "Recording audio. Live transcription stopped (" + event.error + ").";
  };
  const start = () => {
    try {
      recognition.start();
    } catch {
      run.speechFailed = true;
      $("status").textContent = "Recording audio. Live transcription could not start.";
    }
  };
  recognition.onend = () => {
    focusedResults.clear();
    $("interim").textContent = "";
    if (capture === run && !run.stopping && !run.speechFailed) {
      setTimeout(() => {
        if (capture === run && !run.stopping) start();
      }, 300);
    }
  };
  start();
}

function release(run) {
  run.stream?.getTracks().forEach(track => track.stop());
  capture = undefined;
  $("interim").textContent = "";
  renderControls();
}

$("start").onclick = async () => {
  notice();
  clearPlayback();
  const item = session();
  const recording = uid();
  const run = { pending: Promise.resolve(), stopping: false, chunks: [], audioFailed: false };
  capture = run;
  renderControls();
  $("status").textContent = "Waiting for microphone permission…";
  try {
    run.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const recorder = new MediaRecorder(run.stream);
    run.recorder = recorder;
    recorder.ondataavailable = event => {
      if (!event.data.size) return;
      const index = run.chunks.push(event.data) - 1;
      run.pending = run.pending.then(() => saveChunk(item.id, recording, index, event.data)).catch(() => {
        run.audioFailed = true;
        notice("Audio storage failed. An emergency audio download will start when you stop.");
      });
    };
    recorder.onerror = () => notice("The recorder reported an error. Audio already captured will be saved if available.");
    recorder.onstop = async () => {
      run.stopping = true;
      try { run.recognition?.stop(); } catch { /* Recognition may already have ended. */ }
      await run.pending;
      if (run.audioFailed) {
        const blob = new Blob(run.chunks, { type: recorder.mimeType });
        download(blob, "fallbrook-recovered." + audioExtension(blob));
      }
      release(run);
      $("status").textContent = run.audioFailed ? "Recording ended. Check your downloads for the recovered audio." :
        run.chunks.length ? "Recording saved." : "Recording ended with no audio.";
    };
    recorder.start(5000);
    item.recordings.push(recording);
    save();
    $("status").textContent = $("live").checked && !Recognition
      ? "Recording audio. This browser does not support live transcription."
      : "Recording audio" + ($("live").checked ? " and transcribing…" : "…");
    renderControls();
    transcribe(run);
  } catch (error) {
    release(run);
    $("status").textContent = "";
    notice("Could not start microphone recording. " + error.message);
  }
};

$("stop").onclick = () => {
  capture.stopping = true;
  $("status").textContent = "Saving recording…";
  renderControls();
  capture.recorder.stop();
};

$("dm-focus").onclick = () => {
  capture.focused = !capture.focused;
  renderControls();
};

window.addEventListener("beforeunload", event => {
  if (capture) {
    event.preventDefault();
    event.returnValue = "";
  }
});

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const anchor = el("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

const audioExtension = blob => blob.type.includes("mp4") ? "m4a" : blob.type.includes("ogg") ? "ogg" : "webm";

async function useAudio(exporting) {
  const item = session();
  try {
    for (const [index, recording] of item.recordings.entries()) {
      if (!exporting && index !== item.recordings.length - 1) continue;
      const blob = await readRecording(item.id, recording);
      if (!blob.size) {
        notice("One or more audio clips are unavailable in this browser profile.");
        continue;
      }
      if (exporting) {
        download(blob, "fallbrook-recording-" + (index + 1) + "." + audioExtension(blob));
      } else if (session() === item && !capture) {
        clearPlayback();
        playbackUrl = URL.createObjectURL(blob);
        $("audio").src = playbackUrl;
        $("audio").hidden = false;
      }
    }
  } catch (error) {
    notice(error.message);
  }
}

$("playback").onclick = () => useAudio(false);
$("audio-download").onclick = () => useAudio(true);
$("transcript-download").onclick = () => {
  const content = session().lines.map(line => "[" + line.at + "] " + line.text).join("\n");
  download(new Blob([content], { type: "text/plain" }), "fallbrook-transcript.txt");
};
$("backup").onclick = () => download(new Blob([JSON.stringify(state, null, 2)], { type: "application/json" }), "fallbrook-campaign.json");
$("restore").onclick = () => $("backup-file").click();
$("backup-file").onchange = async event => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!validState(data)) throw new Error("This file is not a valid campaign backup.");
    if (!capture && window.confirm("Replace the current campaign data with this backup?")) {
      state = data;
      save();
      render();
    }
  } catch (error) {
    notice(error.message);
  }
};
$("new-session").onclick = () => {
  addSession();
  save();
  render();
};
$("sessions").onchange = event => {
  state.selected = event.target.value;
  save();
  render();
};
$("title").onchange = event => {
  session().title = event.target.value.trim() || session().title;
  save();
  $("sessions").selectedOptions[0].textContent = session().title;
  event.target.value = session().title;
};
for (const field of ["location", "situation"]) {
  $(field).oninput = event => {
    state[field] = event.target.value;
    save();
  };
}

for (const id of ["manual", "note", "character"]) {
  $(id).onsubmit = event => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    if (id === "character") {
      const player = data.get("player").trim();
      const name = data.get("character").trim();
      if (!player || !name) return;
      state.roster.push({ id: uid(), player, name, xp: 0, notes: "" });
      save();
      renderRoster();
    } else {
      const text = data.get("line").trim();
      if (!text) return;
      if (id === "manual") addLine(text);
      else {
        session().events.push({ at: timestamp(), status: "applied", kind: "note", text });
        save();
        renderEvents();
      }
    }
    form.reset();
  };
}

render();
