# 带 MEDDIC 证据的 B2B 商机示例

[English](README.md)

本示例沿着销售的六个阶段，从第一次咨询一直管到合同签署。同一份记录回答两类问题：

- **商机复盘：** 客户到底确认了什么，哪些只是我方判断？
- **年度复盘：** 这家客户是谁打开的，公司线索有没有用上，哪些签约算拓新？

内容包括本体（17 个对象、37 种关联）、9 个只读函数、11 个动作、1 个技能、1 个智能体定义和虚构数据。模型改编自一套已有的销售六步法本体设计，不含任何企业特有的字段、系统、人员和数据。

## 模型

| 分组 | 对象 |
| --- | --- |
| 业务对象 | 组织、联系人、商机、干系人、互动、文档（含编号条目）、报价、合同、任务 |
| 只追加的记录 | 证据、Go/No-Go 决定、业务变更事件、归因更正 |
| 引用数据 | 员工与系统主体、来源记录、规则版本 |

- **线索是商机的第一个阶段，不单独建对象。** 从咨询到签约一直用同一个编号，原始咨询信息不再改动。重复线索合并后，仍保留各自的时间和来源。
- **每条证据只对应一个主题。** 共 33 个主题，分属 8 个维度：MEDDIC 六要素，加合同流程和竞争。每条都写明谁说的，是本人表达、转述还是我方估计，以及表达、记录、核对三个时间。
- **六类变化记为事件：** 客户负责人、商机负责人、阶段、预测、线索分配、关闭。对象上存当前值，并指向让它生效的事件。

## 商机复盘

| 问题 | 函数 |
| --- | --- |
| 还缺什么？能不能进下一阶段？ | *Gate Review* |
| 预测和事实差在哪？ | *Forecast Review* |
| 管道有多大？ | *Pipeline Summary* |

每个阶段结束前有一组检查，共 36 项，见 [`functions/gates.py`](functions/gates.py)。结果是 `met`（满足）、`lapsed`（曾经满足，现在不成立）或 `open`（未满足），**不能手填**。

- **里程碑保留，条件会失效。** 开过的会一直算完成；EB（经济决策者）认可的优先级，过了 90 天、被本人推翻或 EB 换人后就失效。
- **只有 EB 本人能代表 EB。** "冠军说 CFO 同意了"是转述。
- **冠军要看行为。** 职位高、态度好都不够。
- **通过 Discovery 即通过资格认证。** 只有通过认证且活跃的商机才计入管道。
- **Go 需要 EB 本人确认七项**，并约好验证后的复盘会，同时定下人天和费用上限。POC 需要有效的 Go 决定、完成的验证计划和足够的剩余额度。
- **合同签署即赢单**，前提是已审核并与报价一致。

## 年度复盘

| 问题 | 函数 |
| --- | --- |
| 这家客户是谁打开的？ | *Customer Attribution* |
| 哪些签约算拓新？ | *Signing Review* |
| 谁打开了新客户？和往年比怎样？ | *New Customer Review* |
| 线索后来怎样了？ | *Lead Review* |
| 哪些线索属于已有客户？ | *Unlinked Leads* |
| 复盘时该问什么？ | *Review Prompts* |

规则见 [`functions/attribution.py`](functions/attribution.py)。

- **最早接触客户的人算打开人**，除非客户此前已签约，或别人更早接触过。两年以上没人接触、又从未签约的客户，可以算重新开发。
- **线索早于首次接触才算公司线索客户。** 没人关联的线索按单位名称匹配，经人确认前只是候选。
- **每家分公司、子公司都是独立客户**，内部部门不是。
- **结果可以更正，事实不能改。** 一人提出，另一人确认，规则原来的结果仍然可见。
- **管理提示是沟通时要问的问题**，不是对人的评价。

阈值是 `sales_policy` 里的数据，每个版本一条记录，归因结果会注明所用版本。示例值不是推荐值。

## 动作

| 用途 | 动作 |
| --- | --- |
| 线索 | *Confirm Customer of a Lead*、*Assign Lead or Deal*、*Close Lead or Deal* |
| 商机 | *Record Evidence*、*Move Stage*、*Update Forecast*、*Decide Go or No-Go*、*Request Task* |
| 客户 | *Change Account Owner*、*Propose Attribution Correction*、*Review Attribution Correction* |

如果别人抢先改了同一个对象，动作不做任何改变并如实报告，这次尝试以 `not_applied` 留在记录里。

## 安装

需要一个运行中的 OntoPlato 实例、Node.js 24，以及对其 PostgreSQL 容器的 Docker 访问权限。安装脚本会新建独立的域和数据库。

```bash
export ONTOMATO_USERNAME=superAdmin
read -s ONTOMATO_PASSWORD && export ONTOMATO_PASSWORD
node examples/meddic-deals/install.mjs --url http://127.0.0.1:3000 \
  --state ~/ontoplato-samples/meddic-deals.json --create-domain --db-container ontoplato-postgres-1 --language zh --prepare-only
```

在新域里配置模型（发布前需要模型解释代码），然后去掉 `--create-domain` 和 `--prepare-only` 再运行一次。状态文件里有生成的密码，请妥善保管。

- `--language zh` 安装中文技能，默认安装英文。
- `--verify` 把结果与未改动的示例比对。改动了影响结果的记录后，它会报不一致。
- 业务口径需要管理员审核后才生效。

## 权限

安装脚本不授予任何权限。用真实数据之前，请先定好：

- **归因需要读取全部拜访、商机和合同。** 有记录看不到时，同事早已接触过的客户可能被算成新开客户，函数发现不了。请只授予有完整读取权限的人。
- **线索要按行限制。** 分配前只给线索运营看，分配后给负责人及其团队看。
- **执行动作需要单独授权。** *Decide Go or No-Go* 和 *Review Attribution Correction* 只授予有权做决定的人。
- **`approvalMode: human` 会在对话中请用户确认，但服务端不强制。** 动作代码里的检查始终有效。需要第二个人审批时，请把动作放进流程。

## 接入你的 CRM

- 用源系统的 ID 关联，不要用名称。一个商机的多条来源记录放在 `source_record`。
- 线索和商机映射到同一个对象。CRM 里已关联的用同一个编号，没有关联的由 *Unlinked Leads* 找出候选。
- 导入员工及其在职起止日期，把自动流程账号标为 `system`。
- 合同早于现有数据的客户，导入首签日。
- 用 CRM 历史回填变更事件，并标为 `backfilled`。
- 把 `sales_policy.sample_today` 留空，就按当天计算。

不包含市场活动、价格计算、交付、回款、收入确认、给客户发消息和回写 CRM。

## 测试

```bash
node --test examples/meddic-deals/sample.node-test.mjs
```

只需要 Node.js 和 Python 3。测试用内存版 `query_runtime` 运行打包后的函数。
