"""Bake one cool, neutral look into the room photos (jury fix 2).

  python scripts/grade-photos.py      needs opencv-python and numpy

Reads the untouched originals in src/assets and writes src/assets/graded/*.jpg, which the
pages import. Only white balance, saturation, tone, perspective and crop change: nothing in
the rooms is retouched, added or removed. When new photos arrive, swap the originals and
re-run, or point the pages at the new files directly.
"""
from pathlib import Path
import cv2
import numpy as np

SRC = Path(__file__).resolve().parent.parent / 'src' / 'assets'
OUT = SRC / 'graded'
OUT.mkdir(exist_ok=True)


def load(name):
    return cv2.imread(str(SRC / name)).astype(np.float32) / 255


def balance(img, box, amount):
    """Pull a patch that is white in real life towards neutral. box = x0, y0, x1, y1."""
    x0, y0, x1, y1 = box
    patch = np.median(img[y0:y1, x0:x1].reshape(-1, 3), axis=0)
    gain = (patch.mean() / patch) ** amount
    return np.clip(img * gain, 0, 1)


def look(img, sat=0.86, lift=0.025, cool=0.02):
    """The shared grade: calmer colour, blacks lifted a touch, shadows leaning cool like fog."""
    grey = (img @ np.array([0.114, 0.587, 0.299], np.float32))[..., None]
    out = grey + (img - grey) * sat
    out = lift + out * (1 - lift)
    shadow = (1 - grey) ** 2
    out = out + shadow * np.array([cool, 0, -cool], np.float32)
    return np.clip(out, 0, 1)


def save(name, img):
    cv2.imwrite(str(OUT / name), (img * 255 + 0.5).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 92])
    print(name, img.shape[1], 'x', img.shape[0])


# The room (suite page): geometry is already straight. White reference: the brick wall away from
# the spots. Cropped above the towels, which had a tissue pack beside them.
bedroom = balance(load('featured-package-view.jpg'), (380, 560, 440, 680), 0.6)
save('bedroom.jpg', look(bedroom)[72:906])

# The bed, straight on (home page). White reference: the brick wall right of the painting.
bed = balance(load('room-title.jpg'), (700, 420, 800, 640), 0.6)
save('bed.jpg', look(bed)[40:1165])

# Living area: the warm one. White reference: the table top. The wall corner and the door
# edge both lean, so warp until they are vertical, then trim the empty edges.
living = balance(load('room-living-area.jpg'), (700, 1040, 790, 1120), 0.85)
h, w = living.shape[:2]
src = np.float32([[499.5, 0], [918, 0], [822, h], [446.7, h]])
dst = np.float32([[473, 0], [870, 0], [870, h], [473, h]])
living = cv2.warpPerspective(living, cv2.getPerspectiveTransform(src, dst), (w, h), flags=cv2.INTER_CUBIC)
save('living.jpg', look(np.clip(living[:, 24:848], 0, 1), sat=0.84))

# Balcony: already cool. Same grade, lighter hand.
save('balcony.jpg', look(load('city-views.jpeg'), sat=0.92, cool=0.01))

# Map: one OpenStreetMap view (data (c) OpenStreetMap contributors, credited on the page), toned
# to the dark band it sits on. The pin is drawn in HTML at the exact centre.
grey = cv2.cvtColor(cv2.imread(str(SRC / 'map-osm.png')), cv2.COLOR_BGR2GRAY).astype(np.float32) / 255
grey = np.clip((grey - 0.45) / 0.55, 0, 1)[..., None]
save('map.jpg', np.array([0.36, 0.30, 0.27], np.float32) * (1 - grey) + np.array([0.93, 0.92, 0.90], np.float32) * grey)
