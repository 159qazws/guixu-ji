-- 归墟纪世界 BOSS：2 张业务表（CloudBase PG 模式）—— 全服共享血条 + 个人伤害记录。
--
-- 为什么独立成表，而不是塞进 guixu_users 或 guixu_channels：
--   · guixu_world 是**全服唯一一行**的共享状态（本期 BOSS 的累计伤害 / 击败时刻），
--     不属于任何单个玩家；与频道表同为「非玩家私有实体」，故单独成表。
--   · guixu_world_hits 是「玩家 → 本期伤害」的关系行，主键 `${cycleId}:${userId}`，
--     伤害榜按 damage 排序取 TopN；一个玩家一期一行，跨期自然分栏。
--   · 两表都与 guixu_saves 同构（主键 + data jsonb），只写自己的行，完全不碰玩家存档行，
--     也就绕开了 sync.ts「服务端绝不自动覆盖玩家档」的铁律。
--
-- data 形状：
--   guixu_world      → { cycleId, bossId, anchorTier, onlineCount, damageDealt,
--                        defeatedAt, startedAt, participants }
--   guixu_world_hits → { userId, name, damage, attempts, lastAt }
-- 形状由 src/core/worldBoss.ts 与 server/worldboss.mjs 裁决，表结构不跟着客户端演进改。
--
-- 授权只给 service_role：云函数经 app.rdb() 以服务身份访问。
-- anon / authenticated **不给任何授权** —— 共享血条与全服伤害榜是服务端权威口径，
-- 放行前端直连等于允许任何人篡改全服 BOSS 血量。

CREATE TABLE IF NOT EXISTS public.guixu_world (
  key  text PRIMARY KEY,
  data jsonb NOT NULL
);

CREATE TABLE IF NOT EXISTS public.guixu_world_hits (
  key  text PRIMARY KEY,
  data jsonb NOT NULL
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.guixu_world TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.guixu_world_hits TO service_role;

-- 与 harden migration 同一处纪律：public schema 的 pg_default_acl 会给新表自动
-- 带上 anon/authenticated 授权（表级默认放行、靠 RLS 拦）。这两张表不走前端直连，
-- 故在建表当场就撤掉，避免像上一版那样要补一份 harden migration。
REVOKE ALL ON public.guixu_world FROM anon, authenticated;
REVOKE ALL ON public.guixu_world_hits FROM anon, authenticated;
