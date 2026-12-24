/*
 * The rig is a plain object that GSAP tweens and the 3D scene reads every
 * frame, so scrolling never causes a React re-render.
 */
export const ENGINE_AT = [0.25, 1.52, -0.3]; // the bike's own crankshaft
export const ENGINE_SCALE = 0.29;
export const ENGINE_LEAN = -0.5; // its cylinder leans forward

// Aim at a point given in engine units
const at = (x, y, z = 0) => ({
    x: ENGINE_AT[0] + x * ENGINE_SCALE,
    y: ENGINE_AT[1] + y * ENGINE_SCALE,
    z: ENGINE_AT[2] + z * ENGINE_SCALE,
});

/* side: shift right on wide screens. lift: shift up on phones. */
export const SHOTS = {
    hero: { x: -0.3, y: 2.15, z: -0.5, az: 38, el: 7, dist: 13.5, side: 0.2, lift: 0.25 },
    approach: { x: 0.45, y: 2.0, z: -0.2, az: 20, el: 5, dist: 5, side: 0.17, lift: 0.2 },
    reveal: { ...at(-0.1, 1.5), az: 16, el: 6, dist: 4.4, side: 0.17, lift: 0.18 },
    strokes: { ...at(-0.3, 1.5), az: 14, el: 6, dist: 3.9, side: 0.17, lift: 0.2 },
    head: { ...at(0, 2.95), az: 22, el: 9, dist: 2.3, side: 0.17, lift: 0.2 },
    piston: { ...at(0, 1.55), az: 12, el: 5, dist: 2.7, side: 0.17, lift: 0.2 },
    crank: { ...at(-0.4, 0), az: 18, el: 12, dist: 2.4, side: 0.17, lift: 0.2 },
    clutch: { ...at(-1.0, 0.1, 0.9), az: 44, el: 14, dist: 2.7, side: 0.17, lift: 0.2 },
    explore: { ...at(-0.4, 2.1, 0), az: 26, el: 9, dist: 5.6, side: 0.17, lift: 0.25 },
};

export const createRig = () => ({
    ...SHOTS.hero,
    bike: 1, // opacity
    engine: 0, // 0 = hidden inside the bike, 1 = full size
    upright: 0,
    open: 0,
    explode: 0,
    fan: 0, // clutch plates spread
    focus: null,
    free: 0, // 1 while the visitor has the controls
});
