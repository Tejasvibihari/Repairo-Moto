import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer, PerformanceMonitor, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { buildEngine } from './buildEngine';
import { ENGINE_AT, ENGINE_LEAN, ENGINE_SCALE, SHOTS } from './rig';

const BIKE_URL = '/model/bike-rx.glb';
const DEG = Math.PI / 180;

function Bike({ rig }) {
    // Meshopt-compressed; the decoder ships with drei, nothing loads from a CDN
    const { scene } = useGLTF(BIKE_URL, false, true);
    const bike = useRef();
    const materials = useMemo(() => {
        const found = new Set();
        scene.traverse((o) => {
            if (!o.isMesh) return;
            o.renderOrder = 2;
            // The file asks for three's "physical" material; the standard one looks
            // the same here and is much lighter on laptop and phone graphics
            if (o.material.isMeshPhysicalMaterial) {
                o.material = THREE.MeshStandardMaterial.prototype.copy.call(new THREE.MeshStandardMaterial(), o.material);
            }
            found.add(o.material);
        });
        return [...found];
    }, [scene]);

    // While fading, an invisible copy fills in depth first. Only the outermost
    // surface is then shaded, which keeps the fade clean and quick up close.
    const depth = useMemo(() => {
        const material = new THREE.MeshBasicMaterial({
            colorWrite: false, transparent: true, side: THREE.DoubleSide,
            polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
        });
        const copy = scene.clone();
        copy.traverse((o) => {
            if (!o.isMesh) return;
            o.material = material;
            o.renderOrder = 1;
        });
        return { copy, material };
    }, [scene]);
    useEffect(() => () => depth.material.dispose(), [depth]);

    useFrame(() => {
        const { bike: opacity } = rig.warm ?? rig;
        const fading = opacity < 0.999;
        bike.current.visible = opacity > 0.01;
        depth.copy.visible = fading;
        materials.forEach((m) => {
            m.opacity = opacity;
            if (m.transparent !== fading) {
                m.transparent = fading;
                m.needsUpdate = true;
            }
        });
    });

    return (
        <group ref={bike} scale={4}>
            <primitive object={depth.copy} />
            <primitive object={scene} />
        </group>
    );
}

function Engine({ rig, ui, onSelect, onStroke }) {
    const engine = useMemo(() => buildEngine(), []);
    const holder = useRef();
    const lastStroke = useRef(null);
    const pin = useMemo(() => new THREE.Vector3(), []);
    const { size } = useThree();

    useEffect(() => () => engine.dispose(), [engine]);

    useFrame(({ camera }, delta) => {
        const dt = Math.min(delta, 0.05);
        const view = ui.current;

        // Drag momentum, then settle square-on once the tour moves elsewhere
        if (rig.free > 0.5) {
            if (!view.dragging) {
                view.yaw += view.velocity * dt;
                view.velocity *= Math.exp(-dt * 3);
            }
        } else {
            view.velocity = 0;
            view.yaw = Math.atan2(Math.sin(view.yaw), Math.cos(view.yaw)) * Math.exp(-dt * 5);
        }
        holder.current.rotation.set(0, view.yaw, ENGINE_LEAN * (1 - rig.upright));

        // Starts small, tucked inside the bike's own engine, and grows to full size
        const arrival = (rig.warm ?? rig).engine;
        holder.current.scale.setScalar(ENGINE_SCALE * (0.5 + 0.5 * arrival));

        const exploring = rig.free > 0.5;
        const focus = exploring ? view.selected : rig.focus;
        const stroke = engine.update({
            visible: arrival > 0.01,
            open: (rig.warm ?? rig).open,
            explode: exploring ? view.explode.value : rig.explode,
            fan: rig.fan,
            focus,
            running: view.running,
            dt,
        });
        if (stroke !== lastStroke.current) {
            lastStroke.current = stroke;
            onStroke(stroke);
        }

        // Pin the title to the part it names
        const label = view.label;
        if (label) {
            const anchor = focus && engine.anchors[focus];
            if (anchor) {
                anchor.getWorldPosition(pin).project(camera);
                // Flip the title to the other side near the right-hand edge
                label.toggleAttribute('data-flip', size.width < 768 && pin.x > 0.1);
                label.style.transform =
                    `translate3d(${((pin.x + 1) / 2) * size.width}px, ${((1 - pin.y) / 2) * size.height}px, 0)`;
            }
            label.style.opacity = anchor && rig.open > 0.8 ? 1 : 0;
        }
    });

    const partAt = (event) => {
        // Hidden castings are still in the ray's path, so look past them
        const hit = event.intersections.find(({ object }) => {
            for (let o = object; o; o = o.parent) if (!o.visible) return false;
            return object.userData.part && object.userData.part !== 'case';
        });
        return hit?.object.userData.part;
    };

    return (
        <group ref={holder} position={ENGINE_AT}>
            <primitive
                object={engine.object}
                onClick={(e) => {
                    if (rig.free < 0.5 || e.delta > 6) return;
                    e.stopPropagation();
                    const part = partAt(e);
                    if (part) onSelect(part);
                }}
            />
        </group>
    );
}

