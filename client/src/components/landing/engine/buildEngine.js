import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/*
 * A four-stroke, air-cooled single built from code, so every part can move,
 * separate and be clicked. Local units: crank axis = Z, cylinder = +Y,
 * front of the bike = +X. The crank centre is the origin.
 *
 * It is drawn as a workshop cutaway: the near half of the castings can be
 * lifted off (`open`), and the cut faces left behind are painted gold.
 */

const CRANK_R = 0.42;
const ROD_L = 1.5;
const GOLD = '#e2a731';
const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

const MATERIALS = {
    alloy: { color: '#bfc3c6', metalness: 0.55, roughness: 0.42 },
    casting: { color: '#8d9195', metalness: 0.4, roughness: 0.6 },
    fins: { color: '#44474a', metalness: 0.35, roughness: 0.55 },
    steel: { color: '#d5d8da', metalness: 0.7, roughness: 0.3 },
    darkSteel: { color: '#7b7f84', metalness: 0.6, roughness: 0.4 },
    cut: { color: GOLD, metalness: 0.1, roughness: 0.55 },
    ceramic: { color: '#f4f1ea', metalness: 0, roughness: 0.25 },
    friction: { color: '#7a5a34', metalness: 0.05, roughness: 0.85 },
    copper: { color: '#b8683a', metalness: 0.9, roughness: 0.35 },
};

/* ---------- geometry helpers ---------- */

const circlePoints = (cx, cy, r, n = 72) =>
    Array.from({ length: n }, (_, i) => {
        const a = (i / n) * TAU;
        return new THREE.Vector2(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    });

// Convex hull, counter-clockwise
function hull(points) {
    const p = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
    const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
    const half = (list) => {
        const out = [];
        for (const q of list) {
            while (out.length > 1 && cross(out[out.length - 2], out[out.length - 1], q) <= 0) out.pop();
            out.push(q);
        }
        out.pop();
        return out;
    };
    return [...half(p), ...half([...p].reverse())];
}

const caseOutline = (inset = 0) =>
    hull([...circlePoints(0, 0, 1.02 - inset), ...circlePoints(-1.45, 0.08, 1.2 - inset)]);

// The crankcase wall, left open at the top where the cylinder bolts on
function caseWallShape() {
    const GAP = 0.6;
    const openWall = (pts) => {
        const inGap = (q) => q.y > 0 && Math.abs(q.x) < GAP;
        const firstAfterGap = pts.findIndex((q, i) => !inGap(q) && inGap(pts[(i - 1 + pts.length) % pts.length]));
        const rotated = [...pts.slice(firstAfterGap), ...pts.slice(0, firstAfterGap)];
        return rotated.filter((q) => !inGap(q));
    };
    return new THREE.Shape([...openWall(caseOutline()), ...openWall(caseOutline(0.12)).reverse()]);
}

const extrude = (shape, depth, z = 0, bevel = 0) => {
    const g = new THREE.ExtrudeGeometry(shape, {
        depth,
        curveSegments: 24,
        bevelEnabled: bevel > 0,
        bevelSize: bevel,
        bevelThickness: bevel,
        bevelSegments: 3,
    });
    g.translate(0, 0, z);
    return g;
};

const cylinderZ = (r, len, z = 0, seg = 40) =>
    new THREE.CylinderGeometry(r, r, len, seg).rotateX(Math.PI / 2).translate(0, 0, z);

function gearPoints(r, teeth) {
    const pts = [];
    const h = Math.min(0.075, (r * TAU) / teeth / 2);
    for (let i = 0; i < teeth; i++) {
        const a = (i / teeth) * TAU;
        const step = TAU / teeth;
        [[0, r - h], [0.22, r - h], [0.36, r + h * 0.5], [0.64, r + h * 0.5], [0.78, r - h]].forEach(([t, rad]) => {
            pts.push(new THREE.Vector2(Math.cos(a + t * step) * rad, Math.sin(a + t * step) * rad));
        });
    }
    return pts;
}

/*
 * A plate with a hole through it. Built by hand because the triangulator in
 * three 0.175 returns no faces for shapes that have holes. Both outlines need
 * the same number of points, counter-clockwise. Group 0 = faces, 1 = edges.
 */
function ringPlate(outer, inner, depth, z = 0) {
    const faces = [];
    const edges = [];
    const n = outer.length;
    const quad = (list, a, b, c, d) => list.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (let i = 0; i < n; i++) {
        const [o0, o1] = [outer[i], outer[(i + 1) % n]];
        const [i0, i1] = [inner[i], inner[(i + 1) % n]];
        const at = (p, h) => [p.x, p.y, h];
        const top = z + depth;
        quad(faces, at(i0, top), at(o0, top), at(o1, top), at(i1, top));
        quad(faces, at(i0, z), at(i1, z), at(o1, z), at(o0, z));
        quad(edges, at(o0, z), at(o1, z), at(o1, top), at(o0, top));
        quad(edges, at(i0, z), at(i0, top), at(i1, top), at(i1, z));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...faces, ...edges], 3));
    g.addGroup(0, faces.length / 3, 0);
    g.addGroup(faces.length / 3, edges.length / 3, 1);
    g.computeVertexNormals();
    return g;
}

