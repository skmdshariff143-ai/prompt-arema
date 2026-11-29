import { CriterionFeedback, DemoPosterSpec } from '../types/game';

/**
 * Evaluates the player's written prompt independently from the rendered image.
 * Gives honest credit for clear instructions even if an image generator misses them.
 */
export function evaluatePosterPrompt(prompt: string): CriterionFeedback[] {
  const lower = prompt.toLowerCase();

  // 1. Exact headline "TECH FEST"
  const hasExactCaps = /\bTECH FEST\b/.test(prompt);
  const hasCaseInsensitive = /\btech\s*fest\b/i.test(prompt);
  const headlineFeedback: CriterionFeedback = hasExactCaps
    ? {
        id: 'headline',
        label: 'Exact headline "TECH FEST"',
        verdict: 'Met',
        observation: 'Your prompt explicitly requests the exact uppercase headline "TECH FEST".',
      }
    : hasCaseInsensitive
      ? {
          id: 'headline',
          label: 'Exact headline "TECH FEST"',
          verdict: 'Unclear',
          observation:
            'You mentioned "tech fest", but putting exact uppercase "TECH FEST" in quotes makes text rendering much more reliable.',
        }
      : {
          id: 'headline',
          label: 'Exact headline "TECH FEST"',
          verdict: 'Missed',
          observation: 'Your prompt did not ask for the headline "TECH FEST".',
        };

  // 2. One robot as the main subject
  const asksManyRobots =
    /(lots of|many|several|multiple|crowd of|army of|group of|two|three|\d+)\s+(?:colorful\s+|friendly\s+|futuristic\s+)?robots/.test(
      lower
    ) || /\brobots\b/.test(lower);
  const asksSingleRobot =
    /(one|single|a|1|solo|lone)\s+(?:friendly\s+|geometric\s+|futuristic\s+|retro\s+|cute\s+|main\s+|golden\s+|purple\s+)?robot\b/.test(
      lower
    ) || (/\brobot\b/.test(lower) && !asksManyRobots);

  const robotFeedback: CriterionFeedback =
    asksSingleRobot && !asksManyRobots
      ? {
          id: 'robot',
          label: 'One robot as the main subject',
          verdict: 'Met',
          observation: 'Your prompt specifies a single robot as the focal subject.',
        }
      : asksManyRobots
        ? {
            id: 'robot',
            label: 'One robot as the main subject',
            verdict: 'Missed',
            observation: 'Your prompt asked for multiple robots instead of one main robot.',
          }
        : {
            id: 'robot',
            label: 'One robot as the main subject',
            verdict: 'Missed',
            observation: 'Your prompt did not mention a robot as the main subject.',
          };

  // 3. Purple-and-gold palette
  const hasPurple = /purple|violet|plum|amethyst|lavender/.test(lower);
  const hasGold = /gold|golden|amber|metallic gold|brass/.test(lower);
  const paletteFeedback: CriterionFeedback =
    hasPurple && hasGold
      ? {
          id: 'palette',
          label: 'Purple-and-gold palette',
          verdict: 'Met',
          observation: 'Your prompt names both purple and gold colors.',
        }
      : hasPurple || hasGold
        ? {
            id: 'palette',
            label: 'Purple-and-gold palette',
            verdict: 'Unclear',
            observation: hasPurple
              ? 'You asked for purple, but did not mention gold.'
              : 'You asked for gold, but did not mention purple.',
          }
        : {
            id: 'palette',
            label: 'Purple-and-gold palette',
            verdict: 'Missed',
            observation: 'Your prompt did not specify a purple-and-gold color palette.',
          };

  // 4. Clear space in lower-right corner for QR code
  const mentionsCorner = /lower[- ]?right|bottom[- ]?right/.test(lower);
  const mentionsClear =
    /clear|empty|blank|open|uncluttered|clean|negative space|space for|reserved|qr/.test(
      lower
    );
  const fillsWholePage = /fill(?:ing|s)? the whole page|edge[- ]to[- ]edge clutter/.test(lower);

  const qrFeedback: CriterionFeedback =
    mentionsCorner && mentionsClear && !fillsWholePage
      ? {
          id: 'qr_space',
          label: 'Clear lower-right QR space',
          verdict: 'Met',
          observation: 'Your prompt explicitly reserves clear space in the lower-right corner.',
        }
      : mentionsClear || /qr/.test(lower)
        ? {
            id: 'qr_space',
            label: 'Clear lower-right QR space',
            verdict: 'Unclear',
            observation:
              'You mentioned space or a QR code, but specify that the lower-right corner must stay clear.',
          }
        : {
            id: 'qr_space',
            label: 'Clear lower-right QR space',
            verdict: 'Missed',
            observation:
              'Your prompt did not reserve a clear, empty space in the lower-right corner.',
          };

  return [headlineFeedback, robotFeedback, paletteFeedback, qrFeedback];
}

