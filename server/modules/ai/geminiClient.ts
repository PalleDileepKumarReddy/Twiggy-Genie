import { GoogleGenAI } from '@google/genai';
import { resolveGeminiApiKey } from '../../config/env.ts';

let cachedClient: GoogleGenAI | null = null;
let cachedKey: string | null = null;

export function isGeminiConfigured(): boolean {
  return resolveGeminiApiKey().length > 0;
}

export function getGeminiClient(): GoogleGenAI {
  const apiKey = resolveGeminiApiKey();
  if (!apiKey) {
    throw new Error(
      'Gemini API key is not configured on the server. Add it in Settings > Secrets as Twiggygenie (or GEMINI_API_KEY in local .env) to enable Genie AI.',
    );
  }
  if (!cachedClient || cachedKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedKey = apiKey;
  }
  return cachedClient;
}
