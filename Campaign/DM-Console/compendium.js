import playerLore from "./player-lore.js";

const isDM = document.body.dataset.audience === "dm";
const dmLore = isDM ? (await import("./dm-lore.js")).default : [];
const entries = [...playerLore, ...dmLore];
const query = document.getElementById("query");
const category = document.getElementById("category");
const results = document.getElementById("entries");
const status = document.getElementById("result-count");

function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

for (const name of [...new Set(entries.map(entry => entry.category))].sort()) {
  const option = element("option", name);
  option.value = name;
  category.append(option);
}

function saveHandout(entry) {
  const url = URL.createObjectURL(new Blob([entry.title + "\n\n" + entry.text + "\n"], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "illandor-" + entry.id + ".txt";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function normalize(text) {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

function render() {
  const terms = normalize(query.value.trim()).split(/\s+/);
  const audience = document.getElementById("visibility")?.value;
  const visible = entries.filter(entry => {
    const shareable = playerLore.includes(entry);
    const text = normalize([entry.title, entry.category, entry.status, entry.text].join(" "));
    return (!category.value || category.value === entry.category) &&
      (!audience || (audience === "player") === shareable) &&
      terms.every(term => text.includes(term));
  });
  status.textContent = visible.length ? visible.length + (visible.length === 1 ? " entry" : " entries") : "No entries match.";
  results.replaceChildren(...visible.map(entry => {
    const article = document.createElement("article");
    article.className = "lore-entry";
    const shareable = playerLore.includes(entry);
    const details = [entry.category, entry.status, isDM && (shareable ? "Player handout" : "DM reference")].filter(Boolean);
    article.append(element("h2", entry.title), element("small", details.join(" · ")), element("p", entry.text));
    if (shareable) {
      const download = element("button", "Download handout");
      download.type = "button";
      download.onclick = () => saveHandout(entry);
      article.append(download);
    }
    return article;
  }));
}

query.oninput = render;
category.onchange = render;
const visibility = document.getElementById("visibility");
if (visibility) visibility.onchange = render;
render();
