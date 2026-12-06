# Illandor DM Console

From the campaign workspace root, run:

```powershell
python -m http.server 8765 --bind 127.0.0.1 --directory Campaign/DM-Console
```

Open [the console](http://localhost:8765/) in desktop Chrome, and use the same browser profile and address each week. The console records the default microphone. Allow microphone access when prompted. Check that the mic can hear the whole table, including quieter players. Live transcription depends on the browser's speech service and may use an online recognizer. With live transcription turned off, the console still records audio and accepts typed entries.

## During play

1. Add the players and their characters to the roster. Set current XP, gear, and notes as needed.
2. Start a session and click **Start recording**. Finalized lines are saved as they arrive. **Add a transcript line** lets you enter a correction or fill a gap.
3. Run the game as usual. The console watches for likely clues, decisions, outcomes, loot, and XP in the transcript. For example, “We agreed to return to the landing” can become a decision note. “Rowan earns 25 XP” can become an award if Rowan matches a roster character and the transcript contains the number as digits.
4. Optionally turn on **DM focus** while narrating and turn it off when you're done. Transcript lines received in that span are marked, and narration can be suggested even without the usual clue or outcome phrasing. Everyone in range of the microphone can still be picked up.
5. Use **Stop** before closing. Review suggestions using **Apply** or **Dismiss** and update the current location and open threads. **New session** keeps the campaign roster and game state and starts a fresh transcript and log.

Use **Find in transcript** and **Edit line** to fix names or context. Transcript corrections leave reviewed notes and XP decisions intact. Use **Edit note** on a suggested note to clarify it before approval. **Export DM recap** downloads the approved log, location, open threads, and roster as Markdown. Starting a new session snapshots the previous session’s state and roster for later recaps.

## Records

**Open compendium** opens a separate tab so a session can stay open. Search or filter the lore there. Use **Player view** to preview shareable entries or **Download handout** to send an individual text file to a player. The server is local to your computer. Share the handout downloads and keep the DM console local. The [source review](../Compendium-Source-Review.md) records continuity decisions behind the entries.

Campaign metadata, transcripts, and notes stay in local browser storage. Audio clips are stored in IndexedDB in the same browser profile. Select a clip to play it or export it individually. The campaign JSON contains the roster, game state, logs, and transcripts and can be imported into another profile. Its recording references point to audio in the original profile, so keep the audio exports alongside it.

**Open game table** opens the [separate Illandor Table server](../Engine/README.md). Use that server for player inventories and mechanical XP or HP. The DM Console roster and session recap are separate records.

Speech is transcribed as a single mic feed. Suggestions use rules on individual transcript lines. They can miss facts, pick up jokes, or lack context. XP changes require approval. Use manual notes for speaker attribution, proper names, and facts the transcript missed. If live transcription fails while the audio recorder is running, the console keeps capturing audio and reports the interruption.
