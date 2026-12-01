#!/usr/bin/env python3
"""归墟纪 · 美术素材归一

把已有素材拉回统一规格与统一墨色：不动构图、不动内容，只做三件确定性的事。

1. 规格归一  cover 缩放到该类目的目标尺寸（不拉伸、不补白边，居中裁切）。
2. 墨色归一  只压缩「超出水墨阈值的艳色」，阈值以下的笔触与纸色一律不动。
             逐像素做软压缩：S' = S - max(0, S - KNEE) * (1 - KEEP)
             KNEE 以下完全不碰，避免把朱砂点、灯火这类该有色相的地方洗成灰。
3. 透明边归一  alpha < CUT 的像素一律清零，去掉抠图残留的暗边与脏角。

用法:
    python scripts/art/normalize.py                 # 只报告将要做什么（默认 dry-run）
    python scripts/art/normalize.py --apply         # 真正写回，写前整目录备份
    python scripts/art/normalize.py --apply --only enemy pet   # 只处理某些类目

备份落在 .workbuddy/backups/art-<时间戳>/，保留原目录结构，可原样覆盖回去。
"""
from __future__ import annotations

import argparse
import glob
import os
import shutil
import sys
import time

try:
    from PIL import Image, ImageFilter, ImageStat
except ImportError:  # pragma: no cover
    sys.exit('需要 Pillow: pip install pillow')

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
AI = os.path.join(ROOT, 'src', 'assets', 'ai')

TARGET = {
    'enemy': (256, 256), 'pet': (256, 256), 'companion': (256, 256),
    'mentor': (256, 256), 'peakbeast': (256, 256), 'bossfoe': (256, 256),
    'daoist': (256, 256), 'realm': (256, 256),
    'region': (1280, 720), 'realm-hero': (1024, 576), 'page-hero': (1024, 576),
}

KNEE = 0.44          # 饱和度软阈值：以下不动
KEEP = 0.52          # 超出部分保留多少
CHROMA_HI = 140      # 与 audit.py 的艳色口径一致（S>=140/255）
ALPHA_CUT = 10
GRADE_MAX_SRC = 0.35  # 源图艳色率高于此值 = 保色是刻意设计（如血城），不硬洗
TARGET_CHROMA = {'region': 0.18, 'realm-hero': 0.17, 'page-hero': 0.16}

# 已判定「介质就不对、必须重画」的，调色只会把它洗成灰，直接跳过。
# 清单来源：docs/ART_SOURCES.md 第四节的 B/D 档。
REPAINT = {
    'enemy/e_bell.webp', 'enemy/e_daoecho.webp', 'enemy/e_law.webp', 'enemy/e_panther.webp',
    'enemy/e_stonetroll.webp', 'enemy/e_gatekeeper.webp', 'enemy/e_icebear.webp',
    'enemy/e_townsfolk.webp', 'enemy/e_echo.webp', 'enemy/e_wraith.webp', 'enemy/e_luolord.webp',
    'enemy/e_stillwater.webp', 'enemy/e_viper.webp',
    'pet/pet_gui.webp', 'pet/pet_turtle.webp', 'pet/pet_boar.webp', 'pet/pet_kunpeng.webp',
    'pet/pet_qingniao.webp', 'pet/pet_qilin.webp',
    'peakbeast/pb_lianxu.webp', 'peakbeast/pb_shanji.webp', 'peakbeast/pb_dujie.webp',
    'peakbeast/pb_daluo.webp',
    'realm-hero/jindan.jpg', 'realm-hero/dujie.jpg', 'realm-hero/zhenxian.jpg',
    'bg_battle.jpg', 'bg_market.jpg', 'bg_tribulation.jpg',
}


def cover(im: Image.Image, size: tuple[int, int]) -> Image.Image:
    """等比缩放后居中裁切到目标尺寸。"""
    tw, th = size
    if im.size == size:
        return im
    sw, sh = im.size
    scale = max(tw / sw, th / sh)
    nw, nh = max(tw, round(sw * scale)), max(th, round(sh * scale))
    im = im.resize((nw, nh), Image.LANCZOS)
    left, top = (nw - tw) // 2, (nh - th) // 2
    return im.crop((left, top, left + tw, top + th))


def _grade_with(split_s: Image.Image, gain: float) -> Image.Image:
    """按给定强度压缩超阈值饱和：S' = S - max(0, S-KNEE) * (1-KEEP) * gain"""
    lut = []
    for i in range(256):
        x = i / 255
        y = max(0.0, x - max(0.0, x - KNEE) * (1 - KEEP) * gain)
        lut.append(round(y * 255))
    return split_s.point(lut)


def _chroma(img: Image.Image) -> float:
    s = img.split()[1]
    return sum(1 for p in s.getdata() if p >= CHROMA_HI) / (img.width * img.height)


