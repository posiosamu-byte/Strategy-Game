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
Foreign construction markers are visible only while at war with their owner.
Each state builds one project at a time, including city projects; later projects
wait in that state's queue and begin after the preceding project completes.
Projects in different states can proceed simultaneously.
Coastal states can build state ports, including states without cities; place
them near the coast. Completed ports and airports unlock ship and aircraft
recruitment in that state. Ground units, aircraft and ships share one
30-day-per-unit recruitment queue per state. If an airport or port is lost,
its completed unit waits until that facility is restored. Aircraft and ships
cost their listed price and 2% of that price per month in upkeep. They appear
on the map and in Military; their movement and combat systems are not connected
to the split-module map.
The adjusted direct income is an estimate after development and conscription,
excluding taxes and troop upkeep. Development can also increase other income.
State income is shared between its cities in proportion to their base and city
building income; taxes are shared by population. Non-player countries
use the default tax and conscription laws. HUD values are abbreviated, while
accounting uses whole euros; hover over the treasury or monthly net for the
exact amount. These values are game-balancing estimates, not real fiscal data.

## Warships

Build a port in a coastal city or under State construction in a coastal state,
even if it has no cities. Place state ports near the coast; ships based there
must rebase before the port can be moved. Select that state and open Recruit to
buy ships. Each ship costs money and crew manpower and has monthly upkeep. The six
ship types and their prices are balancing estimates. Click a ship on the map
to show its pulsing range around its base port, then click water within that
range to set its destination. The entire water route must stay within range.
Click an overlapping stack repeatedly
to cycle through its ships; press Escape to cancel selection. A pulsing dot
marks each moving ship's destination until it arrives. Ships move as game
days pass, retain their owner if the port is captured, and cannot capture land.
Open a completed port's icon and choose Manage ships to recall ships built in
that state or rebase a ship from another state. The destination port must be
reachable within the ship's current range. Ships dock on arrival, acquire the
new base and can be deployed from that port. Docked
ships still use crew and incur upkeep. The list shows each ship's status, speed,
crew, upkeep and combat statistics. Selling the last port
level or losing the port releases docked ships and cancels returns to it.
Routes avoid mapped land, but very narrow straits may not be navigable at the
current routing resolution. During a war, select a ship and click an enemy
coastal state with troops to send it to reachable water and bombard those
troops daily. Bombardment stops when the troops are destroyed, ownership changes,
peace is made, or the ship receives another order. Ships cannot capture land;
there is no return fire or enemy naval AI.

## Aircraft

Build an airport and use the state's Recruit tab to buy aircraft. Select an
aircraft on the map, then click within its pulsing base-range circle to fly.
A pulsing dot shows its destination; Escape cancels selection. The aircraft
stays at its destination until given another order. Open an airport's icon and
choose Manage aircraft to recall it, ground it on arrival, deploy it again, or
rebase it to another controlled airport within its current base range. Aircraft
and their crew continue to cost upkeep and manpower while grounded. Losing or
selling an airport releases grounded aircraft and cancels returns to it.

Transport aircraft can load up to five stationary ground units from their base
airport's state. With the aircraft stationary at its base, open the airport
icon, choose Manage aircraft, select a unit and quantity, and press Load.
Use Manage aircraft to drop them on controlled land or land
owned by a nation currently at war with you. Enemy landings use the existing
ground battle and capture system; an empty enemy state receives an infantry
defender for the landing. Embarked troops keep their health and continue to
use manpower and upkeep.

During a war, select a non-transport aircraft and click an enemy troop marker,
ship, or completed building within range. The aircraft flies to the target and
strikes it each game day until it is destroyed, leaves range, the war ends, or
the aircraft receives another order. Strikes damage troops and ships; buildings
lose a level per 2,000 damage, with partial damage shown in their details.
Aircraft never capture territory. There is no return fire, aircraft-to-aircraft
combat, or new enemy AI; enemy ships can be targeted when present.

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