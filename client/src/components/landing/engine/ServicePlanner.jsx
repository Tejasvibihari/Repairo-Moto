import { useState } from 'react';
import { BIKE_MODEL_URL, MANUAL_URL, SERVICE_TASKS } from './engineContent';

const STEP = 2000;
const MAX = 36000;
const km = (n) => n.toLocaleString('en-IN');

export default function ServicePlanner() {
    const [reading, setReading] = useState(6000);
    const due = SERVICE_TASKS.filter((t) => reading % t.every === 0 && !(t.except && reading % t.except === 0));

    return (
        <section id="service-planner" className="sp" tabIndex={-1} aria-labelledby="service-planner-title">
            <div className="sp-in">
                <div>
                    <h2 id="service-planner-title">What does your bike need now?</h2>
                    <p className="sp-lead">Slide to the reading on your odometer to see what falls due.</p>
                    <label className="sp-km" htmlFor="service-km">
                        Odometer
                        <output htmlFor="service-km">{km(reading)} km</output>
                    </label>
                    <input
                        id="service-km"
                        type="range"
                        min={STEP}
                        max={MAX}
                        step={STEP}
                        value={reading}
                        aria-valuetext={`${km(reading)} kilometres`}
                        onChange={(e) => setReading(Number(e.target.value))}
                    />
                    <div className="sp-ends" aria-hidden="true"><span>{km(STEP)} km</span><span>{km(MAX)} km</span></div>
                </div>

                <div>
                    <h3>Due at {km(reading)} km</h3>
                    <ul className="sp-list" aria-live="polite">
                        {due.map((t) => (
                            <li key={t.name} className={t.job.startsWith('Replace') ? 'is-swap' : ''}>
                                <strong>{t.name}</strong><span>{t.job}</span>
                            </li>
                        ))}
                    </ul>
                </div>

                <div className="sp-oil">
                    <h3>Check your oil in under ten minutes</h3>
                    <ol>
                        <li>Put the bike on its main stand and let it idle for 3 to 5 minutes.</li>
                        <li>Switch off and wait 2 to 3 minutes for the oil to settle.</li>
                        <li>Wipe the dipstick, then rest it back in the hole without screwing it in.</li>
                        <li>The oil should sit between the two marks. Top up if it’s near the lower one, and don’t overfill.</li>
                    </ol>
                </div>

                <p className="sp-src">
                    Intervals and the oil check follow the{' '}
                    <a href={MANUAL_URL} target="_blank" rel="noopener noreferrer">Hero Splendor+ owner’s manual (September 2023)</a>,
                    as an example of a typical commuter bike. Yours may differ, so check your own manual. Dusty or wet roads mean more frequent care.
                    3D bike based on <a href={BIKE_MODEL_URL} target="_blank" rel="noopener noreferrer">“Yamaha RX-KING” by drcrazzie</a>,{' '}
                    <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>, compressed for the web.
                </p>
            </div>
        </section>
    );
}
