# MatchUp

Find a football match anywhere in Morocco. Browse the country, choose a city, then narrow the results by neighborhood when multiple neighborhoods have games. The organizer arranges the pitch independently and lists the time, location, cost per player and number of people already coming.

![Bachira, Isagi, Nagi and Rin playing football in the snow in Santa hats](assets/christmas.webp)

The seasonal banner is AI-generated Blue Lock fan art for this unofficial Christmas edition.

## Try the demo

Open **index.html** in a browser. No installation is required. The fixtures and venues are fictional. Times use the device's local clock.

1. Choose Fès and find Atlas Arena. Eight players have signed up for 5v5.
2. Click **Join match**. You should now see nine players and one open spot.
3. Select **My matches**, then **Leave match**. Return to **Find matches** and check the original count.
4. Bookmark a game and open **Saved**. Creating a match works too. Count yourself in the starting group.
5. Switch between Rabat and Fès. Both have an Agdal neighborhood. Each search stays within the selected city.
6. Create a future game in any Moroccan town, even one outside the suggestions. The city menu lists places with upcoming games. Choose **All Morocco** to look across cities.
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
| matches.js | Sample data and joining rules |
| app.js | Buttons, cards, filtering and local storage |
| tests/matches.test.js | Automated checks of the joining rules |
| database/schema.sql | Proposed PostgreSQL tables for later |

For your first edit, change “Find your” in the h1 in index.html to “Choose your”. Save the file and refresh your browser.

## Development

With Node.js 22 or newer, run `node --test` from the project folder to check the rules. An optional local preview uses `node server.js` and http://127.0.0.1:4317. Stop it with Ctrl+C.

## Next step

Two people on different computers currently see separate copies. A Spring Boot server and PostgreSQL database will let them share games. A player will send a request and the organizer will accept it if space remains. The current demo adds you immediately. The planned database has players, matches, join requests and bookmarks. It is not connected yet.

Icons from [Lucide](https://lucide.dev/). See [license](assets/lucide-LICENSE.txt).
