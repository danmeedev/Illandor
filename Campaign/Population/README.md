# Illandor population

Start in **Illandor Population.xlsx → NPCs**. Filter Location and then District, Role, or Site ID. The other tabs trace households, jobs and school ties. Search the ID across tabs when names repeat. Use **Local threads** to see what people are doing between sessions and change the Progress, Next beat, and DM notes as play advances. For recurring NPCs, add a row to **Character sheets** using the same NPC ID. The sheet leaves stats and abilities open for the table’s modified 5e rules.

The roster starts with Fallbrook, Valencog, Kingsport, and Mas Kul Fa’. The settlement names come from current geography and the Illandor map. Clover Venn comes from the campaign’s first session. Generated people, demographics, ages, businesses, schools, district names, and public projects are provisional. Age ranges are generator defaults. When a person comes into play, update their Status and notes to reflect what was established at the table.

## Grow the roster

From the workspace root, with Python and openpyxl available and the workbook closed:

```powershell
python Campaign/Population/build_population.py --location fallbrook --blocks 15
```

That brings Fallbrook to 15 neighborhood groups, including the four already in the starter workbook. Each group adds ten people, four households, four sites, and three local threads. Run the same command again and existing IDs are skipped. To add another town, give it a permanent key in `locations.json` and set its name, districts, projects, and weighted list of peoples. Use one project per district. The generator derives stable IDs from the location key and neighborhood number.

Keep exported NPC IDs intact. You can edit names, details, and statuses in the workbook before extending it. Existing rows stay as edited. When renaming someone, also update their display name in the relationships or sites where it appears. The matching IDs remain the same. Close the workbook before extending it. Use `--output` with a different path to create a separate roster.

The starter pattern connects an inn household, another family, a shop, a school, and a public works crew. Expand only the districts you expect to use. Vary the generated setups in play as people take on more importance.
