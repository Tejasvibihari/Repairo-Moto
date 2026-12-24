import Lead from '../Models/leadModel.js';
import { createNotification, getAdminRecipients } from '../services/notificationService.js';
import { localNumber } from '../Utils/phone.js';

const REPEAT_MS = 10 * 60 * 1000;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const text = (value, max) => String(value ?? '').trim().slice(0, max);

// POST /api/contact   { name, phone, email?, message }
// The message becomes a new lead, so the team sees it in the lead list and can call back.
export const sendContactMessage = async (req, res) => {
    try {
        const name = text(req.body?.name, 80);
        const email = text(req.body?.email, 120);
        const message = text(req.body?.message, 2000);
        const phone = localNumber(req.body?.phone);
        if (!name || !message) return res.status(400).json({ message: 'Please enter your name and message.' });
        if (!phone) return res.status(400).json({ message: 'Enter a valid 10-digit mobile number so we can call you back.' });
        if (email && !EMAIL.test(email)) return res.status(400).json({ message: 'Enter a valid e-mail address.' });

        const remark = { text: email ? `${message}\nE-mail: ${email}` : message };
        const recent = await Lead.findOne({
            'customer.phone': phone, source: 'website', leadBy: 'Website', isDeleted: false,
            createdAt: { $gt: new Date(Date.now() - REPEAT_MS) },
        });
        if (recent) {
            // A second message within minutes is added to the same lead (and a flood cannot fill the list).
            if (recent.remarks.length < 5) {
                recent.remarks.push(remark);
                await recent.save();
            }
        } else {
            await Lead.create({ customer: { name, phone }, source: 'website', leadBy: 'Website', remarks: [remark] });
            const recipients = await getAdminRecipients();
            if (recipients.length) {
                await createNotification({
                    type: 'general',
                    title: '✉️ New Website Message',
                    body: `${name} (${phone}): ${message.slice(0, 120)}`,
                    recipients,
                }).catch((e) => console.error('Contact notification failed:', e.message));
            }
        }
        res.status(201).json({ message: 'Thank you! We have received your message and will call you soon.' });
    } catch (error) {
        console.error('Contact message failed:', error);
        res.status(500).json({ message: 'Your message could not be sent. Please call us instead.' });
    }
};
