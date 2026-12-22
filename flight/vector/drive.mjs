import rig from './rig.json' with { type: 'json' }

export class Steering {
  constructor() {
    this.reset()
  }
  reset() {
    this.enabled = false
    this.authority =
      this.boost =
      this.travel =
      this.momentum =
      this.power =
      this.rate =
        0
    this.pose()
  }
  pose() {
    const t = this.travel
    this.extension = t * t * (3 - 2 * t)
    this.angle = rig.fold + (rig.open - rig.fold) * this.extension
    const dx = rig.span * Math.cos(this.angle)
    this.x = rig.pivot[0] + dx
    this.y = rig.pivot[1] + rig.span * Math.sin(this.angle)
    // Two uniform beams and two point loads, about the ship's vertical axis.
    const x = rig.pivot[0],
      z = rig.pivot[2]
    this.inertia =
      rig.hullYawInertia +
      2 *
        (rig.armKg * (x * x + x * dx + (dx * dx) / 3 + z * z) +
          rig.tipKg * (this.x * this.x + z * z))
  }
  step(dt, bank, boosting = false) {
    const target = this.enabled ? 1 : boosting ? 0.46 : 0
    const step = dt / rig.strokeSeconds
    this.travel += Math.max(-step, Math.min(step, target - this.travel))
    this.pose()
    // Flight computer damps the extra angular momentum as the jets spool down.
    const torque = 2 * rig.jetNewtons * this.x
    this.authority = Math.max(0, (this.extension - 0.44) / 0.56)
    const demand = bank * this.authority * 1.15
    const correction = (demand * this.inertia - this.momentum) * 6
    this.power = Math.max(-1, Math.min(1, correction / torque))
    // Reserve differential thrust for steering before allocating common thrust.
    this.boost =
      boosting && !this.enabled
        ? Math.min(1 - Math.abs(this.power), this.extension / 0.44)
        : 0
    this.momentum += this.power * torque * dt
    this.rate = this.momentum / this.inertia
  }
  target(cruise, boost) {
    const requested = boost ? cruise + (115 - cruise) * this.boost : cruise
    return requested + (Math.min(requested, 42) - requested) * this.authority
  }
}
