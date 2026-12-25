/* Block Eviscerate Mobile — Lightweight 3D Rigid-Body Physics
 * Runs Kitchen cutting-board physics (slice impulses, mince tumbling cubes,
 * hammer flattening, drill spin, spring hopping) and Fidget Bowl tilt physics.
 * Zero per-frame allocations in hot loops for locked 60 FPS on mobile.
 */
(function (global) {
  'use strict';
  const BEM = (global.BEM = global.BEM || {});

  const CONFIG = {
    GRAVITY: -24,
    DEFAULT_BOUNCE: 0.44,
    DEFAULT_FRICTION: 0.87,
    ANG_DAMPING: 0.88,
    SLICE_IMPULSE: 3.1,
    CLEAVER_IMPULSE: 5.2,
    HAMMER_SQUISH_MIN: 0.24,
    SPRING_HOP_INTERVAL: 1.35
  };

  function createBody(opts = {}) {
    return {
      x: opts.x || 0,
      y: opts.y !== undefined ? opts.y : 0.02,
      z: opts.z || 0,
      vx: opts.vx || 0,
      vy: opts.vy || 0,
      vz: opts.vz || 0,
      rotY: opts.rotY || 0,
      angY: opts.angY || 0,
      tiltX: 0,
      tiltZ: 0,
      radius: opts.radius || 0.55,
      heightScale: opts.heightScale || 1.0,
      footprintScale: opts.footprintScale || 1.0,
      squishSpring: 0,
      squishVel: 0,
      hasSpringLegs: !!opts.hasSpringLegs,
      hopTimer: 0.5 + Math.random() * 0.8,
      sauce: opts.sauce || null
    };
  }

  function applySliceImpulse(body, nx, nz, power = CONFIG.SLICE_IMPULSE) {
    body.vx += nx * power + (Math.random() - 0.5) * 0.7;
    body.vz += nz * power + (Math.random() - 0.5) * 0.7;
    body.vy = Math.max(body.vy, 2.4 + Math.random() * 1.4);
    body.angY += (Math.random() - 0.5) * 6.5;
    body.squishVel -= 4.5;
  }

  function applyHammerSmash(body) {
    body.heightScale = Math.max(CONFIG.HAMMER_SQUISH_MIN, body.heightScale * 0.56);
    body.footprintScale = Math.min(1.95, body.footprintScale * 1.24);
    body.squishSpring = -0.35;
    body.squishVel = 5.5;
    body.vy = 1.6;
    body.vx += (Math.random() - 0.5) * 1.8;
    body.vz += (Math.random() - 0.5) * 1.8;
    body.angY += (Math.random() - 0.5) * 4.0;
  }

  function stepKitchenBodies(bodies, dt, boardCenterX, halfW, halfD, activeSauce) {
    const c = Math.min(dt, 0.04);
    const sauces = BEM.CONFIG ? BEM.CONFIG.SAUCES : {};

    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      if (b.dragging) continue;
      const sauceDef = sauces[b.sauce || activeSauce] || null;
      const fric = sauceDef ? sauceDef.friction : CONFIG.DEFAULT_FRICTION;
      const bounce = sauceDef ? sauceDef.bounce : CONFIG.DEFAULT_BOUNCE;

      // Spring-leg hop behavior (Hardware Bench Loop 4)
      if (b.hasSpringLegs && b.y <= 0.04) {
        b.hopTimer -= c;
        if (b.hopTimer <= 0) {
          b.hopTimer = CONFIG.SPRING_HOP_INTERVAL * (0.7 + Math.random() * 0.6);
          b.vy = 5.6;
          b.vx += (Math.random() - 0.5) * 3.4;
          b.vz += (Math.random() - 0.5) * 3.4;
          b.angY += (Math.random() - 0.5) * 5;
        }
      }

      // Vertical gravity + floor bounce
      b.vy += CONFIG.GRAVITY * c;
      b.y += b.vy * c;
      if (b.y < 0.02) {
        b.y = 0.02;
        if (b.vy < -1.2) {
          b.vy = -b.vy * bounce;
          b.squishVel -= Math.min(5, Math.abs(b.vy) * 0.7);
        } else {
          b.vy = 0;
        }
      }

      // Planar motion + friction
      b.x += b.vx * c;
      b.z += b.vz * c;
      const drag = Math.pow(fric, c * 60);
      b.vx *= drag;
      b.vz *= drag;

      // Rotation + damping
      b.rotY += b.angY * c;
      b.angY *= Math.pow(CONFIG.ANG_DAMPING, c * 60);

      // Visual elastic squish oscillator
      const acc = -120 * b.squishSpring - 14 * b.squishVel;
      b.squishVel += acc * c;
      b.squishSpring += b.squishVel * c;

      // Tilt slightly into velocity
      b.tiltZ = Math.max(-0.28, Math.min(0.28, -b.vx * 0.04));
      b.tiltX = Math.max(-0.28, Math.min(0.28, b.vz * 0.04));

      // Elastic cutting-board boundary containment (keeps pieces on board!)
      const lx = b.x - boardCenterX;
      const limX = Math.max(0.4, halfW - b.radius * 0.65);
      const limZ = Math.max(0.4, halfD - b.radius * 0.65);
      if (lx < -limX) { b.x = boardCenterX - limX; b.vx = Math.abs(b.vx) * 0.72; }
      else if (lx > limX) { b.x = boardCenterX + limX; b.vx = -Math.abs(b.vx) * 0.72; }
      if (b.z < -limZ) { b.z = -limZ; b.vz = Math.abs(b.vz) * 0.72; }
      else if (b.z > limZ) { b.z = limZ; b.vz = -Math.abs(b.vz) * 0.72; }
    }

    // Soft pairwise circle separation so pieces don't overlap heavily
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i];
      if (a.dragging) continue;
      for (let j = i + 1; j < bodies.length; j++) {
        const b = bodies[j];
        if (b.dragging) continue;
        const dx = b.x - a.x, dz = b.z - a.z;
        const dist = Math.hypot(dx, dz);
        const minD = (a.radius + b.radius) * 0.58;
        if (dist > 1e-4 && dist < minD) {
          const push = (minD - dist) * 0.35;
          const nx = dx / dist, nz = dz / dist;
          a.x -= nx * push; a.z -= nz * push;
          b.x += nx * push; b.z += nz * push;
        }
      }
    }
  }

  /* Fidget Bowl 3D Spherical Container Physics (supports phone tilt/shake!) */
  function stepBowlItems(items, dt, centerX, radius, tiltGX = 0, tiltGZ = 0) {
    const c = Math.min(dt, 0.04);
    const maxR = Math.max(0.6, radius - 0.34);
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      it.vx += tiltGX * 22 * c;
      it.vz += tiltGZ * 22 * c;
      it.vy += CONFIG.GRAVITY * 0.85 * c;

      it.x += it.vx * c;
      it.y += it.vy * c;
      it.z += it.vz * c;
      it.rotY += (it.angY || 0) * c;
      it.rotX = (it.rotX || 0) + it.vz * c * 1.4;
      it.rotZ = (it.rotZ || 0) - it.vx * c * 1.4;

      const lx = it.x - centerX;
      const rr = Math.hypot(lx, it.z);
      // Curved bowl floor height rises near glass rim
      const floorY = 0.22 + (rr * rr) / (radius * radius) * 0.85;
      if (it.y < floorY) {
        it.y = floorY;
        if (it.vy < -1.1) it.vy = -it.vy * 0.56;
        else it.vy = 0;
        // Gravity slope back toward bowl center
        if (rr > 0.05) {
          it.vx -= (lx / rr) * 3.8 * c;
          it.vz -= (it.z / rr) * 3.8 * c;
        }
      }
      if (rr > maxR) {
        const nx = lx / rr, nz = it.z / rr;
        it.x = centerX + nx * maxR;
        it.z = nz * maxR;
        const vn = it.vx * nx + it.vz * nz;
        if (vn > 0) {
          it.vx -= 1.65 * vn * nx;
          it.vz -= 1.65 * vn * nz;
        }
      }
      it.vx *= 0.975;
      it.vz *= 0.975;
    }

    // Bowl pairwise bounce
    for (let i = 0; i < items.length; i++) {
      const a = items[i];
      for (let j = i + 1; j < items.length; j++) {
        const b = items[j];
        const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
        const d = Math.hypot(dx, dy, dz);
        const minD = (a.size || 0.38) + (b.size || 0.38);
        if (d > 1e-4 && d < minD) {
          const nx = dx / d, ny = dy / d, nz = dz / d;
          const overlap = (minD - d) * 0.45;
          a.x -= nx * overlap; a.y -= ny * overlap; a.z -= nz * overlap;
          b.x += nx * overlap; b.y += ny * overlap; b.z += nz * overlap;
        }
      }
    }
  }

  const Physics3D = {
    CONFIG,
    createBody,
    applySliceImpulse,
    applyHammerSmash,
    stepKitchenBodies,
    stepBowlItems
  };

  BEM.Physics3D = Physics3D;
  if (typeof module !== 'undefined' && module.exports) module.exports = Physics3D;
})(typeof window !== 'undefined' ? window : globalThis);
