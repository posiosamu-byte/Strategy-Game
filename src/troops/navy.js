const NAVAL_ASSETS = {
    Destroyer: {
        name: "Destroyer",
        attack: 400,
        defence: 300,
        speed: 10,
        maxHealth: 10000,
        money: 800000, upkeep: 16000, manpower: 300, range: 280
    },
    Frigate: {
        name: "Frigate",
        attack: 200,
        defence: 150,
        speed: 12,
        maxHealth: 4000,
        money: 350000, upkeep: 7000, manpower: 150, range: 260
    },
    Cruiser: {
        name: "Cruiser",
        attack: 600,
        defence: 500,
        speed: 8,
        maxHealth: 15000,
        money: 1200000, upkeep: 24000, manpower: 600, range: 300
    }, 
    aircraftCarrier: {
        name: "Aircraft Carrier",
        attack: 1000,
        defence: 800,
        speed: 6,
        maxHealth: 20000,
        money: 3000000, upkeep: 60000, manpower: 2000, range: 340
    },
    Submarine: {
        name: "Submarine",
        attack: 400,
        defence: 100,
        speed: 15,
        maxHealth: 3000,
        money: 600000, upkeep: 12000, manpower: 80, range: 270
    },
    NuclearSubmarine: {
        name: "Nuclear Submarine",
        attack: 800,
        defence: 300,
        speed: 20,
        maxHealth: 5500,
        money: 2000000, upkeep: 40000, manpower: 150, range: 340
    }
};
window.NAVAL_ASSETS = NAVAL_ASSETS;