# 安全运营

[English](README.md)

先修哪个漏洞？这个能不能先不修？这条告警算不算事件，要告诉谁，最晚几点？这个示例给出理由和依据的规则，由人来决定。

它的重点，是漏洞扫描器和告警平台分开看都看不出来的事：**攻击者进来的那个漏洞，正是有人批准过“先不修”的。** 漏洞、例外和事件在这里是连起来的，一问就知道谁批的、哪天批的、什么理由，以及这个理由一周前就已经不成立了。

内容包括一套本体（17 个类、34 个关系）、9 个只读函数、12 个动作、1 个技能、1 个智能体定义和虚构数据。

## 模型

| 分组 | 类 |
| --- | --- |
| 我们有什么（5） | 组织单元、业务系统、资产、人员、账号 |
| 漏洞线（5） | 漏洞、漏洞实例、例外、任务、变更 |
| 事件线（4） | 告警、事件、遏制措施、通报义务 |
| 规则和记录（3） | 合规要求、证据、决定 |

## 函数

| 问题 | 函数 |
| --- | --- |
| 今天最该修什么？为什么？ | *Findings by Urgency*（漏洞排序） |
| 最晚哪天修完？依据哪条规则？ | *Remediation Deadlines*（修复期限） |
| 哪些资产受影响？哪些是误报？ | *Affected Assets*（受影响资产） |
| 哪些例外已经不算数？入口漏洞是不是其中之一？ | *Exception Check*（例外检查） |
| 先看哪条告警？ | *Alerts by Priority*（告警排序） |
| 事件有多严重？还有什么不知道？ | *Incident Level*（事件级别） |
| 要向谁报、最晚几点、还缺哪个事实？ | *Reporting Duties*（上报要求） |
| 隔离这台服务器会停掉什么？ | *Effect of Isolation*（隔离影响） |
| 能不能关闭？哪些隔离已经过期？ | *Ready to Close?*（能否关闭） |

- **每条规则只回答“是”“否”或“未确认”。** 缺事实时会说出缺哪个。缺数据绝不会被当成“否”“安全”或零。见 [`functions/facts.py`](functions/facts.py)。
- **适用哪些规则，看单位性质、是否关键信息基础设施、保护等级、行业和国家。** 国企不等于关基，私企也可能是关基。示例里的私营支付公司必须在 1 小时内上报，只剩 10 分钟。
- **没有评分。** 清单按理由排序，谁都能核对。
- **例外会自动失效**：到期、时间过长、申请人自己批准，或者攻击者开始利用这个漏洞。

## 动作

| 用途 | 动作 |
| --- | --- |
| 漏洞 | *Set Deadline*（设定期限）、*Select Treatment*（选择处置方式）、*Decide Exception*（审批例外，必须由另一个人批）、*Close Finding*（关闭漏洞，别人复测过才能关） |
| 告警 | *Close Alert*（关闭告警，要有证据或已批准的变更）、*Escalate to Incident*（升级为事件） |
| 事件 | *Set Incident Level*（事件定级）、*Order Isolation*（下令隔离）、*Order Account Suspension*（下令停用账号）、*End or Extend Containment*（结束或延长遏制）、*Decide Reporting*（决定是否上报）、*Close Incident*（事件结案） |

**动作只记录决定和待办。** 不碰防火墙、服务器和账号，也不发送任何报告。待办由人或你们自己的系统执行，结果随数据同步回来。如果别人先改了同一个对象，动作什么都不改，并会说明原因。这次尝试以 `not_applied` 留在记录里。

## 安装

需要一个正在运行的 OntoPlato、Node.js 24，以及能用 Docker 访问它的 PostgreSQL 容器。安装程序会新建独立的域和数据库。

```bash
export ONTOMATO_USERNAME=superAdmin
read -s ONTOMATO_PASSWORD && export ONTOMATO_PASSWORD
node examples/security-ops/install.mjs --url http://127.0.0.1:3000 \
  --state ~/ontoplato-samples/security-ops.json --create-domain --db-container ontoplato-postgres-1 --language zh --prepare-only
```

然后在新域里配置一个模型，发布时要用它生成代码说明。再执行同一条命令，去掉 `--create-domain` 和 `--prepare-only`。状态文件里有自动生成的密码，请妥善保管。

- `--language zh` 安装中文技能。
- `--verify` 把结果与未改动的示例比对。改过漏洞或事件之后，它会报不一致。
- 业务知识导入后待审核，由管理员确认。
- 用令牌或 API key 安装时，还要把 `ONTOMATO_USERNAME` 设为它对应的登录名，动作试运行要用。
- **想试用动作，先把自己加进“人员”（Person）**：ID 填登录名，角色填 `security_manager` 等。不在里面的人，动作一律拒绝。

## 用真实数据之前

- **先核对规则。** 规则都是 Requirement 里的记录。中国的上报时限、事件分级和 GDPR 规则由公开条文简化而来，写明了出处。标着 `example value` 的都是虚构的示例值：修复天数、例外时长、遏制小时数。这些都不是法律意见。
- **这里的数据正是攻击者最想要的：** 哪里还有漏洞没修。漏洞实例和例外的读权限，只给需要的人。
- **告警和日志里有攻击者写的文字。** 函数从不解释这些文字，技能也要求助手只当资料看。这能降低风险，但不能消除，所以要保留人工确认。
- **运行动作需要执行授权。** 安装程序不授权给任何人。人员里的角色是第二道检查，所以人员和证据这两类数据应当只有管理员能改。
- **`approvalMode: human` 只在对话里要求确认，服务端不强制。** 每个动作内部的检查始终有效。
- 把 `RULE-CLOCK` 的 `text_value` 改成只写时差，例如 `+08:00`，这样就会使用当前时间。

做了简化的地方：每个资产只记一个主要软件，每个系统只记一个主要依赖；只比较纯数字的版本号，厂商把修复移植到旧版本的情况需要证据；每个事件只记一个主要资产。不包括扫描、检测、取证和实际执行变更。

## 测试

```bash
node --test examples/security-ops/*.node-test.mjs
```

测试只需要 Node.js 和 Python 3。它们用一个内存里的 `query_runtime` 替身运行打包好的函数。
