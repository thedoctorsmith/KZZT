import { useThemeLogo } from '../lib/theme';

// App logo, in the colors of the chosen palette
export function ThemeLogo({ className }: { className?: string }) {
  return <img src={useThemeLogo()} alt="Logo" className={className} />;
}
