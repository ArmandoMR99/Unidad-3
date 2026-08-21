import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import WebGPU from 'three/addons/capabilities/WebGPU.js';
import './styles.css';

import { createParameters } from './simulation/parameters.js';
import { createSimulation } from './simulation/createSimulation.js';
import { createLabPanel } from './ui/labPanel.js';

const PARTICLE_COUNT = 131072;

async function main() {
  const mount = document.querySelector('#app');

  if (!WebGPU.isAvailable()) {
    mount.appendChild(WebGPU.getErrorMessage());
    throw new Error('Este proyecto requiere WebGPU para ejecutar compute shaders.');
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#050607');

  const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.05, 100);
  camera.position.set(0, 0, 11);

  const renderer = new THREE.WebGPURenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  renderer.autoClear = false;
  mount.appendChild(renderer.domElement);
  await renderer.init();

  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.enableDamping = true;
  orbit.target.set(0, 0, 0);

  const params = createParameters();
  
  params.particleSize.value = 0.015;
  params.dragCoefficient.value = 0.18;
  params.curlStrength.value = 2.0;

  const simulation = createSimulation({ renderer, scene, params, count: PARTICLE_COUNT });

  const fadeMaterial = new THREE.MeshBasicMaterial({
    color: 0x050607,
    transparent: true,
    opacity: 0.18,
    depthWrite: false
  });
  const fadePlane = new THREE.Mesh(new THREE.PlaneGeometry(100, 100), fadeMaterial);
  fadePlane.position.z = -0.5;
  scene.add(fadePlane);

  const attractorHelper = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 16, 12),
    new THREE.MeshBasicMaterial({ color: '#ffffff' })
  );
  scene.add(attractorHelper);
  const axes = new THREE.AxesHelper(1.5);
  scene.add(axes);

  const pointerNdc = new THREE.Vector2();
  const raycaster = new THREE.Raycaster();
  const interactionPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const hit = new THREE.Vector3();

  addEventListener('pointermove', (event) => {
    pointerNdc.x = (event.clientX / innerWidth) * 2 - 1;
    pointerNdc.y = -(event.clientY / innerHeight) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);
    if (raycaster.ray.intersectPlane(interactionPlane, hit)) {
      params.attractor.value.copy(hit);
      attractorHelper.position.copy(hit);
    }
  });

  let paused = false;
  let mode = 'LAB';
  let panel;

  // Objetivos de interpolación suave
  const targets = {
    curlStrength: params.curlStrength.value,
    curlFrequency: params.curlFrequency.value,
    dragCoefficient: params.dragCoefficient.value,
    particleSize: params.particleSize.value,
    radialStrength: params.radialStrength.value,
    pulseStrength: params.pulseStrength.value,
    jitterStrength: params.jitterStrength.value,
    vortexStrength: params.vortexStrength.value
  };

  // Objetivos de Color
  const targetColorSlow = new THREE.Color('#222222');
  const targetColorFast = new THREE.Color('#ffffff');

  const applyPreset = (id) => {
    params.radialEnabled.value = 1;
    params.dragEnabled.value = 1;
    params.curlEnabled.value = 1;
    params.pulseEnabled.value = 1;
    params.jitterEnabled.value = 1;

    // Si volvemos a los actos principales, restauramos los colores originales
    if (id === 'act1' || id === 'act2' || id === 'act3' || id === 'act4') {
      targetColorSlow.set('#222222');
      targetColorFast.set('#ffffff');
      targets.vortexStrength = 0.0; // Apaga el vórtice extra por defecto
    }

    if (id === 'act1') {
      targets.radialStrength = 2.5;
      targets.curlStrength = 1.5;
      targets.curlFrequency = 0.4;
      targets.dragCoefficient = 0.2;
      targets.particleSize = 0.015;
      targets.pulseStrength = 0.5;
      targets.jitterStrength = 0.1;
    } else if (id === 'act2') {
      targets.radialStrength = 1.0;
      targets.curlStrength = 6.0;
      targets.curlFrequency = 0.8;
      targets.dragCoefficient = 0.12;
      targets.particleSize = 0.012;
      targets.pulseStrength = 2.5;
      targets.jitterStrength = 0.5;
    } else if (id === 'act3') {
      targets.radialStrength = -0.5;
      targets.curlStrength = 12.0;
      targets.curlFrequency = 1.5;
      targets.dragCoefficient = 0.08;
      targets.particleSize = 0.01;
      targets.pulseStrength = 5.0;
      targets.jitterStrength = 1.5;
    } else if (id === 'act4') {
      targets.radialStrength = -6.0;
      targets.curlStrength = 22.0;
      targets.curlFrequency = 2.2;
      targets.dragCoefficient = 0.03;
      targets.particleSize = 0.008;
      targets.pulseStrength = 8.0;
      targets.jitterStrength = 3.5;
    } 
    panel?.refresh();
  };

  const setMode = (next) => {
    mode = next;
    const lab = mode === 'LAB';
    panel.setVisible(lab);
    axes.visible = lab;
    attractorHelper.visible = lab;
    hud.innerHTML = lab
        ? '<strong>LAB</strong> · P: performance'
        : '<strong>PERFORMANCE</strong> · P: lab · Q, W, E, R, T: actos · Y: Modulador Vórtice · Espacio: Clímax';
  };

  panel = createLabPanel({
    params,
    onReset: () => simulation.reset(),
    onPreset: applyPreset,
    onModeChange: () => setMode(mode === 'LAB' ? 'PERFORMANCE' : 'LAB'),
    onPauseChange: () => paused = !paused
  });

  const hud = document.createElement('div');
  hud.className = 'hud';
  document.body.append(hud);
  setMode('LAB');

  addEventListener('keydown', (event) => {
    if (event.repeat) return;
    if (event.code === 'KeyP') setMode(mode === 'LAB' ? 'PERFORMANCE' : 'LAB');
    if (event.code === 'KeyN') simulation.reset(); 

    if (event.code === 'KeyQ') applyPreset('act1');
    if (event.code === 'KeyW') applyPreset('act2');
    if (event.code === 'KeyE') applyPreset('act3');
    if (event.code === 'KeyR') applyPreset('act4');

    // ACTO V: Transformación a la estética de Crush
    if (event.code === 'KeyT') {
      params.radialEnabled.value = 1;
      targets.radialStrength = 1.5;
      params.curlEnabled.value = 1;
      targets.curlStrength = 15.0;
      targets.curlFrequency = 0.6;
      targets.dragCoefficient = 0.12;
      targets.pulseStrength = 2.0;
      
      // Cambio de paleta: Azul Naval profundo a Dorado Iridiscente
      targetColorSlow.set('#0d2340'); 
      targetColorFast.set('#d4af37'); 
    }

    // MODULADOR EXTRA PARA MOMENTOS LARGOS: Vórtice Toggle
    if (event.code === 'KeyY') {
      params.vortexEnabled.value = 1;
      // Alterna entre 0 y 3.5 para crear una rotación global
      targets.vortexStrength = targets.vortexStrength === 0.0 ? 3.5 : 0.0; 
    }

    if (event.code === 'Space') {
      event.preventDefault();
      params.radialEnabled.value = 1;
      targets.radialStrength = -8.0;
      targets.curlStrength = 30.0;
      targets.jitterStrength = 5.0;
    }
  });

  addEventListener('keyup', (event) => {
    if (event.code === 'Space') {
      targets.radialStrength = -2.0;
      targets.curlStrength = 12.0;
      targets.jitterStrength = 1.5;
    }
  });

  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  });

  simulation.reset();

  renderer.setAnimationLoop(() => {
    const elapsedTime = performance.now() / 1000.0;
    params.time.value = elapsedTime; 

    const microVariation = Math.sin(elapsedTime * 0.5) * 0.8;

    // LERP de fuerzas físicas
    params.curlStrength.value += ((targets.curlStrength + microVariation) - params.curlStrength.value) * 0.03;
    params.curlFrequency.value += (targets.curlFrequency - params.curlFrequency.value) * 0.03;
    params.dragCoefficient.value += (targets.dragCoefficient - params.dragCoefficient.value) * 0.03;
    params.particleSize.value += (targets.particleSize - params.particleSize.value) * 0.03;
    params.radialStrength.value += (targets.radialStrength - params.radialStrength.value) * 0.03;
    params.pulseStrength.value += (targets.pulseStrength - params.pulseStrength.value) * 0.03;
    params.jitterStrength.value += (targets.jitterStrength - params.jitterStrength.value) * 0.03;
    params.vortexStrength.value += (targets.vortexStrength - params.vortexStrength.value) * 0.03;

    // LERP de Color Dinámico
    params.colorSlow.value.lerp(targetColorSlow, 0.03);
    params.colorFast.value.lerp(targetColorFast, 0.03);

    renderer.render(fadePlane, camera);

    if (!paused) simulation.stepSimulation();
    orbit.update();
    renderer.render(scene, camera);
  });
}

main().catch((error) => {
  console.error(error);
  const pre = document.createElement('pre');
  pre.style.cssText = 'position:fixed;inset:16px;white-space:pre-wrap;color:#fff;z-index:50';
  pre.textContent = String(error?.stack || error);
  document.body.append(pre);
});