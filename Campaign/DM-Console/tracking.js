export function proposal(text) {
  const xp = /^d\.?m\.?\s+xp[\s,:]+(.+?)[\s,]+(\d+)[.!]?$/i.exec(text);
  if (xp && Number.isSafeInteger(Number(xp[2])) && Number(xp[2]) > 0) {
    return { kind: "xp", name: xp[1].trim(), amount: Number(xp[2]) };
  }
  const note = /^d\.?m\.?\s+note[\s,:]+(.+)$/i.exec(text);
  return note ? { kind: "note", text: note[1].trim() } : null;
}

const eventPatterns = [
  ["XP", /\b(?:experience points|xp)\b/i],
  ["Loot", /\b(?:loot|treasure|reward|gives? (?:us|you|them)|(?:found|picked up|received|handed over|took) (?:a|an|the|\d+))\b/i],
  ["Clue", /\b(?:clue|overheard|witness(?:ed)?|the letter (?:says|reads)|discovered|learned that|tells? (?:us|you|them) that)\b/i],
  ["Decision", /\b(?:agreed to|decided to|promised to|(?:we'll|we will|we're going to) (?:head|go|return|help|take|leave|follow|investigate))\b/i],
  ["Outcome", /\b(?:rescued|escaped|surrendered|died|defeated|arrived (?:at|in)|(?:is|are) (?:unconscious|poisoned|dead)|(?:suffered|took) \d+ damage)\b/i],
];

export function suggest(text, roster, focused = false) {
  const explicit = proposal(text);
  if (explicit) return explicit;

  const award = /\b(?:gets?|gains?|earns?|receives?|awarded)\s+(\d+)\s+(?:xp|experience points)\b/i.exec(text);
  if (award && !/\b(?:if|would|could|might|maybe|not|never|no)\b|\?/i.test(text)) {
    const subject = text.slice(0, award.index).trim().toLowerCase();
    const matches = roster.filter(character => subject === character.name.toLowerCase() ||
      subject.endsWith(" " + character.name.toLowerCase()));
    const amount = Number(award[1]);
    if (matches.length === 1 && Number.isSafeInteger(amount) && amount > 0) {
      return { kind: "xp", name: matches[0].name, amount };
    }
  }

  const category = eventPatterns.find(([, pattern]) => pattern.test(text))?.[0];
  if (category || (focused && text.split(/\s+/).length >= 4)) {
    return { kind: "note", text, category: category || "DM narration" };
  }
  return null;
}

export function applyEvent(event, roster) {
  if (event.status !== "pending") return;
  if (event.kind === "xp") {
    const matches = roster.filter(character => character.name.toLowerCase() === event.name.toLowerCase());
    if (matches.length !== 1) throw new Error("XP requires one roster character with that exact name.");
    const total = matches[0].xp + event.amount;
    if (!Number.isSafeInteger(total)) throw new Error("XP total is too large.");
    matches[0].xp = total;
  }
  event.status = "applied";
}
