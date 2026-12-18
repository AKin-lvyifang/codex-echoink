// A: exhaustive decisions on the frozen synthetic corpus. B receives only blank labels.
const quotes = ["Oriole：钥匙放在三号柜。", "Spruce：集合点改到西门。", "Cinder：验票口在二层。", "Ibis：使用蓝色腕带。",
  "Maple：末班车改到九点。", "Flint：样品寄到南仓。", "Heron：备用入口在桥下。", "Acorn：补给点设在码头。",
  "Lilac：轮值组是甲组。", "Opal：备用电源在前台。"];
export function labelA({ group, id }, targets) {
  const n = Number(id.match(/\d+$/u)[0]);
  const must = { 异名: ["A"], 约束: ["F","L"], 靠后: ["R"], 双问: ["P","M"], 空题: [] }[group].map(prefix => prefix+n);
  return { must, forbid: targets.filter(target => !must.includes(target)), quotes: group === "靠后" ? { ["R"+n]: quotes[n-1] } : {} };
}
