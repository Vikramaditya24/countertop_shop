/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_JOBS_BACKEND?: 'http' | 'local';
  readonly VITE_BACKEND?: 'http' | 'local';
}
