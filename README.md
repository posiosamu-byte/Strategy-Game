# Warfront

## Run locally

Start the web app with Docker Compose:

```powershell
docker compose up
```

Then open [http://localhost:8082](http://localhost:8082). The root page opens the
main menu; select **Go to country choosing**, choose a nation and select
**Start campaign** to load the map.
Starting a campaign fades the menu to the map, then zooms toward the selected
nation, including when reduced motion is enabled. Dragging or zooming manually
stops the automatic camera movement.

Temporary game notifications fade after five seconds at the bottom of the map.
Use **Settings** in the in-game menu to toggle pop-up notifications or country names.
These preferences are saved in the browser. Audio is currently disabled.

### LAN multiplayer

Up to five players can play separate nations in a turn-based LAN room. On the
host computer, run `docker compose up --build` and find its local IPv4 address
with `ipconfig`. Everyone on the same network opens `http://HOST-IP:8082`,
chooses **LAN multiplayer** in the main menu, and selects a different nation.
The host creates a room, shares its code, and starts the game after everyone
joins. Allow port 8082 through the host's firewall if necessary.

Only the active player can give orders, and game time is paused during turns.
Select **End turn** to hand the shared world to the next player. After every
player has finished a turn, the game advances exactly 14 days at 2× speed
before the next round starts. Keep the host tab open: rooms are
temporary, close when the host disconnects, and are lost if the server restarts.
A disconnected player can return in the same browser tab, but unsubmitted
actions are lost on reload. Everyone must return for their turns; there is no
skip-player control. LAN games require the Node API,
are separate from single-player saves, and do not work on GitHub Pages. Use a
trusted network.

For GitHub Pages, set **Settings → Pages → Build and deployment → Source** to
**GitHub Actions**. The Pages workflow deploys `src` when changes are pushed
to `main`; the site is available after that workflow succeeds.

The map fills the available viewport; drag it to reach areas outside the
current view. Use the zoom controls or mouse wheel to zoom, and the home button
to return to the default view.
Press Escape to open the game menu and pause the campaign. Resume, return to
nation selection with **Reset game**, or leave for the main menu. Escape first
closes an open panel or cancels an active placement or support order.
The game menu's **Save game** opens account and save management. Create an
account or sign in to save; the main menu's **Manage saves** lists, loads and
deletes your campaigns. Accounts can hold up to 20 saves. Passwords are
server-side scrypt hashes and sessions use HTTP-only, same-site cookies.
Use HTTPS when exposing the service beyond a trusted local network.
Older saves with unsupported conscription levels or lost war-goal selections
cannot be loaded. For older wars without territory history, the current
territory becomes the baseline for white-peace decisions.
Captured states immediately take their new owner's map color. Country labels
follow their remaining territory and disappear once no states remain.

## Diplomacy and alliances

Select any foreign state to propose or end a defensive alliance, regardless of
distance. Both nations must be at peace and cannot have a war goal against each
other. Cancel an existing war goal in diplomacy first. AI acceptance is more
likely when the proposer has more ground troops or the recipient has a stronger
non-allied neighbor; transported ground troops count too.
Select **Alliances** at the bottom of the control panel to see the selected
nation's defensive partners and their flags; with no selection, it shows yours.
Allies cannot declare war on each other. When a nation is attacked, its direct
allies automatically join the defending side, including the player. Ending an
alliance does not remove a nation from a war already underway. Peacemaking ends
the whole war for both sides. A declaration is rejected if the defender's
allies would conflict with existing alliances or wars.

AI nations can propose alliances worldwide, including to the player. A player
receives a popup to accept or decline; game time stops until they respond, and
unanswered proposals are saved. AI wars remain limited to neighbours. Each year
there is a 25% chance of one AI alliance attempt. Each month there is a 50%
chance of one AI war-justification attempt. An AI can justify against only
one neighbour at a time; it spends 90 days preparing and chooses either all of
that neighbour's border states or full annexation. An AI attacker enforces its
goal once the defender reaches 80% surrender. Surrender progress is based half
on original cities and half on original core states controlled by the opposing
side. Within the city half, the capital counts for half and the other cities
share the remainder; if a nation has only one category, that category counts
for all progress. Select an enemy flag at the bottom of the map to open peace
options and surrender progress for that opponent. You can surrender at 50%
progress. After one year, a primary AI
combatant that has not lost more starting states to the enemy than its side has
captured makes white peace. White peace retains occupied territory. Defending AIs
do not enforce territorial demands.

## Country rankings

Open Country rankings below the national flag to compare all nations. Sort by
controlled population, monthly net income, completed building levels, annualized
gross GDP (12 times current monthly income before upkeep), or ground units,
including transported troops. Construction and recruitment still in progress
are excluded. Rankings update while open; income is an estimate based on current
laws and assets, not a record of past payments.

## Economy

Each nation starts with €1.5 million, distributed among its cities by population.
The national treasury is the sum of all funds in currently controlled cities
and states. Construction, recruitment and upkeep are paid proportionally from
those funds. Capturing a state transfers its city funds and any state funds;
other enemy funds remain with the enemy. Cityless states hold their building
income in a state account.

On the first of each month, every nation receives its city and building income
and population-based tax revenue, then pays all troop upkeep; an insufficient
treasury can go into debt. Construction and recruitment still require enough
available money. Every capital starts with a level-one bank. At your controlled
capital, click anywhere on the Money panel to open the detailed budget and loan
window. It breaks down income by source and upkeep by unit type. Loans are
available there up to €500k per bank level, accrue 1% interest each game month,
and can be repaid manually. The window shows the exact debt and unpaid interest;
repayments cover accrued interest before reducing principal.
Tax revenue is 11 times its previous value. Corporate tax adds the
selected percentage of completed state and city building income as revenue,
after development and before the conscription income penalty. It is calculated
and rounded per state; city income and population tax are excluded. Each corporate
tax level above 0% adds 5% to purchase and building-move costs. Taxation at
15% or below has no manpower penalty; each higher taxation level subtracts
one percentage point from the conscription rate, to a minimum of 0%. For example,
1% conscription with 20% taxation provides no manpower. Conscription levels
are 1%, 2%, 3%, 5%, 10% and 15%, with respective income penalties of 0%,
0%, 0%, 15%, 36% and 57%. The default corporate tax is 0%.
Purchases and building moves cost twice their former base prices, before
corporate tax and any barracks discount; upkeep is unchanged.
AI countries use the same national treasuries, monthly income and upkeep. Their
quarterly building attempts choose affordable projects and pay the normal
construction or upgrade price, with the normal construction time and queue.
Each AI country still starts with one free factory in its capital or a fallback
state.
Basic city and tax income is small; buildings are the main way to grow income.
Farms produce €20k and factories €35k per month per level before
development and conscription modifiers. Solar power plants cost €600k per level
at 0% corporate tax, including upgrades. Buildings can be upgraded to level 10;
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
within its state for €1m at 0% corporate tax. Only completed levels can be sold; moving or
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
cost their displayed purchase price and have unchanged monthly upkeep. Select them
individually in Military or select a group by clicking its map marker. Aircraft
and ship markers show a health bar; grouped markers show their combined health.
Aircraft and ships use their own movement and attack orders; merge and frontline
orders apply only to ground units.
Regular infantry has higher defence than airborne or motorized infantry, which
trade it for deployment options or speed. Artillery hits hardest but has weak
defence; self-propelled artillery trades firepower for mobility and protection.
Tanks combine high attack with stronger defence and durability.
Defending ground troops retreat to friendly territory rather than joining the
capturing nation. If surrounded, they fight until destroyed. Peace-deal
territory transfers move surviving troops to remaining friendly states; troops
with no territory left after full annexation are removed.
Ground marches and land attacks take three times their former travel time.
Ground troops can transfer instantly between owned ports or between owned
airports, including as part of a longer land journey. Transfers do not require
transport units; other water crossings and airborne landings still do.
Ships travel at half their former speed.
The experimental national events cards sit at the bottom right of the map.
A new event arrives 6–12 calendar months after the previous decision, never on
the first of a month. The standard option costs the greater of €250,000 or twice
monthly income, and the stronger option the greater of €750,000 or five times
monthly income, rounded to the nearest €50,000. Skipping is free. A five-second
notification announces a new decision; the event can be opened from its card
and waits until you choose or skip.
Decisions, temporary effects and the countdown are saved.
The adjusted direct income is an estimate after development and conscription,
excluding taxes and troop upkeep. Development can also increase other income.
State income is shared between its cities in proportion to their base and city
building income; population taxes are shared by population. AI countries
use the default tax and conscription laws and 0% corporate tax. HUD values are abbreviated, while
accounting uses whole euros; hover over the treasury or monthly net for the
exact amount. These values are game-balancing estimates, not real fiscal data.

## Warships

Build a port in a coastal city or under State construction in a coastal state,
even if it has no cities. Place state ports near the coast; ships based there
must rebase before the port can be moved. Select that state and open Recruit to
buy ships. Each ship costs money and crew manpower and has monthly upkeep. The
ship types and their prices are balancing estimates. Click a ship marker, then
click water within its base range to move. The entire route must stay within
range; press Escape to cancel selection. Ships move as game days pass. In
Military, choose a controlled port and use **Return / rebase** or **Deploy**.
Docked ships still use crew and incur upkeep. Selling the last port level or
losing the port releases docked ships and cancels returns to it.
Routes avoid mapped land, but very narrow straits may not be navigable at the
current routing resolution. During a war, select a ship and click an enemy
coastal state with troops to send it to reachable water and bombard those
troops daily. Bombardment stops when the troops are destroyed, ownership changes,
peace is made, or the ship receives another order. Bombarding ships do not
receive return fire from ground troops. AI nations can build ports, recruit
frigates and bombard enemy coastal troops. Deployed destroyers and cruisers automatically fire missiles at
the nearest hostile airborne aircraft within 120 map units, even while moving
or bombarding. They use the same reload and missile travel rules as anti-air
troops; docked ships cannot fire. Select one to show its anti-air range.

Recruit a transport ship at a port to carry up to three ground units. Position
it beside a controlled coast, select that state, and load stationary troops
using the ship's Military card. Select the ship and click a controlled or
wartime enemy coastal state to sail there and automatically land its cargo.
Enemy landings use ground combat. Cargo retains its health and continues to
cost manpower and upkeep; it is lost if the ship is destroyed. Routes remain
limited by the ship's base range.

## Aircraft

Build an airport and use the state's Recruit tab to buy aircraft. Select an
aircraft on the map, then click within its base-range circle to fly. A pulsing
dot shows its destination; Escape cancels selection. In Military, choose a
controlled airport and use **Return / rebase** or **Deploy**. Aircraft and their
crew continue to cost upkeep and manpower while grounded. Losing or selling an
airport releases grounded aircraft and cancels returns to it.

Transport aircraft can load up to three stationary paratroopers from their base
airport's state. With the aircraft stationary at its base, use its Military
card to select a unit and quantity and press **Load troops**.
Use **Drop troops** on controlled land or land
owned by a nation currently at war with you. Enemy landings use the existing
ground battle and capture system; an empty enemy state receives an infantry
defender for the landing. Embarked troops keep their health and continue to
use manpower and upkeep.

During a war, select an attack aircraft and click an enemy troop marker, ship,
or completed building within missile range. Fighters and stealth fighters can
also target enemy aircraft; the stealth fighter has higher air attack, defence,
speed and range. Aircraft fire at most once every five game days while the target
remains in range and the war continues. Missiles travel 40 map units per game
day and follow moving targets; they are lost if the target is destroyed,
grounded, captured or no longer at war. Missiles deal twice their normal damage
after target defence. The dashed circle shows missile range
from the aircraft's current position; the other circle shows flight range from
its base. Anti-air troops automatically fire at the nearest hostile airborne
aircraft within 120 map units, using the same reload and missile travel rules.
Select an anti-air unit in Military or its troop panel to show its range.
Buildings lose a level per 2,000 damage. Enemy AI nations can build airports,
recruit fighters and attack player units. Aircraft cannot capture territory.

## Adding a formable nation and decision

1. Add the nation’s name, color, flag tag, and core nation IDs to
   `src/muodostuvat_valtiot.js`. Core IDs must exist in `src/map/maatiedot.js`, and
   each must have at least one region whose `core` matches that ID.
2. Add a decision panel under `src/nation_control/` and connect it through
   `src/nation_control/ohjaus.html`. The panel sends a `nation-control-action`
   message; `src/modules/tapahtumat.js` must publish its eligibility/progress state and validate
   the action before changing the game.