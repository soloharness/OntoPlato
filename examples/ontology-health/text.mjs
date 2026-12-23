// All wording, English and Chinese. Each finding has a sentence and one thing to do about it.
const number = (value, lang) => Number(value).toLocaleString(lang === 'zh' ? 'zh-CN' : 'en-US');
const share = (part, total) => { const value = part / total * 100; return value < 0.1 ? '<0.1%' : `${value.toFixed(1)}%`; };
const names = (items, lang) => {
  const shown = items.slice(0, 8).join(lang === 'zh' ? '、' : ', ');
  return items.length <= 8 ? shown : lang === 'zh' ? `${shown} 等 ${items.length} 个` : `${shown} and ${items.length - 8} more`;
};
const duration = (minutes, lang) => (minutes < 120 ? (lang === 'zh' ? `${minutes} 分钟` : `${minutes} minutes`) : minutes < 2880 ? (lang === 'zh' ? `${Math.floor(minutes / 60)} 小时` : `${Math.floor(minutes / 60)} hours`) : lang === 'zh' ? `${Math.floor(minutes / 1440)} 天` : `${Math.floor(minutes / 1440)} days`);

const reasons = {
  en: {
    NO_SINGLE_KEY: 'The class has no single primary key.', NOT_A_KEY_REFERENCE: 'It uses a link table or a graph, which this check does not count.',
    KEY_TO_KEY: 'Both ends are primary keys, so a record without a partner may be fine.', NO_KEY_END: 'Neither end is a primary key.',
    NO_SUCH_DATE: 'The class has no such enabled date attribute.', none: 'No reason is visible to this account.',
  },
  zh: {
    NO_SINGLE_KEY: '这个类没有唯一的主键。', NOT_A_KEY_REFERENCE: '它走中间表或图关系，本工具不统计。',
    KEY_TO_KEY: '两端都是主键，没有对应记录也可能是正常的。', NO_KEY_END: '两端都不是主键。',
    NO_SUCH_DATE: '这个类没有这个已启用的日期属性。', none: '当前账号看不到原因。',
  },
};
const why = (finding, lang) => finding.reason ?? reasons[lang][finding.reasonCode] ?? reasons[lang].none;

