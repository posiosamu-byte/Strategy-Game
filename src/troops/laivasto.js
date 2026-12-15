// Laivayksiköiden ominaisuudet, kustannukset ja kantamat.
const NAVAL_ASSETS = {
    Transport: {
        name: "Transport Ship",
        attack: 0,
        defence: 100,
        speed: 4,
        maxHealth: 6000,
        money: 400000, upkeep: 24000, manpower: 150, range: 500, capacity: 3
    },
    Destroyer: {
        name: "Destroyer",
        sprite: "destrpyer (1).png",
        attack: 400, airRange: 120,
        defence: 300,
        speed: 5,
        maxHealth: 10000,
        money: 800000, upkeep: 48000, manpower: 300, range: 280
    },
    Frigate: {
        name: "Frigate",
        sprite: "frigate (1).png",
        attack: 200,
        defence: 150,
        speed: 6,
        maxHealth: 4000,
        money: 350000, upkeep: 21000, manpower: 150, range: 260
    },
    Cruiser: {
        name: "Cruiser",
        sprite: "cruiser (1).png",
        attack: 600, airRange: 120,
        defence: 500,
        speed: 4,
        maxHealth: 15000,
        money: 1200000, upkeep: 72000, manpower: 600, range: 300
    }, 
    aircraftCarrier: {
        name: "Aircraft Carrier",
        sprite: "carrier (1).png",
        attack: 1000,
        defence: 800,
        speed: 3,
        maxHealth: 20000,
        money: 3000000, upkeep: 180000, manpower: 2000, range: 340
    },
    Submarine: {
        name: "Submarine",
        sprite: "submarine (1).png",
        attack: 400,
        defence: 100,
        speed: 7.5,
        maxHealth: 3000,
        money: 600000, upkeep: 36000, manpower: 80, range: 270
    },
    NuclearSubmarine: {
        name: "Nuclear Submarine",
        sprite: "nuclear_submarine (1).png",
        attack: 800,
        defence: 300,
        speed: 10,
        maxHealth: 5500,
        money: 2000000, upkeep: 120000, manpower: 150, range: 340
    }
};
window.NAVAL_ASSETS = NAVAL_ASSETS;