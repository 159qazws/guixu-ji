# 可达性审计 spec

> 纪律:**新增内容不能只落数据表** —— 必须有真实产出点与入口,玩家在游戏里真的拿得到。
> 本文把这纪律写成会红的断言。漏接线 = 红灯 = 构建失败。

## 1. 四条规则

| # | 规则 | 判定方式 | 违反后果 |
|---|---|---|---|
| ① | 有 id 就有来源 | 登记表条目 id 非空,且逐条`extra` 检查(功法/灵兽必须有 `pathsOf` 条目) | `no-source` |
| ② | 门槛 ≤ 满进度上限 | 门槛取该条目**所有来路里最严的那条**;上限取自真实进度表 | `gate-over-cap` |
| ③ | 代码真会发 | 用真实的掷点/掉落/兑换函数**真跑一遍**(多种子采样),命中的才算来源 | `not-produced` |
| ④ | 界面上看得见、点得到 | 产出链路的锚点符号必须出现在 `src/views` / `src/components` 的 `.vue` 源码里 | `no-ui-entry` |

只有声明的来源等于没有来源 —— 规则③ 是这套守卫的核心:它不接受「表里写了fromTier」,
只接受「`afterWin` 跑了几百次真的掷出过它」。

## 2. 上限口径(不许拍脑袋)

| 上限 | 值 | 来源 |
|---|---|---|
| `MAJOR_CAP` | 11 | `data/realms` 的 `MAX_MAJOR`(两界十二境) |
| `TIER_CAP` | 12 | `data/regions` 的最大 `tier`(含归墟余域) |

## 3. 已纳入的来源表

| key | 内容 | 条目数 | 门槛口径 | 产出探针 |
|---|---|---|---|---|
| `artifacts` | 法宝 | 全部 | tier | `afterWin(isBoss)` 的 `loot.artifact` |
| `artifactSkills` | 法宝主技能(§6.1) | 9 | `fromTier`(tier) | `loot.artifactSkill` 多区域阶采样 |
| `gongfa` | 功法 | 全部 | `max(minMajor, 各来路reqMajor)` | `lootObtainable` / `trialObtainable`(秘境·远征·渡劫)/ `insightObtainable` / `starterIds` / market / 事件表 / `rollLootGongfa` 实测 |
| `pets` | 灵兽 | 全部 | `max(各来路 reqMajor)` | `petsBySource`(wild·tame·gift·secret×2kind)/ `marketPets` / `eggPathOf` / 事件表 |
| `materials` | 灵材 | 42 | `rank` | 通用池(`rollMaterial` + 战斗掉落)∪ 专供通道(首领签名 / 宗门贡献 / 拆解红装) |

**专供 vs 通用**:洗髓丹、兽卵、混元天晶、天机重铸石、七件法宝资粮共12 项是「专供材料」。
专供材料一旦混进 `rollMaterial` 的通用池,「限量专供」的设计就作废(等于白送)——
守卫对此单独判红。

## 4. 怎么加新表

在 `src/core/reachability.ts` 的 `SOURCE_TABLES` 里 push 一条:

```ts
{
  key: 'xxx',
  label: 'XXX',
  gateKind: 'major' | 'tier',
  gateCap?: number,        // 可选,默认取 MAJOR_CAP / TIER_CAP
  entries: [{ id, name, gate, channel? }],
  produce: () => Set<string>,   // 真跑一遍,返回命中的 id
  uiAnchors: ['someSymbol'],// 该符号必须出现在某个 .vue 里
  extra?: (e) => string[]       // 逐条附加检查
}
```

之后该表自动纳入 `auditReachability()`,无需改spec。

## 5. 附加审计(引用完整性)

| 函数 | 查什么 |
|---|---|
| `pillRecipeAudit()` | 丹方引用的材料 id 必须真实存在 |
| `eventGrantAudit()` | 奇遇白送的功法/灵兽 id 必须真实存在 |
| `sectRewardAudit()` | 宗门贡献表引用的功法/材料 id 必须真实存在 |

## 5.1 玩法类新增(不落数据 id 的,如世界 BOSS 多人讨伐)

有些新增是**玩法/系统**,不产生新的物品 id(世界 BOSS 的产出是名声/侠义/灵石,
都是既有货币),套不进 `SOURCE_TABLES`。这类走「玩法可达性」验收,同样要红:

- **入口**:界面源码里必须找得到挑战入口与榜单锚点
  (见 `src/core/worldBoss.spec.ts` 的「可达性」组:断言 `challengeWorldBoss` /
  `data-world-rank` / `WORLD_BOSS_OFFLINE_HINT` 出现在 `src/views` 的 `.vue` 里);
- **产出**:服务端真跑一遍,奖励确实发得出来、计数确实落进玩家档
  (见 `server/worldboss.test.mjs`:一期三次、共享血条合力击败、击杀奖经邮箱投递、
  跨期翻新、`worldBossKills` 计数)。

## 6. 守卫自身的有效性(变异测试)

`reachability.spec.ts` 开头两条用例是**反向对照**:故意插一条永不可达的假条目,
断言审计必须同时报出 `gate-over-cap` / `not-produced` / `no-ui-entry`;
补上产出与门槛后,前两条必须消失。
如果这两条能通过,说明审计函数根本没在干活 —— 那整套守卫就是假的。

真实数据侧也做过一次变异:把 `caihong` 的 `fromTier` 从 1 改成 99,
立刻报出两条红灯(门槛超限 + 掷点掷不出来),改回即绿。

## 7. 当前结论

126 个测试文件 / 1491 条用例全绿,含本守卫 16 条。
`type-check` 无错。全部五张登记表零红灯。