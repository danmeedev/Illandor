"""Shared state and rulings for the Illandor table."""

from copy import deepcopy
from secrets import token_urlsafe
from uuid import uuid4


class GameError(ValueError):
    pass


LOCATIONS = {
    "wharf": {"name": "Wharf Road", "actions": ["Help at the landing", "Inspect the cargo"]},
    "inn": {"name": "The Bent Lantern", "actions": ["Speak to Lark", "Ask around"]},
    "shop": {"name": "Brookwell General Store", "actions": ["Haggle", "Ask about an item"]},
    "berth": {"name": "Private berth", "actions": ["Stop the cart", "Protect a witness", "Speak to the steward"]},
}
STARTING_STORES = {
    "shop": {"Rope": (3, 5), "Lantern": (4, 5), "Bread": (1, 5), "Chalk": (1, 5)},
    "inn": {"Breakfast": (1, 8), "Room for the night": (3, 3)},
}


def make_state():
    characters = {}
    for index, name in enumerate(["Rowan", "Ivy", "Moth"], 1):
        characters[str(index)] = {
            "name": name, "key": token_urlsafe(18), "location": "wharf", "hp": 10, "max_hp": 10,
            "xp": 0, "coin": 12, "inventory": {}, "stats": "", "notes": "",
        }
    return {
        "dm_key": token_urlsafe(24), "characters": characters,
        "stores": {location: {item: {"price": price, "quantity": quantity}
                              for item, (price, quantity) in stock.items()}
                   for location, stock in STARTING_STORES.items()},
        "actions": [], "clues": [], "ledger": [], "encounter": None,
    }


def authorize(state, key):
    if key == state["dm_key"]:
        return "dm"
    for identity, character in state["characters"].items():
        if key == character["key"]:
            return identity
    raise GameError("Sign in using a seat link from the DM.")


def snapshot(state, actor):
    dm = actor == "dm"
    characters = {
        key: {field: value for field, value in character.items() if field != "key" or dm}
        for key, character in state["characters"].items() if dm or key == actor
    }
    encounter = state["encounter"]
    if encounter and not dm:
        if actor not in encounter["participants"]:
            encounter = None
        else:
            encounter = {
                **encounter, "enemies": [enemy["name"] for enemy in encounter["enemies"]]
                if encounter["phase"] == "active" else [],
                "order": [{key: value for key, value in turn.items() if key != "initiative"}
                          for turn in encounter["order"]],
                "initiative": {actor: encounter["initiative"][actor]} if actor in encounter["initiative"] else {},
            }
    location = characters.get(actor, {}).get("location")
    return {
        "actor": actor, "characters": characters, "locations": LOCATIONS, "encounter": encounter,
        "shop": state["stores"].get(location, {}), "stores": state["stores"] if dm else None,
        "actions": [entry for entry in state["actions"] if dm or entry["player"] == actor],
        **{field: [entry for entry in state[field] if dm or entry["player"] == actor][-120:]
           for field in ("clues", "ledger")},
    }


def required(value, label):
    if not isinstance(value, str) or not value.strip() or len(value) > 2500:
        raise GameError(f"Enter {label} (up to 2,500 characters).")
    return value.strip()


def integer(value, low, high):
    if type(value) is not int or not low <= value <= high:
        raise GameError(f"Enter a whole number from {low} to {high}.")
    return value


def record(state, player, text):
    state["ledger"].append({"player": player, "text": text})


