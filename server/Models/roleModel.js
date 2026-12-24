import mongoose from 'mongoose';

// A staff role. `key` is what employees store in `position`, so it never changes after creation.
// Built-in roles live in Utils/permissions.js; a document here with the same key overrides them.
const roleSchema = new mongoose.Schema({
    key: { type: String, required: true, unique: true, trim: true, lowercase: true },
    name: { type: String, required: true, trim: true, maxlength: 40 },
    description: { type: String, trim: true, default: '', maxlength: 200 },
    permissions: { type: [String], default: [] },
}, { timestamps: true });

export default mongoose.model('Role', roleSchema);
