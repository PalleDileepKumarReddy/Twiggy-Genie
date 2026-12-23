import type { McpToolContract } from '../../../src/shared/types.ts';
import { serverConfig } from '../../config/env.ts';

export const REMOTE_MCP_TOOL_CONTRACTS: McpToolContract[] = [
  {
    name: 'search_restaurants',
    description:
      'Search restaurants by city, cuisine, rating, delivery time, and dietary compatibility.',
    readOnly: true,
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string' },
        city: { type: 'string' },
        cuisine: { type: 'string' },
        dietary: { type: 'string', enum: ['veg', 'nonveg', 'jain', 'eggetarian'] },
        minRating: { type: 'number' },
        maxDeliveryTimeMin: { type: 'integer' },
        limit: { type: 'integer' },
      },
    },
  },
  {
    name: 'search_dishes',
    description:
      'Search dishes across menus with price bounds, dietary type, and excluded allergens.',
    readOnly: true,
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string' },
        restaurantId: { type: 'string' },
        dietary: { type: 'string', enum: ['veg', 'nonveg', 'jain', 'eggetarian'] },
        maxPriceInr: { type: 'number' },
        excludeAllergens: { type: 'array', items: { type: 'string' } },
      },
    },
  },
  {
    name: 'validate_dietary_constraints',
    description:
      'Run deterministic server-side dietary, Jain, allergen, and budget validation for a candidate dish list.',
    readOnly: true,
    inputSchema: {
      type: 'object',
      required: ['dishIds', 'dietaryPreference', 'allergens'],
      properties: {
        dishIds: { type: 'array', items: { type: 'string' } },
        dietaryPreference: { type: 'string', enum: ['veg', 'nonveg', 'jain', 'eggetarian'] },
        allergens: { type: 'array', items: { type: 'string' } },
        budgetInr: { type: 'number' },
      },
    },
  },
  {
    name: 'get_order_status',
    description:
      'Fetch live fulfillment state for an authenticated customer order from persistent storage.',
    readOnly: true,
    inputSchema: {
      type: 'object',
      required: ['orderId'],
      properties: {
        orderId: { type: 'string' },
      },
    },
  },
];

export interface McpIntegrationStatus {
  transport: 'streamable-http';
  configured: boolean;
  connected: boolean;
  status: 'not_configured' | 'configured_unverified' | 'connected';
  serverUrl: string | null;
  message: string;
  protocolVersion: string;
  toolContracts: McpToolContract[];
}

/**
 * Isolated Remote MCP Streamable HTTP integration boundary.
 * Honestly reports "not_configured" until a real Streamable HTTP MCP server is deployed
 * and referenced via MCP_SERVER_URL.
 */
export function getMcpIntegrationStatus(): McpIntegrationStatus {
  if (!serverConfig.mcpServerUrl) {
    return {
      transport: 'streamable-http',
      configured: false,
      connected: false,
      status: 'not_configured',
      serverUrl: null,
      message:
        'Remote MCP Streamable HTTP server is not yet implemented or deployed. Set MCP_SERVER_URL after deploying the standalone mcp-server service.',
      protocolVersion: '2025-03-26',
      toolContracts: REMOTE_MCP_TOOL_CONTRACTS,
    };
  }

  return {
    transport: 'streamable-http',
    configured: true,
    connected: false,
    status: 'configured_unverified',
    serverUrl: serverConfig.mcpServerUrl,
    message:
      'MCP_SERVER_URL is configured. Live Streamable HTTP session handshake has not been completed yet.',
    protocolVersion: '2025-03-26',
    toolContracts: REMOTE_MCP_TOOL_CONTRACTS,
  };
}
