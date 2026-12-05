"""Grow Illandor's campaign roster by adding connected neighborhood groups."""

import argparse
import json
import random
import re
from pathlib import Path
from tempfile import NamedTemporaryFile

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.table import Table, TableStyleInfo


ROOT = Path(__file__).resolve().parent
AGES = {
    "Human": ((24, 62), (7, 15)),
    "Elf": ((215, 465), (18, 75)),
    "Dwarf": ((85, 178), (12, 32)),
    "Hobbit": ((30, 76), (8, 18)),
    "Orc": ((24, 63), (7, 15)),
}
NAMES = {
    "Human": "Ansel Brenna Cora Dain Elin Finn Greta Hester Ivo Jory Lark Mara Nella Oren Perry Sela Tamsin Wes",
    "Elf": "Aerin Belen Caelis Daelyn Elar Faelis Halen Iriel Laeth Mirel Naeris Oriel Raelis Sael Teren Vael Ylva",
    "Dwarf": "Alda Bera Dagna Erna Fenn Gilda Hadrin Ilda Keld Lodra Mardin Nori Orda Runa Stenn Tovin Varda",
    "Hobbit": "Albie Bess Clover Della Elbie Fern Ginger Hattie Ivy Jem Kit Lottie Mallow Nettie Pippin Rue Tansy",
    "Orc": "Arda Brakka Dorr Esha Garra Harka Isha Jorra Karun Merra Nara Orun Rakka Sarn Torga Urra Vesh",
}
TRAITS = [
    "Welcoming; remembers what people order", "Quiet; asks precise questions",
    "Blunt; softens around children", "Patient; saves broken things for repairs",
    "Chatty; gets names wrong when flustered", "Careful; keeps every receipt",
    "Proud of their work; takes teasing well", "Restless; drums fingers when waiting",
    "Dry humor; hates making a fuss", "Generous with time; guards their tools",
    "Loves wagers; always pays", "Courteous; notices muddy boots",
]
CHILD_TRAITS = [
    "Talkative; draws maps from memory", "Bold; shares snacks",
    "Curious; asks grown-ups for proof", "Shy with strangers; good at riddles",
    "Competitive; keeps score on scraps", "Gentle; names every stray",
]
SHOPS = [
    ("Bakery", "baker"), ("Chandlery", "chandler"), ("Cloth Shop", "cloth merchant"),
    ("Cooperage", "cooper"), ("General Store", "shopkeeper"), ("Herb Shop", "herbalist"),
]
DISPUTES = [
    ("Disagrees over who should pay for a shared drain.", "They have agreed to inspect it together after rain."),
    ("Argues over delivery carts blocking a shared doorway.", "A trial unloading schedule begins tomorrow."),
    ("Disputes the position of a shared fence.", "Both households are looking for the old boundary marker."),
    ("Wants the noise from morning deliveries addressed.", "They will discuss a change at the next neighborhood meeting."),
]

SCHEMA = {
    "NPCs": (
        ["NPC ID", "Name", "Location", "District", "Race / people", "Age", "Life stage", "Role",
         "Personality", "Find them at", "Household ID", "Site ID", "Status", "DM notes"],
        [24, 25, 16, 22, 17, 9, 14, 22, 46, 36, 26, 26, 24, 40],
    ),
    "Households": (
        ["Household ID", "Name", "Location", "District", "Home", "Daily concern", "Status"],
        [26, 25, 16, 22, 25, 64, 24],
    ),
    "Sites": (
        ["Site ID", "Name", "Location", "District", "Type", "Point of contact", "NPC ID", "Status"],
        [26, 37, 16, 22, 20, 25, 24, 24],
    ),
    "Relationships": (
        ["Relationship ID", "Location", "Person A", "Relationship", "Person B", "NPC A ID", "NPC B ID", "Status"],
        [26, 16, 25, 21, 25, 24, 24, 24],
    ),
    "Local threads": (
        ["Thread ID", "Location", "District", "Type", "Situation", "Next beat", "Lead NPC ID",
         "Other NPC ID", "Site ID", "Progress", "Status", "DM notes"],
        [26, 16, 22, 20, 56, 56, 24, 24, 26, 17, 24, 40],
    ),
    "Character sheets": (
        ["NPC ID", "Name", "Role", "Armor class", "HP", "Speed", "STR", "DEX", "CON", "INT", "WIS", "CHA",
         "Skills and saves", "Actions and traits", "Gear", "Portrayal notes"],
        [24, 25, 22, 15, 9, 12, 9, 9, 9, 9, 9, 9, 29, 40, 25, 40],
    ),
}


