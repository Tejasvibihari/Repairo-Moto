import express from 'express';
import { sendContactMessage } from '../Controllers/contactController.js';

const router = express.Router();

router.post('/', sendContactMessage); // public: the form on the Contact page

export default router;
