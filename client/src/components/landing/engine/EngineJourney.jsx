import { Component, Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';
import { ArrowDown, Layers, Pause, Play, Star } from 'lucide-react';
import { PART_INFO, PLAY_STORE_URL, STROKES } from './engineContent';
import { SHOTS, createRig } from './rig';
import './engine.css';

gsap.registerPlugin(useGSAP, ScrollTrigger);

// three.js is large, so it arrives after the headline is already on screen
const EngineScene = lazy(() => import('./EngineScene'));

const hasWebGL = () => {
    try {
        const gl = document.createElement('canvas').getContext('webgl2');
        gl?.getExtension('WEBGL_lose_context')?.loseContext();
        return !!gl;
    } catch {
        return false;
    }
};

/* If the 3D view fails, the still picture stays and every word remains readable */
class SceneBoundary extends Component {
    state = { failed: false };

    componentDidCatch() {
        this.props.onFail();
    }

    static getDerivedStateFromError() {
        return { failed: true };
    }

    render() {
        return this.state.failed ? null : this.props.children;
    }
}

function PartNotes({ part }) {
    const info = PART_INFO[part];
    return (
        <dl className="ej-notes">
            <div><dt>Look after it</dt><dd>{info.care}</dd></div>
            <div><dt>Warning sign</dt><dd>{info.sign}</dd></div>
        </dl>
    );
}

const CHAPTERS = [
    { id: 'head', part: 'plug', title: 'It starts with a spark', text: 'A tiny spark jumps the gap, the fuel burns, and the valves open and close to let the engine breathe.' },
    { id: 'piston', part: 'piston', title: 'The piston takes the hit', text: 'Every burn slams it down the cylinder. A thin film of oil is all that keeps metal from touching metal.' },
    { id: 'crank', part: 'oil', title: 'Oil keeps it alive', text: 'The crankshaft turns that push into spin, right above the oil that lubricates and cools everything you see.' },
    { id: 'clutch', part: 'clutch', title: 'The clutch passes it on', text: 'A stack of plates grips to send power to the gears. Pull the lever and they let go.' },
];

export default function EngineJourney() {
    const root = useRef(null);
    const drag = useRef(null);
    const [rig] = useState(createRig);
    const ui = useRef({
        yaw: 0, velocity: 0, dragging: false, running: true,
        selected: null, explode: { value: 1 }, label: null,
    });

    const [scene3d, setScene3d] = useState('waiting'); // waiting | on | off
    const [onScreen, setOnScreen] = useState(true);
    const [ready, setReady] = useState(false);
    const [exploring, setExploring] = useState(false);
    const [selected, setSelected] = useState('plug');
    const [running, setRunning] = useState(true);
    const [apart, setApart] = useState(true);
    const [labelPart, setLabelPart] = useState('plug');

    useEffect(() => {
        const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        ui.current.running = !still;
        setRunning(!still);
        setScene3d(hasWebGL() ? 'on' : 'off');
        // Stop drawing when the tour is off screen
        const watcher = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting), { rootMargin: '100px' });
        watcher.observe(root.current);
        return () => watcher.disconnect();
    }, []);

    useGSAP(() => {
        const q = gsap.utils.selector(root);
        const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        gsap.set(q('.ej-panel:not(.ej-hero), .ej-scrim'), { autoAlpha: 0 });

        const setFocus = (part) => {
            if (rig.focus === part) return;
            rig.focus = part;
            if (part) setLabelPart(part);
        };

        const tl = gsap.timeline({ defaults: { ease: 'power2.inOut', duration: 1 } });
        const show = (panel, when) => tl.fromTo(q(panel),
            { autoAlpha: 0, y: still ? 0 : 36 }, { autoAlpha: 1, y: 0, duration: 0.4, ease: 'power2.out' }, when);
        const hide = (panel, when) => tl.to(q(panel),
            { autoAlpha: 0, y: still ? 0 : -36, duration: 0.3, ease: 'power2.in' }, when);

        // 1. Ride in from the whole bike to its engine
        tl.addLabel('hero', 0);
        hide('.ej-hero', 0.1);
        tl.to(rig, { ...SHOTS.approach, duration: 1.3 }, 0.1);
        tl.to(q('.ej-scrim'), { autoAlpha: 1, duration: 0.6, ease: 'none' }, 0.6);
        show('.ej-approach', 1);
        tl.addLabel('approach', 1.5);

        // 2. The bike dissolves and leaves the engine standing
        hide('.ej-approach', 2);
        tl.to(rig, { bike: 0, duration: 0.6, ease: 'none' }, 2.05);
        tl.to(rig, { engine: 1, duration: 0.95, ease: 'power2.out' }, 2.05);
        tl.to(rig, { ...SHOTS.reveal, upright: 1 }, 2.1);

        // 3. The near side lifts off
        tl.to(rig, { ...SHOTS.strokes }, 3.1);
        tl.to(rig, { open: 1, ease: 'none', duration: 0.9 }, 3.1);
        show('.ej-strokes', 3.7);
        tl.addLabel('strokes', 4.2);
        hide('.ej-strokes', 4.8);

        // 4. Part by part
        let t = 4.9;
        CHAPTERS.forEach(({ id }) => {
            tl.to(rig, { ...SHOTS[id], duration: 0.9 }, t);
            if (id === 'clutch') tl.to(rig, { fan: 1, duration: 0.7 }, t + 0.5);
            show(`.ej-${id}`, t + 0.55);
            tl.addLabel(id, t + 1.05);
            hide(`.ej-${id}`, t + 1.6);
            t += 1.7;
        });

        // 5. Everything comes apart and the visitor takes over
        tl.to(rig, { fan: 0, duration: 0.5 }, t);
        tl.to(rig, { ...SHOTS.explore, explode: 1, duration: 1.1 }, t);
        show('.ej-explore', t + 0.8);
        tl.addLabel('explore', t + 1.3);
        tl.to({}, { duration: 1.1 }, t + 1.3);

        const chapterStart = 4.9;
        const end = t;
        const sync = () => {
            const now = tl.time();
            const i = Math.floor((now - chapterStart - 0.35) / 1.7);
            setFocus(now < end && now > chapterStart + 0.35 ? CHAPTERS[Math.min(i, 3)].part : null);
            const free = now > end + 1.12 ? 1 : 0;
            if (free !== rig.free) {
                rig.free = free;
                setExploring(!!free);
                if (free) {
                    setLabelPart(ui.current.selected ?? 'plug');
                    ui.current.selected ??= 'plug';
                }
            }
        };

        const trigger = { trigger: root.current, start: 'top top', end: 'bottom bottom' };
        if (still) {
            // Reduced motion: cut between the stops instead of flying between them
            tl.pause();
            const stops = Object.values(tl.labels).sort((a, b) => a - b);
            ScrollTrigger.create({
                ...trigger,
                onUpdate: ({ progress }) => {
                    const now = progress * tl.duration();
                    tl.time(stops.reduce((a, b) => (Math.abs(b - now) < Math.abs(a - now) ? b : a)));
                    sync();
                },
            });
        } else {
            tl.eventCallback('onUpdate', sync);
            ScrollTrigger.create({ ...trigger, animation: tl, scrub: 0.8 });
        }

        // Announcements and images above or below can load late and shift the page
        let timer;
        const resized = new ResizeObserver(() => {
            clearTimeout(timer);
            timer = setTimeout(() => ScrollTrigger.refresh(), 150);
        });
        resized.observe(document.body);
        return () => {
            clearTimeout(timer);
            resized.disconnect();
        };
    }, { scope: root });

    const select = useCallback((part) => {
        ui.current.selected = part;
        setSelected(part);
        setLabelPart(part);
    }, []);

    const markStroke = useCallback((stroke) => {
        root.current?.querySelectorAll('[data-stroke]').forEach((el) => {
            el.toggleAttribute('data-on', el.dataset.stroke === stroke);
        });
    }, []);

    const toggleRunning = () => {
        ui.current.running = !running;
        setRunning(!running);
    };

    const toggleApart = () => {
        gsap.to(ui.current.explode, { value: apart ? 0 : 1, duration: 0.9, ease: 'power2.inOut', overwrite: true });
        setApart(!apart);
    };

    const skip = () => {
        const top = root.current.getBoundingClientRect().bottom + window.scrollY;
        window.scrollTo({ top: top - 64, behavior: 'instant' });
        document.getElementById('service-planner')?.focus({ preventScroll: true });
    };

    /* Drag sideways to turn the engine; vertical swipes still scroll the page */
    const onPointerDown = (e) => {
        if (!exploring || e.target.closest('button, a')) return;
        drag.current = { x: e.clientX, time: e.timeStamp, from: e.clientX };
        ui.current.dragging = true;
        ui.current.velocity = 0;
    };
    const onPointerMove = (e) => {
        if (!drag.current) return;
        // Capture only once it is clearly a drag, so a plain click still reaches the part
        if (Math.abs(e.clientX - drag.current.from) > 6 && !e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.setPointerCapture(e.pointerId);
        }
        const dx = (e.clientX - drag.current.x) * 0.008;
        const dt = Math.max(8, e.timeStamp - drag.current.time) / 1000;
        ui.current.yaw += dx;
        ui.current.velocity = gsap.utils.clamp(-6, 6, dx / dt);
        drag.current = { ...drag.current, x: e.clientX, time: e.timeStamp };
    };
    const onPointerUp = () => {
        drag.current = null;
        ui.current.dragging = false;
    };

    return (
        <section ref={root} className="ej" aria-label="Repairo Moto and a tour of your bike's engine">
            <div className="ej-stage">
                <div
                    className={`ej-canvas ${ready ? 'is-ready' : ''} ${exploring ? 'is-free' : ''}`}
                    aria-hidden="true"
                    onPointerDown={onPointerDown}
                    onPointerMove={onPointerMove}
                    onPointerUp={onPointerUp}
                    onPointerCancel={onPointerUp}
                    onPointerLeave={onPointerUp}
                >
                    <picture>
                        <source media="(max-width: 767px)" srcSet="/landing/bike-poster-phone.webp" />
                        <img className={`ej-poster ${ready ? 'is-done' : ''}`} src="/landing/bike-poster.webp" alt="" />
                    </picture>
                    {scene3d === 'on' && (
                        <SceneBoundary onFail={() => { setReady(false); setScene3d('off'); }}>
                            <Suspense fallback={null}>
                                <EngineScene
                                    rig={rig}
                                    ui={ui}
                                    active={onScreen}
                                    onReady={() => setReady(true)}
                                    onSelect={select}
                                    onStroke={markStroke}
                                />
                            </Suspense>
                        </SceneBoundary>
                    )}
                    <div className="ej-label" ref={(el) => { ui.current.label = el; }}>
                        <span>{PART_INFO[labelPart].name}</span>
                    </div>
                </div>

                <div className="ej-scrim" aria-hidden="true" />

                <div className="ej-panel ej-hero">
                    <h1>Hassle-Free Bike Repairs at Your Doorstep</h1>
                    <p>
                        Affordable, reliable, and fast bike repair services delivered right where you are.
                        Download our app and get your two-wheeler running in no time!
                    </p>
                    <a className="ej-play" href={PLAY_STORE_URL} target="_blank" rel="noopener noreferrer">
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                            <path d="M3.18 23.76c.37.2.8.23 1.2.08l12.15-7.02-2.72-2.73L3.18 23.76z" fill="#EA4335" />
                            <path d="M20.82 10.18L17.6 8.34l-3.06 3.06 3.06 3.06 3.24-1.86c.92-.53.92-1.89-.02-2.42z" fill="#FBBC05" />
                            <path d="M4.38.24C3.98.09 3.55.12 3.18.32L13.81 11 16.53 8.28 4.38.24z" fill="#4285F4" />
                            <path d="M3.18.32C2.46.73 2 1.5 2 2.4v19.2c0 .9.46 1.67 1.18 2.08L13.82 13 3.18.32z" fill="#34A853" />
                        </svg>
                        Get it on Google Play
                    </a>
                    <p className="ej-rating">
                        <span aria-hidden="true">{[0, 1, 2, 3, 4].map((i) => <Star key={i} size={15} fill="currentColor" />)}</span>
                        4.8/5 from 2,000+ happy customers
                    </p>
                    <p className="ej-cue"><ArrowDown size={18} aria-hidden="true" /> Scroll to go inside the engine</p>
                </div>

                <div className="ej-panel ej-approach">
                    <h2>This is the engine</h2>
                    <p>Hundreds of parts, moving thousands of times a minute. Keep scrolling and we’ll take the cover off.</p>
                </div>

                <div className="ej-panel ej-strokes">
                    <h2>Four strokes, over and over</h2>
                    <p>The piston goes up and down twice for every spark. We’ve slowed it down so you can follow along.</p>
                    <ol className="ej-cycle">
                        {STROKES.map(([id, name, text]) => (
                            <li key={id} data-stroke={id}><strong>{name}</strong><span>{text}</span></li>
                        ))}
                    </ol>
                </div>

                {CHAPTERS.map(({ id, part, title, text }) => (
                    <div key={id} className={`ej-panel ej-${id}`}>
                        <h2>{title}</h2>
                        <p>{text}</p>
                        <PartNotes part={part} />
                    </div>
                ))}

                <div className="ej-panel ej-explore">
                    <h2>Now it’s your turn</h2>
                    <p className="ej-hint">
                        {scene3d === 'off' ? 'Choose a part' : 'Drag to turn the engine. Tap a part'} to see how to look after it.
                    </p>
                    <div className="ej-parts" role="group" aria-label="Engine parts">
                        {Object.entries(PART_INFO).map(([id, info]) => (
                            <button key={id} type="button" aria-pressed={selected === id} onClick={() => select(id)}>
                                {info.name}
                            </button>
                        ))}
                    </div>
                    <div aria-live="polite">
                        <p className="ej-does"><strong>{PART_INFO[selected].name}.</strong> {PART_INFO[selected].does}</p>
                        <PartNotes part={selected} />
                    </div>
                    {scene3d !== 'off' && <div className="ej-tools">
                        <button type="button" onClick={toggleApart}>
                            <Layers size={18} aria-hidden="true" /> {apart ? 'Put together' : 'Take apart'}
                        </button>
                        <button type="button" onClick={toggleRunning}>
                            {running ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
                            {running ? 'Stop engine' : 'Run engine'}
                        </button>
                    </div>}
                </div>

                <button type="button" className="ej-skip" onClick={skip}>Skip the engine tour</button>
            </div>
        </section>
    );
}
