"""Render original camera-motion illustrations; no benchmark data is used."""

from functools import lru_cache
from math import cos, pi, sin
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


WIDTH, HEIGHT = 576, 324
FRAMES, DELAY_MS = 48, 90
OUT = Path(__file__).resolve().parents[1] / "assets" / "benchmark-previews"
PAPER, INK, MUTED, BORDER = "#f7f9fb", "#222c36", "#4c5b68", "#cbd5de"
NEAR = ("#b85022", "#e59d66", "#904019")
FAR = ("#267b81", "#7fbdc0", "#205f66")


@lru_cache
def font(size, bold=False):
    for name in (
        f"C:/Windows/Fonts/{'segoeuib' if bold else 'segoeui'}.ttf",
        f"DejaVuSans{'-Bold' if bold else ''}.ttf",
    ):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default(size)


def view(width, height, *, yaw=0, slide=0, advance=0, tilt=0, zoom=1):
    image = Image.new("RGB", (width, height), "#e6eff5")
    draw = ImageDraw.Draw(image)
    focal = min(250, width * 0.83) * zoom
    cy, sy, ct, st = cos(yaw), sin(yaw), cos(tilt), sin(tilt)

    def project(x, y, z):
        x, y, z = x - slide, y - 1.5, z - advance
        x, z = cy * x - sy * z, sy * x + cy * z
        y, z = ct * y - st * z, st * y + ct * z
        return (round(width / 2 + focal * x / z), round(height * 0.46 - focal * y / z))

    horizon = project(0, 1.5, 100)[1]
    draw.rectangle((0, horizon, width, height), fill="#edf1f0")
    draw.line((0, horizon, width, horizon), fill="#a7b8bf", width=1)
    for x in range(-12, 13, 2):
        draw.line([project(x, 0, 3.2), project(x, 0, 42)], fill="#cbd6d6", width=1)
    for z in (4, 5, 7, 10, 15, 23, 42):
        draw.line([project(-15, 0, z), project(15, 0, z)], fill="#d0dad9", width=1)

    def marker(x, z, w, h, colors):
        front = [project(x, 0, z), project(x + w, 0, z),
                 project(x + w, h, z), project(x, h, z)]
        back = [project(x, 0, z + w * 0.6), project(x + w, 0, z + w * 0.6),
                project(x + w, h, z + w * 0.6), project(x, h, z + w * 0.6)]
        for a, b in ((0, 3), (1, 2)):
            draw.polygon([front[a], front[b], back[b], back[a]], fill=colors[2])
        draw.polygon([front[3], front[2], back[2], back[3]], fill=colors[1])
        draw.polygon(front, fill=colors[0], outline=colors[2])

    marker(-4.6, 25, 2, 2.4, ("#8a9ca7", "#a9b8c1", "#6a7d88"))
    marker(2.5, 12.8, 2, 2.4, FAR)
    marker(-2.42, 6.3, 1.65, 1.75, NEAR)
    return image


def comparison(t, modes):
    image = Image.new("RGB", (WIDTH, HEIGHT), PAPER)
    draw = ImageDraw.Draw(image)
    motion = (1 - cos(2 * pi * t)) / 2
    for x, (name, detail, parameter, amount) in zip((12, 294), modes):
        draw.text((x + 2, 12), name, font=font(26, True), fill=INK)
        draw.text((x + 2, 46), detail, font=font(17), fill=MUTED)
        value = motion * amount + (1 if parameter == "zoom" else 0)
        image.paste(view(270, 208, **{parameter: value}), (x, 74))
        draw.rectangle((x, 74, x + 269, 281), outline=BORDER)
    for x, color, name in ((146, NEAR[0], "Near marker"), (306, FAR[0], "Far marker")):
        draw.rounded_rectangle((x, 297, x + 14, 311), 3, fill=color)
        draw.text((x + 22, 304), name, font=font(17), fill=MUTED, anchor="lm")
    return image


SEGMENTS = (
    ("Pan", 0, 16, "#256b82"),
    ("Hold", 16, 27, "#596976"),
    ("Dolly", 27, 45, "#ad4e26"),
    ("Tilt", 45, 60, "#3d7662"),
)


def timeline(t):
    image = Image.new("RGB", (WIDTH, HEIGHT), PAPER)
    draw = ImageDraw.Draw(image)
    second = int(t * 60)
    motion, _, _, color = next(segment for segment in SEGMENTS if segment[1] <= second < segment[2])
    draw.text((14, 13), f"Reference: {motion}", font=font(22, True), fill=color)
    draw.text((562, 15), f"00:{second:02d}", font=font(21, True), fill=INK, anchor="ra")
    image.paste(view(552, 187, yaw=0.11 * min(second, 16) / 16,
                     advance=1.3 * min(max(second - 27, 0), 18) / 18,
                     tilt=0.12 * max(second - 45, 0) / 15), (12, 48))
    draw.rectangle((12, 48, 563, 234), outline=BORDER)

    def tick(time):
        return 12 + round(552 * time / 60)

    for name, start, end, color in SEGMENTS:
        draw.rectangle((tick(start), 251, tick(end) - 2, 281), fill=color)
        draw.text(((tick(start) + tick(end)) // 2, 266), name,
                  font=font(17, True), fill="white", anchor="mm")
    playhead = tick(second)
    draw.line((playhead, 242, playhead, 290), width=5, fill="white")
    draw.line((playhead, 242, playhead, 290), width=2, fill=INK)
    for time, label in ((0, "0:00"), (15, "0:15"), (30, "0:30"), (45, "0:45"), (60, "1:00")):
        anchor = "la" if time == 0 else "ra" if time == 60 else "ma"
        draw.text((tick(time), 295), label, font=font(16), fill=MUTED, anchor=anchor)
    return image


def emit(name, render, poster_time):
    frames = [render(i / FRAMES) for i in range(FRAMES)]
    palette = frames[0].quantize(colors=96)
    packed = [frame.quantize(palette=palette, dither=Image.Dither.NONE) for frame in frames]
    packed[0].save(OUT / f"{name}.gif", save_all=True, append_images=packed[1:],
                   duration=DELAY_MS, loop=0, disposal=1, optimize=True)
    render(poster_time).save(OUT / f"{name}.png", optimize=True)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    emit("pan-vs-truck", lambda t: comparison(t, (
        ("Pan", "Rotate in place", "yaw", 0.145),
        ("Truck", "Move sideways", "slide", 0.90),
    )), 0.5)
    emit("zoom-vs-dolly", lambda t: comparison(t, (
        ("Zoom", "Change focal length", "zoom", 0.29),
        ("Dolly", "Move forward", "advance", 1.42),
    )), 0.5)
    emit("long-video-timeline", timeline, 0.6)
