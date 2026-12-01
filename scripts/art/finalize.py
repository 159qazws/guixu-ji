#!/usr/bin/env python3
"""归墟纪 · 生成图落库

把 ImageGen 产出的 png 按目标素材的规格写进 src/assets/ai/，并备份原图。

做四件事:
1. 去水印带  生成器右下角有「AI生成」角标，按比例裁掉底边一条（不会伤主体，见 --keep-mark）
2. 主体定框  立绘类先找纸底上的主体外接框，再按「主体占画幅 ~86%」重新落版，
              避免生成图主体偏小、缩到 256 后变成一小团
3. 规格归一  cover 到目标尺寸（256² / 1280×720 / 1024×576）
4. 编码      立绘 webp q86，场景 jpg q88 progressive

用法:
    python scripts/art/finalize.py --src <png> --dest enemy/e_dharma.webp
    python scripts/art/finalize.py --src a.png --dest b.jpg --mark 0.03
"""
from __future__ import annotations

import argparse
import os
import shutil
import sys
import time

try:
    from PIL import Image, ImageChops, ImageFilter, ImageStat
except ImportError:  # pragma: no cover
    sys.exit('需要 Pillow')

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
AI = os.path.join(ROOT, 'src', 'assets', 'ai')
TARGET = {'enemy': 256, 'pet': 256, 'companion': 256, 'mentor': 256, 'peakbeast': 256,
          'bossfoe': 256, 'daoist': 256, 'realm': 256,
          'region': (1280, 720), 'realm-hero': (1024, 576), 'page-hero': (1024, 576)}
PAPER = (246, 243, 237)


def target_size(rel: str):
    if rel.startswith('bg_'):          # 全屏底图：竖版 9:16
        return (720, 1280)
    cat = rel.split('/')[0]
    t = TARGET.get(cat, 256)
    return (t, t) if isinstance(t, int) else t


def trim_mark(im: Image.Image, frac: float) -> Image.Image:
    """裁掉底部的「AI生成」角标带。"""
    if frac <= 0:
        return im
    cut = max(1, round(im.height * frac))
    return im.crop((0, 0, im.width, im.height - cut))


def subject_box(im: Image.Image) -> tuple[int, int, int, int] | None:
    """按「墨量能量」找主体外接框，不用颜色阈值。

    纸纹、阴影、淡墨都会让颜色判据糊成一片；但整幅的墨量是有重心的：
    沿 x / y 各自累加 (纸色-像素亮度) 的正部，取含 92% 能量的区间就是主体带。
    这对淡墨小主体同样稳，也不会被纸纤维带偏。
    """
    g = im.convert('L')
    paper_lum = round(ImageStat.Stat(Image.new('RGB', im.size, PAPER).convert('L')).mean[0])
    px = list(g.getdata())
    w, h = im.size
    col = [0.0] * w
    row = [0.0] * h
    for y in range(h):
        base = y * w
        for x in range(w):
            v = paper_lum - px[base + x]
            if v > 0:
                col[x] += v
                row[y] += v
    if max(col) <= 0 or max(row) <= 0:
        return None

    def band(profile: list[float], keep: float = 0.97) -> tuple[int, int]:
        total = sum(profile)
        target = total * keep
        # 从能量重心向两侧扩，扩到覆盖 keep 比例为止
        peak = profile.index(max(profile))
        lo = hi = peak
        acc = profile[peak]
        while acc < target and (lo > 0 or hi < len(profile) - 1):
            left = profile[lo - 1] if lo > 0 else -1
            right = profile[hi + 1] if hi < len(profile) - 1 else -1
            if right >= left:
                hi += 1
                acc += max(0.0, right)
            else:
                lo -= 1
                acc += max(0.0, left)
        return lo, hi

    x0, x1 = band(col)
    y0, y1 = band(row)
    pad = 14
    x0, y0 = max(0, x0 - pad), max(0, y0 - pad)
    x1, y1 = min(w, x1 + pad), min(h, y1 + pad)
    bw, bh = x1 - x0, y1 - y0
    # 面积明显异常就退回 cover，交给 cover 处理总比乱裁好
    if bw * bh / (w * h) < 0.04 or bw < 40 or bh < 40:
        return None
    return (x0, y0, x1, y1)