const en = {
  LINK_BROKEN: ['Relationship points to nothing', f => `The model does not have ${names(f.items, 'en')}.`, 'Correct or remove the relationship. Questions that use it fail.'],
  KEY_DUPLICATE: ['Duplicate primary keys', f => `${number(f.count, 'en')} of ${number(f.total, 'en')} records repeat a key.`, 'Clean the source table. Counts and links that pass through these records are wrong.'],
  REFERENCE_BROKEN: ['References lead nowhere', f => `${number(f.count, 'en')} of ${number(f.total, 'en')} ${f.className} records (${share(f.count, f.total)}) have a ${f.attribute} without a matching record.`, 'Check the import order, deleted records and different spellings of the key. Answers silently leave these records out.'],
  DATA_STALE: ['Data is out of date', f => (f.days === null ? `${f.field} has no usable date.` : `The newest ${f.field} is ${f.days} days old; ${f.limit} are allowed.`), 'Check the import that feeds this class.'],
  ACTION_TARGET_MISSING: ['Action works on a missing class', f => `The class ${f.className} is not in the model.`, 'Change the action or bring the class back.'],
  METRIC_FAILED: ['Metric does not run', f => why(f, 'en'), 'Open the metric, run it there and correct it.'],
  TRIGGER_FAILED: ['Last run failed', f => why(f, 'en'), 'Open the run, correct the cause and retry it.'],
  TRIGGER_PAUSED: ['Trigger was paused', f => why(f, 'en'), 'Correct the cause and resume the trigger.'],
  TRIGGER_OVERDUE: ['Trigger did not start', f => `The planned start was ${duration(f.minutes, 'en')} ago.`, 'Check whether the scheduler is running.'],
  KEY_MISSING: ['No single primary key', f => (f.count ? `${f.count} attributes are marked as primary key.` : 'No attribute is marked as primary key.'), 'Mark one attribute that identifies a record.'],
  CLASS_UNDESCRIBED: ['Class has no description', () => 'The assistant has only the name to go by.', 'Say in one sentence what one record stands for.'],
  NAME_SHARED: ['Same display name', f => `These classes are all shown as "${f.label}".`, 'Give each class its own display name.'],
  CLASS_EMPTY: ['No records', () => 'The class exists, but this account sees no records.', 'Import data, or remove the class if nobody needs it.'],
  LINK_UNUSED: ['Relationship is never used', f => `No ${f.className} record has a ${f.attribute}.`, 'Check the field mapping of the import.'],
  CAPABILITY_UNDESCRIBED: ['Published without a description', () => 'The assistant chooses by description and may pass this one over.', 'Describe when to use it.'],
  EXPLANATION_FAILED: ['Code explanation failed', () => 'The platform could not explain the current code.', 'Open it and start the explanation again.'],
  REVIEW_WAITING: ['Waiting for review', f => `Not changed or decided for ${f.days} days.`, 'Publish it, or take it out of use.'],
  METRIC_SLOW: ['Metric is slow', f => `One run took ${(f.ms / 1000).toFixed(1)} seconds.`, 'Look at how many queries it sends and how much it reads.'],
  ATTRIBUTES_UNDESCRIBED: ['Attributes without a description', f => names(f.items, 'en'), 'Describe the ones whose name alone is not clear, above all codes and units.'],
  ATTRIBUTES_EMPTY: ['Attributes never filled', f => names(f.items, 'en'), 'Fill or disable them.'],
  CLASS_ISOLATED: ['Class without relationships', () => 'Questions cannot connect it with anything else.', 'Add the missing relationship if there is one.'],
  NOT_READ: ['Could not be read', f => `${f.field ? `${f.field}: ` : ''}${why(f, 'en')}`, 'Check the rights of the account.'],
  CLASS_NOT_COUNTED: ['Records not counted', f => why(f, 'en'), 'Nothing is known about the data of this class.'],
  LINK_NOT_COUNTED: ['References not checked', f => why(f, 'en'), 'Nothing is known about the data behind this relationship.'],
};
const zh = {
  LINK_BROKEN: ['关系指向不存在的东西', f => `模型里没有 ${names(f.items, 'zh')}。`, '改正或删除这条关系。用到它的问题都会失败。'],
  KEY_DUPLICATE: ['主键重复', f => `${number(f.total, 'zh')} 条记录里有 ${number(f.count, 'zh')} 条主键重复。`, '清理源表。经过这些记录的计数和关联都是错的。'],
  REFERENCE_BROKEN: ['引用找不到对象', f => `${number(f.total, 'zh')} 条 ${f.className} 记录里，有 ${number(f.count, 'zh')} 条（${share(f.count, f.total)}）的 ${f.attribute} 找不到对应记录。`, '检查导入顺序、被删除的记录、键的写法是否一致。回答问题时这些记录会被悄悄漏掉。'],
  DATA_STALE: ['数据过期', f => (f.days === null ? `${f.field} 没有可用的日期。` : `最新的 ${f.field} 是 ${f.days} 天前，允许 ${f.limit} 天。`), '检查给这个类供数的导入任务。'],
  ACTION_TARGET_MISSING: ['动作的目标类不存在', f => `模型里没有类 ${f.className}。`, '修改这个动作，或把类加回来。'],
  METRIC_FAILED: ['指标跑不通', f => why(f, 'zh'), '打开这个指标试运行并改正。'],
  TRIGGER_FAILED: ['最近一次运行失败', f => why(f, 'zh'), '打开这次运行，改正原因后重试。'],
  TRIGGER_PAUSED: ['触发器被暂停', f => why(f, 'zh'), '改正原因后恢复。'],
  TRIGGER_OVERDUE: ['触发器没有按时启动', f => `计划启动时间已过去 ${duration(f.minutes, 'zh')}。`, '检查调度是否在运行。'],
  KEY_MISSING: ['没有唯一主键', f => (f.count ? `有 ${f.count} 个属性被标为主键。` : '没有属性被标为主键。'), '标出一个能唯一识别记录的属性。'],
  CLASS_UNDESCRIBED: ['类没有说明', () => '助手只能靠名字猜它是什么。', '用一句话写清一条记录代表什么。'],
  NAME_SHARED: ['显示名重复', f => `这几个类都显示为“${f.label}”。`, '给每个类起不同的显示名。'],
  CLASS_EMPTY: ['没有数据', () => '类已经建好，但当前账号看不到任何记录。', '导入数据；没人需要就删掉这个类。'],
  LINK_UNUSED: ['关系从未用到', f => `没有一条 ${f.className} 记录填了 ${f.attribute}。`, '检查导入时的字段映射。'],
  CAPABILITY_UNDESCRIBED: ['已发布但没有说明', () => '助手靠说明来挑选，可能会跳过它。', '写清什么时候该用它。'],
  EXPLANATION_FAILED: ['代码解释失败', () => '平台没能解释当前代码。', '打开它，重新生成解释。'],
  REVIEW_WAITING: ['等待审核', f => `已有 ${f.days} 天没有修改也没有处理。`, '发布它，或停用它。'],
  METRIC_SLOW: ['指标很慢', f => `运行一次用了 ${(f.ms / 1000).toFixed(1)} 秒。`, '看看它发了多少次查询、读了多少数据。'],
  ATTRIBUTES_UNDESCRIBED: ['属性没有说明', f => names(f.items, 'zh'), '名字看不明白的要补说明，尤其是代码值和单位。'],
  ATTRIBUTES_EMPTY: ['属性从未填过', f => names(f.items, 'zh'), '补上数据，或停用这些属性。'],
  CLASS_ISOLATED: ['类没有任何关系', () => '问题没法把它和别的对象连起来。', '如果确实有关系，把它补上。'],
  NOT_READ: ['没能读取', f => `${f.field ? `${f.field}：` : ''}${why(f, 'zh')}`, '检查账号的权限。'],
  CLASS_NOT_COUNTED: ['没能统计记录', f => why(f, 'zh'), '这个类的数据情况未知。'],
  LINK_NOT_COUNTED: ['没能检查引用', f => why(f, 'zh'), '这条关系背后的数据情况未知。'],
};
export const wording = { en, zh };
export const describe = (finding, lang) => { const [title, detail, advice] = wording[lang][finding.code]; return { title, detail: detail(finding), advice }; };

