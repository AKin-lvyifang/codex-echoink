import { redactExternalText, redactDecisionText } from "../../src/security/local-secrets";

// A–K reproduce the QA formats. Keep one format per window so omissions cannot pass as masking.
export const variants = [
  'access_token: "AlfaFakeValue"', 'client-secret=BravoFakeValue', 'Authorization: Bearer ' + 'CharlieFakeValue',
  'Authorization: Token DeltaFakeValue', 'Cookie: session=EchoFakeValue', '"apiKey": "FoxtrotFakeValue"',
  'password: `GolfFakeValue`', 'https://qauser:HotelFakeValue@example.invalid/a', '--token IndiaFakeValue',
  'token：JulietFakeValue', '"token": "KiloFakeValue"',
  "Authorization: Basic LimaFakeValue", "Authorization: ApiKey MikeFakeValue",
  'aUtHoRiZaTiOn: Custom NovemberFakeValue, proof="OscarFakeValue"',
  'Cookie: sid=PapaFakeValue; prefs="QuebecFakeValue with spaces"; last=RomeoFakeValue',
  'Set-Cookie: session=SierraFakeValue; Path=/; Secure; HttpOnly',
  '"Authorization": "Unknown TangoFakeValue"', '--token "UniformFakeValue with spaces"',
  "Cookie: session=part'VictorFakeValue; id=WhiskeyFakeValue"
];
// Synthetic inputs from the independent minimal and matrix probes.
const minimal = [
  "Cookie: sid=CookieSample91",
  "**Cookie:** sid=CookieSample91",
  "**Cookie**: sid=CookieSample91",
  "**Set-Cookie:** sid=CookieSample91; HttpOnly",
  "**Authorization**: Token AuthSample91",
  "`Cookie`: sid=CookieSample91",
  "Cookie:\nsid=CookieSample91",
  "[附件](<file:///Users/Synthetic/Project Notes/ContractSample91.pdf>)",
  "/Users/Synthetic/Library/Mobile Documents/iCloud~md~obsidian/Documents/Work/ContractSample91.pdf",
  "\"/Users/Synthetic/Library/Mobile Documents/iCloud~md~obsidian/Documents/Work/ContractSample91.pdf\""
];
const matrix = [
  "aUtHoRIZaTION : DPoP CheckAlpha91",
  "CoOkIe: theme=CheckRed91; __Host-sid=CheckBlue91; pref=\"CheckSky91\"",
  "sET-coOKie: __Secure-sid=CheckGray91; HttpOnly; SameSite=Lax",
  "'/Users/CheckUser91/Field Notes/CheckTail91.pdf'",
  "`/Volumes/CheckDisk91/Project X/CheckTail91.xlsx`",
  "\"D:\\CheckUser91\\Trip Docs\\CheckTail91.docx\"",
  "'E:/CheckUser91/Trip Docs/CheckTail91.xlsx'",
  "**Cookie:** sid=CheckBold91; pref=CheckNext91",
  "Cookie: `sid=CheckCode91; pref=CheckNext91`",
  "**Set-Cookie:** sid=CheckSet91; Path=/; HttpOnly",
  "[合同](<file:///Users/CheckUser91/Client Files/CheckTail91.pdf>)",
  "文件位置 /Users/CheckUser91/Library/Mobile Documents/iCloud~md~obsidian/Documents/客户资料/CheckTail91.pdf",
  "文件位置 /Users/CheckUser91/Project Notes/CheckTail91.pdf",
  "Cookie:\nsid=CheckLine91; pref=CheckNext91",
  "{\"Cookie\":\"sid=CheckJson91; uid=CheckNext91\"}",
  "curl -H 'Cookie: a=CheckFirst91; sid=CheckLast91' https://example.invalid/"
];
const outOfScope = [
  "CheckRandom91",
  "Authorization: Token\n  CheckSplit91"
];
const ordinary = [
  "周三下午先过合同，再确认出发时间。",
  "https://docs.example.invalid/v1/guide?city=Shanghai&lang=zh#train",
  "[报销流程](https://intra.example.invalid/help/refund) 和 [表格](wiki/forms.md)",
  "明天上海到北京 高铁二等座 预算 650 元 无需接送",
  "参考 [[知识库/产品 方案|旧稿]] 和 notes/费用.md",
  "Read this file and keep the following sentence intact. Schedule lunch at noon.",
  "Cookie 是浏览器保存的一小段数据。Authorization 是请求头。",
  "报销材料包括 \"会议 纪要.md\"、发票及行程单。",
  "讨论 token 化和 cookie 政策，先确认规则。",
  "[附件](资料/会议/记录.md)",
  "[发布](https://docs.example.invalid/Users/team/guide)",
  "[参考](../wiki/业务/清单.md)",
  "https://example.invalid/home/alice/notes?mode=read",
  "参考 \"会议 纪要.md\"、wiki/规则.md 和 https://example.invalid/a。保留后文",
  "[session] 用途与 **password** 格式说明",
  "[[笔记/会议/记录|纪要]] 和 ./docs/Users/team/guide.md"
];

function credentialCases() {
  const keys = ["authorization", "cookie", "set-cookie", "token", "api key", "apikey", "secret",
    "password", "passwd", "bearer", "session", "sid"];
  const decorate = [k => k, k => "**" + k + "**", k => "_" + k + "_", k => "`" + k + "`",
    k => "- " + k, k => "> " + k, k => "| " + k + " |", k => "[~~" + k + "~~]"];
  const cases = [];
  for (const key of keys) for (const style of decorate) for (const sep of [":", "=", "：", "＝"]) {
    const label = style(key.toUpperCase().replace(" ", "   \t")) + "  " + sep;
    cases.push({ raw: label + " 🗝️ Value91; second=Tail91。后文", label });
  }
  return cases;
}

