# Strategy-Game

## Run locally

Start the web app with Docker Compose:

```powershell
docker compose up
```

Then open [http://localhost:8082](http://localhost:8082). The root page opens the
nation-selection menu; choose a nation and select **Start campaign** to load the
map.
Starting a campaign fades the menu to the map, then zooms toward the selected
nation, including when reduced motion is enabled. Dragging or zooming manually
stops the automatic camera movement.

The map fills the available viewport; drag it to reach areas outside the
current view. Use the zoom controls or mouse wheel to zoom, and the home button
to return to the default view.
Captured states immediately take their new owner's map color. Country labels
follow their remaining territory and disappear once no states remain.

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
their construction screen shows their base monthly production, total direct
income earned and upgrade cost. Total income is recorded at monthly payouts
after development and conscription modifiers, excluding taxes and troop upkeep;
rounded payouts are allocated proportionally. The total follows the building
through upgrades and ownership changes, and resets when its last level is sold
with no construction in progress.
For a new state or city building, choose a point inside its state on the map;
cancel placement without paying if needed. Its icon shows its completed level
and construction progress. Additional levels share that location. Select the
icon to inspect its effects and income, upgrade it, sell its most recently
purchased completed level for 40% of its original price, or move the building
within its state for €500k. Only completed levels can be sold; moving or
selling requires ownership. Placement and movement are charged only after a
valid map location is selected.
Each state builds one project at a time, including city projects; later projects
wait in that state's queue and begin after the preceding project completes.
Projects in different states can proceed simultaneously.
The adjusted direct income is an estimate after development and conscription,
excluding taxes and troop upkeep. Development can also increase other income.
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
   message; `src/modules/events.js` must publish its eligibility/progress state and validate
   the action before changing the game.
3. Define the event in its own `src/news/` script using a unique `window` name,
   load that script in `src/map/Map.html` before `app.js`, and call
   `showSuperEvent` after the decision succeeds.
4. Put the event’s video and music files in `src/news/` using the paths declared
   by the event. Without those files, the event text can still display, but its
   media will be unavailable.