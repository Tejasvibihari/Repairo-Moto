import mongoose from 'mongoose';

// One running number per kind of document ("order", "invoice").
const counterSchema = new mongoose.Schema({ _id: String, seq: { type: Number, default: 0 } });

export default mongoose.model('Counter', counterSchema);
