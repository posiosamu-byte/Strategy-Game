# Strategy-Game

## Run locally

Start the web app with Docker Compose:

```powershell
docker compose up
```

Then open [http://localhost:8082](http://localhost:8082). The root page opens the
nation-selection menu; choose a nation and select **Start campaign** to load the
map.

## Construction

Select an owned state or city and open **Construction**. Buildings cost money
up front and finish after the listed number of game days. A state's
development bonus also increases its building income.

- **Nuclear power plant** (state): €2,500 and 45 days for the first level;
  adds €350 monthly income per level, up to three levels.
- **Commercial district** (city): €700 and 20 days for the first level;
  adds €125 monthly income per level, up to five levels.
- **Hospital** (city): €900 and 25 days for the first level; reduces the
  city's expected daily deaths by 5% per level, up to five levels.

The cost of each further level increases by the first-level cost. Buildings
remain in their state or city when its ownership changes and are cleared on
game reset.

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