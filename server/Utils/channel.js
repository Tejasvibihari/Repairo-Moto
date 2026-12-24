// Where a booking or bill was made. Browsers and the Android/iOS apps send different User-Agents,
// so this works for app versions that are already installed.
const APP = /okhttp|cfnetwork|darwin|expo/i;
export const clientOf = (req) => (APP.test(req.get('user-agent') || '') ? 'app' : 'web');
