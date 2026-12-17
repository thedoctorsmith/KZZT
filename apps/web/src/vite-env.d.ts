/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Language used when neither the user nor the browser picks a supported one: en or fr */
  readonly VITE_DEFAULT_LOCALE?: string;
}
