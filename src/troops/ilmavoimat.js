// Lentoyksiköiden ominaisuudet ja rekrytointiin käytettävät tiedot.
// reload: days between missile volleys (default SUPPORT_MISSILE_RELOAD_DAYS).
// endurance: days of fuel. Aircraft return home on their own when fuel only just covers the trip back,
// and refuel/repair at their airport.
const AIR_UNITS = {
    Fighter: {
        name: "Fighter",
        sprite: "fighter.png",
        AirAttack: 300,
        attack: 120,
        AirDefence: 200,
        speed: 20,
        AirMaxHealth: 5000,
        money: 800000, upkeep: 48000, manpower: 100, range: 360,
        reload: 2, endurance: 45
    },
    Stealth_Fighter: {
        name: "Stealth Fighter",
        sprite: "stealth_fighter.png",
        AirAttack: 500,
        attack: 180,
        AirDefence: 500,
        speed: 25,
        AirMaxHealth: 6000,
        money: 1200000, upkeep: 72000, manpower: 100, range: 440,
        reload: 2, endurance: 45
    },
    Bomber: {
        name: "Bomber",
        sprite: "bomber.png",
        attack: 800,
        AirDefence: 100,
        speed: 15,
        AirMaxHealth: 10000,
        money: 900000, upkeep: 54000, manpower: 120, range: 600,
        reload: 5, endurance: 90
    },
    GroundAttack: {
        name: "Ground Attack Aircraft",
        sprite: "ground_attack_aircraft.png",
        attack: 500,
        AirDefence: 150,
        speed: 18,
        AirMaxHealth: 8000,
        money: 600000, upkeep: 36000, manpower: 100, range: 360,
        reload: 4, endurance: 50
    },
    Transport: {
        name: "Transport Aircraft",
        sprite: "transport_aircraft.png",
        AirAttack: 0,
        AirDefence: 50,
        speed: 10,
        AirMaxHealth: 5000,
        money: 500000, upkeep: 30000, manpower: 100, range: 480, capacity: 3,
        endurance: 106
    }, 
}
window.AIR_UNITS = AIR_UNITS;