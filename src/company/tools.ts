import { Type } from "typebox";
import { AGENT_MODULE_IDS } from "../agents/types";
import type { StaffAnchor } from "./staff-proposals";
import { staffErrorMessage } from "./staff-workflow";
import type { CompanyService } from "./service";
import { defineTool, type ToolDefinition, type ToolCallEvent, type ToolResultEvent } from "@earendil-works/pi-coding-agent";
import type { PiVaultAdditionalToolSecurityPort } from "../harness/pi-native/pi-vault-tool-security-extension";
import { COMPANY_ROUTER_TOOLS, COMPANY_WORKER_TOOLS } from "../agents/capability-core";
import { companyRouterToolSpecs, companyWorkerToolSpecs, type CompanyToolPort, type CompanyToolSpec } from "./tool-specs";

export type { CompanyToolPort } from "./tool-specs";

const text = (value: string) => ({ content: [{ type: "text" as const, text: value }], details: {} });

/** Only the tool names in one set may pass; the capability policy decides who sees which set. */
export class CompanyToolSecurity implements PiVaultAdditionalToolSecurityPort {
  readonly toolName: string;
  readonly toolNames: readonly string[];
  constructor(names: readonly string[]) { this.toolName = names[0]; this.toolNames = names; }
  handleToolCall(event: ToolCallEvent): Promise<Readonly<{ block: true; reason: string }> | void> {
    return Promise.resolve(this.toolNames.includes(event.toolName) ? undefined : { block: true, reason: "tool_policy_blocked" });
  }
  handleToolResult(event: ToolResultEvent): Promise<Readonly<{ content: Array<{ type: "text"; text: string }>; details: Readonly<Record<string, unknown>>; isError: boolean }>> {
    const content = (Array.isArray(event.content) ? event.content : []).flatMap(item => item && typeof item === "object" && (item as { type?: unknown }).type === "text"
      ? [{ type: "text" as const, text: typeof (item as { text?: unknown }).text === "string" ? (item as { text: string }).text : "" }] : []);
    return Promise.resolve({ content, details: {}, isError: event.isError === true });
  }
}

const desktopTool = (spec: CompanyToolSpec): ToolDefinition => defineTool({ name: spec.name, label: spec.label, description: spec.description,
  executionMode: "sequential", parameters: spec.parameters, execute: async (_id, args) => text(await spec.run(args)) });
interface StaffToolScope {
  service: CompanyService;
  current(toolCallId: string): StaffAnchor | undefined;
}
export function createCompanyRouterTools(port: CompanyToolPort, routerId: string, scope?: StaffToolScope): ToolDefinition[] {
  const specs = companyRouterToolSpecs(port, routerId);
  if (!scope?.service.supportsStaffProposals) return specs.map(desktopTool);
  const roster = specs.find(spec => spec.name === "company_roster")!;
  roster.description += " 另列员工已有的技能、MCP 工具和可选资源编号。";
  roster.run = async () => {
    try { return await scope.service.rosterWithCapabilities(); }
    catch { return port.roster(); }
  };
  const s = (maxLength: number) => Type.String({ minLength: 1, maxLength });
  const staff = defineTool({
    name: "staff_propose", label: "提议招聘或补充能力", executionMode: "sequential",
    description: "先查 company_roster，按职责中的业务对象判断领域。kind=hire 用于长期专项缺同领域专人，已有同领域员工不重复招聘。填 name、position、positionDescription、persona，可选 presetId。kind=upgrade 用于用户要求某员工学会新方法、掌握新技能或今后遵循新标准，或长期专项已有同领域员工但缺技能或方法。填 agentId，通才仅限用户点名让他学。只追加所需职责 positionDescription、长期方法和标准 knowledgeInstructions、名单中的技能或具体 MCP 工具 resourceIds。closestAgentId 填最接近的在职员工供比较，仅有通才也可填他，reason 说明差距。task 只安排本次，用户同意后由卡片派发，不另行派发。",
    parameters: Type.Object({ kind: Type.Union([Type.Literal("hire"), Type.Literal("upgrade")]), closestAgentId: s(128), reason: s(1000),
      agentId: Type.Optional(s(128)), name: Type.Optional(s(24)), position: Type.Optional(s(100)), presetId: Type.Optional(s(80)), persona: Type.Optional(s(4000)),
      knowledgeInstructions: Type.Optional(s(4000)), positionDescription: Type.Optional(s(4000)), resourceIds: Type.Optional(Type.Array(s(1024), { maxItems: 40 })),
      task: Type.Object({ title: s(64), brief: s(1000), moduleId: Type.Union([...AGENT_MODULE_IDS.map(id => Type.Literal(id)), Type.Literal("none")]) }, { additionalProperties: false })
    }, { additionalProperties: false }),
    execute: async (id, args, signal) => {
      const origin = scope.current(id);
      if (!origin || signal?.aborted) throw new Error("staff_proposal_unavailable");
      const en = scope.service.staffEnglish;
      try {
        const card = await scope.service.proposeStaff(routerId, origin, args);
        return text(card.message || (en ? "Proposal shown. Wait for the user to decide. Do not assign the task separately." : "提议已显示，等待用户点击决定。不要另行派发任务。"));
      } catch (error) { throw new Error(staffErrorMessage(error, en)); }
    }
  });
  return [...specs.map(desktopTool), staff];
}
export function createCompanyWorkerTools(port: CompanyToolPort, workerId: string): ToolDefinition[] { return companyWorkerToolSpecs(port, workerId).map(desktopTool); }
export const COMPANY_ROUTER_TOOL_NAMES = [...COMPANY_ROUTER_TOOLS];
export const COMPANY_WORKER_TOOL_NAMES = [...COMPANY_WORKER_TOOLS];
