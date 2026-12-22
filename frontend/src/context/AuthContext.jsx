import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import api, { TOKEN_KEY, USER_KEY, AUTH_EXPIRED_EVENT } from '../api/axios';

const AuthContext = createContext(null);

const SESSION_EXPIRED_MESSAGE = 'Your session has expired. Please log in again.';
const EMPTY_AUTH = { token: null, user: null };

// Reads the "exp" (expiry) time from a JWT, in milliseconds.
// This only READS the token; the backend still verifies it on every request.
function getTokenExpiry(token) {
  try {
    const payloadPart = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(payloadPart));
    return typeof payload.exp === 'number' ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

function clearStoredAuth() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

// Restores a saved login (persistent login), if the token has not expired.
function loadStoredAuth() {
  const token = localStorage.getItem(TOKEN_KEY);
  const userJson = localStorage.getItem(USER_KEY);
  if (!token || !userJson) return EMPTY_AUTH;

  const expiry = getTokenExpiry(token);
  if (!expiry || expiry <= Date.now()) {
    clearStoredAuth();
    return EMPTY_AUTH;
  }

  try {
    const user = JSON.parse(userJson);
    if (!user?.id || !user?.role) throw new Error('Invalid stored user');
    return { token, user };
  } catch {
    clearStoredAuth();
    return EMPTY_AUTH;
  }
}

export function AuthProvider({ children }) {
  // Lazy initial state: the saved login is read once, before the first render,
  // so protected pages never flash the login screen on refresh.
  const [auth, setAuth] = useState(loadStoredAuth);
  const [sessionMessage, setSessionMessage] = useState('');

  const logout = useCallback(() => {
    clearStoredAuth();
    setAuth(EMPTY_AUTH);
  }, []);

  // POST /api/auth/login → { data: { token, user: { id, name, email, role } } }
  const login = useCallback(async (email, password) => {
    const response = await api.post('/auth/login', { email, password });
    const { token, user } = response.data.data;

    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
    setAuth({ token, user });
    setSessionMessage('');
    return user;
  }, []);

  // POST /api/auth/register → { data: { user } } (no token, and no role is ever sent)
  const register = useCallback(async (name, email, password) => {
    const response = await api.post('/auth/register', { name, email, password });
    return response.data.data.user;
  }, []);

  const clearSessionMessage = useCallback(() => setSessionMessage(''), []);

  // 1. Axios reported a 401 (expired/invalid token or deleted account).
  useEffect(() => {
    function handleExpired(event) {
      setAuth(EMPTY_AUTH);
      setSessionMessage(event.detail?.message || SESSION_EXPIRED_MESSAGE);
    }
    window.addEventListener(AUTH_EXPIRED_EVENT, handleExpired);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, handleExpired);
  }, []);

  // 2. Log out automatically when the token's expiry time arrives.
  useEffect(() => {
    if (!auth.token) return undefined;
    const expiry = getTokenExpiry(auth.token);
    if (!expiry) return undefined;

    const msLeft = expiry - Date.now();
    const timer = setTimeout(() => {
      logout();
      setSessionMessage(SESSION_EXPIRED_MESSAGE);
    }, Math.max(0, Math.min(msLeft, 2147483647))); // setTimeout's maximum delay

    return () => clearTimeout(timer);
  }, [auth.token, logout]);

  // 3. Keep several open browser tabs in sync (login/logout in one tab updates the others).
  useEffect(() => {
    function handleStorage(event) {
      if (event.key === TOKEN_KEY || event.key === USER_KEY || event.key === null) {
        setAuth(loadStoredAuth());
      }
    }
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  // useMemo: consumers only re-render when auth data actually changes.
  const value = useMemo(() => {
    const role = auth.user?.role ?? null;
    return {
      user: auth.user,
      token: auth.token,
      role,
      isAuthenticated: Boolean(auth.token && auth.user),
      isAdmin: role === 'admin',
      canModify: role === 'admin' || role === 'user', // may create/edit/delete transactions
      isReadOnly: role === 'read-only',
      hasRole: (...roles) => roles.includes(role),
      login,
      register,
      logout,
      sessionMessage,
      clearSessionMessage,
    };
  }, [auth, login, register, logout, sessionMessage, clearSessionMessage]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// Hook used by components: const { user, isAdmin, login } = useAuth();
// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used inside <AuthProvider>');
  }
  return context;
}