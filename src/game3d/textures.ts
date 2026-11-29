import * as THREE from 'three';

export interface BastionTexturePack {
  stoneColor: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  valleyColor: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  runeTrim: THREE.CanvasTexture;
  dispose: () => void;
}

function configureTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  options: { colorSpace?: THREE.ColorSpace; repeatX?: number; repeatY?: number }
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if (options.repeatX && options.repeatY) {
    tex.repeat.set(options.repeatX, options.repeatY);
  }
  tex.anisotropy = anisotropy;
  if (options.colorSpace) {
    tex.colorSpace = options.colorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

export function createBastionTextures(renderer: THREE.WebGLRenderer): BastionTexturePack {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  // 1. Stone flagstone albedo + bump
  const stoneCanvas = document.createElement('canvas');
  stoneCanvas.width = 512;
  stoneCanvas.height = 512;
  const sCtx = stoneCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 512;
  bumpCanvas.height = 512;
  const bCtx = bumpCanvas.getContext('2d')!;

  sCtx.fillStyle = '#334155';
  sCtx.fillRect(0, 0, 512, 512);
  bCtx.fillStyle = '#303030';
  bCtx.fillRect(0, 0, 512, 512);

  const rows = 8;
  const cols = 4;
  const tileH = 512 / rows;
  const tileW = 512 / cols;

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (tileW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * tileW + offset;
      const y = r * tileH;
      const shade = 52 + ((r * 17 + c * 29 + 100) % 24);
      const blueTint = shade + 14;
      sCtx.fillStyle = `rgb(${shade}, ${shade + 8}, ${blueTint})`;
      sCtx.fillRect(x + 3, y + 3, tileW - 6, tileH - 6);

      // Subtle mineral speckle
      sCtx.fillStyle = 'rgba(226, 232, 240, 0.06)';
      sCtx.fillRect(x + 6, y + 6, tileW - 18, 6);

      const bVal = 175 + ((r * 13 + c * 19 + 40) % 45);
      bCtx.fillStyle = `rgb(${bVal}, ${bVal}, ${bVal})`;
      bCtx.fillRect(x + 3, y + 3, tileW - 6, tileH - 6);
    }
  }

  // Subtle concentric engraved stone weathering
  sCtx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
  sCtx.lineWidth = 2;
  for (let i = 0; i < 24; i++) {
    const px = (i * 97) % 512;
    const py = (i * 151) % 512;
    sCtx.beginPath();
    sCtx.arc(px, py, 4 + (i % 7), 0, Math.PI * 2);
    sCtx.stroke();
  }

  const stoneColor = configureTexture(stoneCanvas, maxAniso, {
    colorSpace: THREE.SRGBColorSpace,
    repeatX: 4,
    repeatY: 4,
  });
  const stoneBump = configureTexture(bumpCanvas, maxAniso, {
    repeatX: 4,
    repeatY: 4,
  });

  // 2. Twilight highland grass/moss valley terrain
  const valleyCanvas = document.createElement('canvas');
  valleyCanvas.width = 512;
  valleyCanvas.height = 512;
  const vCtx = valleyCanvas.getContext('2d')!;
  vCtx.fillStyle = '#1e352f';
  vCtx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 650; i++) {
    const x = (i * 73) % 512;
    const y = (i * 137) % 512;
    const rad = 6 + (i % 18);
    const tone = i % 3;
    vCtx.fillStyle =
      tone === 0
        ? 'rgba(34, 71, 61, 0.38)'
        : tone === 1
          ? 'rgba(20, 42, 38, 0.38)'
          : 'rgba(54, 92, 74, 0.24)';
    vCtx.beginPath();
    vCtx.arc(x, y, rad, 0, Math.PI * 2);
    vCtx.fill();
  }

  const valleyColor = configureTexture(valleyCanvas, maxAniso, {
    colorSpace: THREE.SRGBColorSpace,
    repeatX: 16,
    repeatY: 16,
  });

  // 3. Soft radial contact shadow
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 128;
  shadowCanvas.height = 128;
  const shCtx = shadowCanvas.getContext('2d')!;
  const grad = shCtx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(2, 6, 23, 0.62)');
  grad.addColorStop(0.55, 'rgba(2, 6, 23, 0.28)');
  grad.addColorStop(1, 'rgba(2, 6, 23, 0.0)');
  shCtx.fillStyle = grad;
  shCtx.fillRect(0, 0, 128, 128);

  const contactShadow = new THREE.CanvasTexture(shadowCanvas);
  contactShadow.colorSpace = THREE.SRGBColorSpace;
  contactShadow.needsUpdate = true;

  // 4. Metallic brass/cyan rune trim
  const runeCanvas = document.createElement('canvas');
  runeCanvas.width = 512;
  runeCanvas.height = 64;
  const rCtx = runeCanvas.getContext('2d')!;
  rCtx.fillStyle = '#1e293b';
  rCtx.fillRect(0, 0, 512, 64);
  rCtx.strokeStyle = '#f59e0b';
  rCtx.lineWidth = 3;
  rCtx.strokeRect(0, 4, 512, 56);

  rCtx.fillStyle = '#38bdf8';
  for (let i = 0; i < 16; i++) {
    const cx = i * 32 + 16;
    rCtx.beginPath();
    rCtx.moveTo(cx, 16);
    rCtx.lineTo(cx + 8, 32);
    rCtx.lineTo(cx, 48);
    rCtx.lineTo(cx - 8, 32);
    rCtx.closePath();
    rCtx.fill();
  }

  const runeTrim = configureTexture(runeCanvas, maxAniso, {
    colorSpace: THREE.SRGBColorSpace,
    repeatX: 6,
    repeatY: 1,
  });

  return {
    stoneColor,
    stoneBump,
    valleyColor,
    contactShadow,
    runeTrim,
    dispose: () => {
      stoneColor.dispose();
      stoneBump.dispose();
      valleyColor.dispose();
      contactShadow.dispose();
      runeTrim.dispose();
    },
  };
}
