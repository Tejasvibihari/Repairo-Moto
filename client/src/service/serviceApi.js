import axiosClient from './axiosClient';

// Admin CRUD for the services offered (admin / manager / operational manager).
export const serviceApi = {
    // No params -> every service. With params (brandId, modelId, search, searchIn, page, limit)
    // the server filters / pages them.
    list: (params) => axiosClient.get('/api/admin/services', params ? { params } : undefined),
    get: (id) => axiosClient.get(`/api/admin/services/${id}`),
    create: (payload) => axiosClient.post('/api/admin/services', payload),
    update: (id, payload) => axiosClient.put(`/api/admin/services/${id}`, payload),
    remove: (id) => axiosClient.delete(`/api/admin/services/${id}`),
};

// Brands and their models, for the brand / model pickers.
export const brandApi = {
    list: () => axiosClient.get('/api/admin/brands/getbrands'),
};

/** Brands with their models as a plain array: [{ _id, brandName, models: [{ _id, name }] }] */
export const fetchBrands = async () => {
    const res = await brandApi.list();
    const data = res.data;
    return Array.isArray(data) ? data : data?.brands ?? [];
};

/**
 * One page of the services of the selected bike, for the invoice's "pick a saved service" list.
 * Resolves to { services, hasMore }. Empty params are dropped.
 */
export const fetchServicesPage = async ({ page = 1, limit = 10, brandId, modelId, brand, model, search } = {}) => {
    const params = { page, limit, brandId, modelId, brand, model, search, searchIn: 'name' };
    Object.keys(params).forEach((k) => (params[k] === undefined || params[k] === null || params[k] === '') && delete params[k]);
    const res = await serviceApi.list(params);
    const services = res.data?.services || [];
    return { services, hasMore: Boolean(res.data?.pagination?.hasMore) && services.length > 0 };
};

const norm = (v) => String(v ?? '').trim().toLowerCase();

/**
 * Services that belong to a bike, matched by brand / model NAME (the manual invoice
 * stores the vehicle as free text). Brand is matched first; the model is also matched
 * when the vehicle has one. `vehicle` = { brand, model, modelName }.
 */
export const servicesForVehicle = (services, vehicle = {}) => {
    const brand = norm(vehicle.brand);
    if (!brand) return [];
    const models = [vehicle.model, vehicle.modelName].map(norm).filter(Boolean);
    return services.filter((s) => norm(s.brandName) === brand && (!models.length || models.includes(norm(s.modelName))));
};

// 90 -> "1 hr 30 min", 45 -> "45 min", 120 -> "2 hr"
export const formatDuration = (minutes) => {
    const total = Number(minutes);
    if (!Number.isFinite(total) || total <= 0) return '—';
    const h = Math.floor(total / 60);
    const m = total % 60;
    if (h && m) return `${h} hr ${m} min`;
    if (h) return `${h} hr`;
    return `${m} min`;
};

export const formatPrice = (price) => {
    const n = Number(price);
    if (!Number.isFinite(n)) return '—';
    return `₹${n.toLocaleString('en-IN')}`;
};
