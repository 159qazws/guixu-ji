-- 归墟纪云同步：5 张业务表（CloudBase PG 模式）。
--
-- 一张业务表一行，**主键即业务键**：
--   guixu_users.user_id    = userId
--   guixu_sessions.token   = 会话 token
--   guixu_saves.user_id    = userId
--   guixu_scores.user_id   = userId
--   guixu_active.user_id   = userId
-- 形状不定的业务对象（user / save / score）整体进 jsonb 列 data，
-- 于是客户端存档结构演进不必跟着改表。
--
-- 授权只给 service_role：云函数经 app.rdb() 以服务身份访问。
-- anon / authenticated **不给任何授权，也不开 RLS** —— 表级 GRANT 默认拒绝，
-- 于是这些表虽然躺在 PostgREST 暴露的 public schema 下，前端用 Publishable Key
-- 也读不到。这一点是硬要求：saves 是玩家存档、sessions 是会话 token，
-- 泄漏任何一个都等于账号被随意冒用。
--
-- 主键都是 text，无自增列，故不需要 GRANT ... ON SEQUENCE。

CREATE TABLE IF NOT EXISTS public.guixu_users (
  user_id text PRIMARY KEY,
  data    jsonb NOT NULL
);

CREATE TABLE IF NOT EXISTS public.guixu_sessions (
  token   text PRIMARY KEY,
  user_id text NOT NULL
);

CREATE TABLE IF NOT EXISTS public.guixu_saves (
  user_id text PRIMARY KEY,
  data    jsonb NOT NULL
);

CREATE TABLE IF NOT EXISTS public.guixu_scores (
  user_id text PRIMARY KEY,
  data    jsonb NOT NULL
);

CREATE TABLE IF NOT EXISTS public.guixu_active (
  user_id   text PRIMARY KEY,
  active_at bigint NOT NULL
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.guixu_users    TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.guixu_sessions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.guixu_saves    TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.guixu_scores   TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.guixu_active   TO service_role;
