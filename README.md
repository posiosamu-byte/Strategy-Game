# Strategy-Game

## Run locally

Start the web app with Docker Compose:

```powershell
docker compose up
```

Then open [http://localhost:8082](http://localhost:8082). The root page opens the
nation-selection menu; choose a nation and select **Start campaign** to load the
map.

The `main` branch is also deployed to GitHub Pages with `.github/workflows/pages.yml`.

## Economy

Each nation starts with €1.5 million, distributed among its cities by population.
The national treasury is the sum of all funds in currently controlled cities
and states. Construction, recruitment and upkeep are paid proportionally from
those funds. Capturing a state transfers its city funds and any state funds;
other enemy funds remain with the enemy. Cityless states hold their building
income in a state account.

On the first of each month, every nation receives its city and building income
and population-based tax revenue, then pays troop upkeep (up to its available
funds). Basic city and tax income is small; buildings are the main way to grow
income. Farms produce €20k and factories €50k per month per level before
development and conscription modifiers. Buildings can be upgraded to level 10;
their construction screen shows their base monthly production and upgrade cost.
State income is shared between its cities in proportion to their base and city
building income; taxes are shared by population. Non-player countries
use the default tax and conscription laws. HUD values are abbreviated, while
accounting uses whole euros; hover over the treasury or monthly net for the
exact amount. These values are game-balancing estimates, not real fiscal data.

## Adding a formable nation, decision, and event

1. Add the nation’s name, color, flag tag, and core nation IDs to
   `src/formable_nations.js`. Core IDs must exist in `src/map/country.js`, and
   each must have at least one region whose `core` matches that ID.
2. Add a decision panel under `src/nation_control/` and connect it through
   `src/nation_control/control.html`. The panel sends a `nation-control-action`
   message; `src/app.js` must publish its eligibility/progress state and validate
   the action before changing the game.
3. Define the event in its own `src/news/` script using a unique `window` name,
   load that script in `src/map/Map.html` before `app.js`, and call
   `showSuperEvent` after the decision succeeds.
4. Put the event’s video and music files in `src/news/` using the paths declared
   by the event. Without those files, the event text can still display, but its
   media will be unavailable.