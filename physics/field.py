"""Regenerate with uv run --with magpylib==5.2.3 python physics/field.py."""
from pathlib import Path
import magpylib as mag
import numpy as np

# Long pole bars behind a 0.75 mm wear plate. SI dimensions, polarization in T.
bars = mag.Collection(*[
    mag.magnet.Cuboid(dimension=(.005, .004, .4),
                      polarization=(0, .021 * (-1)**i, 0),
                      position=(i*.009, .00275, 0)) for i in range(-7, 8)
])

def reference(x, depth, z=0):
    p = np.stack([x, -depth, np.broadcast_to(z, x.shape)], axis=-1)*.001
    b = bars.getB(p)
    delta = np.array([1e-6, 0, 0])
    dx = (bars.getB(p+delta)-bars.getB(p-delta))/2e-6
    return np.column_stack([b[:, :2]*1000, dx[:, :2]])

# Uniform 0.25 mm spacing. RGBA16F stores Bx, By (mT), dBx/dx, dBy/dx (T/m).
x, y = np.meshgrid(np.linspace(-36, 36, 289), np.linspace(0, 18, 73))
table = reference(x.ravel(), y.ravel()).astype('<f2').reshape(73, 289, 4)
rng = np.random.default_rng(42)
x, y = rng.uniform([-35.84, .12], [35.84, 17.28], (4000, 2)).T
i, j = ((x+36)*4).astype(int), (y*4).astype(int)
s, t = ((x+36)*4-i)[:, None], (y*4-j)[:, None]
sample = sum(table[j+b, i+a]*u*v for a,u in enumerate([1-s,s]) for b,v in enumerate([1-t,t]))
exact = reference(x, y, 6.34)
for col, unit, tol in [(0, 'mT', .012), (2, 'T/m', .045)]:
    error = sample[:, col:col+2]-exact[:, col:col+2]
    rms = np.sqrt(np.mean(error**2))
    print('RMS', rms, unit, 'peak', np.max(abs(error)), unit)
    assert rms < tol
table.tofile(Path(__file__).with_name('field.bin'))
