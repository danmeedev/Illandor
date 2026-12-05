"""Build the Kingsport waterfront in TaleSpire's documented V2 slab format."""

from base64 import b64encode
from collections import defaultdict
from gzip import compress
from pathlib import Path
from struct import pack
from uuid import UUID


ASSETS = {
    "street": "6d146ada-02d4-4fab-ad2a-4fbe1a672328",
    "deck": "e62c6746-cecf-46bf-8b20-f81738f1d220",
    "single_plank": "cf6063bb-5c6e-4107-b3e9-9c0c5ac75768",
    "wall": "55421077-5672-492d-9609-89befbf9eb9d",
    "water": "798bcc88-cb34-49e6-8a9a-ee98c5721467",
    "cart": "8d13bc1e-f05b-4c03-8d57-5a897e66693e",
    "crates": "2ed62f17-ca95-4705-a69d-6ee25930261a",
    "barrel": "6b834055-c529-4c15-a3e1-eaf72d7aef4b",
    "table": "7001c58f-089a-46b2-9c5d-0803f3f7d559",
    "lamp": "526c0664-b197-462d-9db7-64233db026c8",
    "sign": "8d142057-c989-4f48-bf33-63332864a088",
    "ship_floor": "d5f3bacb-01f2-4c22-9b7f-5f2627c747b3",
    "rail": "17450ceb-d29a-4191-a8b7-d6e22d42e47b",
    "gangplank": "1c642424-5791-44d4-9fb0-93e20a88f8cc",
    "rope": "c2e736c2-dee4-4cb6-868d-db48a4b2d02f",
    "market_stall": "a0c3f4b3-32a2-4c1d-ab04-53eb7884b1f1",
    "sacks": "43a45ce0-9cc6-4b17-afaf-8ce392731565",
    "baskets": "5df6c654-201e-4c8b-bb40-b839f8b45f4b",
    "apples": "3fef8883-737c-4d8d-9d00-d924c7e31640",
    "bench": "f588fa77-ac38-449b-9044-04e204c422c0",
    "workbench": "fc33604a-1b38-4618-969f-13216d75cdb5",
    "merchant_sign": "6e0a04c8-298c-4aa3-8470-96a16f25773e",
}


def wharf():
    placements = defaultdict(list)

    def place(asset, x, z, height=1, rotation=0):
        assert 0 <= rotation < 24
        assert all(0 <= value * 100 < 2**18 for value in (x, height, z))
        placements[asset].append((round(x * 100), round(height * 100), round(z * 100), rotation))

    def cover(asset, x0, z0, x1, z1, height=1, omit=()):
        for x in range(x0, x1, 2):
            for z in range(z0, z1, 2):
                if (x, z) not in omit:
                    place(asset, x, z, height)

    # Water faces west. Wharf Road runs parallel to the shore.
    cover("water", 0, 0, 14, 34, height=0)
    cover("street", 14, 0, 36, 34, omit={(26, z) for z in range(2, 12, 2)}
          | {(x, z) for x in range(28, 36, 2) for z in range(2, 12, 2)})

    # W1. Missing planks leave an opening beside the stranded cart.
    cover("deck", 4, 2, 14, 8, omit={(8, 4)})
    place("single_plank", 8.5, 4.5, rotation=6)
    place("cart", 9, 4, 1.25, 6)
    for x, z in [(17, 3), (18, 5), (20, 3)]:
        place("crates", x, z, 1.25)

    # W2. Bent Lantern, with its entry opening onto the road and no roof.
    cover("deck", 26, 2, 36, 12)
    for x in range(26, 36, 2):
        place("wall", x, 2, 1.25)
        place("wall", x, 11, 1.25, 12)
    for z in (3, 5, 7, 9):
        place("wall", 35, z, 1.25, 6)
        if z != 5:
            place("wall", 26, z, 1.25, 18)
    for x, z in [(29, 4), (32, 5), (29, 8), (32, 9)]:
        place("table", x, z, 1.25)
    place("sign", 25, 5, 1.25)

    # W3. The load can leave by the road or be cut off from the side lane.
    cover("deck", 2, 14, 14, 20)
    place("cart", 17, 17, 1.25, 6)
    for x, z in [(20, 15), (21, 15), (22, 16), (20, 19), (23, 19)]:
        place("crates", x, z, 1.25)
    for x in range(16, 24, 2):
        place("wall", x, 13, 1.25)
        place("wall", x, 21, 1.25, 12)

    # W4. Clear lanes at the crowded backup slip.
    cover("deck", 4, 26, 14, 32)
    cover("deck", 2, 24, 6, 34, omit={(4, z) for z in range(26, 32, 2)})
    for x, z in [(6, 27), (6, 30), (13, 27), (13, 30), (16, 26), (17, 32)]:
        place("barrel", x, z, 1.25)
    for x, z in [(15, 2), (15, 10), (15, 16), (15, 23), (15, 32), (24, 11)]:
        place("lamp", x, z, 1.25)
    return placements


