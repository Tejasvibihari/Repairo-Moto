import axiosClient from './axiosClient';

const base = '/api/admin/inventory';
const data = (r) => r.data;
const clean = (params) => Object.fromEntries(Object.entries(params || {}).filter(([, v]) => v !== '' && v !== undefined && v !== null));

export const inventoryApi = {
    parts: (params) => axiosClient.get(`${base}/parts`, { params: clean(params) }).then(data),
    pick: (params) => axiosClient.get(`${base}/parts/pick`, { params: clean(params) }).then((r) => r.data.parts || []),
    savePart: (id, body) => (id ? axiosClient.put(`${base}/parts/${id}`, body) : axiosClient.post(`${base}/parts`, body)).then(data),
    removePart: (id, writeOff) => axiosClient.delete(`${base}/parts/${id}`, { params: writeOff ? { writeOff: 1 } : {} }).then(data),
    adjust: (id, quantity, reason) => axiosClient.post(`${base}/parts/${id}/adjust`, { quantity, reason }).then(data),
    history: (id) => axiosClient.get(`${base}/parts/${id}/history`).then((r) => r.data.history || []),
    purchases: (params) => axiosClient.get(`${base}/purchases`, { params: clean(params) }).then(data),
    buy: (body) => axiosClient.post(`${base}/purchases`, body).then(data),
    setPaid: (id, vendorPaid) => axiosClient.patch(`${base}/purchases/${id}`, { vendorPaid }).then(data),
    cancelPurchase: (id) => axiosClient.post(`${base}/purchases/${id}/cancel`).then(data),
    correctPrice: (id, partId, cost) => axiosClient.post(`${base}/purchases/${id}/price`, { partId, cost }).then(data),
    returnParts: (id, partId, quantity) => axiosClient.post(`${base}/purchases/${id}/return`, { partId, quantity }).then(data),
    order: (id) => axiosClient.get(`${base}/orders/${id}`).then(data),
    vendors: () => axiosClient.get(`${base}/vendors`).then((r) => r.data.vendors || []),
    saveVendor: (id, partsDiscount) => axiosClient.put(`${base}/vendors/${id}`, { partsDiscount }).then(data),
    report: (params) => axiosClient.get(`${base}/report`, { params: clean(params) }).then(data),
};

/** What one part costs from this vendor: the price agreed for the part, else the vendor's discount on the MRP. */
export const tieUpPrice = ({ part, vendor, mrp }) => {
    const agreed = part?.vendorRates?.find((r) => r.vendorId === vendor?._id);
    if (agreed) return agreed.price;
    const price = Number(mrp) || part?.sellPrice;
    if (!vendor?.partsDiscount || !(price > 0)) return null;
    return Math.round(price * (100 - vendor.partsDiscount)) / 100;
};

/** The part of a line: the chosen one, or the one with exactly the typed name. */
export const partOfLine = (catalog, { partId, name }) => catalog.find((p) => (partId ? p._id === partId : p.name.toLowerCase() === String(name || '').trim().replace(/\s+/g, ' ').toLowerCase()));

export const bikesText = (fits = []) => (fits.length ? fits.map((f) => [f.brand, f.model].filter(Boolean).join(' ')).join(', ') : 'Any bike');