def neighborhood(slug, location, number, rows):
    rng = random.Random(f"illandor-population-v1/{slug}/{number}")
    prefix = f"{slug}-{number:03}"
    town = location["name"]
    district = location["districts"][(number - 1) % len(location["districts"])]
    project = location["projects"][(number - 1) % len(location["projects"])]
    if number > len(location["districts"]):
        district = f"{district}, block {(number - 1) // len(location['districts']) + 1}"
    status = "Provisional"
    inn = f"{prefix}-inn"
    shop = f"{prefix}-shop"
    school = f"{prefix}-school"
    works = f"{prefix}-works"
    inn_name = f"The {rng.choice(['Copper', 'Quiet', 'Bent', 'Painted', 'Silver', 'Mossy'])} {rng.choice(['Lantern', 'Oar', 'Kettle', 'Key', 'Bridge', 'Bell'])}"
    shop_type, trade = rng.choice(SHOPS)
    school_name = f"{district} School"
    surnames = [f"{start}{end}" for start in ("Alder", "Ash", "Brook", "Cinder", "Fern", "Flint", "Reed", "Stone", "Willow", "Wren")
                for end in ("bank", "brook", "croft", "field", "ford", "hall", "hill", "mere", "ward", "well")
                if start.lower() != end]
    family_names = rng.sample(surnames, 4)
    peoples = [rng.choice(location["peoples"]) for _ in family_names]
    people = {}
    used_names = set()

    def person(key, family, role, site_id, site_name, child=False, independent=False, note=""):
        race = peoples[family]
        possibilities = [name for name in NAMES[race].split() if (name, family) not in used_names]
        given = rng.choice(possibilities)
        used_names.add((given, family))
        name = f"{given} {family_names[family]}"
        npc_id = f"{prefix}-{key}"
        minimum, maximum = AGES[race][int(child)]
        if key in {"keeper", "books", "merchant"}:
            minimum += AGES[race][1][1]
        traits = rng.choice(CHILD_TRAITS if child else TRAITS)
        people[key] = (npc_id, name)
        rows["NPCs"].append([npc_id, name, town, district, race, rng.randint(minimum, maximum), "Child" if child else "Adult",
                             role, traits, site_name, "" if independent else f"{prefix}-h{family}", site_id, status,
                             note])

    shop_name = f"{family_names[1]} {shop_type}"
    person("keeper", 0, "Innkeeper", inn, inn_name, note="Husband of the inn bookkeeper")
    person("books", 0, "Inn bookkeeper", inn, inn_name, note="Wife of the innkeeper")
    person("child1", 0, "Pupil", school, school_name, child=True)
    person("child2", 0, "Pupil", school, school_name, child=True)
    person("merchant", 1, trade.title(), shop, shop_name)
    person("pupil", 1, "Pupil", school, school_name, child=True)
    person("teacher", 2, "Teacher", school, school_name)
    person("foreman", 3, "Public works foreman", works, project)
    person("crew", 3, "Works crew member", works, project, independent=True)
    person("apprentice", 2, f"Apprentice {trade}", shop, shop_name, independent=True)

    concerns = [
        "Needs someone to cover the inn counter on school meeting day.",
        "Balancing early deliveries with getting a child to lessons.",
        "Making room at the kitchen table for pupils who need help with reading.",
        "Trying to finish the public works job before the next market day.",
    ]
    for index, surname in enumerate(family_names):
        rows["Households"].append([f"{prefix}-h{index}", surname, town, district,
                                   f"{surname} home", concerns[index], status])

    for site_id, name, kind, key in [
        (inn, inn_name, "Inn", "keeper"), (shop, shop_name, "Shop", "merchant"),
        (school, school_name, "School", "teacher"), (works, project, "Public works", "foreman"),
    ]:
        npc_id, contact = people[key]
        rows["Sites"].append([site_id, name, town, district, kind, contact, npc_id, status])

    links = [
        ("keeper", "Spouse of", "books"), ("keeper", "Parent of", "child1"), ("keeper", "Parent of", "child2"),
        ("books", "Parent of", "child1"), ("books", "Parent of", "child2"), ("child1", "Sibling of", "child2"),
        ("merchant", "Parent of", "pupil"), ("child1", "Classmate of", "pupil"), ("child2", "Classmate of", "pupil"),
        ("teacher", "Teaches", "child1"), ("teacher", "Teaches", "child2"), ("teacher", "Teaches", "pupil"),
        ("keeper", "Neighbor of", "merchant"), ("merchant", "Mentors", "apprentice"),
        ("foreman", "Supervises", "crew"),
    ]
    for index, (a, relation, b) in enumerate(links):
        a_id, a_name = people[a]
        b_id, b_name = people[b]
        rows["Relationships"].append([f"{prefix}-r{index:02}", town, a_name, relation, b_name, a_id, b_id, status])

    dispute, next_beat = DISPUTES[(number - 1) % len(DISPUTES)]
    rows["Local threads"].extend([
        [f"{prefix}-t1", town, district, "Neighbor dispute", dispute, next_beat,
         people["keeper"][0], people["merchant"][0], inn, "Open", status, ""],
        [f"{prefix}-t2", town, district, "Public works", project + ". The crew needs materials delivered.",
         "On the next workday, the foreman checks stock and revises the schedule.", people["foreman"][0],
         people["crew"][0], works, "Planned", status, ""],
        [f"{prefix}-t3", town, district, "School life", "The class is planning a neighborhood survey.",
         "At the next lesson, pupils choose someone nearby to interview.", people["teacher"][0],
         people["pupil"][0], school, "Open", status, ""],
    ])


