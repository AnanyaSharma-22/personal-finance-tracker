import { BrowserRouter } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider } from './context/AuthContext';
import AppRoutes from './routes/AppRoutes';

/**
 * Wraps the whole app in its global providers:
 *  - ThemeProvider: light/dark mode and currency setting
 *  - AuthProvider:  logged-in user, token, login/logout
 *  - BrowserRouter: page navigation with real URLs (/login, /transactions, ...)
 */
export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}