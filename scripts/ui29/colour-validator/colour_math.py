"""Deterministic WCAG/D65/CIEDE2000 and Machado severity-1 colour mathematics.

Constants and sRGB/D65 transform match the sanctioned distinction.py reference.
CIEDE2000 hue-wrap handling follows Sharma/Wu/Dalal's published test cases.
No palette values, old-appearance fallback or search runs on import.
"""

from functools import lru_cache
import math
import re

CVD = {
    "protan": ((0.152286, 1.052583, -0.204868), (0.114503, 0.786281, 0.099216), (-0.003882, -0.048116, 1.051998)),
    "deutan": ((0.367322, 0.860646, -0.227968), (0.280085, 0.672501, 0.047413), (-0.011820, 0.042940, 0.968881)),
    "tritan": ((1.255528, -0.076749, -0.178779), (-0.078411, 0.930809, 0.147602), (0.004733, 0.691367, 0.303900)),
}
_HEX = re.compile(r"#[0-9a-fA-F]{6}\Z")


def lin(channel):
    return channel / 12.92 if channel <= 0.04045 else ((channel + 0.055) / 1.055) ** 2.4


@lru_cache(maxsize=16384)
def rgb(colour):
    if not isinstance(colour, str) or not _HEX.fullmatch(colour):
        raise ValueError("Colour needs an opaque six-digit sRGB hex value.")
    return tuple(int(colour[index:index + 2], 16) / 255 for index in (1, 3, 5))


@lru_cache(maxsize=16384)
def lum(colour):
    red, green, blue = map(lin, rgb(colour))
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue


def ratio(first, second):
    light, dark = sorted((lum(first), lum(second)), reverse=True)
    return (light + 0.05) / (dark + 0.05)


def lab_lin(red, green, blue):
    xx = (0.4124564 * red + 0.3575761 * green + 0.1804375 * blue) / 0.95047
    yy = 0.2126729 * red + 0.7151522 * green + 0.0721750 * blue
    zz = (0.0193339 * red + 0.1191920 * green + 0.9503041 * blue) / 1.08883

    def transform(value):
        return value ** (1 / 3) if value > 216 / 24389 else (24389 / 27 * value + 16) / 116

    fx, fy, fz = map(transform, (xx, yy, zz))
    return (116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz))


def ciede2000(first, second):
    ll1, aa1, bb1 = first
    ll2, aa2, bb2 = second
    mean_chroma = (math.hypot(aa1, bb1) + math.hypot(aa2, bb2)) / 2
    adjustment = 0.5 * (1 - math.sqrt(mean_chroma ** 7 / (mean_chroma ** 7 + 25 ** 7)))
    ap1, ap2 = (1 + adjustment) * aa1, (1 + adjustment) * aa2
    cp1, cp2 = math.hypot(ap1, bb1), math.hypot(ap2, bb2)
    hp1 = math.degrees(math.atan2(bb1, ap1)) % 360
    hp2 = math.degrees(math.atan2(bb2, ap2)) % 360
    delta_l, delta_c = ll2 - ll1, cp2 - cp1
    delta_h = hp2 - hp1
    if cp1 * cp2 == 0:
        delta_h = 0
    elif delta_h > 180:
        delta_h -= 360
    elif delta_h < -180:
        delta_h += 360
    delta_h_term = 2 * math.sqrt(cp1 * cp2) * math.sin(math.radians(delta_h / 2))
    mean_l, mean_c = (ll1 + ll2) / 2, (cp1 + cp2) / 2
    if cp1 * cp2 == 0:
        mean_h = hp1 + hp2
    elif abs(hp1 - hp2) <= 180:
        mean_h = (hp1 + hp2) / 2
    elif hp1 + hp2 < 360:
        mean_h = (hp1 + hp2 + 360) / 2
    else:
        mean_h = (hp1 + hp2 - 360) / 2
    tt = (1 - 0.17 * math.cos(math.radians(mean_h - 30))
          + 0.24 * math.cos(math.radians(2 * mean_h))
          + 0.32 * math.cos(math.radians(3 * mean_h + 6))
          - 0.20 * math.cos(math.radians(4 * mean_h - 63)))
    rc = 2 * math.sqrt(mean_c ** 7 / (mean_c ** 7 + 25 ** 7))
    sl = 1 + 0.015 * (mean_l - 50) ** 2 / math.sqrt(20 + (mean_l - 50) ** 2)
    sc, sh = 1 + 0.045 * mean_c, 1 + 0.015 * mean_c * tt
    rt = -math.sin(math.radians(60 * math.exp(-((mean_h - 275) / 25) ** 2))) * rc
    return math.sqrt((delta_l / sl) ** 2 + (delta_c / sc) ** 2
                     + (delta_h_term / sh) ** 2 + rt * (delta_c / sc) * (delta_h_term / sh))


@lru_cache(maxsize=16384)
def lab(colour, matrix=None):
    values = tuple(map(lin, rgb(colour)))
    if matrix is not None:
        values = tuple(min(1.0, max(0.0, sum(row[index] * values[index] for index in range(3))))
                       for row in matrix)
    return lab_lin(*values)


@lru_cache(maxsize=65536)
def dE(first, second, matrix=None):
    return ciede2000(lab(first, matrix), lab(second, matrix))


def lch(colour):
    lightness, aa, bb = lab(colour)
    return (lightness, math.hypot(aa, bb), math.degrees(math.atan2(bb, aa)) % 360)


def lch_hex(lightness, chroma, hue):
    if not all(isinstance(value, (int, float)) and math.isfinite(value)
               for value in (lightness, chroma, hue)):
        raise ValueError("LCh coordinates must be finite numbers.")
    if not 0 <= lightness <= 100 or chroma < 0:
        raise ValueError("LCh needs lightness 0..100 and nonnegative chroma.")
    aa, bb = chroma * math.cos(math.radians(hue)), chroma * math.sin(math.radians(hue))
    fy = (lightness + 16) / 116
    fx, fz = fy + aa / 500, fy - bb / 200

    def inverse(value):
        return value ** 3 if value ** 3 > 216 / 24389 else (116 * value - 16) / (24389 / 27)

    xx, yy, zz = inverse(fx) * 0.95047, inverse(fy), inverse(fz) * 1.08883
    channels = (3.2404542 * xx - 1.5371385 * yy - 0.4985314 * zz,
                -0.9692660 * xx + 1.8760108 * yy + 0.0415560 * zz,
                0.0556434 * xx - 0.2040259 * yy + 1.0572252 * zz)
    result = []
    for value in channels:
        if value < -0.001 or value > 1.001:
            return None
        value = max(0.0, min(1.0, value))
        gamma = 12.92 * value if value <= 0.0031308 else 1.055 * value ** (1 / 2.4) - 0.055
        result.append(round(255 * gamma))
    return "#%02x%02x%02x" % tuple(result)
