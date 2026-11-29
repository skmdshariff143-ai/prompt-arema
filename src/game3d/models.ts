import * as THREE from 'three';
import type { BastionTexturePack } from './textures';

export type EnemyArchetype = 'scout' | 'golem' | 'wisp';

export interface GuardianRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  weaponPivot: THREE.Group;
  shieldGroup: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  pulseRing: THREE.Mesh;
  hitFlashMaterials: THREE.MeshStandardMaterial[];
  setHitFlash: (active: boolean) => void;
}

export interface CrystalRig {
  root: THREE.Group;
  crystalCore: THREE.Mesh;
  ringA: THREE.Mesh;
  ringB: THREE.Mesh;
  shards: THREE.Mesh[];
  coreLight: THREE.PointLight;
  setDamageFlash: (active: boolean) => void;
}

export interface EnemyRig {
  root: THREE.Group;
  visualGroup: THREE.Group;
  telegraphRing: THREE.Mesh;
  telegraphMat: THREE.MeshBasicMaterial;
  hitFlashMaterials: THREE.MeshStandardMaterial[];
  setHitFlash: (active: boolean) => void;
}

function createContactShadowMesh(shadowTex: THREE.CanvasTexture, radius: number): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(radius * 2, radius * 2);
  const mat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.03;
  return mesh;
}

