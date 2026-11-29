// https://mcp.todokupay.xyz/mcp: the endpoint AI apps connect to. The handler lives with the rest of the MCP in
// src/mcp; src/proxy.ts answers this path only on the MCP host.
export { DELETE, GET, OPTIONS, POST } from "@/mcp/endpoint";
