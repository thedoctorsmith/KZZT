// ====================================================
// Saving and exporting code
// Uses the native OS dialog (Tauri & Web File System API)
// ====================================================
import i18n from '../i18n';

export const LANGUAGE_FILE_EXTENSIONS: Record<string, string> = {
  // Web & Scripting
  javascript: '.js',
  js: '.js',
  typescript: '.ts',
  ts: '.ts',
  jsx: '.jsx',
  tsx: '.tsx',
  php: '.php',
  python: '.py',
  py: '.py',
  ruby: '.rb',
  rb: '.rb',
  perl: '.pl',
  lua: '.lua',

  // Systems & compiled
  rust: '.rs',
  rs: '.rs',
  go: '.go',
  golang: '.go',
  c: '.c',
  cpp: '.cpp',
  'c++': '.cpp',
  cc: '.cpp',
  cxx: '.cpp',
  h: '.h',
  hpp: '.hpp',
  csharp: '.cs',
  'c#': '.cs',
  cs: '.cs',
  java: '.java',
  kotlin: '.kt',
  kt: '.kt',
  swift: '.swift',
  dart: '.dart',

  // Balisage, Styles & Configurations
  html: '.html',
  html5: '.html',
  htm: '.html',
  css: '.css',
  scss: '.scss',
  sass: '.sass',
  less: '.less',
  json: '.json',
  json5: '.json5',
  xml: '.xml',
  svg: '.svg',
  yaml: '.yml',
  yml: '.yml',
  toml: '.toml',
  ini: '.ini',
  env: '.env',
  markdown: '.md',
  md: '.md',
  docker: '.dockerfile',
  dockerfile: '.dockerfile',

  // Databases
  sql: '.sql',
  mysql: '.sql',
  pgsql: '.sql',
  postgresql: '.sql',
  postgres: '.sql',
  sqlite: '.sql',

  // Shell & system scripts
  bash: '.sh',
  sh: '.sh',
  shell: '.sh',
  zsh: '.sh',
  fish: '.fish',
  powershell: '.ps1',
  ps1: '.ps1',
  bat: '.bat',
  cmd: '.cmd',
};

/**
 * Returns the right file extension for a given language
 */
export function getLanguageExtension(language?: string): string {
  if (!language) return '.txt';
  const clean = language.toLowerCase().trim();
  return LANGUAGE_FILE_EXTENSIONS[clean] || (clean.startsWith('.') ? clean : `.${clean}`);
}

/**
 * Resolves the final file name, making sure the extension matches the language
 */
export function resolveCodeFileName(title?: string, language?: string): string {
  const extension = getLanguageExtension(language);
  const cleanTitle = title?.trim();

  if (!cleanTitle) {
    return `code${extension}`;
  }

  // The title already ends exactly with the language's extension
  if (cleanTitle.toLowerCase().endsWith(extension.toLowerCase())) {
    return cleanTitle;
  }

  // The title already has a standard 1-to-8-character extension
  const hasExtension = /\.[a-zA-Z0-9_-]{1,8}$/.test(cleanTitle);
  if (hasExtension) {
    return cleanTitle;
  }

  // Otherwise append the language's extension
  return `${cleanTitle}${extension}`;
}

/**
 * Lets the user choose where to save the code
 * through the operating system's native dialog.
 */
export async function downloadTextFile(
  code: string,
  language?: string,
  title?: string,
): Promise<'saved' | 'downloaded' | 'cancelled' | 'failed'> {
  const extension = getLanguageExtension(language);
  const fileName = resolveCodeFileName(title, language);
  const cleanLang = (language || 'code').toUpperCase();
  const cleanExt = extension.replace(/^\./, '');

  // 1. Tauri desktop: the native dialog is opened on the Rust side,
  //    which only writes to the location the user picked (the page never provides a path).
  const isTauri = typeof window !== 'undefined' && Boolean((window as any).__TAURI_INTERNALS__);
  if (isTauri) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const saved = await invoke<boolean>('save_code_file', {
        fileName,
        extension: cleanExt,
        content: code,
      });
      return saved ? 'saved' : 'cancelled';
    } catch (tauriErr) {
      console.warn(
        'Enregistrement natif Tauri indisponible ou erreur, repli vers API Web :',
        tauriErr,
      );
    }
  }

  // 2. Modern browser: File System Access API (showSaveFilePicker)
  if (typeof window !== 'undefined' && 'showSaveFilePicker' in window) {
    try {
      const handle = await (window as any).showSaveFilePicker({
        suggestedName: fileName,
        types: [
          {
            description: i18n.t('codeDownload.file', { cleanLang, extension }),
            accept: {
              'text/plain': [extension],
            },
          },
        ],
      });

      const writable = await handle.createWritable();
      await writable.write(code);
      await writable.close();
      return 'saved';
    } catch (fsErr: any) {
      // The user cancelled the picker: stop here
      if (fsErr.name === 'AbortError') return 'cancelled';
      console.warn(
        'showSaveFilePicker indisponible ou annulé, repli vers téléchargement classique :',
        fsErr,
      );
    }
  }

  // 3. Repli navigateurs classiques (Firefox, anciens navigateurs)
  try {
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    return 'downloaded';
  } catch (err) {
    console.error('Erreur lors du téléchargement du code :', err);
    return 'failed';
  }
}
