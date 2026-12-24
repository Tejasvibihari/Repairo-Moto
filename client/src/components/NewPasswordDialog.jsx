import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import Button from '@mui/material/Button';

/** Shown once after adding a staff member or vendor. It stays open until it is closed on purpose. */
export default function NewPasswordDialog({ account, onClose }) {
    const [copied, setCopied] = useState(false);
    if (!account) return null;
    const copy = async () => {
        await navigator.clipboard?.writeText(`Sign-in: ${account.email}\nPassword: ${account.password}`);
        setCopied(true);
    };
    const close = () => { setCopied(false); onClose(); };
    return (
        <Dialog open maxWidth="xs" fullWidth aria-labelledby="new-password-title">
            <DialogTitle id="new-password-title">{account.name} was added</DialogTitle>
            <DialogContent>
                <p className="text-sm text-gray-600">Give them these sign-in details now. The password cannot be shown again.</p>
                <dl className="mt-4 rounded-xl border border-primary/40 bg-primary/10 p-4 text-sm">
                    <dt className="text-gray-500">E-mail</dt>
                    <dd className="break-all font-semibold text-secondary">{account.email}</dd>
                    <dt className="mt-3 text-gray-500">Password</dt>
                    <dd className="font-mono text-lg font-bold text-secondary">{account.password}</dd>
                </dl>
            </DialogContent>
            <DialogActions>
                <Button onClick={copy} startIcon={copied ? <Check size={16} /> : <Copy size={16} />}>{copied ? 'Copied' : 'Copy'}</Button>
                <Button onClick={close} variant="contained" sx={{ bgcolor: '#e2a731', color: '#111', '&:hover': { bgcolor: '#c98f1f' } }}>I have noted it</Button>
            </DialogActions>
        </Dialog>
    );
}