def encode(placements):
    header = pack("<IHHH", 0xD1CEFACE, 2, len(placements), 0)
    layouts = b"".join(UUID(ASSETS[asset]).bytes_le + pack("<HH", len(rows), 0)
                       for asset, rows in placements.items())
    positions = b"".join(pack("<Q", x | (y << 18) | (z << 36) | (rotation << 54))
                         for rows in placements.values() for x, y, z, rotation in rows)
    compressed = compress(header + layouts + positions, mtime=0)
    if len(compressed) > 30720:
        raise ValueError("Split this build into multiple slabs.")
    return b64encode(compressed).decode("ascii")


def slip_boats():
    """Two small harbor lighters with different decks for cargo and passengers."""
    placements = defaultdict(list)

    def add(asset, x, z, y=0, rot=0):
        placements[asset].append((round(x * 100), round(y * 100), round(z * 100), rot))

    for start in (0, 7):
        for x in range(start, start + 5):
            for z in (0, 1):
                add("ship_floor", x, z)
            if x != start + 2:
                add("rail", x, 1, .25, 12)
            add("rail", x, 0, .25)
        for end, rotation in ((start, 18), (start + 4, 6)):
            for z in (0, 1):
                add("rail", end, z, .25, rotation)

    add("crates", 0.75, .4, .25)
    add("barrel", 3.75, .45, .25)
    add("rope", 7.5, .4, .25)
    add("rope", 10.75, .4, .25)
    add("gangplank", 2, 2, .25, 6)
    add("gangplank", 9, 2, .25, 6)
    return placements


def wharf_market():
    """A market row and a receiving area with an open passage between them."""
    placements = defaultdict(list)
    props = [
        ("market_stall", 1, 4, 0), ("market_stall", 5, 4, 0), ("market_stall", 9, 4, 0),
        ("sacks", .75, 5.5, 0), ("sacks", 2.25, 5.5, 12), ("barrel", .5, 3.25, 0),
        ("baskets", 4.5, 5.25, 0), ("apples", 5.75, 5.25, 0), ("baskets", 6.5, 3.5, 6),
        ("crates", 8.75, 5.25, 6), ("barrel", 10.5, 5, 0), ("merchant_sign", 10.5, 3.25, 6),
        ("lamp", 0, 2.5, 0), ("lamp", 11, 2.5, 0),
        ("workbench", 1, 0, 0), ("crates", 0, 0, 0), ("rope", 2.25, .25, 0),
        ("sacks", 3.75, 0, 0), ("bench", 8.5, 0, 0), ("bench", 10, 0, 0),
        ("barrel", 11, 0, 0),
    ]
    for asset, x, z, rotation in props:
        placements[asset].append((round(x * 100), 0, round(z * 100), rotation))
    return placements


if __name__ == "__main__":
    for filename, built in [
        ("Kingsport-Wharf-Road.slab.txt", wharf()),
        ("Kingsport-Backup-Slip-Boats.slab.txt", slip_boats()),
        ("Kingsport-Wharf-Market.slab.txt", wharf_market()),
    ]:
        output = Path(__file__).with_name(filename)
        output.write_text(encode(built) + "\n", encoding="ascii")
        print(f"{output.name}: {sum(map(len, built.values()))} placements in {len(built)} asset groups.")
