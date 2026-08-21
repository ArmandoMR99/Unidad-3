import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';

// Uniforms are CPU-side values that TSL exposes to the GPU.
// Changing .value does not rebuild the compute shader.
export function createParameters() {
  return {
    dt: uniform(1 / 60),
    timeScale: uniform(1.0),
    initialSpeed: uniform(0.35),
    maxSpeed: uniform(5.0),
    boundsSize: uniform(10.0),
    particleSize: uniform(0.035),

    windEnabled: uniform(0.0),
    wind: uniform(new THREE.Vector3(0.0, 0.0, 0.0)),

    radialEnabled: uniform(1.0),
    attractor: uniform(new THREE.Vector3(0.0, 0.0, 0.0)),
    radialStrength: uniform(2.2),
    softening: uniform(0.35),

    vortexEnabled: uniform(1.0),
    vortexStrength: uniform(1.4),

    dragEnabled: uniform(1.0),
    dragCoefficient: uniform(0.12),

    // --- NUEVO: control macro de intensidad ("subidón" / "suave") ---
    energy: uniform(1.0), // 0 = casi apagado, 1 = estado normal, >1 = subidón

    // --- NUEVO: modo agudo / tutting, parcialmente cuantizado ---
    quantizeAmount: uniform(0.0), // 0 = orgánico, 1 = totalmente cuantizado
    quantizeSegments: uniform(8.0), // nº de direcciones de la grilla angular

    // --- NUEVO: boom, impulso instantáneo no persistente ---
    boomStrength: uniform(4.0),
    boomPulse: uniform(0.0) // 0 en reposo; se pone en 1 por un solo frame al disparar
  };
}
