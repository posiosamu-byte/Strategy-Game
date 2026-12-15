// Maajoukkojen ominaisuudet ja taisteluarvot.
const GROUND_UNITS = {
    infantry: {
        name: "Infantry",
        attack: 100,
        defence: 150,
        speed: 4,
        maxHealth: 1200,
        money: 250000,
        upkeep: 2000,
        manpower: 10000,
        sprite: "infantry.png",
        role: "Versatile and economical front-line infantry."
    },
    paratrooper: {
        name: "Paratrooper",
        attack: 120,
        defence: 165,
        speed: 5,
        maxHealth: 1400,
        money: 300000,
        upkeep: 3500,
        manpower: 10000,
        sprite: "paratrooper.png",
        role: "Airborne infantry capable of rapid deployment behind enemy lines."
    },
    motorized: {
        name: "Motorized Infantry",
        attack: 125,
        defence: 180,
        speed: 8,
        maxHealth: 1000,
        money: 400000,
        upkeep: 4500,
        manpower: 10000,
        sprite: "motorised.png",
        role: "Fast infantry suited to reinforcing distant fronts."
    },
    tank: {
        name: "Tank",
        attack: 250,
        defence: 210,
        speed: 8,
        maxHealth: 1600,
        money: 700000,
        upkeep: 10000,
        manpower: 5000,
        sprite: "tank.png",
        role: "Armored breakthrough unit with high attack and defense."
    },
    artillery: {
        name: "Artillery",
        attack: 320,
        defence: 300,
        speed: 3,
        maxHealth: 700,
        money: 500000,
        upkeep: 6000,
        manpower: 5000,
        sprite: "artillery.png",
        role: "Powerful but fragile fire support."
    },
    spa: {
        name: "Self-Propelled Artillery",
        attack: 280,
        defence: 180,
        speed: 5,
        maxHealth: 1050,
        money: 650000,
        upkeep: 8000,
        manpower: 6000,
        sprite: "selfpropelledartillery.png",
        role: "Mobile artillery with better protection than towed guns."
    },
    aa: {
        name: "Anti-Aircraft",
        attack: 45,
        airAttack: 1000,
        airRange: 120,
        defence: 10,
        speed: 5,
        maxHealth: 650,
        money: 350000,
        upkeep: 4000,
        manpower: 5000,
        sprite: "antiair.png",
        role: "Specialist air defense with limited ground combat ability."
    }
};

window.GROUND_UNITS = GROUND_UNITS;