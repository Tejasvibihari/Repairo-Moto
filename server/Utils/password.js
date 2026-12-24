import crypto from 'crypto';

// No look-alike characters (0/O, 1/l/I), because an admin reads this out or types it to somebody.
const CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';

/** First password for a new staff member or vendor. Random, never made from their name or phone. */
export const newPassword = (length = 10) =>
    Array.from({ length }, () => CHARS[crypto.randomInt(CHARS.length)]).join('');

export const MIN_PASSWORD = 6;
export const passwordError = (value) =>
    (typeof value !== 'string' || value.length < MIN_PASSWORD ? `Password must be at least ${MIN_PASSWORD} characters.` : null);