export function createGuardianModel(
  shadowTex: THREE.CanvasTexture,
  castShadow: boolean
): GuardianRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const hitFlashMaterials: THREE.MeshStandardMaterial[] = [];

  const armorMat = new THREE.MeshStandardMaterial({
    color: 0x0f766e,
    roughness: 0.38,
    metalness: 0.55,
  });
  const darkSteelMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.52,
    metalness: 0.65,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.28,
    metalness: 0.85,
  });
  const capeMat = new THREE.MeshStandardMaterial({
    color: 0x1e3a5f,
    roughness: 0.85,
    metalness: 0.05,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.4,
    roughness: 0.2,
    metalness: 0.1,
  });
  const bladeMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.45,
    roughness: 0.2,
    metalness: 0.9,
  });

  hitFlashMaterials.push(armorMat, darkSteelMat, brassMat, capeMat);

  // Contact shadow flush on ground
  root.add(createContactShadowMesh(shadowTex, 1.05));

  // Legs (pivoted near hip for stride animation, bottom touches y=0)
  const legGeo = new THREE.BoxGeometry(0.28, 0.72, 0.32);
  const leftLeg = new THREE.Mesh(legGeo, darkSteelMat);
  leftLeg.position.set(-0.22, 0.36, 0);
  leftLeg.castShadow = castShadow;
  bodyGroup.add(leftLeg);

  const rightLeg = new THREE.Mesh(legGeo, darkSteelMat);
  rightLeg.position.set(0.22, 0.36, 0);
  rightLeg.castShadow = castShadow;
  bodyGroup.add(rightLeg);

  // Beveled torso cuirass via ExtrudeGeometry
  const torsoShape = new THREE.Shape();
  torsoShape.moveTo(-0.42, 0);
  torsoShape.lineTo(0.42, 0);
  torsoShape.lineTo(0.52, 0.88);
  torsoShape.lineTo(0, 1.02);
  torsoShape.lineTo(-0.52, 0.88);
  torsoShape.closePath();

  const torsoGeo = new THREE.ExtrudeGeometry(torsoShape, {
    depth: 0.42,
    bevelEnabled: true,
    bevelThickness: 0.07,
    bevelSize: 0.05,
    bevelSegments: 2,
  });
  torsoGeo.center();
  const torso = new THREE.Mesh(torsoGeo, armorMat);
  torso.position.set(0, 1.18, 0);
  torso.castShadow = castShadow;
  bodyGroup.add(torso);

  // Brass chest emblem
  const emblem = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), brassMat);
  emblem.position.set(0, 1.24, 0.29);
  emblem.scale.set(0.9, 1.2, 0.5);
  bodyGroup.add(emblem);

  // Matte woven cloak
  const cloak = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.05, 0.08), capeMat);
  cloak.position.set(0, 1.05, -0.32);
  cloak.rotation.x = 0.14;
  cloak.castShadow = castShadow;
  bodyGroup.add(cloak);

  // Shoulder pauldrons
  const pauldronGeo = new THREE.SphereGeometry(0.26, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.65);
  const leftPauldron = new THREE.Mesh(pauldronGeo, brassMat);
  leftPauldron.position.set(-0.58, 1.48, 0);
  leftPauldron.rotation.z = 0.28;
  leftPauldron.castShadow = castShadow;
  bodyGroup.add(leftPauldron);

  const rightPauldron = new THREE.Mesh(pauldronGeo, brassMat);
  rightPauldron.position.set(0.58, 1.48, 0);
  rightPauldron.rotation.z = -0.28;
  rightPauldron.castShadow = castShadow;
  bodyGroup.add(rightPauldron);

  // Helm + emissive visor + crest
  const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.48, 8), armorMat);
  helm.position.set(0, 1.92, 0);
  helm.castShadow = castShadow;
  bodyGroup.add(helm);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.11, 0.24), visorMat);
  visor.position.set(0, 1.93, 0.18);
  bodyGroup.add(visor);

  const crest = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.26, 0.46), brassMat);
  crest.position.set(0, 2.22, -0.02);
  bodyGroup.add(crest);

  // Kite shield on left arm
  const shieldGroup = new THREE.Group();
  shieldGroup.position.set(-0.68, 1.12, 0.24);
  const shieldShape = new THREE.Shape();
  shieldShape.moveTo(0, -0.52);
  shieldShape.lineTo(0.38, -0.14);
  shieldShape.lineTo(0.36, 0.42);
  shieldShape.lineTo(-0.36, 0.42);
  shieldShape.lineTo(-0.38, -0.14);
  shieldShape.closePath();
  const shieldGeo = new THREE.ExtrudeGeometry(shieldShape, {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  shieldGeo.center();
  const shieldMesh = new THREE.Mesh(shieldGeo, darkSteelMat);
  shieldMesh.rotation.y = 0.28;
  shieldMesh.castShadow = castShadow;
  shieldGroup.add(shieldMesh);

  const shieldBoss = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.14, 8), brassMat);
  shieldBoss.rotation.x = Math.PI / 2;
  shieldBoss.position.set(0.04, 0.04, 0.08);
  shieldGroup.add(shieldBoss);
  bodyGroup.add(shieldGroup);

  // Weapon pivot on right hand (LatheGeometry pommel + crossguard + rune blade)
  const weaponPivot = new THREE.Group();
  weaponPivot.position.set(0.64, 1.16, 0.18);

  const hiltPoints = [
    new THREE.Vector2(0.0, -0.24),
    new THREE.Vector2(0.09, -0.18),
    new THREE.Vector2(0.05, -0.12),
    new THREE.Vector2(0.055, 0.16),
    new THREE.Vector2(0.08, 0.2),
  ];
  const hilt = new THREE.Mesh(new THREE.LatheGeometry(hiltPoints, 10), brassMat);
  hilt.rotation.x = Math.PI / 2;
  weaponPivot.add(hilt);

  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.09, 0.12), brassMat);
  guard.position.set(0, 0, 0.2);
  weaponPivot.add(guard);

  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.05, 1.48), bladeMat);
  blade.position.set(0, 0, 0.96);
  blade.castShadow = castShadow;
  weaponPivot.add(blade);

  bodyGroup.add(weaponPivot);

  // Expanding pulse ring effect
  const pulseRingMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const pulseRing = new THREE.Mesh(new THREE.RingGeometry(0.85, 1.0, 36), pulseRingMat);
  pulseRing.rotation.x = -Math.PI / 2;
  pulseRing.position.y = 0.09;
  pulseRing.visible = false;
  root.add(pulseRing);

  return {
    root,
    bodyGroup,
    weaponPivot,
    shieldGroup,
    leftLeg,
    rightLeg,
    pulseRing,
    hitFlashMaterials,
    setHitFlash: (active: boolean) => {
      for (const m of hitFlashMaterials) {
        m.emissive.setHex(active ? 0xffffff : 0x000000);
        m.emissiveIntensity = active ? 0.55 : 0;
      }
    },
  };
}