def compose_subject(im: Image.Image, size: tuple[int, int], fill: float = 0.90) -> Image.Image:
    """按主体外接框重新落版，主体占画幅 fill，四周补纸色。

    ⚠️ 补边色必须**从原图采样**（`edge_color`），不能用常量 `PAPER`：
    生成器的纸底与 PAPER 差几个色阶，按 0.90 落版后四周会露出一圈明显色差带，
    缩到 256 之后是一条看得见的「贴纸边」。深底素材（徽章类）采样到的就是暗底，
    亮度低于纸白的才回退到 `PAPER`，免得把暗底素材补成白边。
    """
    box = subject_box(im)
    if not box:
        return cover(im, size)
    sw, sh = box[2] - box[0], box[3] - box[1]
    tw, th = size
    scale = min(tw * fill / sw, th * fill / sh)
    crop = im.crop(box).resize((max(1, round(sw * scale)), max(1, round(sh * scale))), Image.LANCZOS)
    sampled = edge_color(im)
    lum = 0.299 * sampled[0] + 0.587 * sampled[1] + 0.114 * sampled[2]
    bg = sampled if lum > 200 else PAPER
    canvas = Image.new('RGB', size, bg)
    canvas.paste(crop, ((tw - crop.width) // 2, (th - crop.height) // 2))
    return canvas


def edge_color(im: Image.Image) -> tuple[int, int, int]:
    """取左上角一小块的中位色作为「底色」。深底图标要用它补边，不能用纸白。"""
    patch = im.crop((0, 0, min(24, im.width), min(24, im.height)))
    r, g, b = zip(*patch.getdata())
    mid = len(r) // 2
    return (sorted(r)[mid], sorted(g)[mid], sorted(b)[mid])


def restore_square(im: Image.Image) -> Image.Image:
    """裁掉底边角标后不再「补底」——直接交给 cover 铺满。

    旧做法是用底色把底边平涂补回原高，但平涂没有纸纹：纸底素材缩到 256 之后，
    那条补出来的边与周围纸面差 3 个色阶，肉眼是一条「贴纸边」（实测 12 张立绘全部中招）。
    cover 只是把 1024×947 放大到 256²，横向只损失约 2%，远小于一条假边。
    """
    return im


def cover(im: Image.Image, size: tuple[int, int]) -> Image.Image:
    tw, th = size
    sw, sh = im.size
    scale = max(tw / sw, th / sh)
    nw, nh = max(tw, round(sw * scale)), max(th, round(sh * scale))
    im = im.resize((nw, nh), Image.LANCZOS)
    return im.crop(((nw - tw) // 2, (nh - th) // 2, (nw - tw) // 2 + tw, (nh - th) // 2 + th))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--src', required=True)
    ap.add_argument('--dest', required=True, help='相对 src/assets/ai 的路径，含扩展名')
    ap.add_argument('--mark', type=float, default=0.075, help='裁掉的底边比例（生成器角标）')
    ap.add_argument('--keep-mark', action='store_true')
    ap.add_argument('--no-reframe', action='store_true')
    a = ap.parse_args()

    im = Image.open(a.src).convert('RGB')
    orig_h = im.height
    bg = edge_color(im)
    im = trim_mark(im, 0 if a.keep_mark else a.mark)
    size = target_size(a.dest)
    is_portrait = size[0] == size[1]
    out = im
    if is_portrait:
        box = subject_box(im)
        area = ((box[2] - box[0]) * (box[3] - box[1]) / (im.width * im.height)) if box else 1.0
        if a.no_reframe or area >= 0.55:
            # 主体本来就撑满画幅：不做二次构图，免得切掉外扩的肢体
            out = restore_square(im)
        else:
            out = compose_subject(im, size)
    out = cover(out, size)

    dst = os.path.join(AI, a.dest)
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    if os.path.exists(dst):
        bak = os.path.join(ROOT, '.workbuddy', 'backups', 'art-replaced',
                           time.strftime('%Y%m%d_%H%M%S'), a.dest)
        os.makedirs(os.path.dirname(bak), exist_ok=True)
        shutil.copy2(dst, bak)
        print(f'backup -> {os.path.relpath(bak, ROOT)}')
    if dst.lower().endswith('.webp'):
        out.save(dst, 'WEBP', quality=86, method=6)
    else:
        out.save(dst, 'JPEG', quality=88, optimize=True, progressive=True)
    print(f'wrote {a.dest} {out.size[0]}×{out.size[1]} {os.path.getsize(dst)//1024}KB')


if __name__ == '__main__':
    main()
