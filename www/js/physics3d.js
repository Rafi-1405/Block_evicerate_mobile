/* Block Eviscerate Mobile — Lightweight 3D Rigid-Body & Trauma Physics (Module 8 + UI Fix)
 * Runs:
 * - Kitchen cutting-board physics with variable springStiffness, dissociated limp damping,
 *   and high-velocity Kinetic Wall/Board Slam event detection
 * - Puzzle Board wooden-frame rail exclusion & non-overlapping staging physics (fixes frame clipping!)
 * - Fidget Bowl spherical tilt physics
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
    SPRING_HOP_INTERVAL: 1.35,
    SLAM_SPEED_THRESHOLD: 6.2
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
      springStiffness: opts.springStiffness !== undefined ? opts.springStiffness : 1.0,
      squishSpring: 0,
      squishVel: 0,
      hasSpringLegs: !!opts.hasSpringLegs,
      hopTimer: 0.5 + Math.random() * 0.8,
      sauce: opts.sauce || null,
      dragging: false,
      armedForSlam: false,
      slamCooldown: 0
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
    body.heightScale = Math.max(CONFIG.HAMMER_SQUISH_MIN, body.heightScale * 0.58);
    body.footprintScale = Math.min(1.92, body.footprintScale * 1.22);
    body.squishSpring = -0.35;
    body.squishVel = 5.5;
    body.vy = 1.6;
    body.vx += (Math.random() - 0.5) * 1.8;
    body.vz += (Math.random() - 0.5) * 1.8;
    body.angY += (Math.random() - 0.5) * 4.0;
  }

  /* Module 8.3: Tenderizer / Flat-Slap softens stiffness so the block wobbles limply afterward! */
  function applyBluntSoften(body, mult = 0.65, minStiff = 0.18) {
    body.springStiffness = Math.max(minStiff, (body.springStiffness || 1.0) * mult);
    body.squishSpring = -0.32;
    body.squishVel = 3.6 * body.springStiffness;
    body.vy = Math.max(body.vy, 1.35);
    body.angY += (Math.random() - 0.5) * 3.2;
  }

  /* Step Kitchen rigid bodies & return any high-velocity Kinetic Slam impacts! */
  function stepKitchenBodies(piecesOrBodies, dt, boardCenterX, halfW, halfD, activeSauce) {
    const c = Math.min(dt, 0.04);
    const sauces = BEM.CONFIG ? BEM.CONFIG.SAUCES : {};
    const slamThresh = (BEM.CONFIG && BEM.CONFIG.PHYSICS && BEM.CONFIG.PHYSICS.slamThreshold) || CONFIG.SLAM_SPEED_THRESHOLD;
    const slamEvents = [];

    for (let i = 0; i < piecesOrBodies.length; i++) {
      const entry = piecesOrBodies[i];
      const b = entry.body || entry;
      const trauma = entry.traumaLevel !== undefined ? entry.traumaLevel : 0;
      const isDissociated = trauma >= 0.86;
      if (b.slamCooldown > 0) b.slamCooldown = Math.max(0, b.slamCooldown - c);
      if (b.dragging) continue;

      const sauceDef = sauces[b.sauce || activeSauce] || null;
      const fric = sauceDef ? sauceDef.friction : CONFIG.DEFAULT_FRICTION;
      const baseBounce = sauceDef ? sauceDef.bounce : CONFIG.DEFAULT_BOUNCE;
      // Dissociated or softened blocks bounce less and feel heavily damped & limp
      const bounce = isDissociated ? baseBounce * 0.42 : baseBounce * (0.55 + 0.45 * (b.springStiffness || 1));

      if (b.hasSpringLegs && b.y <= 0.04 && !isDissociated) {
        b.hopTimer -= c;
        if (b.hopTimer <= 0) {
          b.hopTimer = CONFIG.SPRING_HOP_INTERVAL * (0.7 + Math.random() * 0.6);
          b.vy = 5.6;
          b.vx += (Math.random() - 0.5) * 3.4;
          b.vz += (Math.random() - 0.5) * 3.4;
          b.angY += (Math.random() - 0.5) * 5;
        }
      }

      // Vertical gravity + floor slam detection
      b.vy += CONFIG.GRAVITY * c;
      b.y += b.vy * c;
      if (b.y < 0.02) {
        b.y = 0.02;
        const speed = Math.hypot(b.vx, b.vy, b.vz);
        if (b.armedForSlam && b.slamCooldown <= 0 && speed >= slamThresh) {
          b.armedForSlam = false;
          b.slamCooldown = 0.35;
          slamEvents.push({ piece: entry, body: b, speed, nx: 0, nz: 0, kind: 'board' });
        }
        if (b.vy < -1.2) {
          b.vy = -b.vy * bounce;
          b.squishVel -= Math.min(5, Math.abs(b.vy) * 0.72);
        } else {
          b.vy = 0;
        }
      }

      // Planar motion + friction
      b.x += b.vx * c;
      b.z += b.vz * c;
      const drag = Math.pow(isDissociated ? Math.min(fric, 0.80) : fric, c * 60);
      b.vx *= drag;
      b.vz *= drag;

      // Clear slam arming once velocity slows
      if (b.armedForSlam && Math.hypot(b.vx, b.vz) < slamThresh * 0.55 && b.y <= 0.05) {
        b.armedForSlam = false;
      }

      // Rotation + damping
      b.rotY += b.angY * c;
      b.angY *= Math.pow(CONFIG.ANG_DAMPING, c * 60);

      // Softened spring-stiffness wobble oscillator!
      const stiff = Math.max(0.18, b.springStiffness !== undefined ? b.springStiffness : 1.0);
      const kSpring = isDissociated ? 42 : (48 + 78 * stiff);
      const kDamp = isDissociated ? 19 : (7.5 + 7.0 * stiff);
      const acc = -kSpring * b.squishSpring - kDamp * b.squishVel;
      b.squishVel += acc * c;
      b.squishSpring += b.squishVel * c;

      b.tiltZ = Math.max(-0.28, Math.min(0.28, -b.vx * 0.04));
      b.tiltX = Math.max(-0.28, Math.min(0.28, b.vz * 0.04));

      // Elastic cutting-board boundary containment + Kinetic Wall Slam detection!
      const lx = b.x - boardCenterX;
      const limX = Math.max(0.4, halfW - b.radius * 0.65);
      const limZ = Math.max(0.4, halfD - b.radius * 0.65);

      const checkWallSlam = (impactSpeed, nx, nz) => {
        if (b.slamCooldown <= 0 && impactSpeed >= slamThresh) {
          b.armedForSlam = false;
          b.slamCooldown = 0.35;
          slamEvents.push({ piece: entry, body: b, speed: impactSpeed, nx, nz, kind: 'wall' });
        }
      };

      if (lx < -limX) {
        checkWallSlam(Math.abs(b.vx), 1, 0);
        b.x = boardCenterX - limX;
        b.vx = Math.abs(b.vx) * 0.65;
      } else if (lx > limX) {
        checkWallSlam(Math.abs(b.vx), -1, 0);
        b.x = boardCenterX + limX;
        b.vx = -Math.abs(b.vx) * 0.65;
      }
      if (b.z < -limZ) {
        checkWallSlam(Math.abs(b.vz), 0, 1);
        b.z = -limZ;
        b.vz = Math.abs(b.vz) * 0.65;
      } else if (b.z > limZ) {
        checkWallSlam(Math.abs(b.vz), 0, -1);
        b.z = limZ;
        b.vz = -Math.abs(b.vz) * 0.65;
      }
    }

    // Soft pairwise circle separation
    for (let i = 0; i < piecesOrBodies.length; i++) {
      const a = piecesOrBodies[i].body || piecesOrBodies[i];
      if (a.dragging) continue;
      for (let j = i + 1; j < piecesOrBodies.length; j++) {
        const b = piecesOrBodies[j].body || piecesOrBodies[j];
        if (b.dragging) continue;
        const dx = b.x - a.x, dz = b.z - a.z;
        const dist = Math.hypot(dx, dz);
        const minD = (a.radius + b.radius) * 0.62;
        if (dist > 1e-4 && dist < minD) {
          const push = (minD - dist) * 0.35;
          const nx = dx / dist, nz = dz / dist;
          a.x -= nx * push; a.z -= nz * push;
          b.x += nx * push; b.z += nz * push;
        }
      }
    }

    return slamEvents;
  }

  /* Puzzle Board Rail Exclusion & Loose Staging Collision Solver
   * Prevents any non-snapped puzzle piece from EVER clipping through the wooden frame border
   * or stacking overlapping other loose pieces!
   */
  function enforcePuzzlePieceSafeBounds(p, trayOuterHalf, trayCellSize, containerX) {
    const sc = p.scale || 0.48;
    const hw = Math.max(0.35, (p.w || 1) * trayCellSize * sc * 0.5);
    const hh = Math.max(0.35, (p.h || 1) * trayCellSize * sc * 0.5);
    const margin = 0.24;

    // 1. Eject cleanly out of wooden tray footprint (box [-trayOuterHalf, +trayOuterHalf]^2)
    const blockMinX = -trayOuterHalf - hw - margin;
    const blockMaxX = trayOuterHalf + hw + margin;
    const blockMinZ = -trayOuterHalf - hh - margin;
    const blockMaxZ = trayOuterHalf + hh + margin;

    if (p.wx > blockMinX && p.wx < blockMaxX && p.wz > blockMinZ && p.wz < blockMaxZ) {
      // Push gently into staging zone below the wooden frame (most natural on portrait phone!)
      const dSouth = blockMaxZ - p.wz;
      const dWest = p.wx - blockMinX;
      if (dSouth <= dWest + 0.85) {
        p.wz = blockMaxZ + 0.08;
      } else {
        p.wx = blockMinX - 0.08;
      }
    }

    // 2. Keep out of Container tub footprint when not deposited
    if (containerX !== undefined) {
      const cHalfW = 1.05 + hw;
      const cHalfZ = 1.15 + hh;
      if (Math.abs(p.wx - containerX) < cHalfW && Math.abs(p.wz) < cHalfZ) {
        p.wz = Math.max(p.wz, blockMaxZ + 0.12);
        p.wx = Math.min(p.wx, containerX - cHalfW - 0.12);
      }
    }

    // 3. Keep inside visible portrait staging corridor so pieces never get lost offscreen
    p.wx = Math.max(-2.75, Math.min(2.85, p.wx));
    p.wz = Math.max(blockMaxZ + 0.06, Math.min(5.25, p.wz));
  }

  function resolvePuzzleStagingCollisions(pieces, dragPiece, trayOuterHalf, trayCellSize, containerX) {
    const loose = [];
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      if (
        p === dragPiece || p.gridPos || p.inContainer || p.gone || p.onConveyor ||
        (p.animState && p.animState.phase === 'running') ||
        p._cutStageRole === 'target_aim' || p._cutStageRole === 'target_cutting'
      ) continue;
      enforcePuzzlePieceSafeBounds(p, trayOuterHalf, trayCellSize, containerX);
      loose.push(p);
    }
    // Pairwise separation among loose rack pieces
    for (let i = 0; i < loose.length; i++) {
      const a = loose[i];
      const ra = Math.max(0.32, Math.hypot(a.w || 1, a.h || 1) * trayCellSize * (a.scale || 0.48) * 0.42);
      for (let j = i + 1; j < loose.length; j++) {
        const b = loose[j];
        const rb = Math.max(0.32, Math.hypot(b.w || 1, b.h || 1) * trayCellSize * (b.scale || 0.48) * 0.42);
        const dx = b.wx - a.wx, dz = b.wz - a.wz;
        const d = Math.hypot(dx, dz);
        const minD = ra + rb + 0.12;
        if (d < minD) {
          const nx = d > 1e-4 ? dx / d : (i % 2 === 0 ? 1 : -1);
          const nz = d > 1e-4 ? dz / d : 0.25;
          const push = (minD - d) * 0.35;
          a.wx -= nx * push; a.wz -= nz * push;
          b.wx += nx * push; b.wz += nz * push;
          enforcePuzzlePieceSafeBounds(a, trayOuterHalf, trayCellSize, containerX);
          enforcePuzzlePieceSafeBounds(b, trayOuterHalf, trayCellSize, containerX);
        }
      }
    }
  }

  /* Fidget Bowl 3D Spherical Container Physics */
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
      const floorY = 0.22 + (rr * rr) / (radius * radius) * 0.85;
      if (it.y < floorY) {
        it.y = floorY;
        if (it.vy < -1.1) it.vy = -it.vy * 0.56;
        else it.vy = 0;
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
    applyBluntSoften,
    stepKitchenBodies,
    enforcePuzzlePieceSafeBounds,
    resolvePuzzleStagingCollisions,
    stepBowlItems
  };

  BEM.Physics3D = Physics3D;
  if (typeof module !== 'undefined' && module.exports) module.exports = Physics3D;
})(typeof window !== 'undefined' ? window : globalThis);
