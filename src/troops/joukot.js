// Maajoukkojen ominaisuudet ja taisteluarvot.
// exposure (default 1): how likely a unit is to be hit relative to its health.
// Low values mean the unit sits behind the front line and is only hit hard once the front units are gone.
const GROUND_UNITS = {
    infantry: {
        name: "Infantry",
        attack: 100,
        defence: 150,
        speed: 4,
        maxHealth: 1200,
        money: 250000,
        upkeep: 6000,
        manpower: 10000,
        sprite: "infantry.png",
        role: "Versatile and economical front-line infantry."
    },
    paratrooper: {
        name: "Paratrooper",
        attack: 120,
        defence: 130,
        speed: 5,
        maxHealth: 1400,
        money: 300000,
        upkeep: 10500,
        manpower: 10000,
        sprite: "paratrooper.png",
        role: "Airborne infantry with strong attack but less defence than regular infantry."
    },
    motorized: {
        name: "Motorized Infantry",
        attack: 115,
        defence: 135,
        speed: 8,
        maxHealth: 1000,
        money: 400000,
        upkeep: 13500,
        manpower: 10000,
        sprite: "motorized_infantry.png",
        role: "Fast infantry that trades some defence for mobility."
    },
    tank: {
        name: "Tank",
        attack: 240,
        defence: 240,
        speed: 8,
        maxHealth: 1600,
        money: 700000,
        upkeep: 30000,
        manpower: 8000,
        sprite: "tank.png",
        role: "Armored breakthrough unit with high attack and defense."
    },
    artillery: {
        name: "Artillery",
        attack: 280,
        shipAttack: 220, shipRange: 70,
        defence: 90,
        exposure: 0.35,
        speed: 3,
        maxHealth: 700,
        money: 500000,
        upkeep: 18000,
        manpower: 6500,
        sprite: "artillery.png",
        role: "Powerful but fragile fire support. Sits behind the line and takes fewer hits until the front units fall."
    },
    spa: {
        name: "Self-Propelled Artillery",
        attack: 245,
        shipAttack: 180, shipRange: 70,
        defence: 150,
        exposure: 0.5,
        speed: 7,
        maxHealth: 1050,
        money: 650000,
        upkeep: 24000,
        manpower: 7500,
        sprite: "self_propelled_artillery.png",
        role: "Mobile artillery with better protection than towed guns."
    },
    aa: {
        name: "Anti-Aircraft",
        attack: 45,
        airAttack: 700,
        airRange: 120,
        defence: 10,
        exposure: 0.3,
        speed: 5,
        maxHealth: 650,
        money: 350000,
        upkeep: 12000,
        manpower: 5000,
        sprite: "anti_aircraft.png",
        role: "Specialist air defense with limited ground combat ability."
    }
};

window.GROUND_UNITS = GROUND_UNITS;
