# Strategy-Game

## Run locally

Start the web app with Docker Compose:

```powershell
docker compose up
```

Then open [http://localhost:8082](http://localhost:8082). The root page opens the
nation-selection menu; choose a nation and select **Start campaign** to load the
map.

## Ground combat

Recruit infantry, motorized infantry, tanks, artillery, self-propelled artillery,
and anti-aircraft units from a controlled state. Units retain their health and
move over time according to their speed. Every recruited unit also has a monthly
upkeep cost, deducted alongside the next monthly treasury payment. The HUD shows
gross monthly income, upkeep, and net monthly income under the treasury.

Enemy capitals begin with visible garrisons, and undefended enemy states raise a
local infantry garrison when attacked. A hostile march stops at the border and
resolves one combat round per game day. Multiple troop types in the same attack
participate as one stack, with green health bars displayed above their map
icons.

At 10% health, the attacking stack stops and remains in friendly territory.
Defenders at 10% retreat one adjacent state; if no friendly state is available,
they are destroyed. Attackers cross into the state only after every enemy unit
has retreated or been destroyed. Battle results appear as a map notification,
while enemy troop markers can be inspected without allowing their management.
Equal-strength defensive stacks receive a strong defensive bonus and become more
entrenched during longer battles.

## National laws

Select the controlled nation's flag to open the laws screen. Conscription can be
set to 1%, 3%, 5%, 10%, 20%, or 40% of controlled population; each level sets
the total manpower pool, and higher levels increasingly reduce production.
Recruiting consumes the manpower requirement shown on each unit. Troops outside
combat regenerate health daily, spending manpower to do so; spent manpower only
refills when the conscription law is changed.

Peace: white peace is always available during a war, while force demands require
at least 80% enemy surrender progress.

Taxation can be set to 10%, 15%, 20%, 25%, 30%, or 40%, with higher brackets
producing more monthly revenue per 100,000 controlled people. The default laws
are 3% conscription and 20% taxation.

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