// 道侣专属剧情:缘契到 30 / 60 / 90 各开一段。
//
// 与「同游者个人线」分开:那些是路上遇到的人,故事随相遇走;
// 这里是**已经激活、已经养起来**的道侣,故事跟着缘契走 —— 缘不到,话就不说。
//
// 写作口径沿用全局:短句;对话占四到六成;不写长篇心理;结尾落动作,不点题。

export interface DaoistLoreDef {
  id: string
  daoist: string
  index: 0 | 1 | 2
  needBond: 30 | 60 | 90
  title: string
  text: string
  closing: string
  /** 首读一次性修为(秒) */
  expSecs: number
}

export const DAOIST_LORE: DaoistLoreDef[] = [
  // ---------- 精卫 ----------
  {
    id: 'dl_d_jingwei_1', daoist: 'd_jingwei', index: 0, needBond: 30, title: '衔木',
    text: '她蹲在崖边,把一根枯枝衔在嘴里,又吐出来。「这海,我填了三千年。」你问填到哪了。她指远处一线白浪:「那儿。昨天还远一点。」',
    closing: '她把枯枝重新衔起,往海边走。', expSecs: 600
  },
  {
    id: 'dl_d_jingwei_2', daoist: 'd_jingwei', index: 1, needBond: 60, title: '第七次溺',
    text: '「你问我怎么死的?」她笑了一下,把石头丢进水里,「头一回是自己跳的。后来六回,都是替别人。」',
    closing: '石头沉了。她数着波纹,数到第七道才停。', expSecs: 1200
  },
  {
    id: 'dl_d_jingwei_3', daoist: 'd_jingwei', index: 2, needBond: 90, title: '替我一次',
    text: '风浪起来时,她挡在你身前,羽翼被水打湿。「别动。这回换我。」',
    closing: '浪退下去,她把湿透的袖子拧干,继续往前飞。', expSecs: 1800
  },

  // ---------- 嫦娥 ----------
  {
    id: 'dl_d_change_1', daoist: 'd_change', index: 0, needBond: 30, title: '月里没人',
    text: '广寒宫很静。她斟了一杯冷茶:「这儿好,没人来要东西。」你问她想不想回去。她看着地面那颗蓝点,很久没答。',
    closing: '她把茶推到你面前,自己端起空杯。', expSecs: 600
  },
  {
    id: 'dl_d_change_2', daoist: 'd_change', index: 1, needBond: 60, title: '那支箭',
    text: '墙上挂着一支断箭。她说不是他的。「他的箭我收在匣子里,不敢看。」你问为什么。她说:「看了就想回去。」',
    closing: '她伸手把断箭取下,放回匣子,扣上。', expSecs: 1200
  },
  {
    id: 'dl_d_change_3', daoist: 'd_change', index: 2, needBond: 90, title: '月下有两个人',
    text: '月圆那夜,她头一回邀你上望台。「从前我一个人看。今夜多一个。」',
    closing: '她把披风分你一半,没再说话。', expSecs: 1800
  },

  // ---------- 女娲 ----------
  {
    id: 'dl_d_nuwa_1', daoist: 'd_nuwa', index: 0, needBond: 30, title: '剩下的那块',
    text: '她掌心托着一块五色石,边角有裂。「天补完了,剩这一块。」你问留着做什么。她说:「留着,等下一回。」',
    closing: '她把石头收进袖里,抬头看天。', expSecs: 600
  },
  {
    id: 'dl_d_nuwa_2', daoist: 'd_nuwa', index: 1, needBond: 60, title: '捏过的脸',
    text: '她忽然伸手,捏了捏你的脸。「像。」你问像谁。她收回手:「像我捏坏的那一批。」',
    closing: '她背过身去,肩膀在抖。', expSecs: 1200
  },
  {
    id: 'dl_d_nuwa_3', daoist: 'd_nuwa', index: 2, needBond: 90, title: '这一次一起',
    text: '天边又裂了一条缝。她抓起石块,回头看你:「上一回我一个人。」你伸手,与她同托那块石。',
    closing: '两人一起把石头按进裂缝,谁也没松手。', expSecs: 1800
  },

  // ---------- 妲己 ----------
  {
    id: 'dl_d_daji_1', daoist: 'd_daji', index: 0, needBond: 30, title: '尾巴藏不住',
    text: '灯下她数着自己的尾巴,数到第三条停住。「你看什么?」你说好看。她哼了一声:「好看的都咬人。」',
    closing: '她把尾巴收进裙摆,起身去添酒。', expSecs: 600
  },
  {
    id: 'dl_d_daji_2', daoist: 'd_daji', index: 1, needBond: 60, title: '朝歌的火',
    text: '「那场火烧了七天。」她盯着灯芯,「我没跑。跑的那个,后来骂我。」',
    closing: '她伸手掐灭灯芯,屋里只剩一点红。', expSecs: 1200
  },
  {
    id: 'dl_d_daji_3', daoist: 'd_daji', index: 2, needBond: 90, title: '认一次',
    text: '有人指着她骂妖。她没动,你却先站了起来。她拉住你的袖子,低声说:「坐下。」然后自己笑了:「这回我不躲。」',
    closing: '她端起酒杯,一饮而尽,杯子扣在桌上。', expSecs: 1800
  },

  // ---------- 西王母 ----------
  {
    id: 'dl_d_xiwangmu_1', daoist: 'd_xiwangmu', index: 0, needBond: 30, title: '不死药',
    text: '玉匣里只剩一颗。她推过来:「吃吗?」你摇头。她收回匣子:「对。活着比不死难。」',
    closing: '她盖上匣子,锁扣轻响。', expSecs: 600
  },
  {
    id: 'dl_d_xiwangmu_2', daoist: 'd_xiwangmu', index: 1, needBond: 60, title: '蟠桃三千年',
    text: '桃树下她数着花。「三千年一熟,我等过七回。」你问等谁。她说:「头几回等得急,后来就只是等。」',
    closing: '她摘下一朵花,别在你衣襟上。', expSecs: 1200
  },
  {
    id: 'dl_d_xiwangmu_3', daoist: 'd_xiwangmu', index: 2, needBond: 90, title: '第八回',
    text: '花开那年,她把整树都指给你看:「这一回,我不一个人等了。」',
    closing: '她折下一枝,塞进你手里,转身走在前面。', expSecs: 1800
  },

  // ---------- 羲和 ----------
  {
    id: 'dl_d_xihe_1', daoist: 'd_xihe', index: 0, needBond: 30, title: '驾日',
    text: '天未亮,她已经在套车。六条龙喷着白气。「坐稳。」你问去哪。她说:「去看今天的第一缕光。」',
    closing: '车一动,云在脚下碎开。', expSecs: 600
  },
  {
    id: 'dl_d_xihe_2', daoist: 'd_xihe', index: 1, needBond: 60, title: '第十个',
    text: '「我生过十个儿子。」她握着缰绳,指节发白,「九个被射下来那年,我在天上。」',
    closing: '她把鞭子收进袖里,让车自己走完那段路。', expSecs: 1200
  },
  {
    id: 'dl_d_xihe_3', daoist: 'd_xihe', index: 2, needBond: 90, title: '慢一点',
    text: '她忽然勒住缰绳。「今天不急。」日头停在半空,云被压得低低的。',
    closing: '她跳下车,坐在车辕上,看那颗停住的太阳。', expSecs: 1800
  },

  // ---------- 貂蝉 ----------
  {
    id: 'dl_d_diaochan_1', daoist: 'd_diaochan', index: 0, needBond: 30, title: '闭月',
    text: '她走过庭院时,月亮躲进云里。你抬头看,她也看。「不是我把她藏起来的。」她笑,「是她不好意思。」',
    closing: '云散开,她抬手挡了一下脸。', expSecs: 600
  },
  {
    id: 'dl_d_diaochan_2', daoist: 'd_diaochan', index: 1, needBond: 60, title: '连环',
    text: '「他们都说是我的错。」她理着袖口,「我只想活。活着就得选一边。」你问选哪边。她说:「选能活的那边。」',
    closing: '她把袖口捋平,站起来。', expSecs: 1200
  },
  {
    id: 'dl_d_diaochan_3', daoist: 'd_diaochan', index: 2, needBond: 90, title: '这一回不演',
    text: '有人递来一条白绫,她没接。她看向你:「戏唱到这儿了。」然后把自己的手放进你掌心。',
    closing: '白绫落在地上,谁也没去捡。', expSecs: 1800
  },

  // ---------- 西施 ----------
  {
    id: 'dl_d_xishi_1', daoist: 'd_xishi', index: 0, needBond: 30, title: '浣纱',
    text: '溪边她捶着纱,鱼沉下去又浮上来。「它们怕我。」你问怕什么。「怕我把水照花了。」',
    closing: '她拧干纱,搭在石头上。', expSecs: 600
  },
  {
    id: 'dl_d_xishi_2', daoist: 'd_xishi', index: 1, needBond: 60, title: '吴宫',
    text: '「那几年,我每天学怎么笑。」她用手指在桌上画了一道,「画到后来,忘了自己原本怎么笑。」',
    closing: '她抬手,在你面前笑了一下,很短。', expSecs: 1200
  },
  {
    id: 'dl_d_xishi_3', daoist: 'd_xishi', index: 2, needBond: 90, title: '回溪边',
    text: '她带你回到那条溪。「水还认得我。」她脱了鞋,踩进水里。',
    closing: '她伸手拉你下来,水花溅了两人一身。', expSecs: 1800
  },

  // ---------- 杨贵妃 ----------
  {
    id: 'dl_d_yanggui_1', daoist: 'd_yanggui', index: 0, needBond: 30, title: '荔枝',
    text: '她剥了一颗荔枝,递到你嘴边。「他们说这是从千里外送来的。」你咬下去。她问甜不甜。',
    closing: '她把核吐在手心,收进袖袋。', expSecs: 600
  },
  {
    id: 'dl_d_yanggui_2', daoist: 'd_yanggui', index: 1, needBond: 60, title: '马嵬',
    text: '「那条路很窄。」她望着窗外,「走到一半,他们都停下来看我。」她顿了顿,「只有你没停。」',
    closing: '她把窗掩上,回过身来。', expSecs: 1200
  },
  {
    id: 'dl_d_yanggui_3', daoist: 'd_yanggui', index: 2, needBond: 90, title: '不走了',
    text: '有人来请她上路。她摇头:「这回我不走。」你问怕不怕。她说:「怕。但我不走。」',
    closing: '她坐回灯下,拿起那颗剥了一半的荔枝。', expSecs: 1800
  },

  // ---------- 王昭君 ----------
  {
    id: 'dl_d_wangzhaojun_1', daoist: 'd_wangzhaojun', index: 0, needBond: 30, title: '琵琶',
    text: '她抱着琵琶坐在帐外,弦断了也不换。「断着好,弹出来的调子才对。」',
    closing: '她拨了一下断弦,声音很闷。', expSecs: 600
  },
  {
    id: 'dl_d_wangzhaojun_2', daoist: 'd_wangzhaojun', index: 1, needBond: 60, title: '关外',
    text: '「出关那天,我回头看了一次。」她说,「城越来越小,后来只剩一条线。」你问看清了吗。她说:「看清了。就是我来的地方。」',
    closing: '她把酒囊递过来,自己先喝了一口。', expSecs: 1200
  },
  {
    id: 'dl_d_wangzhaojun_3', daoist: 'd_wangzhaojun', index: 2, needBond: 90, title: '南飞的雁',
    text: '天上有一行雁往南去。她抬头看了很久:「它们每年都能回。」你伸手,她把手指扣进你指缝。',
    closing: '雁过去了,她还举着手。', expSecs: 1800
  },

  // ---------- 洛神 ----------
  {
    id: 'dl_d_luoshen_1', daoist: 'd_luoshen', index: 0, needBond: 30, title: '洛水',
    text: '水面浮起一层薄雾,她从雾里走出来。「你踩到我的裙角了。」你低头,只有水。她笑:「骗你的。」',
    closing: '她转身,雾跟着她散开。', expSecs: 600
  },
  {
    id: 'dl_d_luoshen_2', daoist: 'd_luoshen', index: 1, needBond: 60, title: '宓妃',
    text: '「他们给我立了庙。」她说,「求什么的都有,就是没人问我叫什么。」你问她叫什么。她愣了一下,低声说了两个字。',
    closing: '她把那两个字说完,抬眼看你。', expSecs: 1200
  },
  {
    id: 'dl_d_luoshen_3', daoist: 'd_luoshen', index: 2, needBond: 90, title: '再看一次',
    text: '你伸手碰水面,影子碎开又合上。她在水里看你:「这一回别眨眼。」',
    closing: '你看了很久。她也没走。', expSecs: 1800
  },

  // ---------- 巫山神女 ----------
  {
    id: 'dl_d_yaoji_1', daoist: 'd_yaoji', index: 0, needBond: 30, title: '朝云',
    text: '清晨她站在崖上,衣袖被云托着。「你来早了。」你说不早。她说:「那正好,云还没散。」',
    closing: '她抬手一指,云裂开一道金边。', expSecs: 600
  },
  {
    id: 'dl_d_yaoji_2', daoist: 'd_yaoji', index: 1, needBond: 60, title: '襄王',
    text: '「有个王梦见我。」她说,「醒来就给我修了座台。」你问后来呢。她说:「台还在。王没了。」',
    closing: '她把一片云收进袖里,捏成一团。', expSecs: 1200
  },
  {
    id: 'dl_d_yaoji_3', daoist: 'd_yaoji', index: 2, needBond: 90, title: '这回不是梦',
    text: '她靠过来,肩头是凉的。「你掐我一下。」你照做。她皱眉:「疼。那就不是梦。」',
    closing: '她揉着肩,往前走了两步,又回头等你。', expSecs: 1800
  },

  // ---------- 九天玄女 ----------
  {
    id: 'dl_d_xuannv_1', daoist: 'd_xuannv', index: 0, needBond: 30, title: '兵符',
    text: '她把半块兵符放在桌上。「另一半在谁手里,我不说。」你问为什么。她说:「说了,你就要去拿。」',
    closing: '她把兵符收进怀里,按住。', expSecs: 600
  },
  {
    id: 'dl_d_xuannv_2', daoist: 'd_xuannv', index: 1, needBond: 60, title: '涿鹿',
    text: '「那天的雾很大。」她看着远处,「鼓声响了三遍,人才到齐。」你问她怕不怕。她说:「怕。敲鼓的手不能抖。」',
    closing: '她摊开手掌,掌心一道旧痕。', expSecs: 1200
  },
  {
    id: 'dl_d_xuannv_3', daoist: 'd_xuannv', index: 2, needBond: 90, title: '两个人敲',
    text: '她把鼓槌递给你一支:「你敲,我来听。」鼓声起时,她闭着眼,踩着点往前走。',
    closing: '一槌落下,她睁开眼,冲你点头。', expSecs: 1800
  }
]

