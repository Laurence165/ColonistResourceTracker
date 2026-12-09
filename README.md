An unofficial Chrome extension that estimates each player's resource hand from the visible Colonist.io game log. The React side panel shows the player roster, in-game colors, and resource counts.
Run locally
1. Run npm install and npm run build.
2. Open chrome://extensions, enable Developer mode, and select Load unpacked.
3. Select the build output folder containing manifest.json (typically dist/).
4. Refresh the Colonist tab, open a game from the start, and click the extension icon to open the side panel.
How it works
The content script watches the rendered game log and updates per-tab counts for events such as resource gains, builds, trades, discards, and steals. The panel reads the counts from Chrome extension storage. The tracker can keep reading new log entries while the side panel is closed.
Limits
Counts are estimates based on the log. Hidden steals create uncertainty, and a Monopoly entry can show the total taken without showing what each opponent lost. 

The tracker must see the first log in order to start tracking a game. Scroll up to the top of the log and keep the scroller at the newest log in order for the tracker to be accurate.