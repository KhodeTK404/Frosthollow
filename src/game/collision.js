// ============================================================================
// COLLISION — static obstacles on the XZ plane.
//
// Houses, barrow walls, standing stones and tents register themselves here as
// oriented boxes or circles. Anything that walks (the player, wolves, bandits)
// is pushed back out of them after it moves. There is no physics engine: this
// is a point-versus-shape push-out and nothing more.
// ============================================================================

const boxes = [];
const circles = [];

/// Forgets every obstacle. Called when a scene is built or torn down.
export function clearColliders() {
  boxes.length = 0;
  circles.length = 0;
}

/// An oriented box centred on (x, z) with half-extents hw (local x) and hd
/// (local z), turned by `yaw` the same way a Three.js group's rotation.y is.
export function addBox(x, z, hw, hd, yaw = 0) {
  boxes.push({ x, z, hw, hd, cos: Math.cos(yaw), sin: Math.sin(yaw) });
}

export function addCircle(x, z, r) {
  circles.push({ x, z, r });
}

/// Pushes `position` (anything with x and z) out of every obstacle it overlaps,
/// treating the walker as a circle of `radius`.
export function resolveCollisions(position, radius) {
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    const dx = position.x - b.x;
    const dz = position.z - b.z;
    // Into the box's own frame.
    const lx = dx * b.cos - dz * b.sin;
    const lz = dx * b.sin + dz * b.cos;
    const px = b.hw + radius - Math.abs(lx);
    const pz = b.hd + radius - Math.abs(lz);
    if (px <= 0 || pz <= 0) continue;

    // Leave along the axis with the shallower overlap.
    let nx = lx;
    let nz = lz;
    if (px < pz) nx = lx < 0 ? -(b.hw + radius) : b.hw + radius;
    else nz = lz < 0 ? -(b.hd + radius) : b.hd + radius;

    // Back to world space.
    position.x = b.x + nx * b.cos + nz * b.sin;
    position.z = b.z - nx * b.sin + nz * b.cos;
  }

  for (let i = 0; i < circles.length; i++) {
    const c = circles[i];
    const dx = position.x - c.x;
    const dz = position.z - c.z;
    const min = c.r + radius;
    const d2 = dx * dx + dz * dz;
    if (d2 >= min * min) continue;
    const d = Math.sqrt(d2);
    if (d < 0.0001) {
      position.x += min;
    } else {
      position.x = c.x + (dx / d) * min;
      position.z = c.z + (dz / d) * min;
    }
  }
}
