# Twiggy Genie — Standalone Remote MCP Streamable HTTP Server (Scaffold)

This directory marks the isolated deployment boundary for Twiggy Genie's future remote **Model Context Protocol (MCP) Streamable HTTP** server.

**Current Status:** Not implemented or deployed yet. Do not treat MCP integration as complete until this service is built with a real Streamable HTTP transport (`POST /mcp`, `GET /mcp`, `DELETE /mcp` with `Mcp-Session-Id` session management), deployed independently, and configured via `MCP_SERVER_URL` on the main Node.js backend.

## Planned Architecture
- Transport: Streamable HTTP (JSON-RPC 2.0 over HTTP with optional SSE streaming)
- Auth: Bearer token / OAuth verified against the host backend
- Tools (defined in `server/modules/mcp/mcpClient.ts`):
  1. `search_restaurants` — read-only catalog search
  2. `search_dishes` — read-only menu & allergen filter search
  3. `validate_dietary_constraints` — deterministic backend safety gate
  4. `get_order_status` — authenticated order tracking lookup

## Separation Rule
The MCP server must NOT bypass `server/modules/validation/dietaryValidator.ts`, must NOT expose `GEMINI_API_KEY`, and must NOT fabricate order records.
