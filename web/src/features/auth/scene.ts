// Geometry and timing from the two Flocktow login references. Project onto
// one 2D canvas so the same scenes work with GPU acceleration disabled.
const { sin, cos, exp, PI } = Math;
type Point = [number, number];

export function createScene(canvas: HTMLCanvasElement) {
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw Error("Canvas unavailable");
  const ctx = context;
  let seed = 1234;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const dust = Array.from({ length: 165 }, () => [random(), random(), random(), random() * 6.28]);
  const stars = Array.from({ length: 5600 }, (_, i) => [random() ** 1.3, random() + random() + random() - 1.5,
    i % 3 * 2 * PI / 3, random(), random()]);
  const grid = Array.from({ length: 59 }, () => new Float32Array(310));
  const blocks = Array.from({ length: 96 }, (_, i) => {
    const x = Math.floor(i / 8), z = i % 8;
    return { x, u: (x - 6) * .92, v: (z - 4) * .92, highlight: (x >= 8 && z < 3) || (x + z) % 7 === 0,
      base: .4 + x / 12 * 1.9 + random() * .6, phase: x * .45 + z * .55 };
  });
  let w = 0, h = 0, time = 0, mx = 0, my = 0, targetX = 0, targetY = 0;
  let referenceHeight = 0;

  function glow(x: number, y: number, radius: number, color: string) {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, "transparent");
    ctx.fillStyle = gradient;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  // Look at the origin from (mx * .21, my * .13, 2.4), with a unit
  // square at the focal plane. Wave stretches horizontally to fill the panel.
  function camera(width: number) {
    const a = mx * .21, b = my * .13, length = Math.hypot(a, 2.4), distance = Math.hypot(length, b);
    return (x: number, y: number, z: number): Point => {
      const depth = (a * x + 2.4 * z) / length;
      const scale = 2.4 / (distance - (depth * length + b * y) / distance);
      return [w / 2 + (2.4 * x - a * z) / length * scale * width,
        h / 2 - (length * y - b * depth) / distance * scale * h];
    };
  }

  function wave(t: number) {
    const project = camera(w);
    for (const [i, line] of grid.entries()) {
      const v = i / 58;
      ctx.beginPath();
      for (let j = 0; j <= 154; j++) {
        const x = (j / 154 - .5) * 1.46;
        const ridge = exp(-14 * (v - .43 - .115 * sin(7 * x + t)) ** 2);
        const right = exp(-46 * (x - .265 - .06 * cos(t)) ** 2);
        const left = exp(-43 * (x + .32 - .07 * sin(t)) ** 2);
        const y = .045 - v * .32 + (.088 + .275 * right + .135 * left) * ridge + .052 * sin(x * 11 + v * 6 - t)
          + .026 * sin(x * 18 - v * 7 + t * 1.2) + .015 * cos(x * 28 + v * 9 - t * .61);
        const [px, py] = project(x, y, (v - .5) * 1.48);
        line[j * 2] = px;
        line[j * 2 + 1] = py;
        ctx.lineTo(px, py);
      }
      const opacity = .03 + .34 * sin(PI * v) ** 1.65 * (.68 + .32 * sin(v * 17 - time)) + .19 * exp(-110 * (v - .46) ** 2);
      ctx.strokeStyle = `rgba(158,230,37,${opacity})`;
      ctx.lineWidth = .8;
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(155,221,53,.135)";
    ctx.lineWidth = .65;
    for (let j = 0; j <= 308; j += 4) {
      ctx.beginPath();
      for (let i = 3; i < 57; i++) ctx.lineTo(grid[i][j], grid[i][j + 1]);
      ctx.stroke();
    }
    for (let i = 4; i < 58; i += 2) {
      const size = .8 + .92 * i / 58;
      ctx.fillStyle = `rgba(190,255,74,${.62 * sin(i / 58 * PI) ** 2})`;
      for (let j = 0; j <= 308; j += 4) ctx.fillRect(grid[i][j] - size / 2, grid[i][j + 1] - size / 2, size, size);
    }
    const trace = grid[27];
    ctx.beginPath();
    for (let j = 0; j <= 308; j += 2) ctx.lineTo(trace[j], trace[j + 1]);
    for (const [width, alpha] of [[14,.024],[6,.065],[2.6,.21],[1.35,.93]]) {
      ctx.lineWidth = width;
      ctx.strokeStyle = `rgba(191,255,47,${alpha})`;
      ctx.stroke();
    }
    for (let i = 0; i < 5; i++) {
      const p = 154 * ((.1 + i * .2 + time * .028) % 1), j = Math.floor(p) * 2;
      const lerp = (k: number) => trace[k] + (trace[k + 2] - trace[k]) * (p % 1);
      const x = lerp(j), y = lerp(j + 1);
      glow(x, y, 25, "rgba(172,255,28,.37)");
      ctx.beginPath(); ctx.arc(x, y, 3, 0, 2 * PI);
      ctx.fillStyle = "#edffac"; ctx.fill();
      ctx.beginPath(); ctx.arc(x, y, 6 + 1.5 * sin(time * 2 + i), 0, 2 * PI);
      ctx.strokeStyle = "rgba(200,255,91,.5)"; ctx.lineWidth = 1; ctx.stroke();
    }
  }

  function galaxy() {
    const project = camera(h);
    const tilt = .36 + .09 * sin(time * .28) + my * .12, angle = .18 + .07 * cos(time * .31) + .1 * mx;
    const radius = Math.min(.99, w / h * .46);
    glow(w / 2, h / 2, h * .33, "#b9f63848");
    for (const [r, scatter, arm, size, light] of stars) {
      const theta = arm + r * 6.75 - time * (.14 + .19 * (1 - r)) + scatter * (.8 + r * .27);
      const x = radius * r * cos(theta), z = radius * r * sin(theta);
      const y = z * tilt + (light - .5) * (.02 + .065 * (1 - r));
      const [px, py] = project(x * cos(angle) - y * sin(angle), y * cos(angle) + x * sin(angle), z * .64);
      const side = Math.max(.45, h * .0049) * (size ** 4 * 1.26 + .37) * (1 + .44 * z);
      const alpha = (.3 + .65 * light) * (1 - r ** 3) * (.82 + .18 * sin(3 * time + light * 110));
      const color = r < .13 ? "252,255,187" : arm > 3 ? "152,115,255" : "185,246,57";
      ctx.fillStyle = `rgba(${color},${alpha})`;
      ctx.fillRect(px, py, side, side);
      if (size > .978) glow(px, py, side * 4, `rgba(${color},${alpha * .37})`);
    }
    glow(w / 2, h / 2, h * .094, "#c4ff39b8");
    glow(w / 2, h / 2, h * .042, "#fffdb9");
  }

  function face(color: string | CanvasGradient, corners: Point[]) {
    ctx.beginPath();
    for (const [x, y] of corners) ctx.lineTo(x, y);
    ctx.fillStyle = color;
    ctx.fill();
  }

  function bars() {
    // Match the 48° camera and group translation in Animations2. The camera
    // faces straight down -Z; its height is a translation, not a rotation.
    const yaw = -.55 + mx * .16, pitch = .24 - my * .08;
    const cy = cos(yaw), sy = sin(yaw), cx = cos(pitch), sx = sin(pitch);
    const focal = referenceHeight / (2 * Math.tan(24 * PI / 180));
    // Crop vertically to the artwork slot, keeping the full panel's horizontal scale.
    const horizon = Math.max(h - referenceHeight * .54, -referenceHeight * .11);
    function project(x: number, y: number, z: number): Point {
      const d = z * cy - x * sy;
      const s = focal / (12 - d * cx - y * sx);
      return [w / 2 + (.6 + x * cy + z * sy) * s, horizon + (5.55 - y * cx + d * sx) * s];
    }
    // With this range of angles, increasing either grid index moves toward
    // the camera. The original column-major order paints occluders last.
    for (const { x, u, v, base, phase, highlight } of blocks) {
      const height = Math.max(.28, base + .55 * sin(time * 1.6 + phase) + .25 * cos(time * .9 - x * .3));
      const plane = (y: number, r: number) => [project(u-r,y,v-r), project(u+r,y,v-r), project(u+r,y,v+r), project(u-r,y,v+r)];
      const cap = plane(height + .0555, .315);
      if (cap[0][1] >= h) continue;
      const bottom = plane(0, .31), top = plane(height, .31);
      const gradient = ctx.createLinearGradient(0, top[2][1], 0, bottom[2][1]);
      gradient.addColorStop(0, highlight ? "#668717" : "#252a34");
      gradient.addColorStop(1, highlight ? "#262f18" : "#111319");
      face(gradient, [bottom[2], bottom[3], top[3], top[2]]);
      face(highlight ? "#3c5012" : "#151820", [bottom[1], bottom[2], top[2], top[1]]);
      face(highlight ? "#a1ce29" : "#252932", [top[1], top[2], top[3], cap[3], cap[2], cap[1]]);
      face(highlight ? "#caff33" : "#2d323e", cap);
    }
  }

  return {
    point(x: number, y: number) { targetX = x; targetY = y; },
    draw(mode: "Wave" | "Bars" | "Galaxy", delta: number) {
      if (!delta) {
        w = canvas.clientWidth; h = canvas.clientHeight;
        // Animations2 uses a 440px minimum panel including a 1px divider.
        referenceHeight = Math.max(439, canvas.parentElement!.clientHeight);
        const ratio = Math.min(2, devicePixelRatio);
        canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio);
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      } else {
        time += delta;
        // Animations2 lerps 5.5% at 60 Hz. Use the same response time at 90–144 Hz.
        const blend = mode === "Bars" ? 1 - .945 ** (delta * 60) : .072;
        mx += (targetX - mx) * blend; my += (targetY - my) * blend;
      }
      if (!w || !h) return;
      ctx.fillStyle = "#0d0f10";
      ctx.fillRect(0, 0, w, h);
      if (mode === "Bars") return bars();
      const t = time * .49;
      glow(w * .78, h * .5, h * .51, "rgba(142,215,28,.115)");
      glow(w * .13, h * .6, h * .43, "rgba(153,221,19,.06)");
      for (const [x, y, size, phase] of dust) {
        ctx.fillStyle = `rgba(202,255,98,${.06 + size * .55 * (.6 + .4 * sin(phase + time))})`;
        ctx.beginPath();
        ctx.arc((x + .018 * mx * size + .007 * sin(t + phase)) * w, (y + 1 - time * .011 * size % 1) % 1 * h,
          size * 1.18 + .22, 0, 2 * PI);
        ctx.fill();
      }
      ctx.globalCompositeOperation = "lighter";
      if (mode === "Wave") wave(t); else galaxy();
      ctx.globalCompositeOperation = "source-over";
    },
  };
}
