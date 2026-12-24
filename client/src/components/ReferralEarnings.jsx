import { useEffect, useState } from 'react';
import { Copy, CheckCheck } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import axiosClient from '../service/axiosClient';
import { useSelector } from "react-redux";
import QRGenerator from './QRGenerator';
import { buildReferralUrl } from '../utils/referral';
export default function ReferralEarnings() {
    const [copied, setCopied] = useState(false);
    const [total, setTotal] = useState(null);
    // The page is used by staff and by vendors; a browser can hold both sign-ins
    const isVendor = useLocation().pathname.startsWith('/vendor/');
    const person = useSelector((state) => (isVendor ? state.vendorAuth.vendor : state.employeeAuth.employee));
    const code = person?.referralCode;
    const referralUrl = buildReferralUrl(code, person?.accountType);

    useEffect(() => {
        if (!code) return;
        axiosClient.get(`/api/user/getalluser/${code}`)
            .then(({ data }) => setTotal((data.users || data.data || []).length))
            .catch((err) => setTotal(err.response?.status === 404 ? 0 : null));
    }, [code]);

    const copyToClipboard = () => {
        navigator.clipboard.writeText(code);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    return (
        <div className="max-w-2xl mx-auto p-6 rounded-lg shadow-lg bg-white">
            {/* Header */}
            <div className="mb-8 text-center">
                <h1 className="text-3xl font-bold" style={{ color: '#e2a731' }}>Referral & Earnings</h1>
                <p className="text-gray-600 mt-2">Share with friends and earn rewards together</p>
            </div>

            {/* Stats Section */}
            <div className="grid grid-cols-1 gap-4 mb-8">
                <div className="bg-gray-50 p-4 rounded-lg text-center">
                    <p className="text-gray-500 text-sm">Total Referrals</p>
                    <p className="text-2xl font-bold mt-1">{total ?? '—'}</p>
                </div>
            </div>

            {/* Referral Code Section */}
            <div className="bg-gray-50 p-6 rounded-lg mb-6">
                <p className="text-gray-500 mb-2">Your Referral Code</p>
                <div className="flex items-center">
                    <div className="flex-1 bg-white p-3 rounded-l-md border border-r-0 border-gray-200 font-mono font-semibold text-lg">
                        {code || '—'}
                    </div>
                    <button
                        onClick={copyToClipboard}
                        className="p-3 rounded-r-md flex items-center justify-center"
                        style={{ backgroundColor: '#e2a731' }}
                    >
                        {copied ? <CheckCheck size={20} color="white" /> : <Copy size={20} color="white" />}
                    </button>
                </div>
            </div>

            {/* Referral Link Section */}
            <div className="bg-gray-50 p-6 rounded-lg mb-6">
                <p className="text-gray-500 mb-2">Your Referral Link</p>
                <div className="flex items-center">
                    <div className="flex-1 bg-white p-3 rounded-l-md border border-r-0 border-gray-200 truncate text-sm">
                        {referralUrl}
                    </div>
                </div>
            </div>

            <QRGenerator
                text={referralUrl}
                requireApproval={false}
            />
            {/* How It Works Section */}
            <div className="bg-gray-50 p-6 rounded-lg">
                <h2 className="font-semibold mb-4" style={{ color: '#e2a731' }}>How It Works</h2>
                <div className="space-y-3">
                    <div className="flex items-start">
                        <div className="w-6 h-6 rounded-full flex items-center justify-center mr-3 flex-shrink-0 text-white font-semibold text-xs" style={{ backgroundColor: '#e2a731' }}>1</div>
                        <p className="text-gray-600">Share your unique referral code with friends</p>
                    </div>
                    <div className="flex items-start">
                        <div className="w-6 h-6 rounded-full flex items-center justify-center mr-3 flex-shrink-0 text-white font-semibold text-xs" style={{ backgroundColor: '#e2a731' }}>2</div>
                        <p className="text-gray-600">They install the app and sign up with your code</p>
                    </div>
                    <div className="flex items-start">
                        <div className="w-6 h-6 rounded-full flex items-center justify-center mr-3 flex-shrink-0 text-white font-semibold text-xs" style={{ backgroundColor: '#e2a731' }}>3</div>
                        <p className="text-gray-600">Your referral is counted when they join</p>
                    </div>
                </div>
            </div>
        </div>
    );
}