def make_rows(locations, selected, target):
    rows = {name: [] for name in SCHEMA}
    if "fallbrook" in selected:
        rows["NPCs"].append(["fallbrook-clover-venn", "Clover Venn", "Fallbrook", "Muster Square", "", None, "Adult",
                             "Watch sergeant", "Dry humor; remembers what people volunteer for", "Muster Square",
                             "", "", "Established campaign", "Male. Leads the muster and guides the first rescue."])
        rows["Character sheets"].append(["fallbrook-clover-venn", "Clover Venn", "Watch sergeant"] +
                                        [None] * 12 + ["Practical; asks what the crew needs him to hold."])
    for slug in selected:
        location = locations[slug]
        for number in range(1, (target or location["blocks"]) + 1):
            neighborhood(slug, location, number, rows)
    return rows


def write_workbook(path, rows):
    workbook = load_workbook(path) if path.exists() else Workbook()
    if not path.exists():
        workbook.remove(workbook.active)
    added = {}
    for index, (name, (headers, widths)) in enumerate(SCHEMA.items()):
        table_name = f"Population{index}"
        if name in workbook.sheetnames:
            sheet = workbook[name]
            actual_headers = [cell.value for cell in sheet[1]]
            if actual_headers[:len(headers)] != headers:
                raise ValueError(f"Unexpected column order on {name}. Keep the original headers to expand this workbook.")
        else:
            sheet = workbook.create_sheet(name)
            sheet.append(headers)
            sheet.freeze_panes = "C2" if name == "NPCs" else "B2"
            sheet.sheet_view.showGridLines = False
            sheet.sheet_properties.tabColor = "315547" if name == "NPCs" else "799388"
            sheet.row_dimensions[1].height = 23
            for number, width in enumerate(widths, 1):
                sheet.column_dimensions[get_column_letter(number)].width = width
        existing = {cell.value for (cell,) in sheet.iter_rows(min_row=2, max_col=1)}
        added[name] = 0
        for values in rows[name]:
            if values[0] in existing:
                continue
            sheet.append(values)
            existing.add(values[0])
            added[name] += 1
            sheet.row_dimensions[sheet.max_row].height = 32
            for cell in sheet[sheet.max_row][:len(headers)]:
                if isinstance(cell.value, str):
                    cell.data_type = "s"
                cell.font = Font(name="Arial", size=10, color="27372E")
                cell.alignment = Alignment(vertical="center", wrap_text=True)
        last_column = max(len(headers), sheet.max_column)
        ref = f"A1:{get_column_letter(last_column)}{max(sheet.max_row, 2)}"
        if table_name in sheet.tables:
            table = sheet.tables[table_name]
            table.ref = ref
            table.autoFilter.ref = ref
        else:
            table = Table(displayName=table_name, ref=ref)
            table.tableStyleInfo = TableStyleInfo(name="TableStyleMedium4", showRowStripes=True)
            sheet.add_table(table)
    if path.exists() and not any(added.values()):
        return added
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=path.parent, suffix=".xlsx", delete=False) as temp:
        staging = Path(temp.name)
    try:
        workbook.save(staging)
        staging.replace(path)
    finally:
        staging.unlink(missing_ok=True)
    return added


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT / "Illandor Population.xlsx")
    parser.add_argument("--location", action="append", help="Location key from locations.json. Repeat to select several.")
    parser.add_argument("--blocks", type=int, help="Total neighborhoods per selected location after expansion.")
    args = parser.parse_args()
    locations = json.loads((ROOT / "locations.json").read_text(encoding="utf-8"))
    selected = list(dict.fromkeys(args.location or locations))
    if args.blocks is not None and args.blocks < 1:
        parser.error("--blocks must be at least 1")
    for slug in selected:
        if slug not in locations or not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", slug):
            parser.error(f"Unknown or invalid location key: {slug}")
    added = write_workbook(args.output, make_rows(locations, selected, args.blocks))
    print(f"{args.output.resolve()} — " + ", ".join(f"{count} {name}" for name, count in added.items()))


if __name__ == "__main__":
    main()
