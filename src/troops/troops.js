const GROUND_UNITS = {
    infantry: {
        name: "Infantry",
        attack: 100,
        defence: 150,
        speed: 4,
        maxHealth: 1200,
        money: 1000,
        upkeep: 40,
        manpower: 10000,
        sprite: "infantry.png",
        role: "Versatile and economical front-line infantry."
    },
    motorized: {
        name: "Motorized Infantry",
        attack: 125,
        defence: 180,
        speed: 8,
        maxHealth: 1000,
        money: 1750,
        upkeep: 96,
        manpower: 10000,
        sprite: "infantry.png",
        role: "Fast infantry suited to reinforcing distant fronts."
    },
    tank: {
        name: "Tank",
        attack: 250,
        defence: 210,
        speed: 8,
        maxHealth: 1600,
        money: 3000,
        upkeep: 200,
        manpower: 5000,
        sprite: "infantry.png",
        role: "Armored breakthrough unit with high attack and defense."
    },
    artillery: {
        name: "Artillery",
        attack: 320,
        defence: 300,
        speed: 3,
        maxHealth: 700,
        money: 2250,
        upkeep: 120,
        manpower: 5000,
        sprite: "infantry.png",
        role: "Powerful but fragile fire support."
    },
    spa: {
        name: "Self-Propelled Artillery",
        attack: 280,
        defence: 180,
        speed: 5,
        maxHealth: 1050,
        money: 2750,
        upkeep: 160,
        manpower: 6000,
        sprite: "infantry.png",
        role: "Mobile artillery with better protection than towed guns."
    },
    aa: {
        name: "Anti-Aircraft",
        attack: 45,
        airAttack: 200,
        defence: 10,
        speed: 5,
        maxHealth: 650,
        money: 1500,
        upkeep: 80,
        manpower: 5000,
        sprite: "infantry.png",
        role: "Specialist air defense with limited ground combat ability."
    }
};

window.GROUND_UNITS = GROUND_UNITS;