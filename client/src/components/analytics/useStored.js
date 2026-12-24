import { useEffect, useState } from 'react';

/** useState that is remembered on this device. */
export default function useStored(key, initial) {
    const [value, setValue] = useState(() => {
        try {
            return { ...initial, ...JSON.parse(localStorage.getItem(key) || '{}') };
        } catch {
            return initial;
        }
    });
    useEffect(() => { localStorage.setItem(key, JSON.stringify(value)); }, [key, value]);
    return [value, (patch) => setValue((v) => ({ ...v, ...patch }))];
}
