// 后台会话（Pinia）—— 只把 client.ts 里那份全局会话包成「可被组件消费」的形状。
//
// 会话本身仍存在 api/client.ts 的 `session` 里（那是唯一真源，router 守卫也读它）；
// 这里不另存一份，免得出现「store 说登录了、client 没 token」这种两套状态。
import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { clearSession, restoreSession, session, setSession } from '@/api/client'
import { adminLogin, adminPassword, adminStats } from '@/api/endpoints'
import type { LoginResponse, PasswordResponse } from '@/api/endpoints'

export const useAuthStore = defineStore('auth', () => {
  const busy = ref(false)

  const isLoggedIn = computed(() => !!session.token)
  const username = computed(() => session.username)
  const mode = computed(() => session.mode)
  const mustChangePassword = computed(() => session.mustChangePassword)

  /** 刷新页面后恢复「记住登录」的会话；回 true 表示有可用 token。 */
  function restore(): boolean {
    return restoreSession()
  }

  async function login(input: { username: string; password: string; remember: boolean }): Promise<LoginResponse> {
    busy.value = true
    try {
      const res = await adminLogin({ username: input.username, password: input.password })
      setSession({
        token: res.adminToken,
        username: res.username,
        mode: 'password',
        mustChangePassword: res.mustChangePassword,
        remember: input.remember,
      })
      return res
    } finally {
      busy.value = false
    }
  }

  /**
   * 救援通道：直接把 ADMIN_TOKEN 当会话 token 用（服务端 adminAuth 认得它）。
   * 先拿 stats 验一次再算数 —— 否则填错口令会「进得去、处处 401」，比当场报错难查。
   */
  async function loginWithToken(token: string, remember: boolean): Promise<void> {
    busy.value = true
    try {
      setSession({ token, username: 'ADMIN_TOKEN', mode: 'token', mustChangePassword: false, remember })
      await adminStats()
    } catch (err) {
      clearSession()
      throw err
    } finally {
      busy.value = false
    }
  }

  async function changePassword(input: {
    newPassword: string
    oldPassword?: string
    username?: string
  }): Promise<PasswordResponse> {
    const res = await adminPassword(input)
    session.mustChangePassword = false
    return res
  }

  function logout(): void {
    clearSession()
  }

  return { busy, isLoggedIn, username, mode, mustChangePassword, restore, login, loginWithToken, changePassword, logout }
})
