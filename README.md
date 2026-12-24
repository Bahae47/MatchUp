# MatchUp

Find a football match anywhere in Morocco. Browse the country, choose a city, then narrow the results by neighborhood when multiple neighborhoods have games. The organizer arranges the pitch independently and lists the time, location, cost per player and number of people already coming.

![Bachira, Isagi, Nagi and Rin playing football in the snow in Santa hats](assets/christmas.webp)

The seasonal banner is AI-generated Blue Lock fan art for this unofficial Christmas edition.

## Play with local accounts

Use Node.js 24. No extra packages or paid services are needed.

1. On Windows, double-click **Start MatchUp.cmd**. Alternatively, open a terminal in the MatchUp folder and run `node server.js`.
2. Keep the terminal open and visit [MatchUp on this computer](http://127.0.0.1:4317/).
3. Choose **Log in** → **Create account**. Enter a name, a test email and a unique test password of at least 12 characters. Registration signs you in immediately.
4. Join Atlas Arena and bookmark a different game. Check **My matches** and **Saved**.
5. Click your initials to log out. Create another player in a private window to see the updated count with separate bookmarks. Return to the first window and log back in to see your games again.
6. Stop the server with Ctrl+C. The database survives a restart.

Everyone using this local server shares one list of games. The organizer counts as a player and can cancel their own match. Returning to a window refreshes its results.

### Try a join request with two accounts

1. In a normal browser window, sign in as the organizer. Create a future 5v5 game with nine players including yourself.
2. In an InPrivate or incognito window, open the same local address. Sign in with a different test account, find that game and select **Request to join**. If prompted, choose a home city, position and skill level, then select **Save and continue**. A photo is optional. Check the preview for the same game and select **Send request**.
3. The count stays at 9/10. The applicant can withdraw from **My matches** or the bell under **Sent**.
4. In the organizer window, open the bell → **To review** or choose **Review requests** on the game. Select **View profile** to check each player's position, skill level, city and games played. Accept to fill the spot or decline to leave it free.
5. Switch back to the applicant and open the bell → **Alerts**. Accepted games also appear as confirmed in **My matches**. Alerts are in the app only. MatchUp checks for updates on focus and every 15 seconds while the page is visible and no form is open.

Player-created matches require approval. The server checks the saved profile before a request can be sent or accepted. For an older pending request with missing details, go to the bell → **Sent** → **Complete profile**. Sample games have no organizer, so **Join match** still gives instant entry. The offline demo also uses instant entry. Existing confirmed players keep their places after upgrading.

Pending requests wait if another applicant takes the last spot. The organizer can decline them or accept one if a player leaves. Withdrawing allows a fresh request. A declined request is final for that game. Unanswered requests expire at kickoff. If the host cancels, both confirmed players and pending applicants get an alert. The bell shows the latest 50 alerts.

### Balance two teams

1. In **My matches**, open **Balance teams** on a game you organized. To try it by yourself, create a 5v5 with ten players including yourself. This gives you nine guest slots.
2. Use **Complete my profile** if prompted. Open **Edit guests** to add any nicknames, positions and skill levels you know. Select **Save and balance**. These guests are already part of the starting count.
3. Check Team Green and Team Blue. **Copy teams** puts the venue, names and position codes on your clipboard so you can paste them into a group chat yourself.

Only the organizer sees the planner. It includes the organizer, the starting guests and accepted players. A pending request or bookmark never takes a spot. As the roster changes, the planner recalculates the teams.

#### How team balancing works

MatchUp uses **exhaustive search**. The [`balanceTeams` function](teams.js) tries every way to fill Team Green and assigns the remaining players to Team Blue. The teams have equal numbers, or Green gets one extra player if the count is odd.

**Why check every split?** Even a full 7v7 match has only 3,432 possible choices for Green. Checking them all guarantees the best score under the rules below. A faster approach that assigns one player at a time could miss a better split.

| Full match | Players to choose for Green | Splits checked |
| --- | --- | ---: |
| 5v5 | 5 of 10 | 252 |
| 6v6 | 6 of 12 | 924 |
| 7v7 | 7 of 14 | 3,432 |

Swapping Green and Blue counts as a second split. MatchUp keeps the first split with the lowest penalty.

| Priority | What the algorithm compares | Penalty for a gap of one |
| --- | --- | --- |
| 1. Goalkeepers | Number of goalkeepers on each team | 1,000 |
| 2. Skill | Total skill points on each team | 20 |
| 3. Outfield positions | Gaps in defender, midfielder and attacker counts, added together | 1 |

All differences are absolute. With up to 14 players, the weights ensure that each priority outweighs all lower priorities combined. For example, when two goalkeepers are available, each side gets one even if putting both together would equalize the skill totals.

Beginner is worth **1 point**, Intermediate **2** and Advanced **3**. Missing levels count as Intermediate. Players without a position still count toward team size and skill.

**Equal totals can hide different skill mixes.** Three advanced players and two beginners add up to 11 points. One advanced player and four intermediate players also add up to 11. If the positions match, the algorithm treats these lineups as balanced. A future improvement could break ties by spreading beginners and advanced players more evenly. The current score uses player and organizer estimates and does not track match performance.

Run `node --test tests/teams.test.js` to check [the balancing rules](tests/teams.test.js).

### Make your player card

If MatchUp is already running, stop it with Ctrl+C, start it again and refresh the page. The server adds the new tables to your existing database automatically. Keep your original database file.

1. Sign in and select your initials in the top right. Choose **Edit profile**.
2. Enter a name, home city, preferred position and skill level. An optional JPG, PNG or WebP up to 5 MB becomes a 224 × 224 thumbnail. Check the preview and choose **Save profile**.
3. Open your card again to see **Upcoming** and **Saved**. The counts include all cities, regardless of search filters.
4. After kickoff, games you hosted or joined appear in **Match history**. Check **I played** to count a game, or uncheck it to correct the total. A bookmark alone never counts. Sample games already deleted by older versions cannot be restored.

While a request is pending, the organizer sees your current name, photo or initial, home city, position, level and number of games marked played. Your email, bookmarks and detailed history stay private. Photos live inside the local database. Opening index.html directly runs the separate offline demo without accounts.

### How login works

The browser submits the form to the Node.js server. The server saves a salted scrypt password hash in SQLite. Logging in creates a seven-day session. The browser keeps a random session token in an HttpOnly cookie and the database keeps a digest of that token. Logging out removes the session.

This is a local learning project. It listens only on the loopback address. Email verification and password recovery are not implemented. Use test details. Keep `database/matchup.sqlite` and its companion files private. Git ignores them. Use the supplied server to serve the project because a generic static file server could expose the database.

## Try the offline demo

Open **index.html** in a browser. No installation is required. The fixtures and venues are fictional. Times use the device's local clock.

1. Choose Fès and find Atlas Arena. Eight players have signed up for 5v5.
2. Click **Join match**. You should now see nine players and one open spot.
3. Select **My matches**, then **Leave match**. Return to **Find matches** and check the original count.
4. Bookmark a game and open **Saved**. Creating a match works too. Count yourself in the starting group.
5. Switch between Rabat and Fès. Both have an Agdal neighborhood. Each search stays within the selected city.
6. Create a future game by choosing a city from the same list used on player cards. The search filter lists only places with upcoming games. Choose **All Morocco** to look across cities.
7. Try the day, format and level filters. Switch to list view to compare prices or see the games with the most open spots first.

The demo starts with 18 games in 11 cities. The football and pitch images were generated for this prototype. They do not document actual venues.

Changes are stored in this browser when it allows local storage. Switching browsers, moving the file or using a different address can give you a fresh demo. No messages, reservations or payments are sent.

## Learn one rule

Open **matches.js** and find `spotsLeft`. A function is a named piece of code that performs a job. Here its input is one game and its result is the number of free spots.

```js
function spotsLeft(match) {
  return match.size * 2 - match.players;
}
```

For 5v5, each side has 5 places. That gives 5 × 2 = 10 places. Subtract the 8 current players to get 2. Try predicting the answer for 6v6 with 9 players, then look at Saïss Football Club.

## Where to edit

| File | Purpose |
| --- | --- |
| index.html | Page, navigation and form |
| styles.css | Layout, colors and phone sizes |
| matches.js | Shared city list, sample data and joining rules |
| app.js | Buttons, cards, filtering and local storage |
| server.js | Local HTTP server and API routes |
| accounts.js | Registration, password checks and sessions |
| games.js | Shared matches, signups and bookmarks |
| requests.js | Request permissions, decisions and notifications |
| inbox.js | Request preview, review cards, outgoing requests and alerts |
| teams.js | Team balancing, guest editor and copying the lineup |
| tests/teams.test.js | Checks for balanced numbers, skill levels and positions |
| player-card.js | Card preview, photo cropping, editing and history |
| profiles.js | Profile validation, storage and attendance checks |
| database/local.sql | SQLite tables created on startup |
| tests/accounts.test.js | HTTP tests with temporary accounts |
| tests/matches.test.js | Automated checks of the joining rules |
| database/schema.sql | Proposed PostgreSQL tables for later |

For your first edit, change “Find your” in the h1 in index.html to “Choose your”. Save the file and refresh your browser.

## Development

Run `node --test` in the project folder. These tests use separate databases and leave your own account data alone.

Icons from [Lucide](https://lucide.dev/). See [license](assets/lucide-LICENSE.txt).
