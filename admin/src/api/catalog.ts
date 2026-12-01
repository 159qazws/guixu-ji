// 后台发奖下拉用的**极小**静态清单。
//
// 为什么只镜像货币这一份：货币只有 11 项且极少变动，做成下拉最省事；
// 丹药(32)/灵材(48)/宝石(按 `gem_<名>_lvlN` 组合) 数量大且会随版本增删，
// 在这里再抄一份必然过期 —— 那几类改由后台填 id、**服务端白名单来把关**
// （ops.mjs 会回「未知丹药：xxx」这类中文原因，比一份陈旧的下拉可靠）。
export const CURRENCIES: { id: string; name: string }[] = [
  { id: 'lingshi', name: '灵石' },
  { id: 'zuanshi', name: '钻石' },
  { id: 'jinbi', name: '金币' },
  { id: 'xiayi', name: '侠义' },
  { id: 'mingsheng', name: '名声' },
  { id: 'ronglianzhi', name: '熔炼值' },
  { id: 'wencaizhi', name: '文采值' },
  { id: 'yueli', name: '阅历' },
  { id: 'zhenyuan', name: '真元' },
  { id: 'xiuwei', name: '修为' },
  { id: 'xianyuanli', name: '仙元力' },
]

/** 附件类型（与 src/core/mail/attachments.ts 的 AttachType 一致）。 */
export const ATTACH_TYPES: { value: string; label: string }[] = [
  { value: 'currency', label: '货币' },
  { value: 'pill', label: '丹药' },
  { value: 'material', label: '灵材' },
  { value: 'gem', label: '宝石' },
]
