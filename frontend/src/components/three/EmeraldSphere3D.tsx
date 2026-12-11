import React, { Component, Suspense, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Float, MeshDistortMaterial, Sparkles } from '@react-three/drei';
import type * as THREE from 'three';

function AnimatedEmeraldOrb() {
  const meshRef = useRef<THREE.Mesh>(null);

  useFrame((state) => {
    if (!meshRef.current) return;
    meshRef.current.rotation.y = state.clock.elapsedTime * 0.25;
    meshRef.current.rotation.x = Math.sin(state.clock.elapsedTime * 0.2) * 0.15;
  });

  return (
    <Float speed={2.2} rotationIntensity={0.6} floatIntensity={1.2}>
      <mesh ref={meshRef} scale={1.7}>
        <icosahedronGeometry args={[1, 4]} />
        <MeshDistortMaterial
          color="#059669"
          emissive="#064E3B"
          emissiveIntensity={0.45}
          roughness={0.15}
          metalness={0.35}
          distort={0.32}
          speed={1.8}
        />
      </mesh>
    </Float>
  );
}

class WebGLErrorBoundary extends Component<
  { children: React.ReactNode; fallback: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

export const EmeraldSphere3D: React.FC<{ className?: string }> = ({ className = '' }) => {
  const fallback = (
    <div
      className={`flex items-center justify-center rounded-full bg-gradient-to-br from-emerald-500/30 to-emerald-900/40 blur-sm ${className}`}
      aria-hidden="true"
    />
  );

  if (typeof window === 'undefined' || !window.WebGLRenderingContext) {
    return fallback;
  }

  return (
    <WebGLErrorBoundary fallback={fallback}>
      <div className={`pointer-events-none ${className}`} aria-hidden="true">
        <Canvas camera={{ position: [0, 0, 4.5], fov: 45 }} dpr={[1, 1.5]}>
          <ambientLight intensity={0.7} />
          <directionalLight position={[4, 5, 4]} intensity={1.6} color="#a7f3d0" />
          <pointLight position={[-4, -3, -2]} intensity={0.9} color="#059669" />
          <Suspense fallback={null}>
            <AnimatedEmeraldOrb />
            <Sparkles count={45} scale={5} size={2.2} speed={0.4} color="#34d399" />
          </Suspense>
        </Canvas>
      </div>
    </WebGLErrorBoundary>
  );
};
