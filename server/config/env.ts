import dotenv from 'dotenv';

dotenv.config();

export interface ServerConfig {
  port: number;
  nodeEnv: string;
  isProduction: boolean;
  appUrl: string;
  geminiApiKey: string;
  geminiModel: string;
  mcpServerUrl: string | null;
  mcpServerAuthToken: string | null;
  firebaseProjectId: string | null;
  maxImportRestaurants: number;
  maxImportDishes: number;
}

export function resolveGeminiApiKey(): string {
  const candidates: Array<string | undefined> = [
    process.env.GEMINI_API_KEY,
    process.env.Twiggygenie,
    process.env.TWIGGYGENIE,
    process.env.twiggygenie,
  ];
  for (const [key, val] of Object.entries(process.env)) {
    const lower = key.toLowerCase();
    if (lower === 'gemini_api_key' || lower === 'twiggygenie') {
      candidates.push(val);
    }
  }
  for (const val of candidates) {
    const trimmed = val?.trim();
    if (trimmed && trimmed !== 'MY_GEMINI_API_KEY') {
      return trimmed;
    }
  }
  return '';
}

export const serverConfig: ServerConfig = {
  port: Number(process.env.PORT) || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  appUrl: process.env.APP_URL || 'http://localhost:3000',
  geminiApiKey: resolveGeminiApiKey(),
  geminiModel: 'gemini-helium',
  mcpServerUrl: process.env.MCP_SERVER_URL?.trim() || null,
  mcpServerAuthToken: process.env.MCP_SERVER_AUTH_TOKEN?.trim() || null,
  firebaseProjectId:
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    process.env.VITE_FIREBASE_PROJECT_ID?.trim() ||
    null,
  maxImportRestaurants: 120,
  maxImportDishes: 3000,
};
