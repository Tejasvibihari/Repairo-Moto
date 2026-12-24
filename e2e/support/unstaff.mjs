// removes one made-up staff member from the throwaway database
import { createRequire } from 'module';
const m = createRequire(new URL('../../server/index.js', import.meta.url))('mongoose');
await m.connect('mongodb://127.0.0.1:27017/repairomoto_e2e');
console.log((await m.connection.collection('employees').deleteOne({ email: /^telecaller@example\.test$/ })).deletedCount); await m.disconnect();