const gear = (r, teeth, hole, depth, z) => {
    const outer = gearPoints(r, teeth);
    return ringPlate(outer, outer.map((p) => p.clone().setLength(hole)), depth, z);
};

/*
 * Fuse the fixed meshes in each moving group, one per material, so the whole
 * engine draws in a few dozen calls. Meshes marked `live` move on their own.
 */
function fuse(root) {
    const groups = [];
    root.traverse((o) => { if (o.isGroup) groups.push(o); });
    groups.forEach((g) => {
        const buckets = new Map();
        g.children.filter((c) => c.isMesh && !c.isInstancedMesh && c.userData.part && !c.userData.live).forEach((mesh) => {
            mesh.updateMatrix();
            const whole = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
            const split = Array.isArray(mesh.material);
            const ranges = split ? whole.groups : [{ start: 0, count: whole.attributes.position.count, materialIndex: 0 }];
            ranges.forEach(({ start, count, materialIndex }) => {
                const piece = new THREE.BufferGeometry();
                ['position', 'normal'].forEach((name) => {
                    const { array } = whole.attributes[name];
                    piece.setAttribute(name, new THREE.BufferAttribute(array.slice(start * 3, (start + count) * 3), 3));
                });
                piece.applyMatrix4(mesh.matrix);
                const material = split ? mesh.material[materialIndex] : mesh.material;
                if (!buckets.has(material)) buckets.set(material, { part: mesh.userData.part, pieces: [] });
                buckets.get(material).pieces.push(piece);
            });
            whole.dispose();
            mesh.geometry.dispose();
            g.remove(mesh);
        });
        buckets.forEach(({ part, pieces }, material) => {
            const mesh = new THREE.Mesh(mergeGeometries(pieces), material);
            mesh.userData.part = part;
            g.add(mesh);
        });
    });
}

function springGeometry(r, height, turns, wire) {
    const pts = Array.from({ length: turns * 14 + 1 }, (_, i) => {
        const t = i / (turns * 14);
        return new THREE.Vector3(Math.cos(t * turns * TAU) * r, t * height, Math.sin(t * turns * TAU) * r);
    });
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), turns * 18, wire, 6);
}

// Outer edge of a finned casting between y0 and y1 (radius, height) pairs
function finProfile(y0, y1, count, root, tip) {
    const pts = [];
    const pitch = (y1 - y0) / count;
    for (let i = 0; i < count; i++) {
        const y = y0 + i * pitch;
        pts.push([root, y + pitch * 0.3], [tip, y + pitch * 0.38], [tip, y + pitch * 0.68], [root, y + pitch * 0.76]);
    }
    return pts;
}

/**
 * Dithered fade. Only for the lifted castings: it stops the GPU skipping hidden
 * pixels, and across the whole engine that freezes laptops for a second or more.
 */
function setDissolve(material, on) {
    if (material.alphaHash === on) return;
    material.alphaHash = on;
    material.needsUpdate = true;
}

/* ---------- the engine ---------- */