/*
 * Graphics drivers build a shader the first time it is drawn, which can freeze
 * scrolling. Draw every look once while the poster still covers the canvas.
 */
const LOOKS = [
    { ...SHOTS.reveal, bike: 1, engine: 1, open: 0 },
    { ...SHOTS.reveal, bike: 0.5, engine: 1, open: 0 },
    { ...SHOTS.reveal, bike: 0, engine: 1, open: 0.5 },
    { ...SHOTS.strokes, bike: 0, engine: 1, open: 1 },
    { ...SHOTS.hero, bike: 1, engine: 0, open: 0 },
];

function Warmup({ rig, onReady }) {
    const frame = useRef(0);
    useFrame(({ scene, gl }) => {
        if (frame.current > LOOKS.length || !scene.environment) return;
        // Reading a pixel back makes the browser wait until the last look is truly drawn
        const context = gl.getContext();
        context.readPixels(0, 0, 1, 1, context.RGBA, context.UNSIGNED_BYTE, new Uint8Array(4));
        rig.warm = LOOKS[frame.current] ?? null;
        frame.current += 1;
        if (!rig.warm) onReady();
    }, -1);
    return null;
}

function Camera({ rig }) {
    const { camera, size } = useThree();
    const target = useMemo(() => new THREE.Vector3(), []);

    useFrame(() => {
        const aspect = size.width / size.height;
        const narrow = size.width < 768;
        const shot = rig.warm ?? rig;
        const dist = shot.dist * Math.max(1, 0.85 / aspect);
        const az = shot.az * DEG;
        const el = shot.el * DEG;
        target.set(shot.x, shot.y, shot.z);
        camera.position.set(
            target.x + Math.sin(az) * Math.cos(el) * dist,
            target.y + Math.sin(el) * dist,
            target.z + Math.cos(az) * Math.cos(el) * dist,
        );
        camera.lookAt(target);
        // Slide the picture aside to leave room for the words:
        // to the right on wide screens, upwards on phones
        const dx = narrow ? 0 : shot.side * size.width;
        const dy = narrow ? -shot.lift * size.height : 0;
        camera.setViewOffset(size.width, size.height, -dx, -dy, size.width, size.height);
    });
    return null;
}

export default function EngineScene({ rig, ui, active, onReady, onSelect, onStroke }) {
    const [sharpness, setSharpness] = useState(() => Math.min(window.devicePixelRatio, 1.75));

    return (
        <Canvas
            frameloop={active ? 'always' : 'never'}
            dpr={sharpness}
            camera={{ fov: 32, near: 0.05, far: 60 }}
            gl={{ antialias: true, powerPreference: 'high-performance' }}
            style={{ touchAction: 'pan-y' }}
        >
            {/* Trade a little sharpness for smooth scrolling on slower devices */}
            <PerformanceMonitor onDecline={() => setSharpness((s) => Math.max(0.8, s * 0.8))} />
            <Camera rig={rig} />
            <hemisphereLight args={['#ffffff', '#3a3530', 0.7]} />
            <directionalLight position={[5, 8, 7]} intensity={2.4} />
            <directionalLight position={[-6, 4, -5]} intensity={1.6} color="#ffd9a0" />
            <Engine rig={rig} ui={ui} onSelect={onSelect} onStroke={onStroke} />
            <Suspense fallback={null}>
                <Bike rig={rig} />
                <Warmup rig={rig} onReady={onReady} />
            </Suspense>
            {/* A small light tent, rendered once, so metal has something to reflect */}
            <Environment resolution={128} frames={1}>
                <color attach="background" args={['#77797d']} />
                <Lightformer intensity={3.2} position={[0, 6, 3]} rotation-x={Math.PI / 2} scale={[10, 4, 1]} />
                <Lightformer intensity={2.2} position={[7, 2, 3]} rotation-y={-Math.PI / 2} scale={[8, 2, 1]} />
                <Lightformer intensity={1.8} position={[-7, 2, 2]} rotation-y={Math.PI / 2} scale={[8, 3, 1]} color="#ffe2b5" />
                <Lightformer intensity={1.4} position={[0, 1, 8]} rotation-y={Math.PI} scale={[8, 1, 1]} />
            </Environment>
        </Canvas>
    );
}
