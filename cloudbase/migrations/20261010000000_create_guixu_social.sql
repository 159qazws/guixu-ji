-- 归墟纪社交：2 张业务表（CloudBase PG 模式）—— 好友簿 + 聊天频道。
--
-- 为什么各独立成表，而不是塞进 guixu_users 加列：
--   · 好友簿（friends/incoming/outgoing）是「玩家 → 一个关系对象」的**独立实体**，
--     与账号资料读写时机不同：加好友时要同时改两个人的两行，塞进 users 会让
--     「改关系」变成整行 upsert，与登录时的账号写入相互覆盖；
--   · 聊天频道是**多方共享**的（世界频道全服一行、私聊两人一行），本就不属于任何单个玩家；
--   · 两张表都与 guixu_saves 同构（主键 + data jsonb），只写自己的行，
--     完全不碰玩家存档行，也就绕开了 sync.ts「服务端绝不自动覆盖玩家档」的铁律。
--
-- data 形状：
--   guixu_friends  → { friends:[{userId,name,since}], incoming:[{userId,name,at}],
--                      outgoing:[{userId,name,at}], giftDay, giftCount }
--   guixu_channels → { messages:[{ id, from, name, text, at }] }（新在前，已按容量裁剪）
-- 形状由 src/core/social/*.ts 的纯模块裁决，表结构不跟着客户端演进改。
--
-- 授权只给 service_role：云函数经 app.rdb() 以服务身份访问。
-- anon / authenticated **不给任何授权** —— 好友簿含玩家关系、私聊含两人对话，放行等于任人窥探。

CREATE TABLE IF NOT EXISTS public.guixu_friends (
  user_id text PRIMARY KEY,
  data    jsonb NOT NULL
);

CREATE TABLE IF NOT EXISTS public.guixu_channels (
  channel_id text PRIMARY KEY,
  data       jsonb NOT NULL
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.guixu_friends TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.guixu_channels TO service_role;

-- 与 harden migration 同一处纪律：public schema 的 pg_default_acl 会给新表自动
-- 带上 anon/authenticated 授权（表级默认放行、靠 RLS 拦）。这两张表不走前端直连，
-- 故在建表当场就撤掉，避免像上一版那样要补一份 harden migration。
REVOKE ALL ON public.guixu_friends FROM anon, authenticated;
REVOKE ALL ON public.guixu_channels FROM anon, authenticated;
