import React from 'react';

export interface LanguageIconProps {
  language?: string;
  className?: string;
  mode?: 'icon' | 'badge';
  style?: React.CSSProperties;
}

export const LANGUAGE_BRAND_COLORS: Record<string, string> = {
  php: '#777bb4',
  typescript: '#3178c6',
  ts: '#3178c6',
  javascript: '#f7df1e',
  js: '#f7df1e',
  python: '#38bdf8',
  py: '#38bdf8',
  rust: '#dea584',
  rs: '#dea584',
  go: '#00add8',
  golang: '#00add8',
  html: '#e34f26',
  html5: '#e34f26',
  css: '#1572b6',
  css3: '#1572b6',
  sql: '#f59e0b',
  mysql: '#f59e0b',
  postgresql: '#336791',
  json: '#00f59b',
  bash: '#4ade80',
  sh: '#4ade80',
  shell: '#4ade80',
  cpp: '#00599c',
  'c++': '#00599c',
  csharp: '#239120',
  'c#': '#239120',
  cs: '#239120',
  yaml: '#cb171e',
  yml: '#cb171e',
  markdown: '#38bdf8',
  md: '#38bdf8',
  docker: '#2496ed',
  java: '#f89820',
  kotlin: '#7f52ff',
  swift: '#f05138',
  ruby: '#cc342d',
  dart: '#0175c2',
  react: '#61dafb',
  vue: '#42b883',
};

// Mapping to the official Devicon classes (https://devicons.io/)
// Used in monochrome (without the 'colored' class) to match the app's look
export const DEVICON_CLASSES: Record<string, string> = {
  php: 'devicon-php-plain',
  typescript: 'devicon-typescript-plain',
  ts: 'devicon-typescript-plain',
  javascript: 'devicon-javascript-plain',
  js: 'devicon-javascript-plain',
  python: 'devicon-python-plain',
  py: 'devicon-python-plain',
  rust: 'devicon-rust-plain',
  rs: 'devicon-rust-plain',
  go: 'devicon-go-plain',
  golang: 'devicon-go-plain',
  html: 'devicon-html5-plain',
  html5: 'devicon-html5-plain',
  css: 'devicon-css3-plain',
  css3: 'devicon-css3-plain',
  sql: 'devicon-mysql-plain',
  mysql: 'devicon-mysql-plain',
  postgres: 'devicon-postgresql-plain',
  postgresql: 'devicon-postgresql-plain',
  json: 'devicon-json-plain',
  bash: 'devicon-bash-plain',
  sh: 'devicon-bash-plain',
  shell: 'devicon-bash-plain',
  cpp: 'devicon-cplusplus-plain',
  'c++': 'devicon-cplusplus-plain',
  csharp: 'devicon-csharp-plain',
  'c#': 'devicon-csharp-plain',
  cs: 'devicon-csharp-plain',
  yaml: 'devicon-yaml-plain',
  yml: 'devicon-yaml-plain',
  markdown: 'devicon-markdown-original',
  md: 'devicon-markdown-original',
  docker: 'devicon-docker-plain',
  java: 'devicon-java-plain',
  kotlin: 'devicon-kotlin-plain',
  swift: 'devicon-swift-plain',
  ruby: 'devicon-ruby-plain',
  dart: 'devicon-dart-plain',
  react: 'devicon-react-original',
  vue: 'devicon-vuejs-plain',
};

export function getLanguageBrandColor(lang?: string): string {
  if (!lang) return '#00f59b';
  const clean = lang.toLowerCase().trim();
  return LANGUAGE_BRAND_COLORS[clean] || '#00f59b';
}

export function getDeviconClass(lang?: string): string {
  if (!lang) return 'devicon-code-plain';
  const clean = lang.toLowerCase().trim();
  return DEVICON_CLASSES[clean] || 'devicon-code-plain';
}

export const LanguageIcon: React.FC<LanguageIconProps> = ({
  language = 'typescript',
  className = 'w-4 h-4',
  mode = 'icon',
  style,
}) => {
  const cleanLang = (language || 'typescript').toLowerCase().trim();
  const brandColor = getLanguageBrandColor(cleanLang);
  const deviconClass = getDeviconClass(cleanLang);

  if (mode === 'badge') {
    return (
      <div
        className={`inline-flex items-center justify-center rounded-xs transition-all ${className}`}
        style={{
          backgroundColor: `${brandColor}18`,
          borderColor: `${brandColor}45`,
          borderWidth: 1,
          color: brandColor,
          boxShadow: `0 0 10px ${brandColor}22`,
          ...style,
        }}
        title={cleanLang.toUpperCase()}
      >
        <i
          className={`${deviconClass} text-[14px] leading-none text-current inline-block select-none`}
          aria-hidden="true"
        />
      </div>
    );
  }

  return (
    <span
      className={`inline-flex items-center justify-center ${className}`}
      style={{ color: brandColor, ...style }}
    >
      <i
        className={`${deviconClass} text-[14px] leading-none text-current inline-block select-none`}
        aria-hidden="true"
      />
    </span>
  );
};
