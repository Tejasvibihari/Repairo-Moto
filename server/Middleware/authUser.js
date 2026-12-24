import jwt from 'jsonwebtoken';
import User from '../Models/userModel.js';
import { isSuspended, suspendedBody } from '../Utils/userAuth.js';


const authenticate = ({ allowSuspended }) => async (req, res, next) => {
    const token = req.header('Authorization')?.replace('Bearer ', '');
    if (!token) {
        return res.status(401).json({ message: 'Access denied. No token provided.' });
    }

    try {
        const decoded = jwt.verify(token, process.env.USER_JWT_SECRET);
        const user = await User.findById(decoded.id).select('-password');
        if (!user) {
            return res.status(401).json({ message: 'User not found' });
        }

        // 401 (not 403) on purpose: app versions already on customers' phones log out on 401.
        if (!allowSuspended && isSuspended(user)) {
            return res.status(401).json(suspendedBody(user));
        }

        req.user = user;
        next();
    } catch (error) {
        return res.status(401).json({ message: 'Invalid token Please Login Again' });
    }
};

const authUser = authenticate({ allowSuspended: false });

// Only for recording a payment the customer has already made (suspended while paying).
export const authUserAllowSuspended = authenticate({ allowSuspended: true });

export default authUser;