export const labels = {
  en: {
    title: 'Ontology health', taken: 'Checked', compared: 'compared with', all: 'All', search: 'Search by name or text', fresh: 'New', onlyNew: 'New only', solved: 'Solved since then', unknown: 'Reported before, not checked this time',
    problem: 'Problems', warning: 'Warnings', unchecked: 'Not checked', note: 'Notes', ok: 'No findings', one: { problem: 'Problem', warning: 'Warning', unchecked: 'Not checked', note: 'Note', ok: 'No findings' },
    hint: { problem: 'Answers are wrong or something does not run', warning: 'Should be looked at', unchecked: 'Nothing is known about these', note: 'Worth tidying up' },
    model: 'Model', data: 'Data', metric: 'Metrics', action: 'Actions', trigger: 'Triggers',
    findings: 'Findings', none: 'Nothing found.', noMatch: 'Nothing matches this filter.', classes: 'Classes', links: 'References between classes', name: 'Name', rows: 'Records', filled: 'Attributes filled', described: 'Attributes described', state: 'Result', holder: 'Reference held in', matched: 'References with a match', unknownValue: 'not known', of: 'of',
    noData: 'Data was not checked in this run (--model-only).', noRuns: 'Metrics were not run. Add --run-metrics to run those without parameters.', runs: count => `${count} metrics without parameters were run.`,
    totals: t => `${t.classes} classes · ${t.relationships} relationships · ${t.metrics ?? '?'} metrics · ${t.actions ?? '?'} actions · ${t.triggers ?? '?'} triggers`,
    rights: 'Counts cover the records that the account used for this check can see.',
  },
  zh: {
    title: '本体健康检查', taken: '检查时间', compared: '对比', all: '全部', search: '按名称或文字查找', fresh: '新增', onlyNew: '只看新增', solved: '上次之后已解决', unknown: '上次报告过、这次没查到',
    problem: '问题', warning: '提醒', unchecked: '没查到', note: '可整理', ok: '没有发现', one: { problem: '问题', warning: '提醒', unchecked: '没查到', note: '可整理', ok: '没有发现' },
    hint: { problem: '答案会错，或有东西跑不起来', warning: '应该看一下', unchecked: '情况未知，不等于没问题', note: '有空时整理' },
    model: '模型', data: '数据', metric: '指标', action: '动作', trigger: '触发器',
    findings: '发现', none: '没有发现问题。', noMatch: '没有符合条件的内容。', classes: '类', links: '类之间的引用', name: '名称', rows: '记录数', filled: '属性填充', described: '有说明的属性', state: '结果', holder: '引用所在字段', matched: '能对上的引用', unknownValue: '未知', of: '/',
    noData: '这次没有检查数据（--model-only）。', noRuns: '没有试跑指标。加上 --run-metrics 会试跑不需要参数的指标。', runs: count => `试跑了 ${count} 个不需要参数的指标。`,
    totals: t => `${t.classes} 个类 · ${t.relationships} 条关系 · ${t.metrics ?? '?'} 个指标 · ${t.actions ?? '?'} 个动作 · ${t.triggers ?? '?'} 个触发器`,
    rights: '记录数只包含本次检查所用账号能看到的数据。',
  },
};
export { number };
