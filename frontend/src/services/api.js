import axios from 'axios';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const api = axios.create({
  baseURL: API_BASE,
});

// Attach token to every request
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Handle 401 globally
api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      window.location.href = '/login';
    }
    return Promise.reject(err);
  }
);

// Auth
export const authAPI = {
  signup: (data) => api.post('/auth/signup', data),
  login: (data) => api.post('/auth/login', data),
  logout: () => api.post('/auth/logout'),
  me: () => api.get('/auth/me'),
};

// Folders
export const foldersAPI = {
  list: (parentId) => api.get('/folders', { params: parentId ? { parentId } : {} }),
  get: (id) => api.get(`/folders/${id}`),
  create: (data) => api.post('/folders', data),
  rename: (id, name) => api.put(`/folders/${id}`, { name }),
  delete: (id) => api.delete(`/folders/${id}`),
};

// Images
export const imagesAPI = {
  list: (folderId) => api.get('/images', { params: { folderId } }),
  upload: (formData) => api.post('/images', formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  }),
  rename: (id, name) => api.put(`/images/${id}`, { name }),
  delete: (id) => api.delete(`/images/${id}`),
};

export default api;
