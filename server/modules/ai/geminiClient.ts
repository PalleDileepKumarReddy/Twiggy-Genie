import { GoogleGenAI } from '@google/genai';
import { serverConfig } from '../../config/env.ts';

let cachedClient: GoogleGenAI | null = null;

export function isGeminiConfigured(): boolean {
  return Boolean(
    serverConfig.geminiApiKey &&
      serverConfig.geminiApiKey !== 'MY_GEMINI_API_KEY' &&
      serverConfig.geminiApiKey.trim().length > 0,
  );
}

export function getGeminiClient(): GoogleGenAI {
  if (!isGeminiConfigured()) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets to enable Genie AI.',
    );
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey: serverConfig.geminiApiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedClient;
}
