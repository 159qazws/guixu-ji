#!/usr/bin/env python3
"""归墟纪 · 美术素材体检

对 src/assets/ai 下全部图片做「尺寸规格 + 墨感风格」量化，输出 CSV + Markdown。
纯只读，不改任何素材。

用法:
    python scripts/art/audit.py            # 写 docs/ART_AUDIT.md 与 .workbuddy/audit/art-audit.csv
    python scripts/art/audit.py --stdout    # 只打印

指标口径（全部对像素统计，256×256 立绘与 16:9 场景同一套）:
    paper   纸底率:  V>=0.85 且 S<=0.12 的像素占比   —— 立绘预期高，场景预期低
    ink     墨区率:  V<=0.35 的像素占比
    chroma  艳色率:  S>=0.55 的像素占比              —— 水墨体系应当低
    sat     平均饱和度
    val     平均明度
    edge    边缘密度: 灰度梯度均值，衡量线稿/笔触是否立得住
    cool    冷暖: (B-R) 均值偏移，水墨体系偏冷（青灰）为负值稳定
"""
from __future__ import annotations

import csv
import os
import sys
import glob

try:
    from PIL import Image, ImageFilter, ImageStat
except ImportError:  # pragma: no cover
    sys.exit('需要 Pillow: pip install pillow')

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
AI = os.path.join(ROOT, 'src', 'assets', 'ai')

# 每个类目的规格与「应有气质」——用于判偏离
SPEC = {
    'enemy':     dict(size=(256, 256),   kind='立绘', paper_min=0.25, chroma_max=0.14),
    'pet':       dict(size=(256, 256),   kind='立绘', paper_min=0.25, chroma_max=0.14),
    'companion': dict(size=(256, 256),   kind='立绘', paper_min=0.25, chroma_max=0.14),
    'mentor':    dict(size=(256, 256),   kind='立绘', paper_min=0.25, chroma_max=0.14),
    'peakbeast': dict(size=(256, 256),   kind='立绘', paper_min=0.25, chroma_max=0.14),
    'bossfoe':   dict(size=(256, 256),   kind='立绘', paper_min=0.25, chroma_max=0.14),
    'daoist':    dict(size=(256, 256),   kind='立绘/透明底', paper_min=0.10, chroma_max=0.16),
    'realm':     dict(size=(256, 256),   kind='暗底徽章', paper_min=0.00, chroma_max=0.16),
    'region':    dict(size=(1280, 720),  kind='场景', paper_min=0.00, chroma_max=0.20),
    'realm-hero': dict(size=(1024, 576), kind='场景', paper_min=0.00, chroma_max=0.20),
    'page-hero': dict(size=(1024, 576),  kind='场景', paper_min=0.00, chroma_max=0.20),
}


def metrics(path: str) -> dict:
    im = Image.open(path)
    w, h = im.size
    has_alpha = im.mode in ('RGBA', 'LA') or 'transparency' in im.info
    alpha = None
    if has_alpha:
        # 透明底必须合成到纸白再统计，否则透明像素的 (0,0,0) 会被误判成「过暗」
        rgba = im.convert('RGBA')
        a = rgba.split()[3]
        alpha = ImageStat.Stat(a).mean[0] / 255
        bg = Image.new('RGB', rgba.size, (247, 244, 238))
        bg.paste(rgba, mask=a)
        rgb = bg
    else:
        rgb = im.convert('RGB')
    hsv = rgb.convert('HSV')
    hpx = list(hsv.getdata())
    n = len(hpx)
    sat = sum(p[1] for p in hpx) / n / 255
    val = sum(p[2] for p in hpx) / n / 255
    paper = sum(1 for p in hpx if p[2] >= 217 and p[1] <= 31) / n
    ink = sum(1 for p in hpx if p[2] <= 89) / n
    chroma = sum(1 for p in hpx if p[1] >= 140) / n
    # 近黑像素的饱和度是数值噪声（V=8 时 S 从 0.50 跳到 0.63 只因蓝通道差 1 阶），
    # 暗底徽章必须只在「能看见的像素」上算艳色，否则 JPEG 量化噪声会主导结论。
    lit = [p for p in hpx if p[2] >= 40]
    chroma_lit = (sum(1 for p in lit if p[1] >= 140) / len(lit)) if lit else 0.0
    r, g, b = ImageStat.Stat(rgb).mean
    cool = (b - r) / 255
    gray = rgb.convert('L')
    edge = ImageStat.Stat(gray.filter(ImageFilter.FIND_EDGES)).mean[0] / 255
    return dict(w=w, h=h, mode=im.mode, has_alpha=has_alpha, alpha=alpha,
                paper=paper, ink=ink, chroma=chroma, chroma_lit=chroma_lit, sat=sat, val=val,
                edge=edge, cool=cool, bytes=os.path.getsize(path))


