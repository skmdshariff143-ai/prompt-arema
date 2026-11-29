import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { BastionAudio } from './audio';
import {
  createCourtyardEnvironment,
  createCrystalMonument,
  createEnemyModel,
  createGuardianModel,
  type CrystalRig,
  type EnemyArchetype,
  type EnemyRig,
  type GuardianRig,
} from './models';
import { createBastionTextures, type BastionTexturePack } from './textures';

export type BastionPhase = 'title' | 'playing' | 'paused' | 'victory' | 'gameover';
export type CameraPreset = 'tactical' | 'action' | 'orbit';

export interface BastionHudSnapshot {
  phase: BastionPhase;
  wave: number;
  totalWaves: number;
  crystalHp: number;
  crystalMaxHp: number;
  score: number;
  combo: number;
  enemiesRemaining: number;
  dashCooldownRatio: number;
  pulseCooldownRatio: number;
  cameraPreset: CameraPreset;
  muted: boolean;
  bannerText: string | null;
}

export interface BastionEngineLifecycle {
  onContextLost?: () => void;
  onContextRestored?: () => void;
}

export class WebGLUnavailableError extends Error {
  readonly code = 'WEBGL_UNAVAILABLE';

  constructor(message = 'WebGL graphics are unavailable in this browser or device.') {
    super(message);
    this.name = 'WebGLUnavailableError';
  }
}

interface EnemyEntity {
  id: number;
  type: EnemyArchetype;
  rig: EnemyRig;
  x: number;
  z: number;
  vx: number;
  vz: number;
  hp: number;
  maxHp: number;
  speed: number;
  attackRange: number;
  attackDamage: number;
  windupDuration: number;
  windupTimer: number;
  attackCooldown: number;
  hitFlashTimer: number;
  slowTimer: number;
  phaseOffset: number;
}

interface SparkParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scale: number;
  colorHex: number;
}

interface WaveBlueprint {
  scouts: number;
  wisps: number;
  golems: number;
  spawnInterval: number;
  label: string;
}

const WAVES: WaveBlueprint[] = [
  { scouts: 5, wisps: 0, golems: 0, spawnInterval: 1.55, label: 'Wave 1 · Scout Vanguard' },
  { scouts: 5, wisps: 3, golems: 0, spawnInterval: 1.35, label: 'Wave 2 · Arcane Flanking' },
  { scouts: 5, wisps: 3, golems: 2, spawnInterval: 1.25, label: 'Wave 3 · Iron Siege' },
  { scouts: 6, wisps: 4, golems: 3, spawnInterval: 1.1, label: 'Wave 4 · Bastion Finale' },
];

const ARENA_RADIUS = 14.5;
const CRYSTAL_RADIUS = 2.05;
const PARTICLE_POOL_SIZE = 72;

// Module-scope scratch allocations (zero GC inside animation loop)
const _moveVec = new THREE.Vector3();
const _camDesired = new THREE.Vector3();
const _camLook = new THREE.Vector3();
const _camLookCurrent = new THREE.Vector3(0, 1.8, 0);
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

function detectSoftwareWebGL(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const rendererStr = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
      if (/swiftshader|llvmpipe|softpipe|mesa offscreen|basic render driver/i.test(rendererStr)) {
        return true;
      }
    }
    const baseStr = String(gl.getParameter(gl.RENDERER) || '');
    return /swiftshader|llvmpipe|softpipe|mesa offscreen/i.test(baseStr);
  } catch {
    return false;
  }
}

export class CrystalBastionEngine {
  private container: HTMLElement;
  private onHudUpdate: (snapshot: BastionHudSnapshot) => void;
  private lifecycle: BastionEngineLifecycle;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private envTarget: THREE.WebGLRenderTarget;
  private textures: BastionTexturePack;
  private audio: BastionAudio;
  private isSoftwareGl: boolean;

  private guardian: GuardianRig;
  private crystal: CrystalRig;
  private particlesMesh: THREE.InstancedMesh;
  private particles: SparkParticle[] = [];

  private phase: BastionPhase = 'title';
  private cameraPreset: CameraPreset = 'tactical';

  // Player physics & combat state
  private playerX = 0;
  private playerZ = 5.4;
  private playerYaw = Math.PI;
  private attackTimer = 0;
  private attackCooldown = 0;
  private dashTimer = 0;
  private dashCooldown = 0;
  private dashDirX = 0;
  private dashDirZ = -1;
  private pulseCooldown = 0;
  private pulseAnimTimer = 0;
  private playerHitFlash = 0;

