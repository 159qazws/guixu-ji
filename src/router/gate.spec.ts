import { describe, expect, it } from 'vitest'
import { gateRedirect } from './gate'

// 登录闸门只守「未建号」一条:登录不再是游玩前提,玩家可直接单机进入,
// 云能力由 cloud.requireOnline 在用到时自行要求联网。
describe('gateRedirect 路由准入', () => {
  it('未登录未建号:welcome / create 放行,其余送回 welcome,login 留驻', () => {
    const s = { loggedIn: false, started: false }
    expect(gateRedirect('welcome', s)).toBeNull()
    expect(gateRedirect('create', s)).toBeNull()
    expect(gateRedirect('home', s)).toBe('welcome')
    expect(gateRedirect('settings', s)).toBe('welcome')
    expect(gateRedirect('login', s)).toBeNull()
  })

  it('未登录但已有旧档(started):单机可直接进局内,不强制登录', () => {
    const s = { loggedIn: false, started: true }
    expect(gateRedirect('home', s)).toBeNull()
    expect(gateRedirect('settings', s)).toBeNull()
    expect(gateRedirect('adventure-battle', s)).toBeNull()
    expect(gateRedirect('login', s)).toBeNull()
  })

  it('已登录却停在 login:按进度送到 welcome / home', () => {
    expect(gateRedirect('login', { loggedIn: true, started: false })).toBe('welcome')
    expect(gateRedirect('login', { loggedIn: true, started: true })).toBe('home')
  })

  it('已登录未建号:只能停 welcome / create,其余送回 welcome', () => {
    const s = { loggedIn: true, started: false }
    expect(gateRedirect('welcome', s)).toBeNull()
    expect(gateRedirect('create', s)).toBeNull()
    expect(gateRedirect('home', s)).toBe('welcome')
    expect(gateRedirect('adventure-battle', s)).toBe('welcome')
  })

  it('已登录已建号:局内路由一律放行', () => {
    const s = { loggedIn: true, started: true }
    expect(gateRedirect('home', s)).toBeNull()
    expect(gateRedirect('settings', s)).toBeNull()
    expect(gateRedirect('create', s)).toBeNull()
    expect(gateRedirect('adventure-battle', s)).toBeNull()
  })
})
