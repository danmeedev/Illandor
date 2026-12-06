"""Run an isolated HTTP rehearsal with the DM and three player seats."""

import json
from pathlib import Path
import re
import subprocess
import sys
from tempfile import TemporaryDirectory
from urllib.error import HTTPError
from urllib.request import ProxyHandler, Request, build_opener


ROOT = Path(__file__).resolve().parent
urlopen = build_opener(ProxyHandler({})).open


def start(saved):
    process = subprocess.Popen([sys.executable, "-B", str(ROOT / "server.py"), "--port", "0", "--state", str(saved)],
                               stdout=subprocess.PIPE, text=True)
    line = process.stdout.readline()
    match = re.search(r"(http://localhost:\d+)/#([^\s]+)", line)
    if not match:
        process.terminate()
        raise RuntimeError(f"Server did not start: {line}")
    base, key = match.groups()
    return process, base.replace("localhost", "127.0.0.1"), key


def stop(process):
    process.terminate()
    process.wait(timeout=10)
    process.stdout.close()


def client(base, key):
    def call(kind=None, status=200, **args):
        data = None if kind is None else json.dumps({"kind": kind, **args}).encode()
        request = Request(base + ("/api/state" if data is None else "/api/command"),
                          data=data, headers={"X-Table-Key": key, "Content-Type": "application/json"})
        try:
            response = urlopen(request, timeout=5)
        except HTTPError as error:
            response = error
        with response:
            result = json.load(response)
            assert response.status == status, (kind, status, response.status, result)
        return result
    return call


