#!/usr/bin/env python3
"""批量落库：把一批生成图按映射写进 src/assets/ai。

映射为 (源 png 的目录名, 目标相对路径)。每次重跑都会先备份被覆盖的旧图。
用法: python scripts/art/apply_batch.py [--dry]
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from finalize import AI, ROOT, cover, edge_color, restore_square, subject_box, target_size, trim_mark  # noqa: E402

GEN = os.path.join(ROOT, '.workbuddy', 'art-gen')

MAP = [
    # 敌人 13
    ('batch1/12-02-22', 'enemy/e_bell.webp'),
    ('batch1/12-02-28', 'enemy/e_daoecho.webp'),
    ('batch1/12-03-00', 'enemy/e_law.webp'),
    ('batch1/12-03-01', 'enemy/e_panther.webp'),
    ('fix/12-06-33', 'enemy/e_stonetroll.webp'),
    ('batch1/12-03-39', 'enemy/e_gatekeeper.webp'),
    ('batch1/12-04-02', 'enemy/e_icebear.webp'),
    ('batch1/12-04-09', 'enemy/e_townsfolk.webp'),
    ('fix/12-06-29', 'enemy/e_echo.webp'),
    ('batch1/12-04-37', 'enemy/e_wraith.webp'),
    ('batch1/12-04-58', 'enemy/e_luolord.webp'),
    ('batch1/12-05-09', 'enemy/e_stillwater.webp'),
    ('batch2/12-05-32', 'enemy/e_viper.webp'),
    # 灵兽 6
    ('batch2/12-05-38', 'pet/pet_gui.webp'),
    ('batch2/12-06-55', 'pet/pet_boar.webp'),
    ('pet_turtle/12-07-39', 'pet/pet_turtle.webp'),
    ('fix_kunpeng/12-19-50', 'pet/pet_kunpeng.webp'),
    ('pet_qingniao/12-08-20', 'pet/pet_qingniao.webp'),
    ('pet_qilin/12-08-58', 'pet/pet_qilin.webp'),
    # 破境兽 4
    ('pb_shanji/12-09-39', 'peakbeast/pb_lianxu.webp'),
    ('a_shanji/12-10-26', 'peakbeast/pb_shanji.webp'),
    ('a_dujie/12-10-53', 'peakbeast/pb_dujie.webp'),
    ('a_daluo/12-11-34', 'peakbeast/pb_daluo.webp'),
    # 境界横幅 3
    ('rh_jindan/12-13-09', 'realm-hero/jindan.jpg'),
    ('rh_dujie/12-13-31', 'realm-hero/dujie.jpg'),
    ('fix_zhenxian/12-20-11', 'realm-hero/zhenxian.jpg'),
    # 全屏背景 3
    ('bg_battle/12-11-55', 'bg_battle.jpg'),
    ('bg_market/12-12-16', 'bg_market.jpg'),
    ('bg_tribulation/12-12-46', 'bg_tribulation.jpg'),
    # 境界图标 12
    ('ic01', 'realm/01_lianqi.jpg'),
    ('ic02', 'realm/02_zhuji.jpg'),
    ('ic03', 'realm/03_jindan.jpg'),
    ('ic04', 'realm/04_yuanying.jpg'),
    ('ic05', 'realm/05_huashen.jpg'),
    ('ic06', 'realm/06_lianxu.jpg'),
    ('ic07', 'realm/07_heti.jpg'),
    ('ic08', 'realm/08_dacheng.jpg'),
    ('ic09', 'realm/09_dujie.jpg'),
    ('ic10', 'realm/10_xianren.jpg'),
    ('ic11', 'realm/11_tianxian.jpg'),
    ('ic12', 'realm/12_zhenxian.jpg'),
]


def find_png(key: str) -> str | None:
    """key 形如 'batch1/12-02-22' 或 'ic01'（后者取目录里唯一的 png）。"""
    base = os.path.join(GEN, key)
    if os.path.isdir(base):
        pngs = [p for p in os.listdir(base) if p.endswith('.png')]
        if len(pngs) == 1:
            return os.path.join(base, pngs[0])
        return None
    d, stamp = os.path.split(base)
    if not os.path.isdir(d):
        return None
    hits = [p for p in os.listdir(d) if p.endswith('.png') and stamp in p]
    return os.path.join(d, hits[0]) if len(hits) == 1 else None


def main() -> None:
    from PIL import Image
    import shutil
    import time

    dry = '--dry' in sys.argv
    stamp = time.strftime('%Y%m%d_%H%M%S')
    ok = miss = 0
    for key, dest in MAP:
        src = find_png(key)
        if not src:
            print(f'MISS  {key} -> {dest}')
            miss += 1
            continue
        im = Image.open(src).convert('RGB')
        orig_h = im.height
        bg = edge_color(im)
        im = trim_mark(im, 0.075)
        size = target_size(dest)
        if size[0] == size[1]:
            box = subject_box(im)
            area = ((box[2] - box[0]) * (box[3] - box[1]) / (im.width * im.height)) if box else 1.0
            out = restore_square(im, orig_h, bg) if area >= 0.55 else im
        else:
            out = im
        out = cover(out, size)

        dst = os.path.join(AI, dest)
        if not dry:
            bak = os.path.join(ROOT, '.workbuddy', 'backups', 'art-replaced', stamp, dest)
            os.makedirs(os.path.dirname(bak), exist_ok=True)
            if os.path.exists(dst):
                shutil.copy2(dst, bak)
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            if dest.endswith('.webp'):
                out.save(dst, 'WEBP', quality=86, method=6)
            else:
                out.save(dst, 'JPEG', quality=88, optimize=True, progressive=True)
        print(f'{"DRY" if dry else "OK "}  {dest:<30} {out.size[0]}×{out.size[1]}')
        ok += 1
    print(f'\n{ok} 张完成，{miss} 张缺源' + ('' if dry else f'；旧图备份在 .workbuddy/backups/art-replaced/{stamp}'))


if __name__ == '__main__':
    main()
