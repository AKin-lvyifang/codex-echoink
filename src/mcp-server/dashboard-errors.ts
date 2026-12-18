export const errors = {
  unavailable: "本机服务不可用，请在 Obsidian 中检查服务和会员状态。",
  forbidden: "仅允许本机状态页访问。",
  invalid: "请求参数无效。",
  unauthorized: "页面尚未配对或会话已过期，请重新配对。",
  code_invalid: "配对码无效或已过期，请在 Obsidian 中重新获取。",
  locked: "尝试次数过多，本次配对已锁定。请在 Obsidian 中重新获取配对码。",
  sharing_off: "记忆共享已关闭，仅可移除已写入的内容。",
  not_pending: "该条目已处理或不存在，无法撤销。",
  not_bound: "未找到此 Agent 的绑定，请在 Obsidian 中检查设置。",
  duplicate: "Agent 名称或目标文件已绑定。",
  busy: "另有文件操作待处理，请先完成或取消该操作。",
  not_waiting: "请求已结束或已确认，无法取消。",
  not_found: "未找到此请求，请刷新页面。",
  timeout: "确认已超时，目标文件未更改。",
  changed: "绑定、文件或常驻内容已变更，请刷新后重试。",
  unsafe: "请选择当前库之外的个人全局说明文件，不支持项目文件或自动生成的文件。",
  persona: "人格文件不允许自动写入，请另选全局说明文件。",
  symlink: "目标文件或目录为符号链接，无法安全写入。",
  readonly: "目标文件为只读，请检查本机写入权限。",
  unreadable: "请检查目标文件是否存在、为可读取的 UTF-8 普通文件且不超过 2 MB。",
  legacy: "检测到旧版合作标记，请先在本机手动核对。",
  incomplete: "常驻标记不完整或顺序错误，请先在本机手动核对。",
  multiple: "存在多组常驻标记，请先在本机手动核对。",
  edited: "常驻块已被修改，或无法确认来自本库，请先在本机手动核对。",
  absent: "目标文件中没有可移除的常驻块。",
  too_large: "画像超过常驻块上限，请精简画像后重试。",
  failed: "操作未能完成，请检查本机文件及读写权限。"
};
export type Failure = keyof typeof errors;
export class DashboardError extends Error {
  constructor(readonly code: Failure, readonly status = 409) { super(errors[code]); }
}
export function fail(code: Failure, status?: number): never { throw new DashboardError(code, status); }
export const failure = (error: unknown) => error instanceof DashboardError ? error : new DashboardError("failed", 500);
