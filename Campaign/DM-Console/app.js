import { suggest, applyEvent } from "./tracking.js";
import { saveChunk, readRecording } from "./audio-store.js";
import { sessionReport } from "./session-report.js";

const key = "fallbrook-campaign-v1";
const $ = id => document.getElementById(id);
const uid = () => crypto.randomUUID();
const timestamp = () => new Date().toISOString();
const session = () => state.sessions.find(item => item.id === state.selected);
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let capture;
let playbackUrl;
let state = {
  version: 1, selected: "", location: "Kingsport, Wharf Road", situation: "", roster: [], sessions: [],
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
  const item = { id: uid(), title: state.sessions.length ? "Session " + (state.sessions.length + 1) : "The Wharf Closure", lines: [], events: [], recordings: [] };
  state.sessions.push(item);
  state.selected = item.id;
}

const string = value => typeof value === "string";
const idList = items => Array.isArray(items) && items.every(item => item && string(item.id)) &&
  new Set(items.map(item => item.id)).size === items.length;
const validSnapshot = data => data && string(data.location) && string(data.situation) &&
  idList(data.roster) && data.roster.every(item => [item.name, item.player, item.notes].every(string) && Number.isSafeInteger(item.xp) && item.xp >= 0);
const validState = data => data?.version === 1 && validSnapshot(data) &&
  idList(data.sessions) && data.sessions.some(item => item.id === data.selected) && data.sessions.every(item =>
    (item.snapshot === undefined || validSnapshot(item.snapshot)) &&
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
  const query = $("transcript-search").value.trim().toLowerCase();
  if (!line.text.toLowerCase().includes(query)) return;
  const row = el("article");
  const body = el("p", line.text);
  row.append(el("time", new Date(line.at).toLocaleTimeString() + (line.focused ? " · DM focus" : "")), body,
    button("Edit line", () => {
      const updated = window.prompt("Correct this transcript line", line.text)?.trim();
      if (!updated) return;
      line.text = updated;
      save();
      renderTranscript();
    }));
  $("transcript").append(row);
}

function renderTranscript() {
  $("transcript").replaceChildren();
  session().lines.forEach(renderLine);
}

function renderEvents() {
  $("events").replaceChildren();
  const filter = $("event-filter").value;
  const pending = session().events.filter(event => event.status === "pending").length;
  $("event-filter").options[1].textContent = "Needs review (" + pending + ")";
  for (const event of session().events) {
    if (filter !== "all" && event.status !== filter) continue;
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
          if (event.kind === "xp") renderRoster();
        } catch (error) {
          notice(error.message);
        }
      }), button("Dismiss", () => {
        event.status = "dismissed";
        save();
        renderEvents();
      }));
      if (event.kind === "note") actions.prepend(button("Edit note", () => {
        const text = window.prompt("Edit the suggested note", event.text)?.trim();
        if (!text) return;
        event.text = text;
        save();
        renderEvents();
      }));
      row.append(actions);
    }
    $("events").append(row);
  }
  if (!$("events").children.length) $("events").append(el("p", "No entries to show."));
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
  for (const id of ["recordings", "playback", "audio-download"]) $(id).disabled = Boolean(capture) || !session().recordings.length;
}

function renderRecordings() {
  const recordings = session().recordings;
  $("recordings").replaceChildren(...(recordings.length ? recordings.map((id, index) => option("Clip " + (index + 1), id)) :
    [option("No recordings", "")]));
  $("recordings").value = recordings.at(-1) || "";
}

function render() {
  clearPlayback();
  $("sessions").replaceChildren(...state.sessions.map(item => option(item.title, item.id)));
  $("sessions").value = state.selected;
  $("title").value = session().title;
  $("location").value = state.location;
  $("situation").value = state.situation;
  $("transcript-search").value = "";
  renderTranscript();
  renderRecordings();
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
  run.speechDone = Promise.resolve();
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
    let finished;
    run.speechDone = new Promise(resolve => { finished = resolve; });
    run.finishSpeech = finished;
    try {
      recognition.start();
    } catch {
      finished();
      run.speechFailed = true;
      $("status").textContent = "Recording audio. Live transcription could not start.";
    }
  };
  recognition.onend = () => {
    run.finishSpeech?.();
    if (capture !== run) return;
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
  const run = { pending: Promise.resolve(), stopping: false, count: 0, unsaved: [] };
  capture = run;
  renderControls();
  $("status").textContent = "Waiting for microphone permission…";
  try {
    run.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const recorder = new MediaRecorder(run.stream);
    run.recorder = recorder;
    recorder.ondataavailable = event => {
      if (!event.data.size) return;
      const index = run.count++;
      run.pending = run.pending.then(async () => {
        if (!run.unsaved.length) {
          try {
            await saveChunk(item.id, recording, index, event.data);
            return;
          } catch {
            notice("Audio storage failed. An emergency audio download will start when you stop.");
          }
        }
        run.unsaved.push(event.data);
      });
    };
    recorder.onerror = () => notice("The recorder reported an error. Audio already captured will be saved if available.");
    recorder.onstop = async () => {
      run.stopping = true;
      try { run.recognition?.stop(); } catch { /* Recognition may already have ended. */ }
      await run.pending;
      if (run.speechDone) {
        await Promise.race([run.speechDone, new Promise(resolve => setTimeout(resolve, 1500))]);
      }
      if (run.unsaved.length) {
        try {
          const saved = await readRecording(item.id, recording);
          const blob = new Blob([saved, ...run.unsaved], { type: recorder.mimeType });
          download(blob, fileStem(item.title) + "-recovered." + audioExtension(blob));
        } catch {
          const blob = new Blob(run.unsaved, { type: recorder.mimeType });
          download(blob, fileStem(item.title) + "-unsaved-chunks." + audioExtension(blob));
          notice("Earlier audio could not be read. The downloaded audio chunks may need repair.");
        }
      }
      if (!run.count) {
        item.recordings = item.recordings.filter(id => id !== recording);
        save();
      }
      renderRecordings();
      release(run);
      $("status").textContent = run.unsaved.length ? "Recording ended. Check your downloads for recovered audio." :
        run.count ? "Recording saved." : "Recording ended with no audio.";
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
  if (capture.recorder.state !== "inactive") capture.recorder.stop();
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
  const recording = $("recordings").value;
  try {
    const index = item.recordings.indexOf(recording);
    if (index >= 0) {
      const blob = await readRecording(item.id, recording);
      if (!blob.size) {
        notice("This audio clip is unavailable in this browser profile.");
        return;
      }
      if (exporting) {
        download(blob, fileStem(item.title) + "-clip-" + (index + 1) + "." + audioExtension(blob));
      } else if (session() === item && !capture && $("recordings").value === recording) {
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
$("recordings").onchange = clearPlayback;
$("transcript-search").oninput = renderTranscript;
$("event-filter").onchange = renderEvents;
const fileStem = title => title.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "illandor-session";
$("transcript-download").onclick = () => {
  const content = session().lines.map(line => "[" + line.at + "] " + line.text).join("\n");
  download(new Blob([content], { type: "text/plain" }), fileStem(session().title) + "-transcript.txt");
};
$("report-download").onclick = () => {
  const item = session();
  const snapshot = item.id === state.sessions.at(-1).id ? state : item.snapshot;
  download(new Blob([sessionReport(item, snapshot)], { type: "text/markdown" }), fileStem(item.title) + "-dm-recap.md");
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
  const latest = state.sessions.at(-1);
  latest.snapshot = structuredClone({ location: state.location, situation: state.situation, roster: state.roster });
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
