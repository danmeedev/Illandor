const screen = document.querySelector("#screen");
const title = document.querySelector("#title");
const message = document.querySelector("#message");
const leave = document.querySelector("#leave");
const storageKey = "illandor-seat";
const open = new Set(["declared", "roll requested", "ready"]);
let key = location.hash.slice(1) || sessionStorage.getItem(storageKey) || "";
let fingerprint = "";
let busy = false;
let polling = false;
let revision = 0;
if (location.hash) history.replaceState(null, "", location.pathname);

const e = value => String(value ?? "").replace(/[&<>"']/g,
  char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const p = text => "<p>" + e(text) + "</p>";
const section = (name, contents) => "<section><h2>" + e(name) + "</h2>" + contents + "</section>";
const group = (type, contents) => '<div class="' + type + '">' + contents + "</div>";
const input = (label, name, value = "", type = "text", required = true) =>
  "<label>" + e(label) + '<input name="' + name + '" type="' + type + '" value="' + e(value) +
  '"' + (required ? " required" : "") + "></label>";
const area = (label, name, value = "", required = true) =>
  "<label>" + e(label) + '<textarea name="' + name + '"' + (required ? " required" : "") + ">" + e(value) + "</textarea></label>";
const select = (label, name, pairs) =>
  "<label>" + e(label) + '<select name="' + name + '">' + pairs.map(([value, text]) =>
    '<option value="' + e(value) + '">' + e(text) + "</option>").join("") + "</select></label>";
const form = (kind, label, fields = "", attributes = "", primary = false) =>
  '<form class="row" data-kind="' + kind + '" ' + attributes + ">" + fields +
  '<button' + (primary ? ' class="primary"' : "") + '>' + e(label) + "</button></form>";
const actionForm = (kind, label, id, fields = "") => form(kind, label, fields, 'data-id="' + e(id) + '"');

function setMessage(text, error = false) {
  message.textContent = text;
  message.toggleAttribute("data-error", error);
}

async function api(data) {
  const headers = { "X-Table-Key": key };
  if (data) headers["Content-Type"] = "application/json";
  const response = await fetch(data ? "/api/command" : "/api/state", {
    method: data ? "POST" : "GET", headers, body: data ? JSON.stringify(data) : undefined,
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

async function command(data) {
  if (busy) return;
  busy = true;
  revision++;
  try {
    paint(await api(data), true);
    setMessage("Saved.");
  } catch (error) {
    setMessage(error.message, true);
  } finally {
    busy = false;
  }
}

function login() {
  title.textContent = "Join the table";
  leave.hidden = true;
  screen.innerHTML = section("Seat key", p("Open the link from your DM or paste it here.") +
    form("join", "Join", input("Seat link or key", "key"), "", true));
}

async function connect() {
  if (!key) return login();
  try {
    const view = await api();
    sessionStorage.setItem(storageKey, key);
    paint(view, true);
    setMessage("");
  } catch (error) {
    key = "";
    sessionStorage.removeItem(storageKey);
    login();
    setMessage(error.message, true);
  }
}

leave.onclick = () => {
  revision++;
  key = "";
  sessionStorage.removeItem(storageKey);
  login();
  setMessage("");
};

async function refresh() {
  if (!key || busy || polling) return;
  polling = true;
  const requestedAt = revision;
  try {
    const view = await api();
    const editing = document.activeElement?.matches("input, textarea, select");
    if (requestedAt === revision && !busy && !editing) paint(view);
    if (message.textContent.startsWith("Connection interrupted")) setMessage("");
  } catch {
    if (requestedAt === revision) setMessage("Connection interrupted. The table will retry.", true);
  } finally {
    polling = false;
  }
}

screen.addEventListener("submit", event => {
  event.preventDefault();
  const target = event.target;
  const fields = new FormData(target);
  const { kind, id, item } = target.dataset;
  if (kind === "join") {
    key = fields.get("key").trim().split("#").pop();
    connect();
    return;
  }
  const data = { ...Object.fromEntries(fields), kind };
  if (id) data.id = id;
  if (item) Object.assign(data, { item, quantity: 1 });
  for (const field of ["total", "price", "quantity", "max_hp", "hp"]) {
    if (fields.get(field) === "") delete data[field];
    else if (fields.has(field)) data[field] = Number(fields.get(field));
  }
  if (kind === "move" || kind === "start") data.players = fields.getAll("players");
  command(data);
});

screen.addEventListener("click", event => {
  const preset = event.target.closest("[data-preset]");
  if (!preset) return;
  const box = screen.querySelector("#declare textarea");
  box.value = preset.dataset.preset + " — ";
  box.focus();
});

screen.addEventListener("change", event => {
  if (!event.target.matches('form[data-kind="start"] select[name="location"]')) return;
  for (const checkbox of event.target.form.querySelectorAll('input[name="players"]')) {
    const present = checkbox.dataset.location === event.target.value;
    checkbox.disabled = !present;
    checkbox.checked = present;
  }
});

function combatantControls(view) {
  const encounter = view.encounter;
  const active = encounter.phase === "active";
  const players = encounter.participants.map(id => {
    const name = view.characters[id].name;
    const total = encounter.initiative[id];
    const target = input("Player seat", "player", id, "hidden");
    return "<article>" + p(name + " · " + (total ?? "Waiting for initiative")) +
      form("participant_initiative", "Set initiative", target + input("Initiative total", "total", total, "number")) +
      form("participant_remove", "Remove " + name, target) + "</article>";
  });
  const nearby = Object.entries(view.characters)
    .filter(([id, pc]) => pc.location === encounter.location && !encounter.participants.includes(id))
    .map(([id, pc]) => [id, pc.name]);
  const join = nearby.length ? form("participant_add", "Add player", select("Player at this location", "player", nearby) +
    input("Initiative total" + (active ? "" : " (optional)"), "total", "", "number", active)) : "";
  const enemies = encounter.enemies.map(enemy => {
    const hp = enemy.hp === undefined ? "HP untracked" : enemy.hp + "/" + enemy.max_hp + " HP";
    return "<article><h3>" + e(enemy.name) + "</h3>" + p(hp + (enemy.hp === 0 ? " · At 0 HP" : "")) +
      (enemy.hp === undefined ? "" : actionForm("enemy_hp", "Apply HP change", enemy.id,
        input("HP change (− damage, + healing)", "total", "", "number"))) +
      '<details data-panel="enemy-' + e(enemy.id) + '"><summary>Edit enemy</summary>' +
      actionForm("enemy_edit", "Save enemy", enemy.id, input("Name", "name", enemy.name) +
        input("Initiative total", "total", enemy.initiative, "number") +
        input("Max HP", "max_hp", enemy.max_hp ?? 10, "number") +
        input("Current HP", "hp", enemy.hp ?? 10, "number") + area("DM notes and conditions", "notes", enemy.notes, false)) +
      actionForm("enemy_remove", "Remove " + enemy.name, enemy.id) + "</details></article>";
  });
  const initiatives = active ? p("Initiative edits take effect next round. New combatants join in initiative order.") : "";
  return initiatives + '<details data-panel="participants"><summary>Manage players (' +
    encounter.participants.length + ")</summary>" + players.join("") + join + "</details>" +
    "<h3>Enemies</h3>" + enemies.join("") +
    form("enemy", "Add enemy", input("Enemy", "name") + input("Initiative total", "total", "", "number") +
      input("Max HP", "max_hp", 10, "number") + input("Starting HP (optional)", "hp", "", "number", false));
}

function encounterPanel(view) {
  const encounter = view.encounter;
  if (!encounter) return section("Encounter", p("No active encounter."));
  const dm = view.actor === "dm";
  const place = view.locations[encounter.location].name;
  if (encounter.phase === "setup") {
    const contents = dm
      ? encounter.participants.map(id => p(view.characters[id].name + " · " + (encounter.initiative[id] ?? "waiting"))).join("") +
        combatantControls(view) +
        group("row", form("begin", "Begin encounter", "", "", true) + form("end", "End encounter"))
      : form("initiative", "Submit initiative", input("Initiative total", "total", encounter.initiative[view.actor], "number"), "", true);
    return section("Initiative · " + place, p("Roll physical dice and enter your total.") + contents);
  }
  const current = encounter.order[encounter.turn];
  return section("Round " + encounter.round + " · " + place,
    '<p class="turn">' + e(current.id === view.actor ? "Your turn" : current.name + " is up") + "</p><ol>" +
    encounter.order.map(turn => '<li class="' + (turn === current ? "turn" : "") + '">' +
      e(turn.name + (dm ? " · " + turn.initiative : "")) + "</li>").join("") + "</ol>" +
    (dm ? group("row", form("next", "Next turn", "", "", true) + form("end", "End encounter")) + combatantControls(view) : ""));
}

function actionPanel(view) {
  const dm = view.actor === "dm";
  const ordered = [...view.actions].reverse().sort((a, b) => Number(open.has(b.status)) - Number(open.has(a.status)));
  const rows = ordered.map(action => {
    const header = [dm ? view.characters[action.player].name : null, view.locations[action.location].name, action.status]
      .filter(Boolean).join(" · ");
    let controls = "";
    if (open.has(action.status)) {
      if (dm) {
        controls = actionForm("ruling", "Send ruling", action.id, select("Ruling", "decision", [
          ["approve", "Approve"], ["request", "Request a roll"], ["deny", "Deny"], ["resolve", "Resolve"],
        ]) + input("Roll, reason, or outcome", "text", "", "text", false));
      } else {
        if (action.status === "roll requested") {
          controls = actionForm("roll", "Send dice total", action.id, input("Physical dice total", "total", "", "number"));
        }
        controls += actionForm("withdraw", "Withdraw", action.id);
      }
    }
    return '<article><small class="muted">' + e(header) + "</small>" + p(action.text) +
      (action.roll ? p("Roll: " + action.roll) : "") + (action.result !== null ? p("Physical dice total: " + action.result) : "") +
      (action.note ? p(action.note) : "") + controls + "</article>";
  });
  return section(dm ? "Action queue" : "Your actions", group("ledger", rows.join("") || p("No actions yet.")));
}

function journal(view) {
  const dm = view.actor === "dm";
  return group("ledger", [...view.ledger].reverse().map(entry =>
    p((dm ? view.characters[entry.player].name + " · " : "") + entry.text)).join("") || p("No entries yet."));
}

function playerPage(view) {
  const pc = view.characters[view.actor];
  const place = view.locations[pc.location];
  const presets = [...place.actions, ...(view.encounter ? ["Attack", "Help", "Dodge", "Move"] : [])];
  const actions = section(place.name, p("Declare an action. The DM can respond while you plan.") +
    group("row", presets.map(name => '<button type="button" data-preset="' + e(name) + '">' + e(name) + "</button>").join("")) +
    form("declare", "Send action", area("Describe an action", "text"), 'id="declare"', true));
  const sheet = section("Character record", p(pc.hp + "/" + pc.max_hp + " HP · " + pc.xp + " XP · " + pc.coin + " gp") +
    (Object.entries(pc.inventory).map(([item, quantity]) => group("row", p(quantity + " × " + item) +
       form("use_item", "Remove 1", "", 'data-item="' + e(item) + '"'))).join("") || p("Inventory is empty.")) +
    form("profile", "Save character", input("Name", "name", pc.name) + area("Stats and abilities", "stats", pc.stats, false) +
      area("Notes and conditions", "notes", pc.notes, false)));
  const shop = Object.entries(view.shop);
  const store = shop.length ? section("Store stock", shop.map(([item, { price, quantity }]) =>
    group("row", p(item + " · " + price + " gp · " + quantity + " in stock") +
      (quantity && pc.coin >= price ? form("buy", "Buy 1", "", 'data-item="' + e(item) + '"') : ""))).join("")) : "";
  const clues = section("Private messages", [...view.clues].reverse().map(clue => p(clue.text)).join("") || p("No private messages."));
  return group("columns", group("stack", actions + store + encounterPanel(view) + actionPanel(view)) +
    group("stack", sheet + clues + section("Record", journal(view))));
}

function dmPage(view) {
  const seats = Object.entries(view.characters);
  const players = seats.map(([id, pc]) => [id, pc.name]);
  const places = Object.entries(view.locations).map(([id, place]) => [id, place.name]);
  const origin = view.join_origin.startsWith("http://localhost:") ? location.origin : view.join_origin;
  const links = "<details><summary>Player seat links</summary>" + seats.map(([id, pc]) => {
    const url = e(origin + "/#" + pc.key);
    return '<p><a href="' + url + '" target="_blank" rel="noopener">' + e(pc.name + " seat " + id) +
      '</a> <input value="' + url + '" readonly aria-label="Invite link for ' + e(pc.name) + '"></p>';
  }).join("") + "</details>";
  const roster = section("Players and locations",
    '<details data-panel="create-room"><summary>Create room</summary>' +
    form("room", "Create room", input("Room name", "name") +
      area("Quick actions (optional, one per line)", "actions", "", false)) + "</details>" +
    form("move", "Move selected players", seats.map(([id, pc]) =>
      '<label><input type="checkbox" name="players" value="' + e(id) + '">' +
      e(pc.name + " · " + view.locations[pc.location].name) + "</label>").join("") +
      select("Destination", "location", places), "", true) + links + form("seat", "Add player seat", input("Character name", "name")));
  const startPlayers = seats.map(([id, pc]) => '<label><input type="checkbox" name="players" value="' + e(id) +
    '" data-location="' + e(pc.location) + '"' + (pc.location === places[0][0] ? " checked" : " disabled") + ">" +
    e(pc.name + " · " + view.locations[pc.location].name) + "</label>").join("");
  const encounter = view.encounter ? encounterPanel(view) :
    section("Encounter", p("Choose a location and uncheck anyone sitting out.") +
      form("start", "Call for initiative", select("Encounter location", "location", places) + startPlayers, "", true));
  const privateNotes = section("Private messages", form("clue", "Send privately",
    select("Player", "player", players) + area("Message", "text")) +
    [...view.clues].reverse().slice(0, 8).map(clue => p(view.characters[clue.player].name + " · " + clue.text)).join(""));
  const ledger = section("Character adjustments", form("adjust", "Apply change", select("Player", "player", players) +
    select("Change", "field", [["hp", "HP"], ["max_hp", "Max HP"], ["xp", "XP"], ["coin", "Gold"], ["item", "Item"]]) +
    input("Amount to add or subtract", "total", "", "number") + input("Item name, if applicable", "item", "", "text", false)));
  const stock = section("Shop stock", form("stock", "Set stock", select("Shop location", "location", places) +
    input("Item", "item") + input("Price in gp", "price", "", "number") + input("Quantity", "quantity", "", "number")) +
    Object.entries(view.stores).map(([locationId, items]) => '<article><h3>' +
      e(view.locations[locationId].name) + "</h3>" + Object.entries(items).map(([item, product]) =>
        p(item + " · " + product.price + " gp · " + product.quantity + " in stock")).join("") + "</article>").join(""));
  return roster + group("columns", group("stack", encounter + actionPanel(view)) +
    group("stack", privateNotes + ledger + stock + section("Record", journal(view))));
}

function paint(view, force = false) {
  const signature = JSON.stringify(view);
  if (!force && signature === fingerprint) return;
  fingerprint = signature;
  leave.hidden = false;
  title.textContent = view.actor === "dm" ? "DM Table" : view.characters[view.actor].name;
  const expanded = new Set([...screen.querySelectorAll("details[open][data-panel]")].map(panel => panel.dataset.panel));
  screen.innerHTML = view.actor === "dm" ? dmPage(view) : playerPage(view);
  for (const panel of screen.querySelectorAll("details[data-panel]")) panel.open = expanded.has(panel.dataset.panel);
}

connect();
setInterval(refresh, 1300);