export const PARTS = ['plug', 'valves', 'cylinder', 'piston', 'crank', 'clutch', 'oil'];

export function buildEngine() {
    const object = new THREE.Group();
    const root = new THREE.Group();
    object.add(root);
    const materials = {}; // materials[part][kind], so a part can be lit on its own
    const anchors = {}; // where the title pins to each part

    const mat = (part, kind) => {
        materials[part] ??= {};
        if (!materials[part][kind]) {
            const m = new THREE.MeshStandardMaterial({ ...MATERIALS[kind], side: THREE.DoubleSide });
            m.userData.base = m.color.clone();
            materials[part][kind] = m;
        }
        return materials[part][kind];
    };

    const add = (parent, part, geometry, kind, position) => {
        const m = new THREE.Mesh(geometry, Array.isArray(kind) ? kind.map((k) => mat(part, k)) : mat(part, kind));
        m.userData.part = part;
        if (position) m.position.set(...position);
        parent.add(m);
        return m;
    };

    const group = (parent = root) => {
        const g = new THREE.Group();
        parent.add(g);
        return g;
    };

    const anchor = (part, parent, x, y, z) => {
        const o = new THREE.Object3D();
        o.position.set(x, y, z);
        parent.add(o);
        anchors[part] = o;
    };

    // Half of a turned casting. The far half also gets its painted cut faces.
    const halfTurned = (parent, part, profile, kind, near) => {
        const pts = profile.map(([x, y]) => new THREE.Vector2(x, y));
        const lathe = new THREE.LatheGeometry([...pts, pts[0]], 48, near ? -Math.PI / 2 : Math.PI / 2, Math.PI);
        // Flat facets keep the fin edges crisp
        const flat = lathe.toNonIndexed();
        flat.computeVertexNormals();
        lathe.dispose();
        add(parent, part, flat, kind);
        if (!near) {
            const face = new THREE.ShapeGeometry(new THREE.Shape(pts));
            add(parent, part, face, 'cut');
            add(parent, part, new THREE.ShapeGeometry(new THREE.Shape(pts.map((p) => new THREE.Vector2(-p.x, p.y)))), 'cut');
        }
    };

    /* near-side castings, lifted off when the engine opens */
    const shell = group();
    const shellTop = group(shell);
    const shellMid = group(shell);

    /* crankcase */
    const lower = group();
    const wall = caseWallShape();
    const plate = new THREE.Shape(caseOutline());
    add(lower, 'case', extrude(wall, 0.95, -0.95), ['cut', 'casting']);
    add(lower, 'case', extrude(plate, 0.08, -1.03), 'casting');
    add(shell, 'shell', extrude(wall, 0.95, 0), 'casting');
    add(shell, 'shell', extrude(plate, 0.06, 0.97, 0.05), 'alloy');
    add(shell, 'shell', extrude(new THREE.Shape(circlePoints(-1.45, 0.08, 0.86)), 0.16, 1.02, 0.06), 'alloy');
    add(shell, 'shell', extrude(new THREE.Shape(circlePoints(0, 0, 0.55)), 0.12, 1.02, 0.05), 'alloy');
    const coverBolts = caseOutline(0.11);
    for (let i = 0; i < 9; i++) {
        const q = coverBolts[Math.floor((i / 9) * coverBolts.length)];
        add(shell, 'shell', cylinderZ(0.055, 0.08, 0, 6), 'darkSteel', [q.x, q.y, 1.1]);
    }

    /* oil in the sump */
    const oilLine = -0.66;
    const oilPts = caseOutline(0.13).filter((q) => q.y < oilLine);
    const oilMaterial = new THREE.MeshPhysicalMaterial({
        color: '#d98a12', metalness: 0, roughness: 0.08, transparent: true, opacity: 0.82, clearcoat: 1, depthWrite: false,
    });
    oilMaterial.userData.base = oilMaterial.color.clone();
    materials.oil = { oil: oilMaterial };
    const oil = new THREE.Mesh(extrude(new THREE.Shape(hull(oilPts)), 0.92, -0.94), oilMaterial);
    oil.userData.part = 'oil';
    lower.add(oil);
    anchor('oil', lower, -0.9, -0.85, 0);

    /* crankshaft */
    const crank = group();
    const web = new THREE.Shape();
    web.absarc(0, 0, 0.62, Math.PI * 1.04, Math.PI * 1.96, false);
    web.lineTo(0.24, CRANK_R + 0.05);
    web.absarc(0, CRANK_R, 0.23, 0, Math.PI, false);
    web.closePath();
    [-0.34, 0.16].forEach((z) => add(crank, 'crank', extrude(web, 0.18, z, 0.02), 'steel'));
    add(crank, 'crank', cylinderZ(0.13, 0.46), 'darkSteel', [0, CRANK_R, 0]);
    add(crank, 'crank', cylinderZ(0.17, 0.62, 0.62), 'steel');
    add(crank, 'crank', cylinderZ(0.17, 0.9, -0.76), 'steel');
    add(crank, 'crank', gear(0.42, 20, 0.1, 0.14, 0.62), 'darkSteel');
    anchor('crank', root, 0.45, -0.1, 0.3);

    /* connecting rod and piston */
    const rod = group();
    const rodShape = new THREE.Shape();
    rodShape.absarc(0, 0, 0.23, Math.PI * 0.62, Math.PI * 2.38, false);
    rodShape.lineTo(0.08, ROD_L - 0.13);
    rodShape.absarc(0, ROD_L, 0.15, -Math.PI * 0.32, Math.PI * 1.32, false);
    rodShape.closePath();
    add(rod, 'piston', extrude(rodShape, 0.14, -0.07, 0.015), 'steel');

    const piston = group();
    const crown = [[0, 0.35], [0.54, 0.35], [0.57, 0.32]];
    [0.24, 0.15, 0.06].forEach((y) => crown.push([0.57, y + 0.03], [0.53, y + 0.03], [0.53, y], [0.57, y]));
    crown.push([0.57, -0.35], [0.5, -0.35], [0.5, 0.0], [0, 0.18]);
    const pistonBody = new THREE.LatheGeometry(crown.map(([x, y]) => new THREE.Vector2(x, y)), 96).toNonIndexed();
    pistonBody.computeVertexNormals();
    add(piston, 'piston', pistonBody, 'alloy');
    [0.24, 0.15, 0.06].forEach((y) =>
        add(piston, 'piston', new THREE.CylinderGeometry(0.585, 0.585, 0.026, 64, 1, true), 'darkSteel', [0, y + 0.015, 0]));
    add(piston, 'piston', cylinderZ(0.1, 1.15), 'darkSteel', [0, -0.12, 0]);
    anchor('piston', piston, 0.5, 0.1, 0.3);

    /* cylinder */
    const barrel = group();
    const barrelProfile = [[0.6, 0.92], [0.78, 0.92], ...finProfile(0.98, 2.33, 7, 0.74, 1.12), [0.74, 2.35], [0.6, 2.35]];
    halfTurned(barrel, 'cylinder', barrelProfile, 'fins', false);
    halfTurned(shellMid, 'shell', barrelProfile, 'fins', true);
    add(barrel, 'cylinder', new THREE.CylinderGeometry(0.602, 0.602, 1.42, 48, 1, true, Math.PI / 2, Math.PI), 'steel', [0, 1.635, 0]);
    anchor('cylinder', barrel, 0.95, 1.7, 0);

    /* cylinder head */
    const head = group();
    const headProfile = [
        [0, 2.74], [0.3, 2.66], [0.5, 2.5], [0.58, 2.37], [0.8, 2.37],
        ...finProfile(2.4, 3.12, 4, 0.8, 1.12), [0.8, 3.16], [0, 3.16],
    ];
    halfTurned(head, 'cylinder', headProfile, 'fins', false);
    halfTurned(shellTop, 'shell', headProfile, 'fins', true);

    // Ports: fresh mixture in from the back, exhaust out to the front
    const port = (side, kind) => {
        const curve = new THREE.QuadraticBezierCurve3(
            new THREE.Vector3(side * 0.3, 2.62, 0),
            new THREE.Vector3(side * 0.5, 2.86, 0),
            new THREE.Vector3(side * 1.38, 2.8, 0));
        add(head, 'cylinder', new THREE.TubeGeometry(curve, 24, 0.15, 20), kind);
        const lip = add(head, 'cylinder', new THREE.TorusGeometry(0.17, 0.045, 10, 28), 'darkSteel', [side * 1.38, 2.8, 0]);
        lip.rotation.y = Math.PI / 2;
    };
    port(-1, 'alloy');
    port(1, 'copper');

    // Cam box
    const lid = new THREE.Shape();
    lid.moveTo(-0.82, 3.16);
    lid.lineTo(-0.82, 3.55);
    lid.quadraticCurveTo(-0.78, 3.98, -0.3, 4.0);
    lid.lineTo(0.3, 4.0);
    lid.quadraticCurveTo(0.78, 3.98, 0.82, 3.55);
    lid.lineTo(0.82, 3.16);
    lid.closePath();
    // Same outline drawn a little smaller about its middle leaves the wall
    const lidOuter = lid.getSpacedPoints(80).slice(0, 80).reverse();
    const lidInner = lidOuter.map((p) => new THREE.Vector2(p.x * 0.87, 3.58 + (p.y - 3.58) * 0.78));
    const lidWall = (depth, z) => ringPlate(lidOuter, lidInner, depth, z);
    add(head, 'case', lidWall(0.55, -0.55), ['cut', 'alloy']);
    add(head, 'case', extrude(lid, 0.06, -0.6), 'alloy');
    add(shellTop, 'shell', lidWall(0.5, 0), 'alloy');
    add(shellTop, 'shell', extrude(lid, 0.05, 0.5, 0.03), 'alloy');

    /* camshaft, rockers, valves */
    const cam = group(head);
    cam.position.set(0, 3.4, 0);
    const lobe = new THREE.Shape();
    lobe.absarc(0, 0, 0.14, Math.PI * 0.98, Math.PI * 2.02, false);
    lobe.quadraticCurveTo(0.1, 0.22, 0, 0.23);
    lobe.quadraticCurveTo(-0.1, 0.22, -0.14, 0.01);
    add(cam, 'valves', cylinderZ(0.07, 0.9, -0.25), 'steel');
    const cams = [-1, 1].map((side) => add(cam, 'valves', extrude(lobe, 0.1, side < 0 ? 0.01 : -0.13), 'steel'));

    const rockerShape = new THREE.Shape();
    rockerShape.moveTo(-0.24, -0.05);
    rockerShape.quadraticCurveTo(0, 0.02, 0.24, -0.07);
    rockerShape.lineTo(0.24, 0.02);
    rockerShape.quadraticCurveTo(0, 0.16, -0.24, 0.04);
    rockerShape.closePath();
    const TILT = 17 * DEG;
    const valves = [-1, 1].map((side) => {
        const holder = group(head);
        holder.position.set(side * 0.27, 2.5, 0.02);
        holder.rotation.z = -side * TILT;
        const moving = group(holder);
        const stem = [[0, 0], [0.2, 0], [0.2, 0.03], [0.07, 0.1], [0.032, 0.2], [0.032, 0.95], [0, 0.95]];
        add(moving, 'valves', new THREE.LatheGeometry(stem.map(([x, y]) => new THREE.Vector2(x, y)), 32), side > 0 ? 'copper' : 'steel');
        add(moving, 'valves', new THREE.CylinderGeometry(0.13, 0.1, 0.05, 28), 'darkSteel', [0, 0.92, 0]);
        const spring = add(holder, 'valves', springGeometry(0.105, 1, 5, 0.017), 'steel', [0, 0.66, 0]);

        const rocker = group(head);
        rocker.position.set(side * 0.36, 3.55, 0);
        const arm = add(rocker, 'valves', extrude(rockerShape, 0.12, -0.05, 0.012), 'darkSteel');
        arm.scale.x = side;
        add(rocker, 'valves', cylinderZ(0.045, 0.3), 'steel', [0, 0.03, 0]);
        return { moving, spring, rocker, side };
    });
    anchor('valves', head, 0.5, 3.45, 0.1);

    /* cam chain, on the far side */
    const timing = group();
    const chainZ = -1.2;
    const camSprocket = add(timing, 'valves', gear(0.36, 24, 0.12, 0.06, chainZ - 0.03), 'darkSteel', [0, 3.4, 0]);
    const crankSprocket = add(timing, 'valves', gear(0.2, 12, 0.08, 0.06, chainZ - 0.03), 'darkSteel');
    const LINKS = 76;
    const links = new THREE.InstancedMesh(new THREE.BoxGeometry(0.075, 0.05, 0.09), mat('valves', 'darkSteel'), LINKS);
    links.userData.part = 'valves';
    links.frustumCulled = false;
    timing.add(links);
    const run = Math.hypot(3.4, 0.16);
    const lean = Math.asin(0.16 / 3.4);
    const loop = [run, 0.36 * (Math.PI + 2 * lean), run, 0.2 * (Math.PI - 2 * lean)];
    const loopLength = loop.reduce((a, b) => a + b);
    const dummy = new THREE.Object3D();
    const placeLinks = (shift) => {
        for (let i = 0; i < LINKS; i++) {
            let s = ((((i / LINKS) * loopLength + shift) % loopLength) + loopLength) % loopLength;
            let x; let y; let a;
            if (s < loop[0]) {
                const t = s / loop[0];
                x = 0.2 + 0.16 * t; y = 3.4 * t; a = Math.PI / 2 - lean;
            } else if ((s -= loop[0]) < loop[1]) {
                a = -lean + s / 0.36;
                x = Math.cos(a) * 0.36; y = 3.4 + Math.sin(a) * 0.36; a += Math.PI / 2;
            } else if ((s -= loop[1]) < loop[2]) {
                const t = s / loop[2];
                x = -0.36 + 0.16 * t; y = 3.4 * (1 - t); a = Math.PI / 2 + lean;
            } else {
                s -= loop[2];
                a = Math.PI + lean + s / 0.2;
                x = Math.cos(a) * 0.2; y = Math.sin(a) * 0.2; a += Math.PI / 2;
            }
            dummy.position.set(x, y, chainZ);
            dummy.rotation.set(0, 0, a);
            dummy.updateMatrix();
            links.setMatrixAt(i, dummy.matrix);
        }
        links.instanceMatrix.needsUpdate = true;
    };

    /* spark plug, screwed in at an angle from the near side */
    const plugMount = group(head);
    plugMount.position.set(0, 2.64, 0.03);
    plugMount.rotation.x = 52 * DEG;
    const plug = group(plugMount);
    const turned = (pts, kind) => add(plug, 'plug', new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 28), kind);
    turned([[0, -0.05], [0.022, -0.05], [0.022, 0.04]], 'copper');
    turned([[0, 0.02], [0.05, 0.02], [0.05, 0.06]], 'ceramic');
    const thread = [[0.06, 0.04]];
    for (let i = 0; i < 8; i++) thread.push([0.092, 0.055 + i * 0.03], [0.078, 0.07 + i * 0.03]);
    thread.push([0.13, 0.3], [0.13, 0.34], [0.09, 0.34]);
    turned(thread, 'steel');
    add(plug, 'plug', new THREE.CylinderGeometry(0.15, 0.15, 0.13, 6), 'steel', [0, 0.41, 0]);
    turned([[0.1, 0.47], [0.085, 0.52], [0.09, 0.56], [0.075, 0.6], [0.08, 0.65], [0.065, 0.7], [0.06, 0.82], [0, 0.82]], 'ceramic');
    turned([[0.035, 0.82], [0.045, 0.86], [0.03, 0.9], [0.045, 0.95], [0, 0.96]], 'steel');
    const hook = new THREE.CatmullRomCurve3([[0.075, 0.05, 0], [0.078, -0.06, 0], [0.05, -0.095, 0], [-0.01, -0.095, 0]].map((v) => new THREE.Vector3(...v)));
    add(plug, 'plug', new THREE.TubeGeometry(hook, 16, 0.014, 8), 'steel');
    anchor('plug', plug, 0, 0.5, 0.08);

    const spark = new THREE.PointLight('#ffb347', 0, 4, 1.6);
    // Outside `root`, which gets hidden: a light coming or going would make
    // three rebuild every shader and freeze the page
    object.add(spark);
    const flash = new THREE.Mesh(
        new THREE.SphereGeometry(0.07, 16, 12),
        new THREE.MeshBasicMaterial({ color: '#fff1cf', transparent: true, opacity: 0, depthWrite: false }));
    flash.position.set(0, 2.58, 0.02);
    head.add(flash);

    /* gas above the piston, tinted by stroke */
    const gasMaterial = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
    const gas = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1, 40), gasMaterial);
    root.add(gas);
    const GAS = {
        power: new THREE.Color('#ff7a1a'), exhaust: new THREE.Color('#8b8580'),
        intake: new THREE.Color('#6fc3e8'), compression: new THREE.Color('#e2a731'),
    };

    /* clutch and gearbox shaft */
    const clutch = group();
    clutch.position.set(-1.45, 0.08, 0);
    const spin = group(clutch);
    add(spin, 'clutch', cylinderZ(0.13, 1.7, -0.05), 'steel');
    add(spin, 'clutch', gear(0.98, 48, 0.2, 0.1, 0.64), 'darkSteel');
    const gears = [[0.55, 28, -0.75], [0.7, 34, -0.45], [0.46, 24, -0.15]];
    gears.forEach(([r, n, z]) => add(spin, 'clutch', gear(r, n, 0.12, 0.16, z), 'steel'));
    for (let i = 0; i < 10; i++) {
        const seg = new THREE.Shape();
        const a0 = (i / 10) * TAU;
        const a1 = a0 + (TAU / 10) * 0.66;
        seg.absarc(0, 0, 0.8, a0, a1, false);
        seg.absarc(0, 0, 0.73, a1, a0, true);
        seg.closePath();
        add(spin, 'clutch', extrude(seg, 0.42, 0.74), 'alloy');
    }
    const plates = Array.from({ length: 7 }, (_, i) => {
        const ring = ringPlate(circlePoints(0, 0, i % 2 ? 0.68 : 0.72), circlePoints(0, 0, 0.42), 0.035);
        const p = add(spin, 'clutch', ring, i % 2 ? 'steel' : 'friction');
        p.userData.live = true;
        p.userData.z = 0.78 + i * 0.045;
        return p;
    });
    const pressure = group(spin);
    add(pressure, 'clutch', extrude(new THREE.Shape(circlePoints(0, 0, 0.6)), 0.06, 0, 0.02), 'alloy');
    for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU + 0.4;
        const at = [Math.cos(a) * 0.36, Math.sin(a) * 0.36];
        add(pressure, 'clutch', springGeometry(0.075, 0.16, 4, 0.014).rotateX(Math.PI / 2), 'steel', [...at, 0.08]);
        add(pressure, 'clutch', cylinderZ(0.05, 0.1, 0, 6), 'darkSteel', [...at, 0.27]);
    }
    anchor('clutch', clutch, 0.1, 0.55, 1.0);

    [camSprocket, crankSprocket, ...cams, ...valves.map((v) => v.spring)].forEach((m) => { m.userData.live = true; });
    fuse(root);

    /* ---------- per-frame update ---------- */

    const shade = Object.fromEntries(Object.keys(materials).map((k) => [k, { dim: 0, glow: 0 }]));
    const gold = new THREE.Color(GOLD);
    let angle = 0.9;
    const ease = (x) => x * x * (3 - 2 * x);
    const lift = (a, start) => {
        const t = (a - start) / Math.PI;
        return t > 0 && t < 1 ? Math.sin(t * Math.PI) ** 2 : 0;
    };

    /**
     * s: { visible, open, explode, focus, running, dt }
     * Returns the current stroke name.
     */
    function update(s) {
        root.visible = s.visible;
        if (!root.visible) {
            spark.intensity = 0;
            return null;
        }
        if (s.running) angle = (angle + s.dt * 4.2) % (TAU * 2);

        const open = ease(s.open);
        const e = ease(s.explode);

        // Crank train
        const px = Math.sin(angle) * CRANK_R;
        const py = Math.cos(angle) * CRANK_R;
        const pinY = py + Math.sqrt(ROD_L ** 2 - px ** 2);
        crank.rotation.z = -angle;
        rod.position.set(px, py, 0);
        rod.rotation.z = Math.atan2(px, pinY - py);
        piston.position.y = pinY;

        // Valve gear turns at half crank speed
        const lifts = [lift(angle, TAU), lift(angle, Math.PI)];
        valves.forEach((v, i) => {
            const l = lifts[i] * 0.13;
            v.moving.position.y = -l;
            v.spring.scale.y = 0.24 - l;
            v.rocker.rotation.z = -v.side * (l / 0.24) * 0.9;
            // Each lobe's nose meets its rocker at that valve's peak lift
            const peak = i === 0 ? TAU + Math.PI / 2 : Math.PI * 1.5;
            cams[i].rotation.z = -(angle - peak) / 2 - v.side * 0.9;
        });
        camSprocket.rotation.z = angle / 2;
        crankSprocket.rotation.z = angle;
        placeLinks(-angle * 0.19);
        spin.rotation.z = angle * (0.42 / 0.98);

        // Which stroke are we on
        const stroke = ['power', 'exhaust', 'intake', 'compression'][Math.floor(angle / Math.PI) % 4];
        const burn = angle < Math.PI ? Math.exp(-angle * 2.2) : 0;
        const showGas = Math.min(open * 1.4, 1) * (1 - Math.min(e * 3, 1));
        const crownY = pinY + 0.36;
        gas.visible = showGas > 0.01;
        gas.scale.y = Math.max(0.02, 2.5 - crownY);
        gas.position.y = (2.5 + crownY) / 2;
        gasMaterial.color.lerp(GAS[stroke], Math.min(1, s.dt * 9));
        gasMaterial.opacity = showGas * (stroke === 'power' ? 0.3 + burn * 0.5 : 0.28);
        spark.intensity = burn * 7 * showGas;
        spark.position.set(0, 2.5 + e * 1.75, 0.25);
        flash.material.opacity = Math.min(1, burn * 1.6) * showGas;
        flash.scale.setScalar(1 + burn * 1.8);

        // Taking it apart
        shell.position.z = open * 1.5;
        shellTop.position.y = open * 0.5;
        shellMid.position.y = open * 0.2;
        head.position.y = e * 1.75;
        barrel.position.y = e * 0.95;
        plug.position.y = e * 0.75;
        timing.position.z = -e * 0.9;
        clutch.position.x = -1.45 - e * 0.5;
        lower.position.y = -e * 0.45;
        const spread = Math.max(e, s.fan || 0);
        plates.forEach((p, i) => { p.position.z = p.userData.z + spread * i * 0.13; });
        pressure.position.z = 1.12 + spread * 1.0;

        // Light the part being talked about and quieten the others
        const k = 1 - Math.exp(-s.dt * 7);
        const shellOpacity = 1 - open;
        shell.visible = shellOpacity > 0.01;
        for (const [part, set] of Object.entries(materials)) {
            const t = shade[part];
            t.dim += ((s.focus && s.focus !== part ? 1 : 0) - t.dim) * k;
            t.glow += ((s.focus === part ? 1 : 0) - t.glow) * k;
            for (const m of Object.values(set)) {
                m.color.copy(m.userData.base).multiplyScalar(1 - t.dim * 0.62);
                m.emissive.copy(gold).multiplyScalar(t.glow * 0.16);
                if (part === 'shell') {
                    m.opacity = shellOpacity;
                    setDissolve(m, shellOpacity < 0.999);
                }
            }
        }
        return stroke;
    }

    function dispose() {
        root.traverse((o) => {
            o.geometry?.dispose();
            if (o.isInstancedMesh) o.dispose();
        });
        Object.values(materials).forEach((set) => Object.values(set).forEach((m) => m.dispose()));
        gasMaterial.dispose();
        flash.material.dispose();
    }

    return { object, anchors, update, dispose };
}