def player_action(state, actor, data):
    character = state["characters"][actor]
    kind = data["kind"]
    encounter = state["encounter"]
    participating = encounter and actor in encounter["participants"]
    if kind == "profile":
        for field in ("name", "stats", "notes"):
            value = data.get(field, "")
            if field == "name":
                character[field] = required(value, "a character name")
            elif isinstance(value, str) and len(value) <= 2500:
                character[field] = value
            else:
                raise GameError("Keep each character field under 2,500 characters.")
    elif kind == "buy":
        item = data.get("item")
        quantity = integer(data.get("quantity"), 1, 99)
        stock = state["stores"].get(character["location"], {})
        if item not in stock:
            raise GameError("Go to the store to buy a listed item.")
        product = stock[item]
        price = product["price"] * quantity
        if quantity > product["quantity"] or price > character["coin"]:
            raise GameError("There is not enough stock or coin for this purchase.")
        product["quantity"] -= quantity
        character["coin"] -= price
        character["inventory"][item] = character["inventory"].get(item, 0) + quantity
        record(state, actor, f"Bought {quantity} × {item} for {price} gp.")
    elif kind == "use_item":
        item = data.get("item")
        if character["inventory"].get(item, 0) < 1:
            raise GameError("That item is not in your inventory.")
        character["inventory"][item] -= 1
        if not character["inventory"][item]:
            del character["inventory"][item]
        record(state, actor, f"Removed 1 × {item} from inventory.")
    elif kind == "declare":
        state["actions"].append({
            "id": uuid4().hex, "player": actor, "text": required(data.get("text"), "an action"),
            "location": character["location"], "encounter": encounter["id"] if participating else None,
            "status": "declared", "roll": None, "result": None, "note": "",
        })
    elif kind == "initiative":
        if not participating or encounter["phase"] != "setup":
            raise GameError("Initiative is closed for this seat.")
        encounter["initiative"][actor] = integer(data.get("total"), -10, 100)
    elif kind in {"roll", "withdraw"}:
        entry = find_action(state, data.get("id"))
        if entry["player"] != actor:
            raise GameError("That action belongs to another seat.")
        if kind == "roll" and entry["status"] == "roll requested":
            entry.update(result=integer(data.get("total"), -30, 200), status="ready")
        elif kind == "withdraw" and entry["status"] in OPEN:
            entry["status"] = "withdrawn"
        else:
            raise GameError("That action is no longer accepting this input.")
    else:
        raise GameError("This command is not available to players.")


OPEN = {"declared", "roll requested", "ready"}


def find_action(state, identity):
    for entry in state["actions"]:
        if entry["id"] == identity:
            return entry
    raise GameError("Action not found.")


def move_players(state, data):
    location = data.get("location")
    players = data.get("players")
    encounter = state["encounter"]
    if location not in LOCATIONS or not isinstance(players, list) or not players or any(
        player not in state["characters"] for player in players
    ):
        raise GameError("Choose players and a destination.")
    if encounter and any(player in encounter["participants"] for player in players):
        if location != encounter["location"]:
            raise GameError("End the encounter before moving its participants to a different location.")
    if encounter and location == encounter["location"] and any(player not in encounter["participants"] for player in players):
        raise GameError("End the encounter before bringing in players from another location.")
    for player in dict.fromkeys(players):
        character = state["characters"][player]
        if character["location"] != location:
            for entry in state["actions"]:
                if entry["player"] == player and entry["status"] in OPEN:
                    entry.update(status="withdrawn", note="Location changed. Declare again if needed.")
            character["location"] = location
            record(state, player, "Moved to " + LOCATIONS[location]["name"] + ".")


def encounter_action(state, data):
    kind = data["kind"]
    encounter = state["encounter"]
    if kind == "start":
        if encounter:
            raise GameError("Finish the current encounter first.")
        location = data.get("location")
        if location not in LOCATIONS:
            raise GameError("Choose an encounter location.")
        players = [key for key, pc in state["characters"].items() if pc["location"] == location]
        if not players:
            raise GameError("Move players to that location first.")
        state["encounter"] = {
            "id": uuid4().hex, "location": location, "phase": "setup", "participants": players,
            "initiative": {}, "enemies": [], "order": [], "turn": 0, "round": 1,
        }
        return
    if not encounter:
        raise GameError("Start an encounter first.")
    if kind == "enemy" and encounter["phase"] == "setup":
        encounter["enemies"].append({
            "name": required(data.get("name"), "an enemy name"),
            "initiative": integer(data.get("total"), -10, 100), "id": uuid4().hex,
        })
    elif kind == "begin" and encounter["phase"] == "setup":
        if len(encounter["initiative"]) != len(encounter["participants"]):
            raise GameError("Each participating player needs an initiative total.")
        turns = [
            {"id": key, "name": state["characters"][key]["name"], "initiative": total, "enemy": False}
            for key, total in encounter["initiative"].items()
        ]
        turns.extend({**enemy, "enemy": True} for enemy in encounter["enemies"])
        encounter.update(phase="active", order=sorted(turns, key=lambda turn: (-turn["initiative"], turn["id"])))
    elif kind == "next" and encounter["phase"] == "active":
        encounter["turn"] = (encounter["turn"] + 1) % len(encounter["order"])
        if not encounter["turn"]:
            encounter["round"] += 1
    elif kind == "end":
        for entry in state["actions"]:
            if entry["encounter"] == encounter["id"] and entry["status"] in OPEN:
                entry.update(status="withdrawn", note="Encounter ended.")
        state["encounter"] = None
    else:
        raise GameError("That encounter command is unavailable right now.")


