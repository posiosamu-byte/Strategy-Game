// Laivayksiköiden ominaisuudet, kustannukset ja kantamat.
// attack: shore bombardment power. navalAttack/navalRange: gunfire or torpedoes against other ships.
// airAttack/airRange: anti-aircraft. reload: days between volleys (default 3).
// stealth: hidden from enemies until detected. detect: range at which this ship spots stealth ships.
// pierce: share of enemy armour ignored (torpedoes). asw: damage multiplier against stealth ships.
// airCover: counts as this many fighters when contesting the air over a bombing target.
const NAVAL_ASSETS = {
    Transport: {
        name: "Transport Ship",
        sprite: "transport_ship.png",
        attack: 0,
        defence: 100,
        speed: 4,
        maxHealth: 6000,
        money: 400000, upkeep: 24000, manpower: 150, range: 500, capacity: 3
    },
    Destroyer: {
        name: "Destroyer",
        sprite: "destroyer.png",
        attack: 400, navalAttack: 350, navalRange: 85, detect: 110, asw: 1.3,
        airAttack: 400, airRange: 120,
        defence: 300,
        speed: 5,
        maxHealth: 10000,
        money: 800000, upkeep: 48000, manpower: 300, range: 280
    },
    Frigate: {
        name: "Frigate",
        sprite: "frigate.png",
        attack: 200, navalAttack: 220, navalRange: 70, detect: 130, asw: 1.5,
        airAttack: 150, airRange: 90,
        defence: 150,
        speed: 6,
        maxHealth: 4000,
        money: 350000, upkeep: 21000, manpower: 150, range: 260
    },
    Cruiser: {
        name: "Cruiser",
        sprite: "cruiser.png",
        attack: 600, navalAttack: 650, navalRange: 110, detect: 80,
        airAttack: 600, airRange: 120,
        defence: 500,
        speed: 4,
        maxHealth: 15000,
        money: 1200000, upkeep: 72000, manpower: 600, range: 300
    }, 
    aircraftCarrier: {
        name: "Aircraft Carrier",
        sprite: "aircraft_carrier.png",
        attack: 400, navalAttack: 150, navalRange: 60, detect: 100,
        airAttack: 300, airRange: 100, airCover: 2,
        defence: 800,
        speed: 3,
        maxHealth: 20000,
        money: 3000000, upkeep: 180000, manpower: 2000, range: 340
    },
    Submarine: {
        name: "Submarine",
        sprite: "submarine.png",
        attack: 400, navalAttack: 500, navalRange: 55, reload: 4, stealth: true, pierce: 0.5, detect: 70,
        defence: 100,
        speed: 7.5,
        maxHealth: 3000,
        money: 600000, upkeep: 36000, manpower: 80, range: 270
    },
    NuclearSubmarine: {
        name: "Nuclear Submarine",
        sprite: "nuclear_submarine.png",
        attack: 800, navalAttack: 800, navalRange: 65, reload: 4, stealth: true, pierce: 0.5, detect: 90,
        defence: 300,
        speed: 10,
        maxHealth: 5500,
        money: 2000000, upkeep: 120000, manpower: 150, range: 340
    }
};
window.NAVAL_ASSETS = NAVAL_ASSETS;