export function createCrystalMonument(
  isSoftwareGl: boolean,
  shadowTex: THREE.CanvasTexture,
  castShadow: boolean
): CrystalRig {
  const root = new THREE.Group();

  root.add(createContactShadowMesh(shadowTex, 2.35));

  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.78,
    metalness: 0.12,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    roughness: 0.3,
    metalness: 0.84,
  });

  // Stepped octagonal plinth (flush on y = 0)
  const base1 = new THREE.Mesh(new THREE.CylinderGeometry(1.95, 2.2, 0.42, 8), stoneMat);
  base1.position.y = 0.21;
  base1.receiveShadow = true;
  base1.castShadow = castShadow;
  root.add(base1);

  const base2 = new THREE.Mesh(new THREE.CylinderGeometry(1.38, 1.62, 0.46, 8), stoneMat);
  base2.position.y = 0.65;
  base2.receiveShadow = true;
  base2.castShadow = castShadow;
  root.add(base2);

  // Brass rune collar
  const collar = new THREE.Mesh(new THREE.TorusGeometry(1.32, 0.09, 10, 24), brassMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.92;
  root.add(collar);

  // Faceted sapphire crystal monolith
  const crystalMat = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.75,
    roughness: 0.12,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
    transmission: isSoftwareGl ? 0 : 0.78,
    thickness: 1.4,
    ior: 1.48,
    transparent: true,
    opacity: isSoftwareGl ? 0.86 : 1.0,
  });

  const crystalCore = new THREE.Mesh(new THREE.OctahedronGeometry(1.12, 0), crystalMat);
  crystalCore.scale.set(0.85, 1.85, 0.85);
  crystalCore.position.y = 2.75;
  crystalCore.castShadow = castShadow;
  root.add(crystalCore);

  // Twin rotating brass gyro rings
  const ringA = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.055, 8, 36), brassMat);
  ringA.position.y = 2.75;
  root.add(ringA);

  const ringB = new THREE.Mesh(new THREE.TorusGeometry(1.48, 0.045, 8, 32), brassMat);
  ringB.position.y = 2.75;
  ringB.rotation.x = Math.PI / 3;
  root.add(ringB);

  // 4 floating mini crystal shards
  const shardGeo = new THREE.OctahedronGeometry(0.24, 0);
  const shardMat = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.85,
    roughness: 0.18,
    metalness: 0.25,
  });
  const shards: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const shard = new THREE.Mesh(shardGeo, shardMat);
    shard.scale.set(0.7, 1.6, 0.7);
    const angle = (i * Math.PI) / 2;
    shard.position.set(Math.cos(angle) * 2.1, 2.4 + (i % 2) * 0.4, Math.sin(angle) * 2.1);
    root.add(shard);
    shards.push(shard);
  }

  const coreLight = new THREE.PointLight(0x38bdf8, 4.5, 16, 1.6);
  coreLight.position.set(0, 3.0, 0);
  root.add(coreLight);

  return {
    root,
    crystalCore,
    ringA,
    ringB,
    shards,
    coreLight,
    setDamageFlash: (active: boolean) => {
      crystalMat.emissive.setHex(active ? 0xf43f5e : 0x0284c7);
      crystalMat.emissiveIntensity = active ? 1.55 : 0.75;
      coreLight.color.setHex(active ? 0xf43f5e : 0x38bdf8);
    },
  };
}