def dm_action(state, data):
    kind = data["kind"]
    if kind == "seat":
        seat = str(max(map(int, state["characters"]), default=0) + 1)
        state["characters"][seat] = {
            "name": required(data.get("name"), "a character name"), "key": token_urlsafe(18),
            "location": "wharf", "hp": 10, "max_hp": 10, "xp": 0, "coin": 12,
            "inventory": {}, "stats": "", "notes": "",
        }
    elif kind == "move":
        move_players(state, data)
    elif kind == "stock":
        location = data.get("location")
        if location not in LOCATIONS:
            raise GameError("Choose a shop location.")
        item = required(data.get("item"), "an item name")
        price = integer(data.get("price"), 0, 99999)
        quantity = integer(data.get("quantity"), 0, 99999)
        state["stores"].setdefault(location, {})[item] = {"price": price, "quantity": quantity}
    elif kind in {"start", "enemy", "begin", "next", "end"}:
        encounter_action(state, data)
    elif kind in {"clue", "adjust"}:
        player = data.get("player")
        if player not in state["characters"]:
            raise GameError("Choose a player.")
        pc = state["characters"][player]
        if kind == "clue":
            state["clues"].append({"player": player, "text": required(data.get("text"), "a private message")})
        else:
            field = data.get("field")
            value = integer(data.get("total"), -99999, 99999)
            if field == "item":
                item = required(data.get("item"), "an item name")
                total = pc["inventory"].get(item, 0) + value
                if total < 0:
                    raise GameError("Inventory cannot go below zero.")
                if total:
                    pc["inventory"][item] = total
                else:
                    pc["inventory"].pop(item, None)
                record(state, player, f"{item}: {value:+}.")
            elif field in {"hp", "max_hp", "coin", "xp"}:
                total = pc[field] + value
                if total < 0 or (field == "max_hp" and not total) or (field == "hp" and total > pc["max_hp"]):
                    raise GameError("That adjustment would put the value outside its allowed range.")
                pc[field] = total
                pc["hp"] = min(pc["hp"], pc["max_hp"])
                record(state, player, f"{field}: {value:+}.")
            else:
                raise GameError("Choose a field to adjust.")
    elif kind == "ruling":
        entry = find_action(state, data.get("id"))
        if entry["status"] not in OPEN:
            raise GameError("This action is already closed.")
        decision = data.get("decision")
        note = data.get("text", "")
        if not isinstance(note, str) or len(note) > 2500:
            raise GameError("Keep the ruling under 2,500 characters.")
        if decision == "request":
            entry.update(roll=required(note, "the roll to make"), note="", result=None, status="roll requested")
        elif decision == "approve":
            entry.update(note=note, status="ready")
        elif decision == "deny":
            entry.update(note=required(note, "the reason"), status="denied")
        elif decision == "resolve":
            encounter = state["encounter"]
            if entry["status"] == "roll requested":
                raise GameError("Wait for the roll or approve the action without it.")
            if entry["encounter"] and (
                not encounter or encounter["phase"] != "active" or
                encounter["order"][encounter["turn"]]["id"] != entry["player"]
            ):
                raise GameError("Resolve that combat action on the character’s turn.")
            entry.update(note=required(note, "the outcome"), status="resolved")
            record(state, entry["player"], entry["note"])
        else:
            raise GameError("Choose a ruling.")
    else:
        raise GameError("Unknown DM command.")


def apply(state, actor, data):
    if not isinstance(data, dict) or not isinstance(data.get("kind"), str):
        raise GameError("Send an action type.")
    updated = deepcopy(state)
    if actor == "dm":
        dm_action(updated, data)
    else:
        player_action(updated, actor, data)
    return updated
