// 1D Route-Space Kalman Filter for live bus tracking along a street shape.
// State per bus: [d (m along route), v (m/s)] with 2x2 covariance [pdd, pdv, pvv].
// Smoothly fuses noisy GPS fixes with directional traffic speed and rejects teleport outliers.

const GPS_VAR = 18 * 18;      // ~18 m 1-sigma urban GPS + map-matching noise
const ACCEL_VAR = 0.35 * 0.35; // process acceleration noise (m/s^2)^2
const MAX_SPEED = 18;          // 65 km/h urban bus cap
const MAX_TRACK_AGE = 900;     // prune tracks silent for > 15 min

export class RouteKalman {
  constructor() {
    this.tracks = new Map(); // busId -> { shape, d, v, pdd, pdv, pvv, at }
  }

  // Update filter with a new map-matched GPS fix (d meters along `shape` at unix timestamp `at`).
  observe(id, shape, d, at, vPrior = null) {
    if (!id || !shape || !Number.isFinite(d) || !Number.isFinite(at)) return null;
    const prev = this.tracks.get(id);
    if (!prev || prev.shape !== shape || at <= prev.at) {
      if (prev && prev.shape === shape && at <= prev.at) return prev; // ignore duplicate/out-of-order fix
      const hasV = Number.isFinite(vPrior) && vPrior > 0;
      const initV = hasV ? Math.max(0, Math.min(MAX_SPEED, vPrior)) : 0;
      const st = { shape, d, v: initV, hasVel: hasV, pdd: GPS_VAR, pdv: 0, pvv: 9, at };
      this.tracks.set(id, st);
      return st;
    }

    const dt = at - prev.at;
    // Large gap or impossible teleport: reset state cleanly instead of corrupting velocity
    if (dt > 600 || d < prev.d - 120 || d - prev.d > MAX_SPEED * dt + 250) {
      const hasV = Number.isFinite(vPrior) && vPrior > 0;
      const initV = hasV ? Math.max(0, Math.min(MAX_SPEED, vPrior)) : 0;
      const st = { shape, d, v: initV, hasVel: hasV, pdd: GPS_VAR, pdv: 0, pvv: 9, at };
      this.tracks.set(id, st);
      return st;
    }

    // Second fix: seed velocity directly from the observed segment so we don't drag behind from v=0
    if (!prev.hasVel) {
      const obsV = Math.max(0, Math.min(MAX_SPEED, (d - prev.d) / dt));
      const st = { shape, d, v: obsV, hasVel: true, pdd: GPS_VAR, pdv: GPS_VAR / Math.max(dt, 10), pvv: 4, at };
      this.tracks.set(id, st);
      return st;
    }

    // 1. Predict step to timestamp `at`
    const dPred = prev.d + prev.v * dt;
    const vPred = prev.v;
    const qdd = 0.25 * dt * dt * dt * dt * ACCEL_VAR;
    const qdv = 0.5 * dt * dt * dt * ACCEL_VAR;
    const qvv = dt * dt * ACCEL_VAR;
    const pdd = prev.pdd + 2 * dt * prev.pdv + dt * dt * prev.pvv + qdd;
    const pdv = prev.pdv + dt * prev.pvv + qdv;
    const pvv = prev.pvv + qvv;

    // 2. Measurement update with GPS position `d`
    const innov = d - dPred;
    const S = pdd + GPS_VAR;
    const kd = pdd / S;
    const kv = pdv / S;

    const dNew = Math.max(0, dPred + kd * innov);
    const vRaw = vPred + kv * innov;
    const vNew = Math.max(0, Math.min(MAX_SPEED, vRaw));

    const st = {
      shape,
      d: dNew,
      v: vNew,
      hasVel: true,
      pdd: Math.max(25, (1 - kd) * pdd),
      pdv: (1 - kd) * pdv,
      pvv: Math.max(0.25, pvv - kv * pdv),
      at
    };
    this.tracks.set(id, st);
    return st;
  }

  // Predict position & 1-sigma uncertainty at `now` (blending Kalman velocity with optional external traffic speed).
  predict(id, shape, now, extSpeed = null, maxD = Infinity) {
    const st = this.tracks.get(id);
    if (!st || st.shape !== shape || !Number.isFinite(now)) return null;
    const dt = Math.max(0, now - st.at);
    if (dt === 0) return { d: st.d, v: st.v, sigma: Math.round(Math.sqrt(st.pdd)) };
    // Blend Kalman velocity with external traffic speed when available
    const vBase = Number.isFinite(extSpeed) && extSpeed > 0
      ? (st.v > 0.3 ? st.v * 0.55 + extSpeed * 0.45 : extSpeed)
      : st.v;
    if (!(vBase > 0.2)) return null;
    // Exponential velocity decay (tau = 180 s) so silent buses never run away
    const tau = 180;
    const extra = Math.min(1200, Math.max(0, maxD - st.d), vBase * tau * (1 - Math.exp(-dt / tau)));
    const pdd = st.pdd + 2 * dt * st.pdv + dt * dt * st.pvv + 0.25 * Math.min(dt, 180) ** 2 * ACCEL_VAR;
    return {
      d: st.d + extra,
      v: vBase * Math.exp(-dt / tau),
      sigma: Math.round(Math.min(550, Math.sqrt(Math.max(GPS_VAR, pdd))))
    };
  }

  prune(now) {
    for (const [id, st] of this.tracks) {
      if (now - st.at > MAX_TRACK_AGE) this.tracks.delete(id);
    }
  }
}
