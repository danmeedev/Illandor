const printable = value => value?.trim() || "—";

export function sessionReport(session, snapshot) {
  const notes = session.events.filter(event => event.status === "applied");
  const lines = [
    "# " + session.title, "", "## Game state", "",
    ...(snapshot ? ["- Location: " + printable(snapshot.location), "", printable(snapshot.situation)] :
      ["No saved game-state snapshot for this session."]),
    "", "## Session log", "",
    ...(notes.length ? notes.map(event => "- " + (event.kind === "xp" ?
      event.name + " +" + event.amount + " XP" : event.text)) : ["No reviewed entries."]),
    "", "## Party roster", "",
    ...(snapshot?.roster ?? []).map(character => "- " + character.name + " (" + character.player + ") · " +
      character.xp + " XP" + (character.notes ? " · " + character.notes : "")),
  ];
  return lines.join("\n") + "\n";
}
