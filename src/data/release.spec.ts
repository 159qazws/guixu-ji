import { describe, expect, it } from 'vitest'
import { DEFAULT_RELEASE, normalizeRelease, releaseCheck, validateRelease } from './release'

describe('releaseCheck', () => {
  const release = { minClientVersion: '1.0.0', latestClientVersion: '1.0.2', note: '', url: '' }

  it('低于最低版本:强制更新', () => {
    const r = releaseCheck('0.9.9', release)
    expect(r.force).toBe(true)
    expect(r.hint).toBe(true)
  })

  it('高于最低、低于最新:只提示', () => {
    const r = releaseCheck('1.0.0', release)
    expect(r.force).toBe(false)
    expect(r.hint).toBe(true)
  })

  it('不低于最新:两条都不判', () => {
    expect(releaseCheck('1.0.2', release)).toEqual({ force: false, hint: false })
    expect(releaseCheck('1.0.10', release)).toEqual({ force: false, hint: false })
  })

  it('非法 / 缺失版本号不判(放行)', () => {
    expect(releaseCheck('', release)).toEqual({ force: false, hint: false })
    expect(releaseCheck('v1.0.0', release)).toEqual({ force: false, hint: false })
  })
})

describe('normalizeRelease', () => {
  it('脏数据回落默认值', () => {
    expect(normalizeRelease(null)).toEqual(DEFAULT_RELEASE)
    expect(normalizeRelease({ minClientVersion: 'x', latestClientVersion: '1.0.0', note: 1, url: 2 }))
      .toEqual({ minClientVersion: DEFAULT_RELEASE.minClientVersion, latestClientVersion: '1.0.0', note: '', url: '' })
  })

  it('文本裁长、版本号去空白', () => {
    const r = normalizeRelease({ minClientVersion: ' 1.0.0 ', latestClientVersion: '1.0.1', note: 'a'.repeat(300), url: 'x'.repeat(400) })
    expect(r.minClientVersion).toBe('1.0.0')
    expect(r.note).toHaveLength(200)
    expect(r.url).toHaveLength(300)
  })
})

describe('validateRelease', () => {
  const ok = { minClientVersion: '1.0.0', latestClientVersion: '1.0.2', note: '修 bug', url: 'https://example.com' }

  it('合法配置原样通过', () => {
    const r = validateRelease(ok)
    expect(r.error).toBeUndefined()
    expect(r.release).toEqual(ok)
  })

  it('版本号格式不对直接报错', () => {
    expect(validateRelease({ ...ok, minClientVersion: '一点零' }).error).toContain('最低可用版本')
    expect(validateRelease({ ...ok, latestClientVersion: '' }).error).toContain('最新版本')
    expect(validateRelease(null).error).toContain('缺少')
  })

  it('最新版本低于最低版本报错', () => {
    expect(validateRelease({ ...ok, minClientVersion: '1.1.0', latestClientVersion: '1.0.2' }).error)
      .toContain('不能低于')
  })

  it('下载地址只收 http(s),留空可用', () => {
    expect(validateRelease({ ...ok, url: 'javascript:alert(1)' }).error).toContain('http(s)')
    expect(validateRelease({ ...ok, url: '' }).error).toBeUndefined()
  })
})
