import * as THREE from 'three/webgpu';
import {
  Fn,
  If,
  instanceIndex,
  instancedArray,
  max,
  mix,
  mod,
  step,
  uint,
  uv,
  vec3,
  vec4,
  sin,
  cos,
  hash
} from 'three/tsl';

export function createSimulation({ renderer, scene, params, count = 131072 }) {
  const positionBuffer = instancedArray(count, 'vec3');
  const velocityBuffer = instancedArray(count, 'vec3');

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

    p.assign(vec3(r1, r2, r3).sub(0.5).mul(params.boundsSize.mul(0.45)));
    v.assign(vec3(r4, r5, r6).sub(0.5).mul(params.initialSpeed));
  })().compute(count).setName('Initialize Particles');

  const updateParticles = Fn(() => {
    const p = positionBuffer.element(instanceIndex);
    const v = velocityBuffer.element(instanceIndex);

    const dt = params.dt.mul(params.timeScale);
    const force = vec3(0.0).toVar();

    // 1) CONSTANT / WIND FORCE
    force.addAssign(params.wind.mul(params.windEnabled));

    // 2) RADIAL FORCE
    const toAttractor = params.attractor.sub(p);
    const distance = max(toAttractor.length(), params.softening);
    const radialDirection = toAttractor.div(distance);
    const radialForce = radialDirection
      .mul(params.radialStrength)
      .div(distance.pow(2))
      .mul(params.radialEnabled);
    force.addAssign(radialForce);

    // 3) VORTEX FORCE
    const zAxis = vec3(0.0, 0.0, 1.0);
    const tangent = zAxis.cross(radialDirection);
    force.addAssign(tangent.mul(params.vortexStrength).mul(params.vortexEnabled));

    // 4) LINEAR DRAG
    force.addAssign(v.mul(params.dragCoefficient).mul(params.dragEnabled).mul(-1.0));

    // 5) CURL NOISE
    const t = params.time.mul(params.curlSpeed);
    const nx = sin(p.y.mul(params.curlFrequency).add(t));
    const ny = cos(p.x.mul(params.curlFrequency).add(t));
    const curlForce = vec3(nx, ny, 0.0).mul(params.curlStrength).mul(params.curlEnabled);
    force.addAssign(curlForce);

    // 6) PULSO RÍTMICO
    const pulseWave = sin(params.time.mul(params.pulseFrequency)).mul(params.pulseStrength);
    const pulseForce = radialDirection.mul(pulseWave).mul(params.pulseEnabled);
    force.addAssign(pulseForce);

    // 7) DISPERSIÓN CAÓTICA / JITTER
    const jx = hash(instanceIndex.add(uint(17))).sub(0.5);
    const jy = hash(instanceIndex.add(uint(31))).sub(0.5);
    const jitterForce = vec3(jx, jy, 0.0).mul(params.jitterStrength).mul(params.jitterEnabled);
    force.addAssign(jitterForce);

    // INTEGRATION 
    v.addAssign(force.mul(dt));

    const speed = v.length();
    If(speed.greaterThan(params.maxSpeed), () => {
      v.assign(v.normalize().mul(params.maxSpeed));
    });

    p.addAssign(v.mul(dt));

    const half = params.boundsSize.mul(0.5);
    p.assign(mod(p.add(half), params.boundsSize).sub(half));
  })().compute(count).setName('Update Particles');

  const material = new THREE.SpriteNodeMaterial({
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true
  });

  material.positionNode = positionBuffer.toAttribute();
  material.scaleNode = params.particleSize.mul(2.5);

  // Colores aleatorios acotados (sin blanco) que transicionan a dorado con 'T'
  material.colorNode = Fn(() => {
    const r = hash(instanceIndex.add(uint(13)));
    const g = hash(instanceIndex.add(uint(37)));
    const b = hash(instanceIndex.add(uint(73)));
    
    // Escala y desplazamiento para evitar el blanco puro y los oscuros extremos
    const randomColor = vec3(r, g, b).mul(0.6).add(0.2);

    const baseColor = mix(randomColor, params.goldColor, params.goldFactor);

    const speed = velocityBuffer.toAttribute().length();
    const sc = speed.div(params.maxSpeed).clamp(0.0, 1.0);
    const mult = mix(0.5, 2.0, sc);

    return vec4(baseColor.x.mul(mult), baseColor.y.mul(mult), baseColor.z.mul(mult), 1.0);
  })();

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