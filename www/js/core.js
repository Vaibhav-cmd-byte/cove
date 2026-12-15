// Core: renderer, scene, camera, shared colours and shader uniforms, and the sound engine.
import * as THREE from 'three';
import { Sound } from './audio.js';

export const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .85;
renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
document.body.prepend(renderer.domElement);
export const scene = new THREE.Scene();
export const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, .3, 6000);
export const HOR = new THREE.Color(.60, .68, .72), ZEN = new THREE.Color(.20, .36, .58), SUNC = new THREE.Color(1, .9, .74);
export const SUN = new THREE.Vector3(.32, .27, -.9).normalize();
scene.fog = new THREE.FogExp2(HOR.clone(), .0023);
export const timeU = { value: 0 }, cloudsU = { value: 1 }, bedTintU = { value: 1 }, nightU = { value: 0 }, bioU = { value: 0 }, rainU = { value: 0 }, mistU = { value: 0 };
// fog density shared by the scene fog and the water shader
export const fogDU = { value: .0023 };

export const GLSL_NOISE = `
float hs(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}
`;

export const sound = new Sound();