export function parseDemoPosterSpec(prompt: string, seed: number): DemoPosterSpec {
  const lower = prompt.toLowerCase();

  // Headline extraction
  const quoted = prompt.match(/["“]([^"”]{2,28})["”]/);
  let includeHeadline = false;
  let headlineText = 'CAMPUS TECH';
  if (quoted) {
    includeHeadline = true;
    headlineText = quoted[1].trim();
  } else if (/\bTECH FEST\b/.test(prompt)) {
    includeHeadline = true;
    headlineText = 'TECH FEST';
  } else if (/\btech\s*fest\b/i.test(prompt)) {
    includeHeadline = true;
    headlineText = 'Tech Fest';
  } else if (/poster|event|college/.test(lower)) {
    includeHeadline = true;
    headlineText = 'CAMPUS EXPO';
  }

  // Robot count & style
  let robotCount = 0;
  if (/(lots of|many|several|multiple|crowd|army|robots)/.test(lower)) {
    robotCount = 3;
  } else if (/\brobot\b|android|bot|mech/.test(lower)) {
    robotCount = 1;
  }

  let robotStyle: DemoPosterSpec['robotStyle'] = 'friendly';
  if (/retro|vintage|tin|classic/.test(lower)) robotStyle = 'retro';
  else if (/futuristic|sleek|modern|cyber/.test(lower)) robotStyle = 'futuristic';

  // Palette
  let primaryPalette: DemoPosterSpec['primaryPalette'] = 'blue-silver';
  const hasPurple = /purple|violet|plum|amethyst/.test(lower);
  const hasGold = /gold|golden|amber|brass/.test(lower);
  if (hasPurple && hasGold) {
    primaryPalette = 'purple-gold';
  } else if (/green|emerald|teal/.test(lower)) {
    primaryPalette = 'green-orange';
  } else if (/black|dark|monochrome|minimal/.test(lower)) {
    primaryPalette = 'dark-monochrome';
  }

  // Clear lower-right QR space
  const mentionsCorner = /lower[- ]?right|bottom[- ]?right/.test(lower);
  const mentionsClear = /clear|empty|blank|open|uncluttered|clean|space|qr/.test(lower);
  const fillsWholePage = /fill(?:ing|s)? the whole page/.test(lower);
  const clearLowerRightQr = mentionsCorner && mentionsClear && !fillsWholePage;

  return {
    headlineText,
    includeHeadline,
    robotCount,
    robotStyle,
    primaryPalette,
    clearLowerRightQr,
    subtitleText: /first[- ]?year|freshmen|student/.test(lower)
      ? 'WELCOME FIRST-YEAR STUDENTS · CAMPUS INNOVATION DAY'
      : 'ANNUAL COLLEGE SHOWCASE · OPEN TO ALL',
    layoutSeed: seed,
  };
}

export function evaluateDemoPoster(spec: DemoPosterSpec): CriterionFeedback[] {
  const headlineMet = spec.includeHeadline && spec.headlineText === 'TECH FEST';
  const headlineUnclear =
    spec.includeHeadline &&
    spec.headlineText.toLowerCase() === 'tech fest' &&
    spec.headlineText !== 'TECH FEST';

  return [
    {
      id: 'headline',
      label: 'Exact headline "TECH FEST"',
      verdict: headlineMet ? 'Met' : headlineUnclear ? 'Unclear' : 'Missed',
      observation: headlineMet
        ? 'Demo poster property: headline text is rendered as exact uppercase "TECH FEST".'
        : headlineUnclear
          ? `Demo poster property: headline rendered as "${spec.headlineText}" rather than exact uppercase "TECH FEST".`
          : `Demo poster property: headline rendered as "${spec.headlineText}" instead of "TECH FEST".`,
    },
    {
      id: 'robot',
      label: 'One robot as the main subject',
      verdict: spec.robotCount === 1 ? 'Met' : 'Missed',
      observation:
        spec.robotCount === 1
          ? `Demo poster property: 1 ${spec.robotStyle} robot placed as the central focal subject.`
          : spec.robotCount > 1
            ? `Demo poster property: ${spec.robotCount} robots placed on the poster instead of one main subject.`
            : 'Demo poster property: no robot figure was included in the composition.',
    },
    {
      id: 'palette',
      label: 'Purple-and-gold palette',
      verdict: spec.primaryPalette === 'purple-gold' ? 'Met' : 'Missed',
      observation:
        spec.primaryPalette === 'purple-gold'
          ? 'Demo poster property: deep royal purple background paired with metallic gold typography and accents.'
          : `Demo poster property: rendered with the "${spec.primaryPalette}" palette rather than purple and gold.`,
    },
    {
      id: 'qr_space',
      label: 'Clear lower-right QR space',
      verdict: spec.clearLowerRightQr ? 'Met' : 'Missed',
      observation: spec.clearLowerRightQr
        ? 'Demo poster property: lower-right 180×180px zone kept completely clear for the QR code.'
        : 'Demo poster property: decorative graphics overlap the lower-right corner, leaving no clean QR zone.',
    },
  ];
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawRobot(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  bodyColor: string,
  accentColor: string,
  trimColor: string,
  style: DemoPosterSpec['robotStyle']
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  // Subtle drop shadow
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.beginPath();
  ctx.ellipse(0, 128, 66, 16, 0, 0, Math.PI * 2);
  ctx.fill();

  // Legs
  ctx.fillStyle = trimColor;
  ctx.strokeStyle = '#120A1E';
  ctx.lineWidth = 4;
  ctx.fillRect(-34, 64, 22, 52);
  ctx.strokeRect(-34, 64, 22, 52);
  ctx.fillRect(12, 64, 22, 52);
  ctx.strokeRect(12, 64, 22, 52);

  // Feet
  ctx.fillStyle = accentColor;
  ctx.fillRect(-40, 110, 32, 14);
  ctx.strokeRect(-40, 110, 32, 14);
  ctx.fillRect(8, 110, 32, 14);
  ctx.strokeRect(8, 110, 32, 14);

  // Arms
  ctx.fillStyle = trimColor;
  ctx.beginPath();
  ctx.roundRect(-84, -18, 24, 72, 10);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.roundRect(60, -18, 24, 72, 10);
  ctx.fill();
  ctx.stroke();

  // Torso
  ctx.fillStyle = bodyColor;
  ctx.beginPath();
  ctx.roundRect(-58, -32, 116, 102, style === 'futuristic' ? 24 : 12);
  ctx.fill();
  ctx.stroke();

  // Chest panel
  ctx.fillStyle = '#140E24';
  ctx.beginPath();
  ctx.roundRect(-38, -12, 76, 48, 8);
  ctx.fill();
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 3;
  ctx.stroke();

  // Chest equalizer bars
  ctx.fillStyle = accentColor;
  const barHeights = style === 'retro' ? [18, 28, 14, 24] : [14, 30, 22, 26];
  barHeights.forEach((h, i) => {
    ctx.fillRect(-26 + i * 15, 26 - h, 9, h);
  });

  // Neck
  ctx.fillStyle = trimColor;
  ctx.strokeStyle = '#120A1E';
  ctx.lineWidth = 4;
  ctx.fillRect(-16, -50, 32, 20);
  ctx.strokeRect(-16, -50, 32, 20);

  // Head
  ctx.fillStyle = bodyColor;
  ctx.beginPath();
  ctx.roundRect(-48, -118, 96, 72, style === 'friendly' ? 20 : 10);
  ctx.fill();
  ctx.stroke();

  // Antenna
  ctx.beginPath();
  ctx.moveTo(0, -118);
  ctx.lineTo(0, -148);
  ctx.stroke();
  ctx.fillStyle = accentColor;
  ctx.beginPath();
  ctx.arc(0, -154, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Visor / Eyes
  ctx.fillStyle = '#140E24';
  ctx.beginPath();
  ctx.roundRect(-34, -100, 68, 30, 10);
  ctx.fill();

  ctx.fillStyle = accentColor;
  if (style === 'futuristic') {
    ctx.fillRect(-24, -89, 48, 8);
  } else {
    ctx.beginPath();
    ctx.arc(-16, -85, 8, 0, Math.PI * 2);
    ctx.arc(16, -85, 8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Friendly smile line
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-14, -60);
  ctx.quadraticCurveTo(0, -52, 14, -60);
  ctx.stroke();

  ctx.restore();
}

/**
 * Composes a crisp 600x800 (3:4) local Demo Poster PNG data URL reflecting the spec and seed.
 */
export function renderDemoPosterToDataUrl(spec: DemoPosterSpec): string {
  const width = 600;
  const height = 800;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const rand = seededRand(spec.layoutSeed);

  const palettes = {
    'purple-gold': {
      bgTop: '#241046',
      bgBottom: '#3E1C75',
      accent: '#F5C451',
      secondary: '#B784F7',
      body: '#EFE7FA',
      trim: '#8E62D8',
      text: '#FFF8E7',
    },
    'blue-silver': {
      bgTop: '#0F2547',
      bgBottom: '#1D4E89',
      accent: '#7DD3FC',
      secondary: '#CBD5E1',
      body: '#E2E8F0',
      trim: '#64748B',
      text: '#F8FAFC',
    },
    'green-orange': {
      bgTop: '#0B3B2E',
      bgBottom: '#145A44',
      accent: '#FB923C',
      secondary: '#6EE7B7',
      body: '#ECFDF5',
      trim: '#34D399',
      text: '#FFFFFF',
    },
    'dark-monochrome': {
      bgTop: '#111827',
      bgBottom: '#1F2937',
      accent: '#E5E7EB',
      secondary: '#9CA3AF',
      body: '#D1D5DB',
      trim: '#4B5563',
      text: '#F9FAFB',
    },
  };

  const p = palettes[spec.primaryPalette];

  // Background gradient
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, p.bgTop);
  grad.addColorStop(1, p.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Subtle architectural grid lines
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 1;
  for (let x = 40; x < width; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 40; y < height; y += 40) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  // Seeded decorative geometric arcs (visibly shifts on regeneration!)
  const ringOffsetX = (rand() - 0.5) * 40;
  const ringOffsetY = (rand() - 0.5) * 30;
  ctx.strokeStyle = p.accent;
  ctx.globalAlpha = 0.22;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(width / 2 + ringOffsetX, 430 + ringOffsetY, 175, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(width / 2 + ringOffsetX, 430 + ringOffsetY, 215, 0.3, Math.PI * 1.45);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Seeded star accents in upper portion
  for (let i = 0; i < 9; i++) {
    const sx = 50 + rand() * (width - 100);
    const sy = 50 + rand() * 440;
    const sr = 2 + rand() * 3.5;
    ctx.fillStyle = i % 2 === 0 ? p.accent : p.secondary;
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Outer poster border frame
  ctx.strokeStyle = p.accent;
  ctx.lineWidth = 4;
  ctx.strokeRect(22, 22, width - 44, height - 44);

  // Headline
  if (spec.includeHeadline) {
    ctx.fillStyle = p.accent;
    ctx.textAlign = 'center';
    ctx.font = '700 68px "Bricolage Grotesque", system-ui, sans-serif';
    ctx.fillText(spec.headlineText, width / 2, 132);

    ctx.fillStyle = p.text;
    ctx.font = '600 16px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(spec.subtitleText, width / 2, 168);

    // Thin divider rule
    ctx.strokeStyle = p.accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(110, 192);
    ctx.lineTo(width - 110, 192);
    ctx.stroke();
  }

  // Subject(s)
  if (spec.robotCount === 1) {
    const robotX = spec.clearLowerRightQr ? width / 2 - 22 : width / 2;
    drawRobot(ctx, robotX, 430, 1.12, p.body, p.accent, p.trim, spec.robotStyle);
  } else if (spec.robotCount > 1) {
    drawRobot(ctx, 165, 440, 0.72, p.body, p.accent, p.trim, spec.robotStyle);
    drawRobot(ctx, 305, 420, 0.85, p.body, p.accent, p.trim, spec.robotStyle);
    drawRobot(ctx, 445, 465, 0.72, p.body, p.accent, p.trim, spec.robotStyle);
  } else {
    // Abstract tech burst when no robot requested
    ctx.strokeStyle = p.accent;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(200, 420);
    ctx.lineTo(300, 310);
    ctx.lineTo(400, 420);
    ctx.lineTo(300, 530);
    ctx.closePath();
    ctx.stroke();
  }

  // Bottom-left event info block
  ctx.textAlign = 'left';
  ctx.fillStyle = p.text;
  ctx.font = '600 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('ENGINEERING QUAD', 48, 690);
  ctx.fillStyle = p.secondary;
  ctx.font = '500 15px "IBM Plex Mono", monospace';
  ctx.fillText('SATURDAY · 10:00 AM', 48, 718);
  ctx.fillText('FREE ENTRY · FIRST-YEAR WELCOME', 48, 742);

  // Lower-right corner: either intentionally clear for QR or cluttered
  if (spec.clearLowerRightQr) {
    // Clean, solid unobstructed area with subtle corner guide ticks
    ctx.fillStyle = p.bgTop;
    ctx.fillRect(408, 608, 152, 152);
    ctx.strokeStyle = p.accent;
    ctx.globalAlpha = 0.5;
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = 1.5;
    ctx.strokeRect(416, 616, 136, 136);
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  } else {
    // Decorative overlapping geometric clutter in lower-right
    ctx.save();
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 === 0 ? p.accent : p.secondary;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.arc(430 + i * 24, 650 + (i % 3) * 36, 26, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  return canvas.toDataURL('image/png');
}
