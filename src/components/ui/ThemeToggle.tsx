import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';

interface ThemeToggleProps {
  compact?: boolean;
  className?: string;
}

export function ThemeToggle({ compact = false, className = '' }: ThemeToggleProps) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? 'Switch to white mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to white mode' : 'Switch to dark mode'}
      className={`inline-flex items-center justify-center gap-2 rounded-lg border border-white/12 bg-[#14141D] text-xs font-medium text-white transition-colors duration-150 hover:border-white/25 whitespace-nowrap shrink-0 cursor-pointer ${
        compact ? 'h-9 w-9 p-0' : 'px-3 py-2'
      } ${className}`}
    >
      {isDark ? (
        <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
      ) : (
        <Moon className="h-4 w-4 text-[#FF2D55]" aria-hidden="true" />
      )}
      {!compact && <span>{isDark ? 'White Mode' : 'Dark Mode'}</span>}
    </button>
  );
}
