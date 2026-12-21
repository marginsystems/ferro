// A separate local script keeps both release files below the arcade's
// single-file limit and preserves offline file:// support.
import cliff from './scans/cliff/model.glb'
import shelf from './scans/namaqualand_cliff_02/model.glb'
import slab from './scans/rock_face_01/model.glb'
import fracture from './scans/rock_face_02/model.glb'

globalThis.ferroScans = [cliff, shelf, slab, fracture]
