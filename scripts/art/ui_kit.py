"""品质印章生成器 —— 仅出 ui_seal_1..5.webp(64×64,cover)。

x.ai 重设计之后,卡片 / 按钮 / 弹窗 / 进度条 / 页签全部改为纯 CSS:
发丝描边 + 胶囊圆角 + 语义色,不再需要九宫格位图。九宫格套件
(panel / dialog / btn / chip / tile / tab_glow / bar / gauge / avatar_frame)
已随之退场,这里只保留仍在用的品质印章。

印章是**图形**而非框体:五档一次画完、按固定尺寸 cover 贴到品质标签上,
没有可拉伸区,所以也不需要九宫格纪律。

用法:
  python scripts/art/ui_kit.py
"""
from __future__ import annotations

import os

from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'src', 'assets', 'ui')
SS = 4  # supersample

# 品质色阶(与 data/qualities 同序:灰 → 绿 → 蓝 → 金 → 红)
QUALITY = [(138, 138, 138), (85, 187, 102), (91, 150, 216), (216, 192, 94), (224, 82, 76)]


def new(size: tuple[int, int]) -> Image.Image:
    return Image.new('RGBA', (size[0] * SS, size[1] * SS), (0, 0, 0, 0))


def done(im: Image.Image, size: tuple[int, int]) -> Image.Image:
    return im.resize(size, Image.LANCZOS)


def s(v: float) -> int:
    return max(1, round(v * SS))


def grain(im: Image.Image, strength: float = 7.0) -> Image.Image:
    """极淡的纸纤维噪点:只微微加亮/压暗,不改整体明度。"""
    w, h = im.size
    n = Image.effect_noise((w, h), 42).convert('L')
    n = n.point(lambda v: int((v - 128) / 128 * strength + 128))
    lay = Image.merge('RGBA', (n, n, n, Image.new('L', (w, h), 40)))
    return Image.alpha_composite(im, lay)


def rounded_mask(size, inset: float, radius: float, width: float) -> Image.Image:
    m = Image.new('L', (size[0] * SS, size[1] * SS), 0)
    ImageDraw.Draw(m).rounded_rectangle(
        [s(inset), s(inset), size[0] * SS - 1 - s(inset), size[1] * SS - 1 - s(inset)],
        radius=s(radius), outline=255, width=max(1, s(width)),
    )
    return m.filter(ImageFilter.GaussianBlur(SS * 0.3))


def filled_mask(size, inset: float, radius: float) -> Image.Image:
    m = Image.new('L', (size[0] * SS, size[1] * SS), 0)
    ImageDraw.Draw(m).rounded_rectangle(
        [s(inset), s(inset), size[0] * SS - 1 - s(inset), size[1] * SS - 1 - s(inset)],
        radius=s(radius), fill=255,
    )
    return m.filter(ImageFilter.GaussianBlur(SS * 0.25))


def paint(im: Image.Image, mask: Image.Image, color, alpha: int = 255) -> None:
    layer = Image.new('RGBA', im.size, tuple(color) + (alpha,))
    layer.putalpha(mask.point(lambda v: int(v * alpha / 255)))
    im.alpha_composite(layer)


def make_seal(size=(64, 64), rank=1) -> Image.Image:
    """品质印章:近黑底 + 品质色双环 + 左上高光弧。"""
    im = new(size)
    c = QUALITY[rank - 1]
    paint(im, filled_mask(size, 1.0, size[0] / 2 - 1), (10, 15, 28), 215)
    paint(im, rounded_mask(size, 1.2, size[0] / 2 - 1.2, 1.6), c, 225)
    paint(im, rounded_mask(size, 4.0, size[0] / 2 - 4, 1.1), c, 120)
    hi = Image.new('L', (size[0] * SS, size[1] * SS), 0)
    ImageDraw.Draw(hi).arc(
        [s(3), s(3), size[0] * SS - s(3), size[1] * SS - s(3)], 195, 345,
        fill=150, width=s(1.8))
    paint(im, hi.filter(ImageFilter.GaussianBlur(SS * 0.45)), (255, 255, 255), 255)
    im = grain(im, 4.0)
    return done(im, size)


def save(im: Image.Image, name: str) -> tuple[str, int]:
    path = os.path.join(OUT, name)
    im.save(path, 'WEBP', lossless=True, quality=100, method=6)
    return name, os.path.getsize(path)


def main() -> None:
    os.makedirs(OUT, exist_ok=True)
    jobs = [(f'ui_seal_{i + 1}.webp', make_seal(rank=i + 1)) for i in range(5)]

    total = 0
    print(f'{"文件":<24}{"尺寸":>12}{"体积":>9}')
    for name, im in jobs:
        n, b = save(im, name)
        total += b
        print(f'{n:<24}{str(im.size):>12}{b / 1024:>8.1f}K')
    print(f'\n共 {len(jobs)} 张,{total / 1024:.1f} KB → {os.path.relpath(OUT, ROOT)}')


if __name__ == '__main__':
    main()