export function createEnemyModel(
  type: EnemyArchetype,
  shadowTex: THREE.CanvasTexture,
  castShadow: boolean
): EnemyRig {
  const root = new THREE.Group();
  const visualGroup = new THREE.Group();
  root.add(visualGroup);

  const hitFlashMaterials: THREE.MeshStandardMaterial[] = [];

  // Windup telegraph ring directly beneath enemy
  const telegraphMat = new THREE.MeshBasicMaterial({
    color: 0xf43f5e,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const ringRadius = type === 'golem' ? 1.65 : 1.05;
  const telegraphRing = new THREE.Mesh(
    new THREE.RingGeometry(ringRadius * 0.62, ringRadius, 28),
    telegraphMat
  );
  telegraphRing.rotation.x = -Math.PI / 2;
  telegraphRing.position.y = 0.06;
  root.add(telegraphRing);

  if (type === 'scout') {
    root.add(createContactShadowMesh(shadowTex, 0.85));

    const chassisMat = new THREE.MeshStandardMaterial({
      color: 0xe11d48,
      roughness: 0.42,
      metalness: 0.45,
    });
    const darkMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.7,
      metalness: 0.35,
    });
    const eyeMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfacc15,
      emissiveIntensity: 1.4,
      roughness: 0.2,
    });
    hitFlashMaterials.push(chassisMat, darkMat);

    // Sleek spider-drone scout (6 parts)
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.52, 1.15, 6), chassisMat);
    body.rotation.x = Math.PI / 2;
    body.position.set(0, 0.65, 0.08);
    body.castShadow = castShadow;
    visualGroup.add(body);

    const dorsalFin = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.42, 0.64), darkMat);
    dorsalFin.position.set(0, 0.96, -0.05);
    visualGroup.add(dorsalFin);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), eyeMat);
    eye.position.set(0, 0.68, 0.56);
    visualGroup.add(eye);

    const strutGeo = new THREE.BoxGeometry(0.12, 0.55, 0.14);
    for (const sx of [-0.48, 0.48]) {
      const leg = new THREE.Mesh(strutGeo, darkMat);
      leg.position.set(sx, 0.28, 0.05);
      leg.rotation.z = sx < 0 ? 0.32 : -0.32;
      leg.castShadow = castShadow;
      visualGroup.add(leg);
    }

    const thruster = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.28, 8), darkMat);
    thruster.rotation.x = Math.PI / 2;
    thruster.position.set(0, 0.64, -0.52);
    visualGroup.add(thruster);
  } else if (type === 'golem') {
    root.add(createContactShadowMesh(shadowTex, 1.38));

    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.86,
      metalness: 0.15,
    });
    const magmaMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xea580c,
      emissiveIntensity: 1.25,
      roughness: 0.3,
      metalness: 0.2,
    });
    hitFlashMaterials.push(rockMat);

    // Heavy siege golem (7 parts)
    const legGeo = new THREE.BoxGeometry(0.46, 0.85, 0.52);
    const lLeg = new THREE.Mesh(legGeo, rockMat);
    lLeg.position.set(-0.42, 0.425, 0);
    lLeg.castShadow = castShadow;
    visualGroup.add(lLeg);

    const rLeg = new THREE.Mesh(legGeo, rockMat);
    rLeg.position.set(0.42, 0.425, 0);
    rLeg.castShadow = castShadow;
    visualGroup.add(rLeg);

    const torso = new THREE.Mesh(new THREE.DodecahedronGeometry(0.88, 0), rockMat);
    torso.scale.set(1.15, 1.05, 0.9);
    torso.position.set(0, 1.52, 0);
    torso.castShadow = castShadow;
    visualGroup.add(torso);

    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), magmaMat);
    core.position.set(0, 1.54, 0.66);
    visualGroup.add(core);

    const armGeo = new THREE.BoxGeometry(0.42, 1.15, 0.46);
    const lArm = new THREE.Mesh(armGeo, rockMat);
    lArm.position.set(-1.12, 1.25, 0.18);
    lArm.rotation.z = 0.16;
    lArm.castShadow = castShadow;
    visualGroup.add(lArm);

    const rArm = new THREE.Mesh(armGeo, rockMat);
    rArm.position.set(1.12, 1.25, 0.18);
    rArm.rotation.z = -0.16;
    rArm.castShadow = castShadow;
    visualGroup.add(rArm);

    const crown = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.44, 0.54), rockMat);
    crown.position.set(0, 2.34, 0.08);
    crown.castShadow = castShadow;
    visualGroup.add(crown);
  } else {
    // Arcane Wisp (5 parts, hovering smoothly above shadow)
    root.add(createContactShadowMesh(shadowTex, 0.78));

    const shellMat = new THREE.MeshStandardMaterial({
      color: 0x7c3aed,
      emissive: 0x6d28d9,
      emissiveIntensity: 0.7,
      roughness: 0.25,
      metalness: 0.5,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      roughness: 0.28,
      metalness: 0.85,
    });
    hitFlashMaterials.push(shellMat, goldMat);

    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.52, 1), shellMat);
    orb.position.set(0, 1.38, 0);
    orb.castShadow = castShadow;
    visualGroup.add(orb);

    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.06, 8, 24), goldMat);
    halo.position.set(0, 1.38, 0);
    halo.rotation.x = Math.PI / 2.4;
    visualGroup.add(halo);

    for (let i = 0; i < 3; i++) {
      const fin = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.56, 4), goldMat);
      const a = (i * Math.PI * 2) / 3;
      fin.position.set(Math.cos(a) * 0.62, 1.38, Math.sin(a) * 0.62);
      fin.rotation.z = Math.PI;
      visualGroup.add(fin);
    }
  }

  return {
    root,
    visualGroup,
    telegraphRing,
    telegraphMat,
    hitFlashMaterials,
    setHitFlash: (active: boolean) => {
      for (const m of hitFlashMaterials) {
        m.emissive.setHex(active ? 0xffffff : 0x000000);
        m.emissiveIntensity = active ? 0.65 : 0;
      }
    },
  };
}

