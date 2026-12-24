import BikeProfile from '../Models/bikeProfile.js';

/** The bike's own details from a request; anything else in it (such as another owner) is ignored. */
const bikeFields = (body = {}) => {
    const out = {};
    for (const key of ['brand', 'model', 'bs']) if (typeof body[key] === 'string') out[key] = body[key].trim();
    if (Number(body.cc) > 0) out.cc = Number(body.cc);
    return out;
};

// Create a new bike profile
export const createBikeProfile = async (req, res) => {
    try {
        const { brand, model, cc, bs } = bikeFields(req.body);
        const userId = req.user._id;
        if (!brand || !model || !cc) return res.status(400).json({ message: 'Please enter the brand, model and engine size (cc).' });

        const newProfile = new BikeProfile({
            user: userId,
            brand,
            model,
            cc,
            bs
        });

        const savedProfile = await newProfile.save();
        res.status(201).json({
            message: "Bike Profile Created", savedProfile
        });
    } catch (error) {
        res.status(500).json({ message: 'Server error', error });
    }
};

// Get all bike profiles by user ID
export const getBikeProfilesByUser = async (req, res) => {
    try {
        const userId = req.user._id;
        const profiles = await BikeProfile.find({ user: userId });
        res.status(200).json(profiles);
    } catch (error) {
        res.status(500).json({ message: 'Server error', error });
    }
};

// Update bike profile by ID
export const updateBikeProfile = async (req, res) => {
    try {
        // Customers can change only their own bikes
        const updated = await BikeProfile.findOneAndUpdate({ _id: req.params.id, user: req.user._id }, bikeFields(req.body), { new: true, runValidators: true });

        if (!updated) return res.status(404).json({ message: 'Profile not found' });
        res.status(200).json(updated);
    } catch (error) {
        res.status(500).json({ message: 'Server error', error });
    }
};

// Delete bike profile by ID
export const deleteBikeProfile = async (req, res) => {
    try {
        const deleted = await BikeProfile.findOneAndDelete({ _id: req.params.id, user: req.user._id });

        if (!deleted) return res.status(404).json({ message: 'Profile not found' });
        res.status(200).json({ message: 'Profile deleted successfully' });
    } catch (error) {
        res.status(500).json({ message: 'Server error', error });
    }
};
