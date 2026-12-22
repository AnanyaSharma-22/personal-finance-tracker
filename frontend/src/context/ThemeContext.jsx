import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

const ThemeContext = createContext(null);

const THEME_KEY = 'pft_theme';
const CURRENCY_KEY = 'pft_currency';

// App setting: which currency amounts are shown in. Change the default if you like.
export const CURRENCIES = ['USD', 'INR', 'EUR', 'GBP'];
const DEFAULT_CURRENCY = 'INR';

function getInitialTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  if (saved === 'light' || saved === 'dark') return saved;
  // First visit: follow the operating system's preference.
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function getInitialCurrency() {
  const saved = localStorage.getItem(CURRENCY_KEY);
  return CURRENCIES.includes(saved) ? saved : DEFAULT_CURRENCY;
}

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(getInitialTheme);
  const [currency, setCurrencyState] = useState(getInitialCurrency);

  // Apply the theme: Tailwind's dark: classes react to the "dark" class on <html>.
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    root.style.colorScheme = theme; // native form controls and scrollbars match too
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((current) => (current === 'dark' ? 'light' : 'dark'));
  }, []);

  const setCurrency = useCallback((code) => {
    if (!CURRENCIES.includes(code)) return;
    setCurrencyState(code);
    localStorage.setItem(CURRENCY_KEY, code);
  }, []);

  // One shared money formatter. The backend sends exact amounts as strings
  // (e.g. "1250.50"); we convert to a number only for display.
 const formatCurrency = useCallback(
  (amount) =>
    new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(Number(amount) || 0),
  [currency]
);

  const value = useMemo(
    () => ({
      theme,
      isDark: theme === 'dark',
      toggleTheme,
      currency,
      setCurrency,
      currencies: CURRENCIES,
      formatCurrency,
    }),
    [theme, toggleTheme, currency, setCurrency, formatCurrency]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

// Hook used by components: const { isDark, toggleTheme, formatCurrency } = useTheme();
// eslint-disable-next-line react-refresh/only-export-components
export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used inside <ThemeProvider>');
  }
  return context;
}