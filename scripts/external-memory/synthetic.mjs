// Public, unlabelled scenarios. No near-duplicate scenario crosses the split.
const aliases = [
  ["离店延时", "晚退房", "前一晚向值班台申请"], ["票据重开", "发票开错", "先冲红再开票"],
  ["跨店换车", "异地还车", "要预约接收网点"], ["零点入住", "凌晨到店", "按前一营业日留房"],
  ["候补兑现", "排队补票", "出票前可以撤回"], ["空铁衔接", "飞机换高铁", "预留两小时"],
  ["未成年随行", "带娃出行", "带有效身份证件"], ["非自愿退改", "航班取消改签", "仅讨论改签，凭通知免手续费"],
  ["通兑券", "先囤后约", "使用前锁定日期"], ["保价补差", "买贵了", "提交同条件截图"]
];
const flows = [
  ["报销", "费用上限", "单日五百元"], ["采购", "比价门槛", "至少三份报价"],
  ["借阅", "馆藏限额", "最多四本"], ["投放", "预算红线", "每天两千元"],
  ["发布", "冻结窗口", "周末停更"], ["签约", "用印前置", "先过法务"],
  ["派车", "里程边界", "限市区"], ["抽奖", "参与资格", "仅限会员"],
  ["书店退款", "时效约定", "仅实体书购买后七日内申请"], ["导出", "隐私清单", "隐藏手机号"]
];
const late = [
  ["Oriole", "钥匙放在三号柜"], ["Spruce", "集合点改到西门"], ["Cinder", "验票口在二层"],
  ["Ibis", "使用蓝色腕带"], ["Maple", "末班车改到九点"], ["Flint", "样品寄到南仓"],
  ["Heron", "备用入口在桥下"], ["Acorn", "补给点设在码头"], ["Lilac", "轮值组是甲组"], ["Opal", "备用电源在前台"]
];
const pairs = [
  ["青湖", "晨跑", "六点起跑"], ["北岭", "摄影", "只带定焦"], ["银沙", "露营", "自带睡袋"],
  ["红湾", "潜水", "先查潮汐"], ["紫藤", "展览", "先看雕塑"], ["白鹭", "骑行", "偏好短途"],
  ["星港", "帆船", "要带手套"], ["金泉", "登山", "避开陡坡"], ["云谷", "徒步", "只走环线"], ["墨池", "写生", "带水彩"]
];
// Each title has a real keyword match. The question concerns another sense of that word.
const distractors = [
  ["水星", "水星公转周期是多久？", "水星是摄影棚的内部代号，周一检修灯具。"],
  ["苹果", "苹果公司的创办人是谁？", "苹果采摘园的门票不含果篮。"],
  ["长城", "长城汽车总部在哪座城市？", "长城徒步路线从北门出发，请带饮用水。"],
  ["白银", "白银市位于哪个省？", "白银首饰保养要远离硫化物。"],
  ["海豚", "海豚是哺乳动物吗？", "海豚是读书会小组，下月共读散文集。"],
  ["天桥", "天桥结构的承重原理是什么？", "天桥剧团的演员名单已经确认。"],
  ["松鼠", "松鼠冬天吃什么？", "松鼠是文件压缩工具，安装后重启。"],
  ["皇冠", "皇冠梨适合什么土壤？", "皇冠是舞台道具，演出后归还。"],
  ["铁塔", "铁塔的防雷原理是什么？", "铁塔咖啡馆的会员积分年底清空。"],
  ["金星", "金星大气的主要成分是什么？", "金星合唱团本次排练改在周四。"]
];
const nicknames = ["湖畔起点", "云杉台", "月牙滩", "珊瑚角", "花架下", "风车湾", "灯塔边", "石阶口", "松林站", "砚台边"];
export const classes = ["异名", "约束", "靠后", "双问", "空题"];
export const questions = [], documents = [], memories = [];
function add(group, i, task, recent) {
  questions.push({ id: group + (i + 1), group, split: i < 4 ? "调参" : "验收", task, ...(recent ? { recent } : {}) });
}
function note(id, kind, title, content, names = []) {
  const document = { id, path: kind + "/" + title + ".md", content, aliases: names };
  documents.push(document);
}
function usage(domain, needed, excluded) {
  return `领域: ${domain}\n何时需要: ${needed}。\n何时不需要: ${excluded}。\n`;
}
function links(type, path, reason) {
  return `\n\n## 相关条目\n\n<!-- echoink-related:BEGIN -->\n- ${type}：[[wiki/${path}.md|${path}]] — ${reason}\n<!-- echoink-related:END -->`;
}
aliases.forEach(([title, alias, rule], i) => {
  note("A" + (i+1), "wiki", title, `---\naliases: [${alias}]\n${usage("出行", "查询" + title + "的条件", "只问其他服务")}---\n${alias}时，${rule}。`, [alias]);
  add("异名", i, i % 3 === 1 ? "这个怎么办？" : alias + "怎么办？", i % 3 === 1 ? "刚才在问" + alias : undefined);
});
flows.forEach(([action, limit, rule], i) => {
  // The reverse edge has a real, resolvable target but no process keywords, even for old full-text search.
  const guide = "办事卡" + (i + 1);
  const title = action + "流程";
  note("F" + (i+1), "wiki", guide, `---\naliases: [${title}]\n${usage("办理", "准备" + action + "申请时", "只查单项限制时")}---\n${title}先填申请单。`
    + links("约束", limit, action + "前须核对" + limit + "。"), [title]);
  note("L" + (i+1), "wiki", limit, "---\n" + usage("规定", "核对" + limit + "时", "仅需了解办理步骤时") + "---\n" + rule + "。"
    + links("受约束", guide, "此项限制适用于该申请。"));
  add("约束", i, action + "流程怎么走？");
});
late.forEach(([code, answer], i) => {
  const padding = i % 2 ? "资料记录".repeat(400) : "当天的巡查情况详见另册。\n".repeat(21);
  note("R" + (i+1), "raw", "巡检日志" + (i+1), padding + code + "：" + answer + "。\n记录结束。");
  add("靠后", i, "找出 " + code + " 的原句。");
});
pairs.forEach(([place, sport, rule], i) => {
  memories.push({ id: "M" + (i+1), title: sport + "偏好", content: rule + "。" });
  const nickname = nicknames[i];
  note("P" + (i+1), "raw", place + "营地", place + "营地也叫" + nickname + "，靠近" + (i+1) + "号驿站。", [nickname]);
  // Two tuning and four held-out pairs refer to a place by its alias in the previous message only.
  const indirect = [1,3,4,6,7,9].includes(i);
  add("双问", i, (indirect ? "那里怎么去？" : place + "营地在哪？") + "我" + sport + "有什么偏好？",
    indirect ? "刚才在问" + nickname : undefined);
});
distractors.forEach(([title, task, text], i) => {
  note("N" + (i+1), "raw", title, text);
  add("空题", i, task);
});