  // Game progression
  private waveIndex = 0;
  private crystalHp = 100;
  private readonly crystalMaxHp = 100;
  private crystalHitFlash = 0;
  private score = 0;
  private combo = 0;
  private comboTimer = 0;
  private bannerText: string | null = null;
  private bannerTimer = 0;

  // Wave spawner
  private spawnQueue: EnemyArchetype[] = [];
  private spawnTimer = 0;
  private nextEnemyId = 1;
  private enemies: EnemyEntity[] = [];

  // Tactile juice
  private hitstopTimer = 0;
  private shakeIntensity = 0;
  private elapsed = 0;

  // Input state (separated held vs edge-triggered + 120ms input buffer)
  private heldKeys = new Set<string>();
  private strikeBuffer = 0;
  private dashBuffer = 0;
  private pulseBuffer = 0;

  // Loop & lifecycle
  private disposed = false;
  private contextLost = false;
  private rafId: number | null = null;
  private softTimerId: number | null = null;
  private lastFrameMs = 0;
  private hudThrottleTimer = 0;
  private resizeObserver: ResizeObserver | null = null;

  constructor(
    container: HTMLElement,
    onHudUpdate: (snapshot: BastionHudSnapshot) => void,
    lifecycle: BastionEngineLifecycle = {}
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.lifecycle = lifecycle;

    // Probe WebGL support before instantiating Three.js or audio so failures leave zero leaks
    const probeCanvas = document.createElement('canvas');
    let probeGl: WebGLRenderingContext | WebGL2RenderingContext | null = null;
    try {
      probeGl =
        (probeCanvas.getContext('webgl2') as WebGL2RenderingContext | null) ||
        (probeCanvas.getContext('webgl') as WebGLRenderingContext | null) ||
        (probeCanvas.getContext('experimental-webgl') as WebGLRenderingContext | null);
    } catch {
      probeGl = null;
    }

    if (!probeGl) {
      throw new WebGLUnavailableError(
        'WebGL context creation is unavailable in this browser or device.'
      );
    }

    let softGl = false;
    try {
      const ext = probeGl.getExtension('WEBGL_debug_renderer_info');
      const rStr = ext ? String(probeGl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : '';
      softGl = /swiftshader|llvmpipe|softpipe|mesa offscreen/i.test(rStr);
    } catch {
      softGl = false;
    }

    this.audio = new BastionAudio();

    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: !softGl,
        powerPreference: 'high-performance',
        alpha: false,
      });
      if (!this.renderer.getContext()) {
        throw new WebGLUnavailableError('WebGL renderer context could not be initialized.');
      }
    } catch (err) {
      this.audio.dispose();
      throw err instanceof WebGLUnavailableError
        ? err
        : new WebGLUnavailableError(
            'Could not initialize 3D WebGL graphics in this browser.'
          );
    }

    this.isSoftwareGl = softGl || detectSoftwareWebGL(this.renderer);

    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    if (!this.isSoftwareGl) {
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);
    this.renderer.setSize(width, height, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.setAttribute('data-testid', 'crystal-bastion-canvas');
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(46, width / height, 0.25, 220);
    this.camera.position.set(0, 14, 19);
    this.camera.lookAt(0, 1.8, 0);

    // Procedural IBL environment via RoomEnvironment
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envTarget = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envTarget.texture;
    this.scene.environmentIntensity = 0.72;
    roomEnv.dispose();
    pmrem.dispose();

    // Procedural textures, environment, hero monument, and player guardian
    this.textures = createBastionTextures(this.renderer);
    createCourtyardEnvironment(this.scene, this.textures, this.isSoftwareGl);

    this.crystal = createCrystalMonument(
      this.isSoftwareGl,
      this.textures.contactShadow,
      !this.isSoftwareGl
    );
    this.scene.add(this.crystal.root);

    this.guardian = createGuardianModel(this.textures.contactShadow, !this.isSoftwareGl);
    this.guardian.root.position.set(this.playerX, 0, this.playerZ);
    this.guardian.root.rotation.y = this.playerYaw;
    this.scene.add(this.guardian.root);

    // Pooled spark/shard InstancedMesh
    const sparkGeo = new THREE.OctahedronGeometry(0.16, 0);
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particlesMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, PARTICLE_POOL_SIZE);
    this.particlesMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particlesMesh.frustumCulled = false;

    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.5,
        scale: 1,
        colorHex: 0x38bdf8,
      });
      _dummy.position.set(0, -50, 0);
      _dummy.scale.set(0.001, 0.001, 0.001);
      _dummy.updateMatrix();
      this.particlesMesh.setMatrixAt(i, _dummy.matrix);
      _color.setHex(0x38bdf8);
      this.particlesMesh.setColorAt(i, _color);
    }
    this.particlesMesh.instanceMatrix.needsUpdate = true;
    if (this.particlesMesh.instanceColor) this.particlesMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.particlesMesh);

    // Bind events, WebGL context recovery, & resize observer
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    window.addEventListener('resize', this.handleResize);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.renderer.domElement.addEventListener(
      'webglcontextrestored',
      this.handleContextRestored,
      false
    );

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(container);
    }

    this.emitHud();
    this.lastFrameMs = performance.now();
    this.scheduleNextFrame();
  }

  public startNewGame(): void {
    this.audio.unlock();
    this.clearEnemies();
    this.phase = 'playing';
    this.waveIndex = 0;
    this.crystalHp = this.crystalMaxHp;
    this.score = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.playerX = 0;
    this.playerZ = 5.4;
    this.playerYaw = Math.PI;
    this.attackTimer = 0;
    this.attackCooldown = 0;
    this.dashTimer = 0;
    this.dashCooldown = 0;
    this.pulseCooldown = 0;
    this.pulseAnimTimer = 0;
    this.hitstopTimer = 0;
    this.shakeIntensity = 0;
    this.strikeBuffer = 0;
    this.dashBuffer = 0;
    this.pulseBuffer = 0;
    this.guardian.root.position.set(this.playerX, 0, this.playerZ);
    this.guardian.root.rotation.y = this.playerYaw;
    this.loadWave(0);
    this.emitHud();
  }

  public togglePause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.heldKeys.clear();
      this.emitHud();
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      this.lastFrameMs = performance.now();
      this.emitHud();
    }
  }

  public setCameraPreset(preset: CameraPreset): void {
    this.cameraPreset = preset;
    this.emitHud();
  }

  public setMuted(muted: boolean): void {
    this.audio.setMuted(muted);
    this.emitHud();
  }

  public toggleMute(): void {
    this.setMuted(!this.audio.isMuted());
  }

  public triggerStrike(): void {
    this.audio.unlock();
    if (this.phase === 'title') {
      this.startNewGame();
      return;
    }
    if (this.phase === 'playing') {
      this.strikeBuffer = 0.14;
    }
  }

  public triggerDash(): void {
    this.audio.unlock();
    if (this.phase === 'playing') {
      this.dashBuffer = 0.14;
    }
  }

  public triggerPulse(): void {
    this.audio.unlock();
    if (this.phase === 'playing') {
      this.pulseBuffer = 0.14;
    }
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      e.preventDefault();
    }

    if (e.repeat) return;

    if (code === 'Escape') {
      if (this.phase === 'playing' || this.phase === 'paused') {
        this.togglePause();
      }
      return;
    }

    if (code === 'KeyM') {
      this.toggleMute();
      return;
    }

    if (this.phase === 'title' && (code === 'Enter' || code === 'Space')) {
      this.startNewGame();
      return;
    }

    if (this.phase !== 'playing') return;

    this.audio.unlock();
    this.heldKeys.add(code);

    if (code === 'Space') {
      this.strikeBuffer = 0.14;
    } else if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyK') {
      this.dashBuffer = 0.14;
    } else if (code === 'KeyE' || code === 'KeyJ') {
      this.pulseBuffer = 0.14;
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.heldKeys.delete(e.code);
  };

  private handleBlur = (): void => {
    this.heldKeys.clear();
  };

  private handleResize = (): void => {
    if (this.disposed) return;
    const width = Math.max(this.container.clientWidth, 320);
    const height = Math.max(this.container.clientHeight, 240);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  };

  private clearEnemies(): void {
    for (const enemy of this.enemies) {
      this.scene.remove(enemy.rig.root);
    }
    this.enemies = [];
    this.spawnQueue = [];
  }

  private loadWave(index: number): void {
    const bp = WAVES[index];
    if (!bp) return;
    this.waveIndex = index;
    const list: EnemyArchetype[] = [];
    for (let i = 0; i < bp.scouts; i++) list.push('scout');
    for (let i = 0; i < bp.wisps; i++) list.push('wisp');
    for (let i = 0; i < bp.golems; i++) list.push('golem');
    // Interleave deterministically so waves feel dynamic
    this.spawnQueue = [];
    let left = 0;
    let right = list.length - 1;
    while (left <= right) {
      this.spawnQueue.push(list[left++]);
      if (left <= right) this.spawnQueue.push(list[right--]);
    }
    this.spawnTimer = 0.55;
    this.bannerText = bp.label;
    this.bannerTimer = 2.4;
  }

  private spawnEnemy(type: EnemyArchetype): void {
    const angle = ((this.nextEnemyId * 1.97 + this.waveIndex * 0.8) % (Math.PI * 2));
    const spawnDist = ARENA_RADIUS + 0.6;
    const x = Math.cos(angle) * spawnDist;
    const z = Math.sin(angle) * spawnDist;

    const rig = createEnemyModel(type, this.textures.contactShadow, !this.isSoftwareGl);
    rig.root.position.set(x, 0, z);
    rig.root.rotation.y = Math.atan2(-x, -z);
    this.scene.add(rig.root);

    const stats =
      type === 'golem'
        ? { hp: 80, speed: 2.1, range: 3.1, dmg: 14, windup: 0.95 }
        : type === 'wisp'
          ? { hp: 38, speed: 3.55, range: 3.6, dmg: 8, windup: 0.72 }
          : { hp: 30, speed: 4.35, range: 2.75, dmg: 6, windup: 0.58 };

    this.enemies.push({
      id: this.nextEnemyId++,
      type,
      rig,
      x,
      z,
      vx: 0,
      vz: 0,
      hp: stats.hp,
      maxHp: stats.hp,
      speed: stats.speed,
      attackRange: stats.range,
      attackDamage: stats.dmg,
      windupDuration: stats.windup,
      windupTimer: 0,
      attackCooldown: 0.4,
      hitFlashTimer: 0,
      slowTimer: 0,
      phaseOffset: this.nextEnemyId * 1.1,
    });
  }

  private spawnSparks(x: number, y: number, z: number, colorHex: number, count: number): void {
    let spawned = 0;
    for (let i = 0; i < this.particles.length && spawned < count; i++) {
      const p = this.particles[i];
      if (p.active) continue;
      p.active = true;
      p.x = x;
      p.y = y;
      p.z = z;
      const angle = (spawned / count) * Math.PI * 2 + (i % 5) * 0.25;
      const spd = 2.6 + (i % 4) * 1.25;
      p.vx = Math.cos(angle) * spd;
      p.vy = 2.4 + (i % 3) * 1.3;
      p.vz = Math.sin(angle) * spd;
      p.life = 0;
      p.maxLife = 0.34 + (i % 3) * 0.08;
      p.scale = 0.75 + (i % 3) * 0.25;
      p.colorHex = colorHex;
      spawned++;
    }
  }

  private performStrike(): void {
    this.attackTimer = 0.22;
    this.attackCooldown = 0.32;
    this.audio.playSlash();

    const forwardX = Math.sin(this.playerYaw);
    const forwardZ = Math.cos(this.playerYaw);
    let hits = 0;

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      const dx = e.x - this.playerX;
      const dz = e.z - this.playerZ;
      const dist = Math.hypot(dx, dz);
      if (dist > 3.75) continue;

      const dot = dist > 0.01 ? (dx * forwardX + dz * forwardZ) / dist : 1;
      if (dot < -0.15 && dist > 1.7) continue;

      hits++;
      const dmg = 26 + Math.min(14, this.combo * 2);
      e.hp -= dmg;
      e.hitFlashTimer = 0.14;
      e.windupTimer = 0; // Interrupt enemy windup!
      const push = e.type === 'golem' ? 3.2 : 6.2;
      const nx = dist > 0.01 ? dx / dist : forwardX;
      const nz = dist > 0.01 ? dz / dist : forwardZ;
      e.vx += nx * push;
      e.vz += nz * push;

      this.spawnSparks(e.x, 1.15, e.z, 0x38bdf8, 8);

      if (e.hp <= 0) {
        this.defeatEnemy(i);
      }
    }

    if (hits > 0) {
      this.audio.playHeavyHit();
      this.hitstopTimer = 0.042;
      this.shakeIntensity = Math.min(0.45, this.shakeIntensity + 0.24);
    }
  }

  private performDash(): void {
    this.dashTimer = 0.16;
    this.dashCooldown = 1.65;
    this.dashDirX = Math.sin(this.playerYaw);
    this.dashDirZ = Math.cos(this.playerYaw);
    this.audio.playDash();
    this.spawnSparks(this.playerX, 0.7, this.playerZ, 0xf59e0b, 10);
  }

  private performPulse(): void {
    this.pulseCooldown = 5.2;
    this.pulseAnimTimer = 0.5;
    this.guardian.pulseRing.visible = true;
    this.audio.playPulse();
    this.shakeIntensity = Math.min(0.55, this.shakeIntensity + 0.32);

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      const dx = e.x - this.playerX;
      const dz = e.z - this.playerZ;
      const dist = Math.hypot(dx, dz);
      if (dist > 6.8) continue;

      e.slowTimer = 3.4;
      e.windupTimer = 0;
      e.hp -= 16;
      e.hitFlashTimer = 0.16;
      const nx = dist > 0.01 ? dx / dist : 0;
      const nz = dist > 0.01 ? dz / dist : 1;
      e.vx += nx * 7.5;
      e.vz += nz * 7.5;
      this.spawnSparks(e.x, 1.0, e.z, 0x38bdf8, 10);

      if (e.hp <= 0) {
        this.defeatEnemy(i);
      }
    }
  }

  private defeatEnemy(index: number): void {
    const e = this.enemies[index];
    this.scene.remove(e.rig.root);
    this.enemies.splice(index, 1);

    this.combo += 1;
    this.comboTimer = 4.2;
    const basePts = e.type === 'golem' ? 240 : e.type === 'wisp' ? 150 : 100;
    this.score += basePts + Math.min(180, (this.combo - 1) * 20);
    this.spawnSparks(e.x, 1.1, e.z, 0xfbbf24, 14);
  }

  private stepSimulation(dt: number): void {
    this.elapsed += dt;

    // Ambient crystal monument animation (always runs on title & playing)
    this.crystal.crystalCore.rotation.y += dt * 0.55;
    this.crystal.crystalCore.position.y = 2.75 + Math.sin(this.elapsed * 2.1) * 0.16;
    this.crystal.ringA.rotation.x += dt * 0.65;
    this.crystal.ringA.rotation.y += dt * 0.4;
    this.crystal.ringB.rotation.z -= dt * 0.8;
    this.crystal.ringB.rotation.y -= dt * 0.45;
    for (let i = 0; i < this.crystal.shards.length; i++) {
      const a = this.elapsed * 0.85 + (i * Math.PI) / 2;
      this.crystal.shards[i].position.set(
        Math.cos(a) * 2.15,
        2.4 + Math.sin(this.elapsed * 2.4 + i) * 0.25,
        Math.sin(a) * 2.15
      );
      this.crystal.shards[i].rotation.y = -a;
    }

    if (this.crystalHitFlash > 0) {
      this.crystalHitFlash = Math.max(0, this.crystalHitFlash - dt);
      this.crystal.setDamageFlash(this.crystalHitFlash > 0);
    }

    // Update particles even during title/victory/gameover
    this.updateParticles(dt);

    if (this.phase === 'title') {
      // Gentle atmospheric camera pan around the bastion courtyard
      const orbitA = this.elapsed * 0.18 + 0.35;
      _camDesired.set(Math.sin(orbitA) * 18.5, 11.2, Math.cos(orbitA) * 18.5);
      this.camera.position.lerp(_camDesired, 1 - Math.exp(-3.5 * dt));
      _camLook.set(0, 2.2, 0);
      _camLookCurrent.lerp(_camLook, 1 - Math.exp(-4 * dt));
      this.camera.lookAt(_camLookCurrent);

      // Subtle idle guardian breathing
      this.guardian.bodyGroup.position.y = Math.sin(this.elapsed * 2.6) * 0.04;
      return;
    }

    if (this.phase !== 'playing') {
      return;
    }

    if (this.bannerTimer > 0) {
      this.bannerTimer = Math.max(0, this.bannerTimer - dt);
      if (this.bannerTimer === 0) this.bannerText = null;
    }

    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - dt);
      if (this.comboTimer === 0) this.combo = 0;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.updateCamera(dt);
      return;
    }

    // Decrement timers & buffers
    this.attackTimer = Math.max(0, this.attackTimer - dt);
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    this.dashTimer = Math.max(0, this.dashTimer - dt);
    this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    this.pulseCooldown = Math.max(0, this.pulseCooldown - dt);
    this.strikeBuffer = Math.max(0, this.strikeBuffer - dt);
    this.dashBuffer = Math.max(0, this.dashBuffer - dt);
    this.pulseBuffer = Math.max(0, this.pulseBuffer - dt);
    if (this.playerHitFlash > 0) {
      this.playerHitFlash = Math.max(0, this.playerHitFlash - dt);
      this.guardian.setHitFlash(this.playerHitFlash > 0);
    }

    // Read movement input
    _moveVec.set(0, 0, 0);
    if (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp')) _moveVec.z -= 1;
    if (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown')) _moveVec.z += 1;
    if (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft')) _moveVec.x -= 1;
    if (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight')) _moveVec.x += 1;

    const moving = _moveVec.lengthSq() > 0;
    if (moving) {
      _moveVec.normalize();
      const targetYaw = Math.atan2(_moveVec.x, _moveVec.z);
      let diff = targetYaw - this.playerYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.playerYaw += diff * (1 - Math.exp(-16 * dt));
    }

    // Consume buffered edge-triggered actions
    if (this.dashBuffer > 0 && this.dashCooldown <= 0) {
      this.dashBuffer = 0;
      this.performDash();
    }
    if (this.pulseBuffer > 0 && this.pulseCooldown <= 0) {
      this.pulseBuffer = 0;
      this.performPulse();
    }
    if (this.strikeBuffer > 0 && this.attackCooldown <= 0) {
      this.strikeBuffer = 0;
      this.performStrike();
    }

    // Apply player velocity
    if (this.dashTimer > 0) {
      this.playerX += this.dashDirX * 19.5 * dt;
      this.playerZ += this.dashDirZ * 19.5 * dt;
    } else if (moving) {
      const speed = this.attackTimer > 0 ? 5.6 : 8.2;
      this.playerX += _moveVec.x * speed * dt;
      this.playerZ += _moveVec.z * speed * dt;
    }

    // Keep player inside stone courtyard & outside crystal plinth
    const pDist = Math.hypot(this.playerX, this.playerZ);
    if (pDist > ARENA_RADIUS) {
      this.playerX = (this.playerX / pDist) * ARENA_RADIUS;
      this.playerZ = (this.playerZ / pDist) * ARENA_RADIUS;
    } else if (pDist < CRYSTAL_RADIUS + 0.75 && pDist > 0.001) {
      this.playerX = (this.playerX / pDist) * (CRYSTAL_RADIUS + 0.75);
      this.playerZ = (this.playerZ / pDist) * (CRYSTAL_RADIUS + 0.75);
    }

    // Animate guardian rig (stride, squash/stretch, sword arc, pulse wave)
    this.guardian.root.position.set(this.playerX, 0, this.playerZ);
    this.guardian.root.rotation.y = this.playerYaw;

    const stride = moving ? Math.sin(this.elapsed * 13) * 0.42 : 0;
    this.guardian.leftLeg.rotation.x = stride;
    this.guardian.rightLeg.rotation.x = -stride;

    const dashStretch = this.dashTimer > 0 ? 1.18 : 1.0;
    const dashSquash = this.dashTimer > 0 ? 0.86 : 1.0;
    this.guardian.bodyGroup.scale.set(dashSquash, dashSquash, dashStretch);
    this.guardian.bodyGroup.position.y = moving
      ? Math.abs(Math.sin(this.elapsed * 13)) * 0.09
      : Math.sin(this.elapsed * 2.8) * 0.03;

    if (this.attackTimer > 0) {
      const t = 1 - this.attackTimer / 0.22;
      this.guardian.weaponPivot.rotation.y = -1.2 + t * 2.75;
      this.guardian.weaponPivot.rotation.x = 0.25;
    } else {
      this.guardian.weaponPivot.rotation.y *= Math.exp(-12 * dt);
      this.guardian.weaponPivot.rotation.x *= Math.exp(-12 * dt);
    }

    if (this.pulseAnimTimer > 0) {
      this.pulseAnimTimer = Math.max(0, this.pulseAnimTimer - dt);
      const prog = 1 - this.pulseAnimTimer / 0.5;
      const scale = 1 + prog * 6.5;
      this.guardian.pulseRing.scale.set(scale, scale, 1);
      const pMat = this.guardian.pulseRing.material as THREE.MeshBasicMaterial;
      pMat.opacity = (1 - prog) * 0.8;
      if (this.pulseAnimTimer === 0) {
        this.guardian.pulseRing.visible = false;
      }
    }

    // Wave spawning
    if (this.spawnQueue.length > 0) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        const nextType = this.spawnQueue.shift()!;
        this.spawnEnemy(nextType);
        this.spawnTimer = WAVES[this.waveIndex]?.spawnInterval ?? 1.25;
      }
    }

    // Update enemies
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.hitFlashTimer > 0) {
        e.hitFlashTimer = Math.max(0, e.hitFlashTimer - dt);
        e.rig.setHitFlash(e.hitFlashTimer > 0);
      }
      if (e.slowTimer > 0) {
        e.slowTimer = Math.max(0, e.slowTimer - dt);
      }
      if (e.attackCooldown > 0) {
        e.attackCooldown = Math.max(0, e.attackCooldown - dt);
      }

      // Apply knockback decay
      e.x += e.vx * dt;
      e.z += e.vz * dt;
      const decay = Math.exp(-8.5 * dt);
      e.vx *= decay;
      e.vz *= decay;

      const distToCrystal = Math.hypot(e.x, e.z);
      const speedMult = e.slowTimer > 0 ? 0.42 : 1.0;

      if (distToCrystal > e.attackRange) {
        e.windupTimer = 0;
        e.rig.telegraphMat.opacity = 0;
        const nx = -e.x / Math.max(distToCrystal, 0.01);
        const nz = -e.z / Math.max(distToCrystal, 0.01);
        e.x += nx * e.speed * speedMult * dt;
        e.z += nz * e.speed * speedMult * dt;
        e.rig.root.rotation.y = Math.atan2(nx, nz);
      } else {
        // In crystal attack range: telegraph windup then strike
        e.rig.root.rotation.y = Math.atan2(-e.x, -e.z);
        if (e.attackCooldown <= 0) {
          e.windupTimer += dt * speedMult;
          const progress = Math.min(1, e.windupTimer / e.windupDuration);
          e.rig.telegraphMat.opacity = 0.25 + progress * 0.65;
          const ringScale = 0.7 + progress * 0.45;
          e.rig.telegraphRing.scale.set(ringScale, ringScale, 1);

          if (e.windupTimer >= e.windupDuration) {
            e.windupTimer = 0;
            e.attackCooldown = 1.35;
            e.rig.telegraphMat.opacity = 0;
            this.damageCrystal(e.attackDamage);
            this.spawnSparks(e.x * 0.45, 1.5, e.z * 0.45, 0xf43f5e, 10);
          }
        } else {
          e.rig.telegraphMat.opacity = 0;
        }
      }

      // Keep enemy outside crystal plinth
      const clampedDist = Math.hypot(e.x, e.z);
      if (clampedDist < CRYSTAL_RADIUS + 0.65 && clampedDist > 0.001) {
        e.x = (e.x / clampedDist) * (CRYSTAL_RADIUS + 0.65);
        e.z = (e.z / clampedDist) * (CRYSTAL_RADIUS + 0.65);
      }

      e.rig.root.position.set(e.x, 0, e.z);
      if (e.type === 'wisp') {
        e.rig.visualGroup.position.y = Math.sin(this.elapsed * 4 + e.phaseOffset) * 0.22;
        e.rig.visualGroup.rotation.y = this.elapsed * 2.1;
      } else {
        e.rig.visualGroup.position.y = Math.abs(Math.sin(this.elapsed * 7 + e.phaseOffset)) * 0.08;
      }
    }

    // Check wave completion / victory
    if (this.spawnQueue.length === 0 && this.enemies.length === 0) {
      if (this.waveIndex + 1 < WAVES.length) {
        this.score += 350;
        this.audio.playWaveClear();
        this.loadWave(this.waveIndex + 1);
      } else {
        this.score += Math.round(this.crystalHp * 10);
        this.phase = 'victory';
        this.audio.playVictory();
        this.bannerText = null;
        this.emitHud();
      }
    }

    this.updateCamera(dt);
  }

  private damageCrystal(amount: number): void {
    this.crystalHp = Math.max(0, this.crystalHp - amount);
    this.crystalHitFlash = 0.22;
    this.crystal.setDamageFlash(true);
    this.shakeIntensity = Math.min(0.65, this.shakeIntensity + 0.36);
    this.audio.playCrystalHit();

    if (this.crystalHp <= 0) {
      this.phase = 'gameover';
      this.audio.playGameOver();
      this.emitHud();
    }
  }

  private updateParticles(dt: number): void {
    let dirty = false;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      dirty = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _dummy.position.set(0, -50, 0);
        _dummy.scale.set(0.001, 0.001, 0.001);
        _dummy.updateMatrix();
        this.particlesMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }

      p.vy -= 9.5 * dt;
      p.x += p.vx * dt;
      p.y = Math.max(0.1, p.y + p.vy * dt);
      p.z += p.vz * dt;

      const t = 1 - p.life / p.maxLife;
      const s = Math.max(0.01, p.scale * t);
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(p.life * 8, p.life * 5, 0);
      _dummy.scale.set(s, s, s);
      _dummy.updateMatrix();
      this.particlesMesh.setMatrixAt(i, _dummy.matrix);
      _color.setHex(p.colorHex);
      this.particlesMesh.setColorAt(i, _color);
    }

    if (dirty) {
      this.particlesMesh.instanceMatrix.needsUpdate = true;
      if (this.particlesMesh.instanceColor) {
        this.particlesMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  private updateCamera(dt: number): void {
    if (this.cameraPreset === 'tactical') {
      _camDesired.set(this.playerX * 0.42, 16.5, this.playerZ * 0.42 + 16.5);
      _camLook.set(this.playerX * 0.35, 1.3, this.playerZ * 0.35);
    } else if (this.cameraPreset === 'action') {
      _camDesired.set(this.playerX * 0.78, 9.2, this.playerZ * 0.78 + 11.4);
      _camLook.set(this.playerX * 0.65, 1.45, this.playerZ * 0.65 - 1.2);
    } else {
      const a = this.elapsed * 0.22;
      _camDesired.set(Math.sin(a) * 20.5, 13.5, Math.cos(a) * 20.5);
      _camLook.set(0, 1.8, 0);
    }

    const damp = 1 - Math.exp(-6.5 * dt);
    this.camera.position.lerp(_camDesired, damp);
    _camLookCurrent.lerp(_camLook, damp);

    if (this.shakeIntensity > 0.005) {
      const s = this.shakeIntensity;
      this.camera.position.x += Math.sin(this.elapsed * 65) * s;
      this.camera.position.y += Math.cos(this.elapsed * 58) * s * 0.7;
      this.shakeIntensity *= Math.exp(-10 * dt);
    } else {
      this.shakeIntensity = 0;
    }

    this.camera.lookAt(_camLookCurrent);
  }

  private emitHud(): void {
    this.onHudUpdate({
      phase: this.phase,
      wave: this.waveIndex + 1,
      totalWaves: WAVES.length,
      crystalHp: Math.round(this.crystalHp),
      crystalMaxHp: this.crystalMaxHp,
      score: this.score,
      combo: this.combo,
      enemiesRemaining: this.enemies.length + this.spawnQueue.length,
      dashCooldownRatio: Math.max(0, Math.min(1, this.dashCooldown / 1.65)),
      pulseCooldownRatio: Math.max(0, Math.min(1, this.pulseCooldown / 5.2)),
      cameraPreset: this.cameraPreset,
      muted: this.audio.isMuted(),
      bannerText: this.bannerText,
    });
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
    this.heldKeys.clear();
    this.strikeBuffer = 0;
    this.dashBuffer = 0;
    this.pulseBuffer = 0;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.softTimerId !== null) {
      clearTimeout(this.softTimerId);
      this.softTimerId = null;
    }
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.emitHud();
    }
    this.lifecycle.onContextLost?.();
  };

  private handleContextRestored = (): void => {
    if (this.disposed) return;
    this.contextLost = false;
    this.lastFrameMs = performance.now();
    this.lifecycle.onContextRestored?.();
    this.scheduleNextFrame();
  };

  private afterDraw(fn: () => void): void {
    if (this.disposed || this.contextLost) return;
    if (!this.isSoftwareGl) {
      this.rafId = requestAnimationFrame(fn);
      return;
    }

    const gl = this.renderer.getContext();
    const isWebGL2 =
      typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
    if (!isWebGL2) {
      this.softTimerId = window.setTimeout(fn, 80);
      return;
    }

    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    if (!sync) {
      this.softTimerId = window.setTimeout(fn, 80);
      return;
    }

    const poll = () => {
      if (this.disposed || this.contextLost) {
        gl.deleteSync(sync);
        return;
      }
      const status = gl.clientWaitSync(sync, 0, 0);
      if (status === gl.ALREADY_SIGNALED || status === gl.CONDITION_SATISFIED) {
        gl.deleteSync(sync);
        this.softTimerId = window.setTimeout(fn, 80);
      } else {
        this.softTimerId = window.setTimeout(poll, 16);
      }
    };
    this.softTimerId = window.setTimeout(poll, 16);
  }

  private scheduleNextFrame(): void {
    if (this.disposed || this.contextLost) return;
    this.afterDraw(this.tick);
  }

  private tick = (): void => {
    if (this.disposed || this.contextLost) return;

    const now = performance.now();
    const rawDt = Math.max(0.001, (now - this.lastFrameMs) / 1000);
    this.lastFrameMs = now;
    const dt = Math.min(rawDt, 0.05);

    this.stepSimulation(dt);
    this.renderer.render(this.scene, this.camera);

    this.hudThrottleTimer += dt;
    if (this.hudThrottleTimer >= 0.08) {
      this.hudThrottleTimer = 0;
      this.emitHud();
    }

    this.scheduleNextFrame();
  };

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.heldKeys.clear();
    this.strikeBuffer = 0;
    this.dashBuffer = 0;
    this.pulseBuffer = 0;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.softTimerId !== null) {
      clearTimeout(this.softTimerId);
      this.softTimerId = null;
    }
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    window.removeEventListener('resize', this.handleResize);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost, false);
    this.renderer.domElement.removeEventListener(
      'webglcontextrestored',
      this.handleContextRestored,
      false
    );
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    this.audio.dispose();
    this.textures.dispose();
    this.envTarget.dispose();
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
