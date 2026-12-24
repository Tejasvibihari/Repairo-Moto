import axiosClient from './axiosClient';

const url = (key) => `/api/admin/roles/${encodeURIComponent(key)}`;

export const rolesApi = {
    list: () => axiosClient.get('/api/admin/roles').then((r) => r.data),
    create: (role) => axiosClient.post('/api/admin/roles', role).then((r) => r.data),
    update: (key, role) => axiosClient.put(url(key), role).then((r) => r.data),
    remove: (key) => axiosClient.delete(url(key)).then((r) => r.data),
};

export const jobsApi = {
    mine: (view) => axiosClient.get('/api/employee/jobs', { params: { view } }).then((r) => r.data.jobs || []),
    update: (id, action, note) => axiosClient.patch(`/api/employee/jobs/${id}`, { action, note }).then((r) => r.data),
    staff: () => axiosClient.get('/api/admin/order/job-staff').then((r) => r.data.staff || []),
    assign: (orderId, employeeId, task) => axiosClient.post(`/api/admin/order/${orderId}/jobs`, { employeeId, task }).then((r) => r.data.jobs),
    remove: (orderId, jobId) => axiosClient.delete(`/api/admin/order/${orderId}/jobs/${jobId}`).then((r) => r.data.jobs),
};
