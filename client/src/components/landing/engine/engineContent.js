/*
 * Service figures come from Hero MotoCorp's Splendor+ owner's manual
 * (01 edition, September 2023, pages 30-34), used as a typical commuter bike.
 * Update them here only; the 3D tour and the service planner both read this file.
 */
export const MANUAL_URL =
    'https://heromotocorp.com/content/dam/hero-aem-website/in/service-owner-manual/splendor-plus-01-edition-sep-2023.pdf';
export const BIKE_MODEL_URL =
    'https://sketchfab.com/3d-models/yamaha-rx-king-1a03937080774b629aa8f0a4fcd0be9e';

export const PLAY_STORE_URL =
    'https://play.google.com/store/apps/details?id=com.roottechnology.repairoMotoApp';

export const STROKES = [
    ['intake', 'Intake', 'Fuel and air rush in'],
    ['compression', 'Compression', 'The piston squeezes it tight'],
    ['power', 'Power', 'The spark lights it'],
    ['exhaust', 'Exhaust', 'Burnt gas is pushed out'],
];

export const PART_INFO = {
    plug: {
        name: 'Spark plug',
        does: 'Lights the fuel once every two turns of the crank.',
        care: 'Clean it and check the gap (0.6–0.7 mm) at each service. Replace it every 12,000 km.',
        sign: 'Hard starting, misfiring or a sudden drop in mileage.',
    },
    valves: {
        name: 'Valves and cam',
        does: 'Let fresh mixture in and burnt gas out, timed by a chain from the crank.',
        care: 'Have the valve clearance checked and adjusted every 6,000 km.',
        sign: 'A light, regular ticking from the top of the engine.',
    },
    cylinder: {
        name: 'Cylinder and fins',
        does: 'Holds the burn, and sheds its heat through the metal fins.',
        care: 'Keep mud and dirt out of the fins so air can reach the metal.',
        sign: 'The engine runs hotter than usual or feels weak on climbs.',
    },
    piston: {
        name: 'Piston and rod',
        does: 'Takes the push from burning fuel and passes it down to the crank.',
        care: 'Clean oil and clean air protect it. Replace the air filter every 18,000 km, sooner in dust.',
        sign: 'Blue smoke, or the oil level keeps falling.',
    },
    crank: {
        name: 'Crankshaft',
        does: 'Turns the up-and-down push into the spin that drives the wheel.',
        care: 'It rides on a film of oil. Never run the engine with the level below the lower mark.',
        sign: 'A deep knock from low in the engine. Stop and call a mechanic.',
    },
    clutch: {
        name: 'Clutch',
        does: 'Grips to send power to the gearbox, and lets go when you pull the lever.',
        care: 'Have the lever free play checked at each service (10–20 mm is typical). Don’t ride with the lever half pulled.',
        sign: 'The engine revs up but the bike doesn’t pull.',
    },
    oil: {
        name: 'Engine oil',
        does: 'Lubricates, cools and cleans every moving part in here.',
        care: 'Check the level before you ride. Change it at the first service, then every 6,000 km.',
        sign: 'The dipstick reads near the lower mark, or the oil is thick and gritty.',
    },
};

/* What falls due at a given odometer reading (km) */
export const SERVICE_TASKS = [
    { every: 2000, name: 'Drive chain', job: 'Inspect, clean, lubricate and adjust' },
    { every: 6000, name: 'Engine oil', job: 'Replace' },
    { every: 6000, name: 'Oil strainer and filter', job: 'Clean' },
    { every: 6000, name: 'Valve clearance', job: 'Inspect and adjust' },
    { every: 6000, name: 'Clutch lever free play', job: 'Inspect and adjust' },
    { every: 6000, name: 'Spark plug', job: 'Inspect, clean and set the gap', except: 12000 },
    { every: 12000, name: 'Spark plug', job: 'Replace' },
    { every: 18000, name: 'Air filter', job: 'Replace, sooner on dusty roads' },
];
