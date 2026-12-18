/** Stored separately from the MCP client connections used by the in-app Agent. */
export interface EchoInkMcpServerSettings {
  enabled: boolean;
  knowledge: boolean;
  memory: boolean;
  writeback: boolean;
  token: string;
  tokenVault: string;
  port: number;
  bindings: AgentBinding[];
}

export function normalizeEchoInkMcpServerSettings(value: unknown): EchoInkMcpServerSettings {
  const input = value && typeof value === "object" ? value as Partial<EchoInkMcpServerSettings> : {};
  return {
    enabled: input.enabled === true,
    knowledge: input.knowledge !== false,
    memory: input.memory !== false,
    writeback: input.writeback !== false,
    token: typeof input.token === "string" && /^[a-f0-9]{64}$/u.test(input.token) ? input.token : "",
    tokenVault: typeof input.tokenVault === "string" ? input.tokenVault : "",
    bindings: normalizeBindings(input.bindings),
    port: Number.isInteger(input.port) && input.port! >= 1024 && input.port! <= 65535 ? input.port! : 0
  };
}

export interface AgentBinding {
  id: string;
  name: string;
  path: string;
  installed?: { hash: string; separator: string; at: number };
}

function normalizeBindings(input: unknown): AgentBinding[] {
  const result: AgentBinding[] = [];
  if (!Array.isArray(input)) return result;
  for (const item of input as unknown[]) {
    if (!item || typeof item !== "object") continue;
    const row = item as Partial<AgentBinding>;
    const { id, name, path } = row;
    if (typeof id !== "string" || !/^[a-f0-9-]{36}$/u.test(id) ||
        typeof name !== "string" || !name.trim() || name.length > 64 ||
        typeof path !== "string" || !path || /[\r\n\0]/u.test(name + path) ||
        result.some(x => x.id === id || x.name.toLowerCase() === name.trim().toLowerCase() || x.path === path)) continue;
    const binding: AgentBinding = { id, name: name.trim(), path };
    const stamp = row.installed;
    if (typeof stamp?.hash === "string" && /^[a-f0-9]{64}$/u.test(stamp.hash) &&
        ["","\n","\r\n"].includes(stamp.separator) && Number.isSafeInteger(stamp.at))
      binding.installed = { hash: stamp.hash, separator: stamp.separator, at: stamp.at };
    result.push(binding);
  }
  return result;
}
