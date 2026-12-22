import axios from 'axios';

// localStorage keys used by the whole app
export const TOKEN_KEY = 'pft_token';
export const USER_KEY = 'pft_user';

// Event fired when the backend says our token is no longer valid (401).
// AuthContext listens for it and logs the user out.
export const AUTH_EXPIRED_EVENT = 'auth:expired';

// The API URL always comes from the environment (.env locally, hosting settings in production).
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL;

if (!API_BASE_URL) {
  console.error(
    'VITE_API_BASE_URL is not set. Add it to frontend/.env locally, ' +
      'and to your hosting provider settings for production builds.'
  );
}

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000, // 15 seconds
  headers: { 'Content-Type': 'application/json' },
});

// ---- Attach the JWT to every request ----
api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Login/register return 401 for wrong credentials; that is NOT an expired session.
const PUBLIC_AUTH_PATHS = ['/auth/login', '/auth/register'];

// ---- Handle expired / invalid tokens globally ----
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const url = error.config?.url || '';
    const isPublicAuthRequest = PUBLIC_AUTH_PATHS.some((path) => url.includes(path));

    if (status === 401 && !isPublicAuthRequest) {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
      window.dispatchEvent(
        new CustomEvent(AUTH_EXPIRED_EVENT, { detail: { message: getErrorMessage(error) } })
      );
    }

    return Promise.reject(error);
  }
);

/**
 * Turns any Axios error into a message we can show to the user.
 * Supports both backend error shapes:
 *   { success: false, error: { message, code } }   (normal errors)
 *   { success: false, message }                     (rate limit, 429)
 */
export function getErrorMessage(error, fallback = 'Something went wrong. Please try again.') {
  if (axios.isCancel(error)) return ''; // request was cancelled on purpose

  if (!error?.response) {
    if (error?.code === 'ECONNABORTED') {
      return 'The server took too long to respond. Please try again.';
    }
    return 'Cannot reach the server. Check your connection or try again later.';
  }

  const data = error.response.data;
  return data?.error?.message || data?.message || fallback;
}

export default api;