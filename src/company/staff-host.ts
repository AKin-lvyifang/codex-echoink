import type CodexForObsidianPlugin from "../main";
import { AGENT_MODULE_IDS, GENERAL_ASSISTANT_ID } from "../agents/types";
import { isLocalUserSkill, mcpToolCapabilityId, resourceSkillCapabilityIds } from "../agents/capability-core";
import { resolveAgentAvatarPresetAsset } from "../ui/agent-avatar-presets";
import { requireAvailableEchoInkSkillResource } from "../plugin/resource-catalog-service";
import { isMcpBrokerConnectable } from "../resources/mcp-broker";
import { mcpToolContractFingerprint, mcpToolIsAdmitted, resolveMcpConnectionRecord } from "../resources/mcp-connections";
import { sha256Hex } from "../utils/sha256";
import type { StaffHost } from "./staff-proposals";

/** Resolve against the live catalog. Neither connection details nor arbitrary model-supplied IDs become grants. */
export function createStaffHost(plugin: CodexForObsidianPlugin): StaffHost {
  return {
    registry: () => plugin.settings.agentRegistry,
    english: () => plugin.settings.settingsLanguage === "en",
    preset: id => !!resolveAgentAvatarPresetAsset(id),
    writable: routerId => {
      const card = plugin.settings.sessions.find(s => s.id === routerId);
      const mode = plugin.getCodexView()?.companyCardAccess(routerId).mode
        ?? plugin.settings.taskWorkspace?.replyDrafts[routerId]?.selectedMode
        ?? plugin.getConversationRunService().lastTurnOptions.get(routerId)?.mode ?? plugin.settings.defaultMode;
      return card?.companyRole === "router" && card.agentId === GENERAL_ASSISTANT_ID && mode !== "plan";
    },
    resources: async () => {
      const catalog = await plugin.buildRuntimeEchoInkResourceCatalog("execution");
      const settings = plugin.settings.resources;
      const rows: Awaited<ReturnType<StaffHost["resources"]>> = [];
      for (const resource of catalog) {
        if (!resource.enabled) continue;
        if (isLocalUserSkill(resource)) {
          try { requireAvailableEchoInkSkillResource([resource], resource.id); } catch { continue; }
          const aliases = resourceSkillCapabilityIds(resource);
          rows.push({ kind: "skill", id: aliases[0], aliases, name: resource.name, description: resource.description.slice(0, 4000),
            fingerprint: sha256Hex(JSON.stringify([aliases, resource.name, resource.description, resource.contentPath, resource.metadata?.contentHash])) });
        } else if (resource.kind === "mcp-server") {
          const record = resolveMcpConnectionRecord(resource, settings);
          if (!record || !isMcpBrokerConnectable(resource, settings.mcpConnections)) continue;
          for (const tool of record.tools) {
            if (!mcpToolIsAdmitted(record, tool)) continue;
            const id = mcpToolCapabilityId(resource.id, tool.name);
            rows.push({ kind: "mcp", id, aliases: [id], name: tool.name, description: tool.description.slice(0, 4000), server: resource.name,
              fingerprint: sha256Hex(JSON.stringify([resource.id, record.transport, record.transport === "http" ? record.url : [record.command, record.args, record.cwd],
                mcpToolContractFingerprint(tool)])) });
          }
        }
      }
      return rows;
    },
    save: async (agent, before, guard) => {
      const moduleIds = AGENT_MODULE_IDS.filter(id => plugin.settings.agentRegistry.moduleOwners[id] === agent.id);
      await plugin.saveAgentDefinition(agent, moduleIds, before ? { agent: before, moduleIds } : undefined, false, guard);
    },
    readSaved: id => plugin.readSavedStaffAgent(id)
  };
}
