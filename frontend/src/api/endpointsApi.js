import api from './client';

// Endpoints CRUD
export const getEndpoints = () => api.get('/endpoints');
export const getEndpointById = (id) => api.get(`/endpoints/${id}`);
export const addEndpoint = (payload) => api.post('/endpoints', payload);
export const updateEndpoint = (id, updates) => api.put(`/endpoints/${id}`, updates);
export const deleteEndpoint = (id) => api.delete(`/endpoints/${id}`);
export const toggleEndpoint = (id) => api.patch(`/endpoints/${id}/toggle`);
export const triggerCheck = (id) => api.post(`/endpoints/${id}/check`);

// History, Incidents & Alerts
export const getEndpointHistory = (id) => api.get(`/endpoints/${id}/history`);
export const getIncidents = () => api.get('/incidents');
export const getAlerts = () => api.get('/alerts');
export const testEndpointAlert = (id, payload = {}) => api.post(`/endpoints/${id}/test-alert`, payload);
export const getDashboardSummary = () => api.get('/dashboard/summary');

// Team Management (Manager only)
export const getDevelopers = () => api.get('/manager/team');
export const approveDeveloper = (id, code) => api.post(`/manager/approve/${id}`, { developerCode: code });
export const rejectDeveloper = (id) => api.post(`/manager/reject/${id}`);
export const createDeveloper = (payload) => api.post('/manager/developers', payload);
export const deleteDeveloper = (id) => api.delete(`/manager/developers/${id}`);