export function loreOfDaoist(id: string): DaoistLoreDef[] {
  return DAOIST_LORE.filter((l) => l.daoist === id).sort((a, b) => a.index - b.index)
}

export function loreAt(id: string, index: number): DaoistLoreDef | undefined {
  return loreOfDaoist(id).find((l) => l.index === index)
}

// ============================================================
// 同游者合籍:结为道侣之后,同修攒够日子才说得下去的三段
// ============================================================

export interface LoverPactLoreDef {
  id: string
  lover: string
  index: 0 | 1 | 2
  /** 累计同修次数门槛 */
  needPactDays: 1 | 3 | 7
  title: string
  text: string
  closing: string
  expSecs: number
}

export const LOVER_PACT_LORE: LoverPactLoreDef[] = [
  {
    id: 'lp_c_huli_1', lover: 'c_huli', index: 0, needPactDays: 1, title: '一盏灯',
    text: '结契那晚,她在门外挂了一盏灯。「山里回来的,看见灯就知道有人等。」你说这院子没人来。她说:「有你就够了。」',
    closing: '她把灯芯捻亮了一点。', expSecs: 600
  },
  {
    id: 'lp_c_huli_2', lover: 'c_huli', index: 1, needPactDays: 3, title: '怕火',
    text: '灯爆了个灯花,她退了一步。你把她护到身后。她盯着火很久,说:「小时候烧过一回。」你没问。她自己说下去:「这回,好像没那么怕了。」',
    closing: '她伸手,把灯往前挪了挪。', expSecs: 1200
  },
  {
    id: 'lp_c_huli_3', lover: 'c_huli', index: 2, needPactDays: 7, title: '同一个屋',
    text: '她把两床被子并成一床。「山里冷。」她背对着你说,耳朵红了。',
    closing: '她吹灭灯,往你这边挪了半尺。', expSecs: 1800
  },
  {
    id: 'lp_c_shuiying_1', lover: 'c_shuiying', index: 0, needPactDays: 1, title: '镜',
    text: '结契那日,她把常用的那面铜镜收进箱底。「以后不照了。」你问为什么。她说:「镜里的人,这回是你。」',
    closing: '她合上箱盖,手在上面停了一会儿。', expSecs: 600
  },
  {
    id: 'lp_c_shuiying_2', lover: 'c_shuiying', index: 1, needPactDays: 3, title: '水里的人',
    text: '「以前照水,水里的人总不是你。」她说这话时在看湖面。你伸手搅乱水,她看着散开的影子笑了:「现在是我自己弄乱的。」',
    closing: '她蹲下来,捧起一捧水,泼在脚边。', expSecs: 1200
  },
  {
    id: 'lp_c_shuiying_3', lover: 'c_shuiying', index: 2, needPactDays: 7, title: '同一条河',
    text: '她带你走到河尽头。「到这里,水就看不见了。」她回头,「但河还在。我们也还在。」',
    closing: '她牵起你的手,往回走。', expSecs: 1800
  }
]

export function pactLoreOf(lover: string): LoverPactLoreDef[] {
  return LOVER_PACT_LORE.filter((l) => l.lover === lover).sort((a, b) => a.index - b.index)
}

export function pactLoreAt(lover: string, index: number): LoverPactLoreDef | undefined {
  return pactLoreOf(lover).find((l) => l.index === index)
}