export function createCourtyardEnvironment(
  scene: THREE.Scene,
  textures: BastionTexturePack,
  isSoftwareGl: boolean
): void {
  // Twilight atmospheric sky dome + horizon-matched fog
  const fogColor = new THREE.Color(0x132036);
  scene.background = fogColor;
  scene.fog = new THREE.FogExp2(0x132036, 0.014);

  const skyGeo = new THREE.SphereGeometry(120, 24, 16);
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 4;
  skyCanvas.height = 256;
  const ctx = skyCanvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#091124');
  grad.addColorStop(0.45, '#172947');
  grad.addColorStop(0.75, '#2b3e5c');
  grad.addColorStop(1, '#132036');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 4, 256);
  const skyTex = new THREE.CanvasTexture(skyCanvas);
  skyTex.colorSpace = THREE.SRGBColorSpace;
  const skyMat = new THREE.MeshBasicMaterial({
    map: skyTex,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  scene.add(new THREE.Mesh(skyGeo, skyMat));

  // Lighting: Warm golden-hour directional key + cool twilight HemisphereLight + rim fill
  const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x1e293b, 0.85);
  scene.add(hemiLight);

  const sunKey = new THREE.DirectionalLight(0xffedd5, 2.35);
  sunKey.position.set(18, 28, 16);
  if (!isSoftwareGl) {
    sunKey.castShadow = true;
    sunKey.shadow.mapSize.set(1024, 1024);
    sunKey.shadow.camera.near = 4;
    sunKey.shadow.camera.far = 70;
    const d = 22;
    sunKey.shadow.camera.left = -d;
    sunKey.shadow.camera.right = d;
    sunKey.shadow.camera.top = d;
    sunKey.shadow.camera.bottom = -d;
    sunKey.shadow.bias = -0.0005;
    sunKey.shadow.normalBias = 0.025;
  }
  scene.add(sunKey);

  const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.72);
  rimLight.position.set(-20, 14, -18);
  scene.add(rimLight);

  // Extended valley terrain beyond playable perimeter (never a floating slab)
  const valleyGeo = new THREE.PlaneGeometry(180, 180, 28, 28);
  valleyGeo.rotateX(-Math.PI / 2);
  const posAttr = valleyGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const dist = Math.hypot(x, z);
    if (dist > 18) {
      const hill =
        Math.sin(x * 0.09) * Math.cos(z * 0.08) * 1.8 +
        Math.min(7.5, (dist - 18) * 0.14);
      posAttr.setY(i, hill - 0.55);
    } else {
      posAttr.setY(i, -0.45);
    }
  }
  valleyGeo.computeVertexNormals();
  const valleyMat = new THREE.MeshStandardMaterial({
    map: textures.valleyColor,
    roughness: 0.92,
    metalness: 0.02,
  });
  const valley = new THREE.Mesh(valleyGeo, valleyMat);
  valley.receiveShadow = true;
  scene.add(valley);

  // Playable circular stone bastion courtyard (radius = 16, top flush at y = 0)
  const daisMat = new THREE.MeshStandardMaterial({
    map: textures.stoneColor,
    bumpMap: textures.stoneBump,
    bumpScale: 0.08,
    roughness: 0.82,
    metalness: 0.08,
  });
  const dais = new THREE.Mesh(new THREE.CylinderGeometry(16.2, 17.4, 0.9, 48), daisMat);
  dais.position.y = -0.45;
  dais.receiveShadow = true;
  scene.add(dais);

  // Decorative recessed rune perimeter ring (with polygonOffset, zero z-fighting)
  const runeRingMat = new THREE.MeshStandardMaterial({
    map: textures.runeTrim,
    roughness: 0.45,
    metalness: 0.65,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const runeRing = new THREE.Mesh(new THREE.RingGeometry(14.8, 15.65, 64), runeRingMat);
  runeRing.rotation.x = -Math.PI / 2;
  runeRing.position.y = 0.02;
  runeRing.receiveShadow = true;
  scene.add(runeRing);

  // 8 Ancient bastion stone pillars + glowing amber braziers around outer ring
  const pillarMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.8,
    metalness: 0.12,
  });
  const brazierMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.4,
    roughness: 0.3,
  });

  const pillarGeo = new THREE.CylinderGeometry(0.55, 0.72, 3.2, 6);
  const capGeo = new THREE.CylinderGeometry(0.82, 0.65, 0.35, 6);
  const flameGeo = new THREE.OctahedronGeometry(0.32, 0);

  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI * 2) / 8 + Math.PI / 8;
    const rx = Math.cos(angle) * 16.0;
    const rz = Math.sin(angle) * 16.0;

    const pillar = new THREE.Mesh(pillarGeo, pillarMat);
    pillar.position.set(rx, 1.4, rz);
    pillar.castShadow = !isSoftwareGl;
    pillar.receiveShadow = true;
    scene.add(pillar);

    const cap = new THREE.Mesh(capGeo, pillarMat);
    cap.position.set(rx, 3.1, rz);
    scene.add(cap);

    const flame = new THREE.Mesh(flameGeo, brazierMat);
    flame.scale.set(0.8, 1.35, 0.8);
    flame.position.set(rx, 3.58, rz);
    scene.add(flame);
  }

  // Natural perimeter basalt rocks (InstancedMesh)
  const rockCount = 26;
  const rockGeo = new THREE.DodecahedronGeometry(1.5, 0);
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.88,
    metalness: 0.08,
  });
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  for (let i = 0; i < rockCount; i++) {
    const angle = (i / rockCount) * Math.PI * 2 + (i % 3) * 0.09;
    const dist = 19.5 + (i % 5) * 3.2;
    dummy.position.set(Math.cos(angle) * dist, 0.25 + (i % 3) * 0.25, Math.sin(angle) * dist);
    dummy.rotation.set(i * 0.4, i * 1.1, i * 0.25);
    const sx = 0.85 + (i % 4) * 0.38;
    const sy = 0.65 + (i % 3) * 0.34;
    const sz = 0.9 + ((i + 2) % 4) * 0.32;
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);
    color.setHSL(0.6, 0.14, 0.24 + (i % 4) * 0.03);
    rocks.setColorAt(i, color);
  }
  rocks.instanceMatrix.needsUpdate = true;
  if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
  rocks.computeBoundingSphere();
  scene.add(rocks);

  // Perimeter alpine conifer pines (InstancedMesh trunks + two foliage tiers)
  const treeCount = 48;
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.3, 2.0, 6);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b3621, roughness: 0.92 });
  const foliageGeo1 = new THREE.ConeGeometry(1.55, 3.2, 7);
  const foliageGeo2 = new THREE.ConeGeometry(1.15, 2.6, 7);
  const foliageMat = new THREE.MeshStandardMaterial({
    color: 0x1e4d3b,
    roughness: 0.85,
    metalness: 0.02,
  });

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const tier1 = new THREE.InstancedMesh(foliageGeo1, foliageMat, treeCount);
  const tier2 = new THREE.InstancedMesh(foliageGeo2, foliageMat, treeCount);

  for (let i = 0; i < treeCount; i++) {
    const angle = (i / treeCount) * Math.PI * 2 + (i % 5) * 0.07;
    const dist = 21.5 + (i % 6) * 4.5;
    const tx = Math.cos(angle) * dist;
    const tz = Math.sin(angle) * dist;
    const scale = 0.85 + ((i * 37) % 30) / 100; // ±15% natural variation
    const baseY = Math.min(4.2, Math.max(0, (dist - 18) * 0.11)) - 0.35;

    dummy.position.set(tx, baseY + 1.0 * scale, tz);
    dummy.rotation.set(0, i * 0.7, 0);
    dummy.scale.set(scale, scale, scale);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);

    dummy.position.set(tx, baseY + 2.8 * scale, tz);
    dummy.updateMatrix();
    tier1.setMatrixAt(i, dummy.matrix);

    dummy.position.set(tx, baseY + 4.4 * scale, tz);
    dummy.updateMatrix();
    tier2.setMatrixAt(i, dummy.matrix);

    color.setHSL(0.42 + (i % 4) * 0.015, 0.42, 0.2 + (i % 5) * 0.025);
    tier1.setColorAt(i, color);
    color.offsetHSL(0, 0.04, 0.04);
    tier2.setColorAt(i, color);
  }

  for (const im of [trunks, tier1, tier2]) {
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    scene.add(im);
  }
}
