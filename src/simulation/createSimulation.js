import * as THREE from 'three/webgpu';
import {
  Fn,
  If,
  atan,
  color,
  cos,
  float,
  hash,
  instanceIndex,
  instancedArray,
  max,
  mix,
  mod,
  round,
  sin,
  sqrt,
  step,
  uint,
  uv,
  vec2,
  vec3,
  vec4
} from 'three/tsl';

export function createSimulation({ renderer, scene, params, count = 131072 }) {
  // STATE -----------------------------------------------------------------
  // Each particle owns position and velocity. The arrays live in GPU storage.
  const positionBuffer = instancedArray(count, 'vec3');
  const velocityBuffer = instancedArray(count, 'vec3');

  // INITIALIZATION --------------------------------------------------------
  // A compute pass writes the initial state for every particle in parallel.
  const initParticles = Fn(() => {
    const i = instanceIndex;
    const p = positionBuffer.element(i);
    const v = velocityBuffer.element(i);

    const r1 = hash(i.add(uint(11)));
    const r2 = hash(i.add(uint(23)));
    const r3 = hash(i.add(uint(37)));
    const r4 = hash(i.add(uint(53)));
    const r5 = hash(i.add(uint(71)));
    const r6 = hash(i.add(uint(89)));
    const rGroup = hash(i.add(uint(97)));

    // --- FORMA: disco grande con agujero + mini círculo dentro del agujero ---
    const outerRadius = params.boundsSize.mul(0.45);
    const innerRadius = outerRadius.mul(0.35);
    const miniRadius = innerRadius.mul(0.4);
    const miniFraction = 0.12;

    const angle = r2.mul(Math.PI * 2);

    const innerSq = innerRadius.mul(innerRadius);
    const outerSq = outerRadius.mul(outerRadius);
    const ringRadius = sqrt(mix(innerSq, outerSq, r1));

    const miniAreaRadius = miniRadius.mul(sqrt(r1));

    const isMini = float(1.0).sub(step(miniFraction, rGroup));
    const radius = mix(ringRadius, miniAreaRadius, isMini);

    const x = radius.mul(cos(angle));
    const y = radius.mul(sin(angle));
    const z = r3.sub(0.5).mul(outerRadius.mul(0.04));

    p.assign(vec3(x, y, z));
    v.assign(vec3(r4, r5, r6).sub(0.5).mul(params.initialSpeed));
  })().compute(count).setName('Initialize Particles');

  // UPDATE / COMPUTE SHADER ----------------------------------------------
  // This is the conceptual heart of the project:
  // state -> forces -> acceleration -> velocity -> position.
  const updateParticles = Fn(() => {
  const p = positionBuffer.element(instanceIndex);
  const v = velocityBuffer.element(instanceIndex);

  const dt = params.dt.mul(params.timeScale);
  const force = vec3(0.0).toVar();

  // 1) NÚCLEO HIPNÓTICO: viento + radial + vórtice, escalado por "energy"
  force.addAssign(params.wind.mul(params.windEnabled));

  const toAttractor = params.attractor.sub(p);
  const distance = max(toAttractor.length(), params.softening);
  const radialDirection = toAttractor.div(distance);
  const radialForce = radialDirection
    .mul(params.radialStrength)
    .div(distance.pow(2))
    .mul(params.radialEnabled);
  force.addAssign(radialForce);

  const zAxis = vec3(0.0, 0.0, 1.0);
  const tangent = zAxis.cross(radialDirection);
  force.addAssign(tangent.mul(params.vortexStrength).mul(params.vortexEnabled));

  // "energy" escala SOLO el núcleo hipnótico (viento+radial+vórtice).
  // Subir energy = subidón. Bajar energy = pasajes suaves.
  force.mulAssign(params.energy);

  // 2) MODO AGUDO / TUTTING: cuantiza la dirección de la fuerza en el plano XY
  // hacia la grilla angular más cercana, mezclado por quantizeAmount (0..1).
  const forceMag = max(force.xy.length(), 0.0001);
  const organicDir = force.xy.div(forceMag);

  const forceAngle = atan(force.y, force.x);
  const segmentAngle = float(Math.PI * 2).div(params.quantizeSegments);
  const snappedAngle = round(forceAngle.div(segmentAngle)).mul(segmentAngle);
  const snappedDir = vec2(cos(snappedAngle), sin(snappedAngle));

  const blendedDir = mix(organicDir, snappedDir, params.quantizeAmount);
  force.assign(vec3(blendedDir.mul(forceMag), force.z));

  // 3) DRAG (no afectado por "energy": actúa como freno natural del sistema)
  force.addAssign(v.mul(params.dragCoefficient).mul(params.dragEnabled).mul(-1.0));

  // INTEGRACIÓN --------------------------------------------------------
  v.addAssign(force.mul(dt));

  // 4) BOOM: impulso instantáneo, NO integrado con dt, NO persistente.
  const fromCenter = p;
  const boomDist = max(fromCenter.length(), params.softening);
  const boomDir = fromCenter.div(boomDist);
  v.addAssign(boomDir.mul(params.boomStrength).mul(params.boomPulse));

  const speed = v.length();
  If(speed.greaterThan(params.maxSpeed), () => {
    v.assign(v.normalize().mul(params.maxSpeed));
  });

  p.addAssign(v.mul(dt));

  const half = params.boundsSize.mul(0.5);
  p.assign(mod(p.add(half), params.boundsSize).sub(half));
})().compute(count).setName('Update Particles');

  // RENDER ---------------------------------------------------------------
  // Rendering does not recompute the physics. It consumes the GPU state.
  const material = new THREE.SpriteNodeMaterial({
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true
  });

  material.positionNode = positionBuffer.toAttribute();
  material.scaleNode = params.particleSize;

  material.colorNode = Fn(() => {
    const speed = velocityBuffer.toAttribute().length();
    const t = speed.div(params.maxSpeed).clamp(0.0, 1.0);
    const slow = color('#46a6ff');
    const fast = color('#ffb35a');
    return vec4(mix(slow, fast, t), 1.0);
  })();

  // Circular sprite mask, avoiding visible square planes.
  material.opacityNode = step(uv().xy.sub(0.5).length(), 0.5);

  const geometry = new THREE.PlaneGeometry(1, 1);
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.frustumCulled = false;
  scene.add(mesh);

  function reset() {
    renderer.compute(initParticles);
  }

  function stepSimulation() {
    renderer.compute(updateParticles);
  }

  function dispose() {
    geometry.dispose();
    material.dispose();
    scene.remove(mesh);
  }

  return {
    count,
    positionBuffer,
    velocityBuffer,
    reset,
    stepSimulation,
    dispose
  };
}