def ink_grade(im: Image.Image, target: float = 0.13, gain_max: float = 1.8) -> tuple[Image.Image, float, float]:
    """把艳色率压到 target 附近。强度上限 gain_max —— 压不下去的就是「调色救不了」的，
    留给重画清单，不在这一步硬洗成灰。"""
    rgb = im.convert('RGB')
    hsv = rgb.convert('HSV')
    h, s, v = hsv.split()
    before = _chroma(hsv)

    lo, hi = 0.0, gain_max
    for _ in range(9):
        mid = (lo + hi) / 2
        if _chroma(Image.merge('HSV', (h, _grade_with(s, mid), v))) > target:
            lo = mid
        else:
            hi = mid
    # hi 是「刚好满足 target」的最小强度；压不到就取上限
    s2 = _grade_with(s, hi)
    out = Image.merge('HSV', (h, s2, v))
    return out.convert('RGB'), before, _chroma(out)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--apply', action='store_true')
    ap.add_argument('--only', nargs='*', default=[])
    ap.add_argument('--grade-only', action='store_true', help='只压艳色，不改尺寸')
    a = ap.parse_args()

    found = sorted({p for ext in ('webp', 'jpg', 'png')
                    for p in glob.glob(os.path.join(AI, '**', f'*.{ext}'), recursive=True)})

    stamp = time.strftime('%Y%m%d_%H%M%S')
    backup = os.path.join(ROOT, '.workbuddy', 'backups', f'art-{stamp}')
    changed = 0

    for path in found:
        rel = os.path.relpath(path, AI).replace(os.sep, '/')
        cat = rel.split('/')[0] if '/' in rel else 'misc'
        if a.only and cat not in a.only and rel not in a.only:
            continue
        im = Image.open(path)
        src_mode = im.mode
        has_alpha = src_mode in ('RGBA', 'LA') or 'transparency' in im.info
        notes = []

        work = im
        target = TARGET.get(cat)
        if target and not a.grade_only and work.size != target:
            notes.append(f'尺寸 {work.size[0]}×{work.size[1]}→{target[0]}×{target[1]}')
            work = cover(work.convert('RGBA' if has_alpha else 'RGB'), target)

        # 只对「艳色超标」的图做墨色归一，合格图一律不动
        probe = work.convert('RGB')
        sp = probe.convert('HSV').split()[1]
        chroma = sum(1 for p in sp.getdata() if p >= CHROMA_HI) / (probe.width * probe.height)
        if rel in REPAINT:
            continue
        if chroma > TARGET_CHROMA.get(cat, 0.13) + 0.03 and chroma <= GRADE_MAX_SRC:
            graded, before, after = ink_grade(probe, target=TARGET_CHROMA.get(cat, 0.13))
            notes.append(f'艳色 {before:.0%}→{after:.0%}')
            work = graded.convert('RGBA') if has_alpha else graded
        elif chroma > GRADE_MAX_SRC:
            notes.append(f'艳色 {chroma:.0%} 超保色上限，判定为刻意用色，跳过调色待重画')

        if has_alpha:
            rgba = work.convert('RGBA')
            r, g, b, al = rgba.split()
            hist = al.histogram()
            dirty = sum(hist[1:ALPHA_CUT])          # 半透明脏边像素数
            corners = [al.getpixel(xy) for xy in
                       [(1, 1), (rgba.width - 2, 1), (1, rgba.height - 2),
                        (rgba.width - 2, rgba.height - 2)]]
            residue = any(c > 0 for c in corners)
            if dirty or residue:
                al = al.point(lambda x: 0 if x < ALPHA_CUT else x)
                work = Image.merge('RGBA', (r, g, b, al))
                notes.append(f'alpha 脏边 {dirty} 像素' + (f'；四角残留 {[c for c in corners if c > 0]}' if residue else ''))

        if not notes:
            continue
        changed += 1
        print(f"{'APPLY' if a.apply else 'DRY  '} {rel:<38} {'；'.join(notes)}")
        if not a.apply:
            continue
        dst_bak = os.path.join(backup, rel)
        os.makedirs(os.path.dirname(dst_bak), exist_ok=True)
        shutil.copy2(path, dst_bak)
        if path.lower().endswith('.webp'):
            work.save(path, 'WEBP', quality=86, method=6)
        elif path.lower().endswith('.png'):
            work.save(path, 'PNG', optimize=True)
        else:
            work.convert('RGB').save(path, 'JPEG', quality=88, optimize=True, progressive=True)

    print(f'\n{changed} 张需要处理' + (f'，已写回并备份到 {backup}' if a.apply else '（dry-run，未改动任何文件）'))


if __name__ == '__main__':
    main()
