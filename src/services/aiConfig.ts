/**
 * AI & Server Configuration for PillSync (supports Web server proxy AND standalone Mobile on-device Gemini API).
 */
const GEMINI_API_KEY_STORAGE = 'pillsync_gemini_api_key';
const SERVER_URL_STORAGE = 'pillsync_server_url';
const DEFAULT_PILLSYNC_PROXY_URL = 'https://pillsync-proxy.syedaafaqarif2021.workers.dev';

function safeStorageGet(key: string): string {
  try {
    if (typeof localStorage !== 'undefined') {
      return (localStorage.getItem(key) || '').trim();
    }
  } catch {
    // ignore storage errors
  }
  return '';
}

function safeStorageSet(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      const clean = value.trim();
      if (clean) {
        localStorage.setItem(key, clean);
      } else {
        localStorage.removeItem(key);
      }
    }
  } catch {
    // ignore storage errors
  }
}

export function isNativeCapacitorApp(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as any).Capacitor;
  if (cap && typeof cap.isNativePlatform === 'function') {
    return !!cap.isNativePlatform();
  }
  const proto = window.location?.protocol || '';
  return proto === 'capacitor:' || proto === 'ionic:';
}

export function getGeminiApiKey(): string {
  // Never bundle VITE_GEMINI_API_KEY from .env.local into public client/APK builds.
  // PillSync runs 100% API-free by default; users may optionally supply their own key in Settings.
  return safeStorageGet(GEMINI_API_KEY_STORAGE);
}

export function setGeminiApiKey(key: string): void {
  safeStorageSet(GEMINI_API_KEY_STORAGE, key);
}

export function getServerBaseUrl(): string {
  const saved = safeStorageGet(SERVER_URL_STORAGE);
  const raw =
    saved ||
    (() => {
      try {
        const envUrl = (import.meta as any)?.env?.VITE_PILLSYNC_SERVER_URL;
        return typeof envUrl === 'string' && envUrl.trim() ? envUrl.trim() : DEFAULT_PILLSYNC_PROXY_URL;
      } catch {
        return DEFAULT_PILLSYNC_PROXY_URL;
      }
    })();
  return raw.replace(/\/+$/, '');
}

export function setServerBaseUrl(url: string): void {
  safeStorageSet(SERVER_URL_STORAGE, url.replace(/\/+$/, ''));
}

export function resolveApiUrl(path: string): string {
  const base = getServerBaseUrl();
  if (!base) return path;
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

export function shouldUseDirectGemini(): boolean {
  const hasKey = !!getGeminiApiKey();
  if (!hasKey) return false;
  // On native mobile without an explicit custom backend URL, call Gemini directly from device.
  if (isNativeCapacitorApp() && !getServerBaseUrl()) {
    return true;
  }
  return false;
}

export async function createDirectGeminiClient(apiKey: string) {
  const { GoogleGenAI } = await import('@google/genai');
  return new GoogleGenAI({ apiKey });
}
