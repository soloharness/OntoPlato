# 发票冻结示例

[English](README.md)

ERP 已经会比对采购订单、收货和发票，对不上就冻结发票。本示例处理冻结之后的事：**这张发票为什么被冻结、谁能解决、现在能不能放行？**

内容包括本体（9 个对象、9 种关联）、3 个只读函数、3 个动作、1 个技能、1 个智能体定义和虚构数据。

| 问题 | 能力 |
| --- | --- |
| 这张发票为什么被冻结？ | 函数 *Explain Invoice Hold* |
| 先处理哪些？ | 函数 *Invoice Hold Worklist* |
| 冻结了多少钱，各因为什么？ | 函数 *Held Value by Cause* |
| 请人处理 | 动作 *Open Hold Resolution Task* |
| 原因已消除 | 动作 *Release Invoice Hold* |
| 接受这个差异 | 动作 *Release Invoice with Exception* |

## 规则

原因和责任人见[技能](skill/zh/SKILL.md)，代码在 [`functions/hold_rules.py`](functions/hold_rules.py)。

- **数量**：同一订单行的发票排队，已批准和已付款的在前，其余按录入先后。每张发票只和前面剩下的数量比，所以同一批货的两张发票不会都通过。
- **收货**：订单行上的 `match_type` 决定用两单、三单还是四单匹配。
- **价格**：单价超出百分比上限，或该订单行的累计超价金额超出金额上限，都算超差。
- **容差**是 `match_tolerance` 里的数据，示例值不是推荐值。
- **规则覆盖不到的冻结**（如人工冻结）报为 `UNEXPLAINED_HOLD`，在这里不会被放行。

每次放行都会重新检查规则，拒绝发票录入人本人放行，并记录谁、为什么做了决定。

## 安装

需要一个运行中的 OntoPlato 实例、Node.js 24，以及对其 PostgreSQL 容器的 Docker 访问权限。安装脚本会新建独立的域和数据库。

```bash
export ONTOMATO_USERNAME=superAdmin
read -s ONTOMATO_PASSWORD && export ONTOMATO_PASSWORD
node examples/invoice-holds/install.mjs --url http://127.0.0.1:3000 \
  --state ~/ontoplato-samples/invoice-holds.json --create-domain --db-container ontoplato-postgres-1 --language zh --prepare-only
```

在新域里配置模型（发布前需要模型解释代码），然后去掉 `--create-domain` 和 `--prepare-only` 再运行一次。状态文件里有生成的密码，请妥善保管。

- `--language zh` 安装中文技能，默认安装英文。
- `--verify` 把冻结原因与未改动的示例比对。放行过发票之后，它会报不一致。
- 业务口径需要管理员审核后才生效。

## 权限

- **执行动作需要单独授权。** *Release Invoice with Exception* 只授予有权承担风险的人。安装脚本不授予任何权限。
- **`approvalMode: human` 会在对话中请用户确认，但服务端不强制。** 动作代码里的检查始终有效。需要第二个人审批时，请把动作放进流程。
- **放行人要能读到同一订单行上的全部发票。** 能看到发票行却看不到发票时，检查会停止；整行都不可见时无法察觉。

## 接入你的 ERP

把自己的表映射到相同的对象，并注意：

- `entered_by` 必须使用 OntoPlato 登录名，否则职责分离检查不起作用。
- 把决定写入你自己的表，由现有的 ERP 接口解除冻结，不要直接写 ERP 的表。
- 查询默认最多返回 20,000 行。每 10 个供应商的发票合计超过这个数时，检查会拒绝给出结果，而不是用部分数据计算；请在映射时归档或分区旧发票。
- 不处理贷项凭证、计量单位换算和运费行。没有订单的行会报 `NO_PO_LINE`。

## 测试

```bash
node --test examples/invoice-holds/sample.node-test.mjs
```

只需要 Node.js 和 Python 3。测试用内存版 `query_runtime` 运行打包后的函数。