def verdict(path: str, m: dict, cat: str) -> tuple[str, str]:
    """返回 (等级, 理由)。等级: ok / watch / off

    场景类允许压暗、允许笔触疏（远景留白），所以明度/边缘阈值比立绘宽松；
    立绘要求纸底干净、笔触立得住 —— 这是玩家在一屏里并排比较的部分。
    """
    reasons = []
    level = 'ok'
    spec = SPEC.get(cat) or {}
    is_scene = spec.get('kind') == '场景'
    is_dark = spec.get('kind') == '暗底徽章'   # 墨底徽章本来就该暗，不适用「过暗/纸底」判据

    if spec and (m['w'], m['h']) != spec['size']:
        reasons.append(f"尺寸 {m['w']}×{m['h']} 应为 {spec['size'][0]}×{spec['size'][1]}")
        level = 'off'

    chroma = m['chroma_lit'] if is_dark else m['chroma']
    if spec and chroma > spec['chroma_max']:
        over = chroma / spec['chroma_max']
        reasons.append(f"艳色率 {chroma:.0%}（上限 {spec['chroma_max']:.0%}，超 {over:.1f}×）")
        level = 'off' if over >= 1.6 else ('watch' if level == 'ok' else level)

    if spec and m['paper'] < spec['paper_min']:
        reasons.append(f"纸底率 {m['paper']:.0%}（下限 {spec['paper_min']:.0%}）")
        level = 'watch' if level == 'ok' else level

    dark = 0.30 if is_scene else 0.36
    if not is_dark and m['val'] < dark:
        reasons.append(f"整体过暗 明度 {m['val']:.2f}")
        level = 'off' if m['val'] < dark - 0.12 else ('watch' if level == 'ok' else level)

    faint = 0.030 if is_scene else 0.042
    if m['edge'] < faint:
        reasons.append(f"笔触过淡 边缘密度 {m['edge']:.3f}")
        level = 'watch' if level == 'ok' else level

    cool_tol = 0.16 if is_scene else 0.11
    if abs(m['cool']) > cool_tol:
        reasons.append(f"冷暖偏离 {m['cool']:+.2f}")
        level = 'watch' if level == 'ok' else level

    if not reasons:
        reasons.append('—')
    return level, '；'.join(reasons)


def main() -> None:
    rows = []
    found = {p for ext in ('webp', 'jpg', 'png')
             for p in glob.glob(os.path.join(AI, '**', f'*.{ext}'), recursive=True)}
    for path in sorted(found):
        rel = os.path.relpath(path, AI).replace(os.sep, '/')
        cat = rel.split('/')[0] if '/' in rel else 'misc'
        m = metrics(path)
        level, why = verdict(path, m, cat)
        rows.append(dict(rel=rel, cat=cat, level=level, why=why, **m))
    rows.sort(key=lambda r: ({'off': 0, 'watch': 1, 'ok': 2}[r['level']], r['cat'], r['rel']))

    tally = {}
    for r in rows:
        tally.setdefault(r['cat'], {'ok': 0, 'watch': 0, 'off': 0})
        tally[r['cat']][r['level']] += 1

    if '--stdout' in sys.argv:
        for r in rows:
            print(f"{r['level']:<5} {r['cat']:<11} {r['rel']:<38} {r['why']}")
        return

    outdir = os.path.join(ROOT, '.workbuddy', 'audit')
    os.makedirs(outdir, exist_ok=True)
    with open(os.path.join(outdir, 'art-audit.csv'), 'w', newline='', encoding='utf-8-sig') as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        w.writeheader()
        w.writerows(rows)

    lines = ['# 美术素材体检报告', '',
             f'共 {len(rows)} 张。口径见 `scripts/art/audit.py` 文件头。', '',
             '| 类目 | 合格 | 观察 | 偏离 |', '| --- | --- | --- | --- |']
    for cat in sorted(tally):
        t = tally[cat]
        lines.append(f"| {cat} | {t['ok']} | {t['watch']} | {t['off']} |")
    lines += ['', '## 偏离明细', '',
              '| 等级 | 类目 | 文件 | 判定依据 |', '| --- | --- | --- | --- |']
    for r in rows:
        if r['level'] == 'ok':
            continue
        lines.append(f"| {r['level']} | {r['cat']} | `{r['rel']}` | {r['why']} |")
    with open(os.path.join(ROOT, 'docs', 'ART_AUDIT.md'), 'w', encoding='utf-8') as f:
        f.write('\n'.join(lines) + '\n')
    off = sum(1 for r in rows if r['level'] == 'off')
    watch = sum(1 for r in rows if r['level'] == 'watch')
    print(f'{len(rows)} 张: 合格 {len(rows)-off-watch} / 观察 {watch} / 偏离 {off}')


if __name__ == '__main__':
    main()