def rehearsal(base, key):
    dm = client(base, key)
    rowan, ivy, moth = [client(base, pc["key"]) for pc in dm()["characters"].values()]
    for asset in ("/", "/app.js", "/style.css"):
        with urlopen(base + asset, timeout=5) as response:
            assert response.status == 200 and response.read()
    client(base, "")(status=401)
    dm("seat", name="Optional fourth seat")
    rowan("profile", name="Rowan the Cart Prophet", stats="STR 16; proficient in Athletics", notes="Fears geese.")
    dm("move", players=["1", "2"], location="shop")
    dm("move", players=["3"], location="inn")
    dm("stock", location="shop", item="Ridiculous ceremonial chalk", price=2, quantity=1)
    rowan("buy", item="Rope", quantity=1)
    ivy("buy", item="Ridiculous ceremonial chalk", quantity=1)
    rowan("buy", item="Ridiculous ceremonial chalk", quantity=1, status=400)
    assert rowan()["characters"]["1"]["coin"] == 9
    assert ivy()["characters"]["2"]["inventory"]["Ridiculous ceremonial chalk"] == 1
    assert moth()["shop"].get("Rope") is None
    moth("buy", item="Breakfast", quantity=1)
    moth("use_item", item="Breakfast")
    assert moth()["characters"]["3"]["inventory"] == {}
    moth("declare", text="Bribe the inn's goose with an imaginary breakfast and ask who changed the receipt.")
    goose = moth()["actions"][-1]["id"]
    dm("ruling", id=goose, decision="deny", text="The goose knows nothing about the receipt.")
    moth("declare", text="Ask Lark what changed on the receipt.")
    lark = moth()["actions"][-1]["id"]
    dm("ruling", id=lark, decision="resolve", text="Lark points to a second delivery address.")
    dm("clue", player="3", text="The private berth is the new address.")
    assert moth()["clues"][0]["text"].startswith("The private berth")
    assert rowan()["clues"] == [] and rowan()["actions"] == []
    assert set(ivy()["characters"]) == {"2"} and "key" not in ivy()["characters"]["2"]
    ivy("move", players=["1"], location="berth", status=400)
    created = dm("room", name="Berth Office", actions="Search the ledger\nQuestion the clerk")
    office = next(key for key, room in created["locations"].items() if room["name"] == "Berth Office")
    dm("room", name="berth office", status=400)
    dm("stock", location=office, item="Blank receipt", price=1, quantity=1)
    dm("move", players=["1", "2", "3"], location=office)
    assert moth()["locations"][office]["actions"] == ["Search the ledger", "Question the clerk"]
    assert moth()["shop"]["Blank receipt"]["quantity"] == 1
    dm("start", location=office, players=["1", "2"])
    assert moth()["encounter"] is None
    moth("initiative", total=8, status=400)
    dm("participant_add", player="3")
    ivy("initiative", total=22)
    rowan("initiative", total=14)
    moth("initiative", total=8)
    dm("enemy", name="Rusk Pell", total=17, max_hp=18, notes="Private: stands down if the steward rules.")
    rusk = dm()["encounter"]["enemies"][0]["id"]
    assert not moth()["encounter"]["enemies"]
    rowan("declare", text="Tie the cart to the nearest bollard with my rope.")
    rope = rowan()["actions"][-1]["id"]
    dm("ruling", id=rope, decision="request", text="Athletics")
    ivy("roll", id=rope, total=99, status=400)
    rowan("roll", id=rope, total=19)
    ivy("declare", text="Distract Rusk with a fake inspection order in ceremonial chalk.")
    chalk = ivy()["actions"][-1]["id"]
    dm("ruling", id=chalk, decision="approve")
    dm("begin")
    dm("enemy_hp", id=rusk, total=-8)
    assert dm()["encounter"]["enemies"][0]["hp"] == 10
    assert "Private:" not in json.dumps(rowan()["encounter"])
    assert "max_hp" not in json.dumps(rowan()["encounter"])
    assert [turn["name"] for turn in dm()["encounter"]["order"]] == ["Ivy", "Rusk Pell", "Rowan the Cart Prophet", "Moth"]
    dm("ruling", id=rope, decision="resolve", text="Cart stopped.", status=400)
    dm("ruling", id=chalk, decision="resolve", text="Rusk checks the order. The lane is open.")
    dm("next")
    dm("next")
    dm("ruling", id=rope, decision="resolve", text="The rope holds the cart fast.")
    dm("next")
    moth("declare", text="Convince the goose to block a second cart.")
    moth("withdraw", id=moth()["actions"][-1]["id"])
    dm("next")
    assert dm()["encounter"]["round"] == 2
    dm("enemy_edit", id=rusk, name="Rusk Pell", total=26, hp=10, max_hp=18)
    assert dm()["encounter"]["order"][0]["id"] == "2"
    dm("enemy", name="Loyal Hand", total=18, max_hp=9)
    hand = dm()["encounter"]["enemies"][-1]["id"]
    dm("enemy_hp", id=hand, total=-12)
    assert dm()["encounter"]["enemies"][-1]["hp"] == 0
    dm("next")
    current = dm()["encounter"]
    assert current["order"][current["turn"]]["id"] == hand
    dm("enemy_remove", id=hand)
    current = dm()["encounter"]
    assert current["order"][current["turn"]]["id"] == rusk
    moth("declare", text="Distract the cargo boss with a goose.")
    dm("participant_remove", player="3")
    assert moth()["encounter"] is None
    assert moth()["actions"][-1]["status"] == "withdrawn"
    dm("participant_add", player="3", total=8)
    for _ in range(3):
        dm("next")
    current = dm()["encounter"]
    assert (current["round"], current["turn"], current["order"][0]["id"]) == (3, 0, rusk)
    dm("end")
    dm("adjust", player="1", field="xp", total=25)
    dm("adjust", player="2", field="hp", total=-2)
    dm("adjust", player="3", field="item", item="Goose feather", total=1)
    return rowan()["characters"]["1"], dm()["ledger"]


if __name__ == "__main__":
    with TemporaryDirectory() as folder:
        path = Path(folder) / "state.json"
        process, base, key = start(path)
        try:
            character, ledger = rehearsal(base, key)
        finally:
            stop(process)
        process, base, key = start(path)
        try:
            dm = client(base, key)
            assert dm()["characters"]["1"]["xp"] == character["xp"] == 25
            assert dm()["characters"]["2"]["hp"] == 8
            assert dm()["characters"]["3"]["inventory"] == {"Goose feather": 1}
            assert dm()["ledger"] == ledger
            assert any(room["name"] == "Berth Office" for room in dm()["locations"].values())
        finally:
            stop(process)
    print("Three-seat HTTP rehearsal passed. Combatant changes, enemy HP, privacy, turns, and restart persistence verified.")
