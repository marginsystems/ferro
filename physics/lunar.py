import rasterio as rio,numpy as np
url="https://pgda.gsfc.nasa.gov/data/LOLA_20mpp/LDEM_83S_10MPP_ADJ.TIF"
with rio.open('/vsicurl/'+url) as f:
 print(f.shape,f.transform,f.block_shapes,flush=True)
 data=f.read(1,window=rio.windows.Window(20480,18432,1024,1024))
# Average to 20 metres per sample. Store decimetres relative to -2100 m.
from pathlib import Path
tile = data.reshape(512,2,512,2).mean((1,3))
assert np.isfinite(tile).all() and tile.min()>-2100 and tile.max()<4400
np.rint((tile+2100)*10).astype('<u2').tofile(Path(__file__).with_suffix('.bin'))
