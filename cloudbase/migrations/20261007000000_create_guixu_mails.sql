-- 归墟纪邮件：1 张业务表（CloudBase PG 模式）。
--
-- 为什么邮件要独立成表，而不是塞进 guixu_users 加列：
--   · 邮件是「服务端单向投递 → 玩家领取」的**独立实体**，一份邮箱可能有很多封；
--   · 塞进 users 行会让「发一封邮件」变成整行 upsert，与玩家登录时的账号写入相互覆盖；
--   · 与 guixu_saves 同构（user_id 主键 + data jsonb），投递完全不碰玩家存档行，
--     也就绕开了 sync.ts「服务端绝不自动覆盖玩家档」的冲突铁律。
--
-- data 存整个邮箱对象 { mails: [...] }：每封邮件形如
--   { id, title, body, attachments, createdAt, expiresAt, claimed, claimedAt }
-- 形状由 api.mjs / ops.mjs 裁决，表结构不跟着客户端演进改。
--
-- 授权只给 service_role：云函数经 app.rdb() 以服务身份访问。
-- anon / authenticated **不给任何授权** —— 邮箱里有未领取的奖励，放行等于任人白拿。

CREATE TABLE IF NOT EXISTS public.guixu_mails (
  user_id text PRIMARY KEY,
  data    jsonb NOT NULL
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.guixu_mails TO service_role;

-- 与 harden migration 同一处纪律：public schema 的 pg_default_acl 会给新表自动
-- 带上 anon/authenticated 授权（表级默认放行、靠 RLS 拦）。本表不走前端直连，
-- 故在建表当场就撤掉，避免像上一版那样要补一份 harden migration。
REVOKE ALL ON public.guixu_mails FROM anon, authenticated;
