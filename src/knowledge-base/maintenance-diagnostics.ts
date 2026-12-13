/** Bounded, field-local diagnostics: never echo a full model argument or document. */
export function boundedMaintenanceMessage(message: string, bytes = 6_500): string {
  if (Buffer.byteLength(message, "utf8") <= bytes) return message;
  const encoded = Buffer.from(message, "utf8");
  const notice = "\n诊断已截短；请按字段修正，区域目录用sections重新读取。";
  const suffix = Buffer.byteLength(notice, "utf8") <= bytes ? notice : "";
  let end = Math.max(0, bytes - Buffer.byteLength(suffix, "utf8"));
  while (end > 0 && (encoded[end] & 0xc0) === 0x80) end--;
  return encoded.subarray(0, end).toString("utf8") + suffix;
}

export function throwMaintenanceDiagnostics(errors: readonly string[], label = "维护参数"): void {
  if (!errors.length) return;
  const shown: string[] = [];
  let usedBytes = 0;
  for (const error of errors.slice(0, 12)) {
    const line = error.length > 700 ? error.slice(0, 700) + "…" : error;
    usedBytes += Buffer.byteLength(line, "utf8") + (shown.length ? 1 : 0);
    if (usedBytes > 5_700) break;
    shown.push(line);
  }
  throw new Error(`${label}共${errors.length}项错误，请一次修正后重试：\n${shown.join("\n")}\n${shown.length < errors.length ? `另有${errors.length - shown.length}项未展开。` : ""}`);
}
