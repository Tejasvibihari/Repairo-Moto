import React, { useEffect, useState } from 'react';
import { rolesApi } from '../service/rolesApi';

/** <option>s for a role <select>, always the roles that exist right now. */
export default function RoleOptions({ current }) {
    const [roles, setRoles] = useState(null);
    const [failed, setFailed] = useState(false);
    useEffect(() => { rolesApi.list().then((d) => setRoles(d.roles)).catch(() => setFailed(true)); }, []);
    return (
        <>
            <option value="" disabled>{failed ? 'Could not load roles' : roles ? 'Select role' : 'Loading roles…'}</option>
            {current && !roles?.some((r) => r.key === current) && <option value={current}>{current}{roles ? ' (role no longer exists)' : ''}</option>}
            {roles?.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}
        </>
    );
}
