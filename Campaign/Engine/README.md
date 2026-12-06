# Illandor Table

The DM and players use separate screens connected to one game record. This playtest starts with three demo seats at Wharf Road and follows [The Wharf Closure](../Kingsport-Opening.md). The [DM Console](../DM-Console/README.md) still handles recording and transcription.

## Start on one computer

From the workspace root, run:

~~~powershell
python -B Campaign/Engine/server.py
~~~

Open the **DM screen** link printed by the server. Expand **Player seat links** and open all three in separate tabs, one per player. A seat link lets anyone who has it play that character. Keep the DM link to yourself. The record saves after every successful action. The terminal prints its location.

## Use the laptops

Run this instead on the DM’s computer, with the laptops on the same trusted local network:

~~~powershell
python -B Campaign/Engine/server.py --host 0.0.0.0
~~~

Open the printed DM link and give each player their own link from **Player seat links**. If those links show the wrong network address, substitute the DM computer’s local IPv4 address before sharing them. If Windows Firewall prompts, allow the server on the private network where you play. Keep the server on your local network. It uses HTTP and seat keys and is designed for playtests at the table.

You can add seats from the DM screen. The included locations are Wharf Road, the Bent Lantern, Brookwell General Store, and the private berth. One encounter runs at a time. Split-off players can keep submitting actions in their own scenes. Player stats and conditions are free text. The DM applies mechanical changes to HP, XP, and coin, and can add or remove items.

## Manage an encounter

Open **Create room** under **Players and locations** to add a place during play. Enter a name and, optionally, one quick-action button per line. The room is saved with the campaign and appears in the destination, encounter, and shop menus. Players can still use the free-text action box when a room has no quick actions.

- Choose the location and uncheck anyone sitting out before you call for initiative. Use **Manage players** to add or remove characters during setup or play. To add a player during combat, enter their initiative total. Remove a character from the encounter before moving their seat elsewhere.
- Add enemies during setup or combat. Set max HP and optionally starting HP. Use a signed **HP change** for damage or healing, or open **Edit enemy** to change the name, current and maximum HP, initiative, or private notes. At 0 HP, the enemy stays on the list until you remove it.
- Initiative corrections take effect at the start of the next round. New combatants are inserted without changing whose turn it is. If they enter above the current turn in initiative, they first act next round. Removing the current combatant advances to the next one.

## Three-player rehearsal

1. **Rowan** edits their sheet. Send Rowan and **Ivy** to the general store and send **Moth** to the Bent Lantern.
2. Add one piece of **ridiculous ceremonial chalk** to the store for 2 gp. Let Ivy buy it and Rowan buy rope. Check that only the shoppers’ coin, stock, and inventory change. Moth can buy breakfast at the inn and remove it after eating it.
3. Moth tries to get testimony from a goose. Deny the action, then let Moth talk to Lark and send Moth the new delivery address privately. Check the other seats for comparison.
4. Move all three players to the private berth. Call for initiative and have the players enter **22, 14, and 8** in any assignment. Add **Rusk Pell at 17** while the players enter their numbers.
5. Have Rowan queue “Tie the cart to a bollard.” Ask for Athletics and enter a physical-dice total. Ivy can queue a chalk inspection order. Approve, deny, or ask for a roll as you see fit. Begin the encounter, resolve each action on its turn, and advance through Rusk’s turn yourself. Moth can withdraw a proposed action and submit a different one.
6. End the encounter. Award XP, adjust damage, or give somebody a goose feather. Refresh the screens and check that the records carry over.

Run the same rehearsal against an isolated temporary server with:

~~~powershell
python -B Campaign/Engine/playtest.py
~~~
