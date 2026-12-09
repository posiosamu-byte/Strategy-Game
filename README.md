# Strategy-Game

## Run locally

Start the web app with Docker Compose:

```powershell
docker compose up
```

Then open [http://localhost:8082](http://localhost:8082). The root page opens the
nation-selection menu; choose a nation and select **Start campaign** to load the
map.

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