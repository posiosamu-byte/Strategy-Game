const GROUND_UNITS = {
    infantry: {
        name: "Infantry",
        attack: 100,
        defence: 80,
        speed: 4,
        maxHealth: 5000,
        cost: 200
    },
    Motorized: {
        name: "Motorized Infantry",
        attack: 120,
        defence: 90,
        speed: 8,
        maxHealth: 4000,
        cost: 400
    },
    tank: {
        name: "Tank",
        attack: 240,
        defence: 180,
        speed: 8,
        maxHealth: 4000,
        cost: 600
    },
    artillery: {
        name: "Artillery",
        attack: 400,
        defence: 40,
        speed: 3,
        maxHealth: 2900,
        cost: 450
    },
    spa: {
        name: "Self-Propelled Artillery",
        attack: 400,
        defence: 50,
        speed: 5,
        maxHealth: 3000,
        cost: 500
    },
    AA: {
        name: "Anti-Aircraft",
        AirAttack: 200,
        defence: 100,
        speed: 5,
        maxHealth: 1000,
        cost: 300
    }
};

window.GROUND_UNITS = GROUND_UNITS;