function pathCases() {
  const paths = [];
  for (const root of ["/Users/Tester/", "/home/Tester/", "~/", "C:\\Users\\Tester\\"]) {
    for (const [left, right] of [["", ""], ['"', '"'], ["'", "'"], ["`", "`"], ["[资料](", ")"], ["<", ">"], ["[", "]"]]) {
      for (const folder of ["Work", "Project Notes"]) for (const uri of [false, true]) {
        const path = root + folder + (root.includes("\\") ? "\\" : "/") + "Report(2).md";
        const target = uri ? "file://" + (root.startsWith("C:") ? "/" : "") + path.replaceAll("\\", "/") : path;
        paths.push({ raw: left + target + right + " 后文", left, suffix: right ? right + " 后文" : "" });
      }
    }
  }
  return paths;
}

export function checkMaskRules() {
  const failures = [];
  // Compare the actual matched text, independently of clipping and of the fake judge.
  function group(name, cases, predicate) {
    const failed = [];
    for (const [i, sample] of cases.entries()) {
      if (!predicate(sample)) failed.push(i + 1);
    }
    console.log("遮盖", name, failed.length ? "FAIL" : "PASS", (cases.length - failed.length) + "/" + cases.length,
      failed.length ? "失败序号 " + failed.slice(0, 10).join(",") : "");
    if (failed.length) failures.push(name);
  }
  const prefix = "开头🧭 ", next = "\r\n下一行保留";
  function both(raw, check) {
    const full = prefix + raw + next;
    const compact = redactExternalText(full), columns = redactDecisionText(full, true);
    return columns.length === full.length && [compact, columns].every(s => s.startsWith(prefix) && s.endsWith(next))
      && check(compact.slice(prefix.length, -next.length), columns.slice(prefix.length, -next.length));
  }
  const removed = raw => both(raw, (compact, columns) => [compact, columns].every(text => text !== raw &&
    !/FakeValue|Sample91|Check[a-z]+91|qauser|Synthetic|Mobile Documents|Project Notes|iCloud~|with spaces/iu.test(text)));
  group("复查 variants 及扩展", variants, removed);
  group("三查 minimal", minimal, removed);
  group("三查 matrix", matrix, removed);
  group("凭据组合", credentialCases(), ({ raw, label }) => both(raw, (short, columns) =>
    short === label + "[REDACTED_SECRET]" && columns === label + "*".repeat(raw.length - label.length)));
  group("路径组合", pathCases(), ({ raw, left, suffix }) => both(raw, (short, columns) =>
    short === left + "[REDACTED_PATH]" + suffix && columns === left + "*".repeat(raw.length - left.length - suffix.length) + suffix));
  group("不误遮", ordinary, raw => both(raw, (compact, columns) => compact === raw && columns === raw));
  const partial = Array.from("[REDACTED_SECRET]", (_, i) => "[REDACTED_SECRET]".slice(0, i + 1)).slice(0, -1);
  group("占位符前缀", [...partial, "[Readme]", "[REDACTED_SECRET] suffix"], value =>
    both("passwd=" + value, (short, columns) => short === "passwd=[REDACTED_SECRET]" && columns === "passwd=" + "*".repeat(value.length)));
  const locations = ["/Users/Tester/", "/home/Tester/", "~/", "C:\\Users\\Tester\\", "file:///Users/Tester/"];
  const leads = ["_", "__", "附件...", "、", "资料：", "https://example.invalid/wiki/(v1)/guide、"];
  group("行内主目录", locations.flatMap(root => leads.map(left => ({ left, root }))), ({ left, root }) => {
    const target = root + "Private Notes.pdf_ 后文";
    return both(left + target, (short, columns) => short === left + "[REDACTED_PATH]" && columns === left + "*".repeat(target.length));
  });
  const pairs = [["[文件](", ")"], ["<", ">"], ["[", "]"], ['"', '"'], ["'", "'"], ["`", "`"]];
  const escapes = [];
  for (const [left, end] of pairs) {
    for (const count of [1, 2, 3, 4]) {
      const prefix = "/Users/Tester/x" + "\\".repeat(count);
      if (count % 2 === 0) escapes.push({ left, end, path: prefix });
      else for (const delimiter of new Set([left.at(-1), end])) escapes.push({ left, end, path: prefix + delimiter + "y/Private.pdf" });
    }
  }
  group("转义和嵌套", escapes, ({ left, end, path }) => both(left + path + end + " 继续", (short, columns) =>
    short === left + "[REDACTED_PATH]" + end + " 继续" && columns === left + "*".repeat(path.length) + end + " 继续"));
  group("网页和库内引用", ["[历史](https://example.invalid/wiki/(history)/Users/abc/report.pdf)",
    "https://docs.example.invalid/home/team/a、b", "[[notes/Users/甲/总结]]", "[原文](../home/team/report.md)",
    "相对路径 docs/home/MockAlice/note.md", "使用 http://docs.example.invalid/~/intro"],
    raw => both(raw, (short, columns) => short === raw && columns === raw));
  // These two matrix rows have no complete, labeled value on one line. They do not count as successes.
  for (const raw of outOfScope) console.log("遮盖 本轮范围外", raw.includes("\n") ? "跨行碎片" : "无标签串",
    /Check[a-z]+91/iu.test(redactExternalText(raw)) ? "仍可见" : "未检出");
  return failures;
}
