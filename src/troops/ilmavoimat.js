// Lentoyksiköiden ominaisuudet ja rekrytointiin käytettävät tiedot.
const AIR_UNITS = {
    Fighter: {
        name: "Fighter",
        AirAttack: 300,
        attack: 120,
        AirDefence: 200,
        speed: 20,
        AirMaxHealth: 5000,
        money: 800000, upkeep: 16000, manpower: 100, range: 360
    },
    Stealth_Fighter: {
        name: "Stealth Fighter",
        sprite: "stealth_jet (1).png",
        AirAttack: 500,
        attack: 180,
        AirDefence: 500,
        speed: 25,
        AirMaxHealth: 6000,
        money: 1200000, upkeep: 24000, manpower: 100, range: 440
    },
    Bomber: {
        name: "Bomber",
        attack: 800,
        AirDefence: 100,
        speed: 15,
        AirMaxHealth: 10000,
        money: 900000, upkeep: 18000, manpower: 120, range: 600
    },
    GroundAttack: {
        name: "Ground Attack Aircraft",
        sprite: "atackker (1).png",
        attack: 500,
        AirDefence: 150,
        speed: 18,
        AirMaxHealth: 8000,
        money: 600000, upkeep: 12000, manpower: 100, range: 360
    },
    Transport: {
        name: "Transport Aircraft",
        AirAttack: 0,
        AirDefence: 50,
        speed: 10,
        AirMaxHealth: 5000,
        money: 500000, upkeep: 10000, manpower: 100, range: 480, capacity: 3
    }, 
}
window.AIR_UNITS = AIR_UNITS;