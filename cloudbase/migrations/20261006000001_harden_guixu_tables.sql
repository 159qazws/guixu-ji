-- 收紧上一版 migration 建出的 5 张业务表。
--
-- 背景：本环境 public schema 的**默认权限**（pg_default_acl，属主
-- cloudbase_postgres_postgres_pn9sfh5a）是 anon=SELECT、authenticated=增删改查，
-- 于是 CREATE TABLE 出来的新表会自动带上这两份授权 —— 这是平台的 RLS 前置模型：
-- 表级默认放行，靠 RLS 策略拦。
--
-- 但归墟纪这 5 张表**不走前端直连**：只有云函数经 app.rdb()（service_role）访问。
-- 放行 anon / authenticated 等于把 guixu_saves（玩家存档）与 guixu_sessions（会话 token）
-- 直接挂在 PostgREST 上，任何持有 Publishable Key 的客户端都能拖走全表。
-- 故在表级直接撤销：比再加一层 RLS 策略更彻底，也不会误伤 service_role。
--
-- 注意：pg_default_acl 本身未改动（那是平台级设置，不动）。**今后每新建一张业务表，
-- 都要追加同样的 REVOKE**，否则又会自动放开。

REVOKE ALL ON public.guixu_users, public.guixu_sessions, public.guixu_saves, public.guixu_scores, public.guixu_active FROM anon, authenticated;
