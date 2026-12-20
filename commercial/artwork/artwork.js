/* Tashmak commercial: original print artwork, drawn in code (no third-party art or logos).
 * Shared by the Remotion garment scenes and the HyperFrames motion graphics.
 * Every design draws into a square of side `s` on a transparent ground: draw(ctx, s).
 * Needs fonts loaded first: "Archivo Black", "League Gothic", "Montserrat".
 * Plain script (no modules) so HyperFrames can load it with <script src>; it sets window.TashmakArt.
 */
(function (g) {
  const TAU = Math.PI * 2;

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function arcText(ctx, text, cx, cy, r, startAngle, spacing, inward) {
    ctx.save();
    let a = startAngle;
    for (const ch of text) {
      const w = ctx.measureText(ch).width;
      const da = (w + spacing) / r;
      ctx.save();
      ctx.translate(cx + Math.cos(a + da / 2) * r, cy + Math.sin(a + da / 2) * r);
      ctx.rotate(a + da / 2 + (inward ? -Math.PI / 2 : Math.PI / 2));
      ctx.fillText(ch, -w / 2, 0);
      ctx.restore();
      a += da;
    }
    ctx.restore();
  }

  function textWidth(ctx, text, spacing) {
    let w = 0;
    for (const ch of text) w += ctx.measureText(ch).width + spacing;
    return w - spacing;
  }

  // 1. Retro sunset: striped sun, waves, arched type.
  function sunClub(ctx, s) {
    const cx = s / 2, cy = s * 0.5, r = s * 0.3;
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.clip();
    const gr = ctx.createLinearGradient(0, cy - r, 0, cy + r);
    gr.addColorStop(0, "#ffd23f"); gr.addColorStop(0.45, "#ff7a3d"); gr.addColorStop(0.75, "#ff3f7f"); gr.addColorStop(1, "#8a3ffc");
    ctx.fillStyle = gr; ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    // stripe cut-outs, thicker towards the bottom
    ctx.globalCompositeOperation = "destination-out";
    for (let i = 0; i < 6; i++) {
      const y = cy + r * (0.12 + i * 0.15);
      ctx.fillRect(cx - r, y, r * 2, s * (0.006 + i * 0.0045));
    }
    ctx.restore();
    // waves
    ctx.lineCap = "round";
    const waveCols = ["#2bd4c9", "#289193", "#1b6f8a"];
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      const y0 = cy + r * 0.95 + k * s * 0.045;
      for (let x = cx - r * 1.25; x <= cx + r * 1.25; x += 2) {
        const y = y0 + Math.sin((x / s) * TAU * 5 + k) * s * 0.012;
        x === cx - r * 1.25 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.strokeStyle = waveCols[k]; ctx.lineWidth = s * 0.022; ctx.stroke();
    }
    // arched title
    ctx.fillStyle = "#ff3f7f";
    ctx.font = `${Math.round(s * 0.115)}px "Archivo Black"`;
    const sp = s * 0.004, rr = r * 1.24;
    const tw = textWidth(ctx, "SUN CLUB", sp);
    ctx.lineWidth = s * 0.012; ctx.strokeStyle = "#ffd23f";
    arcText(ctx, "SUN CLUB", cx, cy, rr, -Math.PI / 2 - tw / rr / 2, sp, false);
    ctx.font = `600 ${Math.round(s * 0.04)}px Montserrat`;
    ctx.fillStyle = "#1b6f8a"; ctx.textAlign = "center";
    ctx.fillText("SURF \u00B7 SUN \u00B7 REPEAT", cx, cy + r * 1.62);
    ctx.textAlign = "left";
  }

  // 2. Bauhaus grid: flat geometric tiles in a bright palette.
  function bauhaus(ctx, s) {
    const pal = ["#ff4d3d", "#ffc531", "#2f5bea", "#289193", "#1b1b1b", "#f6efe2"];
    const n = 4, m = s * 0.1, c = (s - 2 * m) / n;
    const rnd = mulberry32(11);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const x = m + i * c, y = m + j * c;
        const bg = pal[Math.floor(rnd() * pal.length)];
        let fg = pal[Math.floor(rnd() * pal.length)];
        if (fg === bg) fg = pal[(pal.indexOf(bg) + 2) % pal.length];
        ctx.fillStyle = bg; ctx.fillRect(x, y, c + 0.5, c + 0.5);
        ctx.fillStyle = fg;
        const kind = Math.floor(rnd() * 5), rot = Math.floor(rnd() * 4);
        ctx.save(); ctx.translate(x + c / 2, y + c / 2); ctx.rotate((rot * Math.PI) / 2);
        ctx.beginPath();
        if (kind === 0) { ctx.moveTo(-c / 2, -c / 2); ctx.arc(-c / 2, -c / 2, c, 0, Math.PI / 2); }
        else if (kind === 1) { ctx.arc(0, c / 2, c / 2, Math.PI, TAU); }
        else if (kind === 2) { ctx.moveTo(-c / 2, c / 2); ctx.lineTo(c / 2, c / 2); ctx.lineTo(-c / 2, -c / 2); }
        else if (kind === 3) { ctx.arc(0, 0, c * 0.34, 0, TAU); }
        else { ctx.rect(-c / 2, -c / 6, c, c / 3); }
        ctx.fill(); ctx.restore();
      }
    ctx.font = `${Math.round(s * 0.05)}px "Archivo Black"`;
    ctx.fillStyle = "#1b1b1b"; ctx.textAlign = "center";
    ctx.fillText("FORM + COLOUR", s / 2, s - m * 0.28);
    ctx.textAlign = "left";
  }

  // 3. Stacked streetwear type with offset shadow and a bolt.
  function makeNoise(ctx, s) {
    const lines = [["MAKE", "#ffe14d"], ["SOME", "#ff4fa3"], ["NOISE", "#2bd4c9"]];
    ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    // each word fills 80% of the width; then the stack is scaled to fit 88% of the height
    const sizes = lines.map(([word]) => {
      ctx.font = `100px "League Gothic"`;
      return (s * 0.8 * 100) / ctx.measureText(word).width;
    });
    const stack = sizes.reduce((a, b) => a + b * 0.8, 0);
    const k = Math.min(1, (s * 0.88) / stack);
    let y = s * 0.06;
    lines.forEach(([word, col], i) => {
      const fs = sizes[i] * k;
      y += fs * 0.8;
      ctx.font = `${Math.round(fs)}px "League Gothic"`;
      ctx.lineJoin = "round";
      ctx.lineWidth = s * 0.03; ctx.strokeStyle = "#1b1b1b";
      ctx.fillStyle = "#1b1b1b";
      ctx.fillText(word, s / 2 + s * 0.018, y + s * 0.018);
      ctx.strokeText(word, s / 2, y);
      ctx.fillStyle = col; ctx.fillText(word, s / 2, y);
    });
    ctx.textAlign = "left";
    // bolt
    ctx.save(); ctx.translate(s * 0.83, s * 0.2); ctx.rotate(0.25);
    ctx.beginPath();
    const b = s * 0.09;
    ctx.moveTo(0, -b); ctx.lineTo(-b * 0.55, b * 0.15); ctx.lineTo(-b * 0.05, b * 0.15);
    ctx.lineTo(-b * 0.25, b * 1.1); ctx.lineTo(b * 0.55, -b * 0.2); ctx.lineTo(b * 0.05, -b * 0.2); ctx.closePath();
    ctx.fillStyle = "#ffe14d"; ctx.fill(); ctx.lineWidth = s * 0.015; ctx.strokeStyle = "#1b1b1b"; ctx.stroke();
    ctx.restore();
  }

  // 4. Mountain badge: layered peaks, stars, circular type.
  function peaks(ctx, s) {
    const cx = s / 2, cy = s / 2, r = s * 0.36;
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.clip();
    const sky = ctx.createLinearGradient(0, cy - r, 0, cy + r);
    sky.addColorStop(0, "#152a4a"); sky.addColorStop(0.6, "#7b3fa0"); sky.addColorStop(1, "#ff8a5c");
    ctx.fillStyle = sky; ctx.fillRect(cx - r, cy - r, 2 * r, 2 * r);
    const rnd = mulberry32(5);
    ctx.fillStyle = "#fff8e7";
    for (let i = 0; i < 40; i++) {
      const x = cx - r + rnd() * 2 * r, y = cy - r + rnd() * r;
      ctx.beginPath(); ctx.arc(x, y, s * (0.002 + rnd() * 0.004), 0, TAU); ctx.fill();
    }
    ctx.beginPath(); ctx.arc(cx + r * 0.35, cy - r * 0.35, r * 0.13, 0, TAU); ctx.fillStyle = "#ffe9b0"; ctx.fill();
    const layers = ["#2d1f5e", "#1f6f78", "#289193", "#14363f"];
    layers.forEach((col, k) => {
      ctx.beginPath();
      const base = cy + r * (0.05 + k * 0.2);
      ctx.moveTo(cx - r, cy + r);
      for (let x = 0; x <= 2 * r; x += r / 40) {
        const p = x / (2 * r);
        const h = Math.abs(Math.sin(p * Math.PI * (2 + k) + k * 1.7)) * r * (0.45 - k * 0.07);
        ctx.lineTo(cx - r + x, base - h);
      }
      ctx.lineTo(cx + r, cy + r); ctx.closePath(); ctx.fillStyle = col; ctx.fill();
    });
    ctx.restore();
    ctx.lineWidth = s * 0.018; ctx.strokeStyle = "#fff8e7";
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.stroke();
    ctx.lineWidth = s * 0.006;
    ctx.beginPath(); ctx.arc(cx, cy, r * 1.27, 0, TAU); ctx.stroke();
    ctx.fillStyle = "#fff8e7";
    ctx.font = `${Math.round(s * 0.058)}px "Archivo Black"`;
    const sp = s * 0.006, rr = r * 1.08;
    const top = "WILD HEIGHTS";
    arcText(ctx, top, cx, cy, rr, -Math.PI / 2 - textWidth(ctx, top, sp) / rr / 2, sp, false);
    ctx.font = `700 ${Math.round(s * 0.04)}px Montserrat`;
    const bottom = "ADVENTURE CLUB";
    const bw = textWidth(ctx, bottom, sp);
    // bottom text reads left-to-right along the lower arc
    ctx.save();
    let a = Math.PI / 2 + bw / (rr * 1.12) / 2;
    for (const ch of bottom) {
      const w = ctx.measureText(ch).width, da = (w + sp) / (rr * 1.12);
      ctx.save();
      ctx.translate(cx + Math.cos(a - da / 2) * rr * 1.12, cy + Math.sin(a - da / 2) * rr * 1.12);
      ctx.rotate(a - da / 2 - Math.PI / 2);
      ctx.fillText(ch, -w / 2, s * 0.014);
      ctx.restore();
      a -= da;
    }
    ctx.restore();
  }

  // 5. Y2K sparkle stars with chrome gradient type.
  function starChild(ctx, s) {
    function sparkle(x, y, r, fill) {
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        ctx.quadraticCurveTo(x, y, x + Math.cos(a) * r, y + Math.sin(a) * r);
        ctx.quadraticCurveTo(x, y, x + Math.cos(a + Math.PI / 2) * r, y + Math.sin(a + Math.PI / 2) * r);
      }
      ctx.fillStyle = fill; ctx.fill();
    }
    const chrome = ctx.createLinearGradient(0, s * 0.15, 0, s * 0.85);
    chrome.addColorStop(0, "#e9f7ff"); chrome.addColorStop(0.35, "#8fd8ff"); chrome.addColorStop(0.5, "#3c4dff");
    chrome.addColorStop(0.62, "#ff8cf0"); chrome.addColorStop(1, "#fff1fb");
    ctx.moveTo(s / 2, s * 0.08);
    sparkle(s * 0.5, s * 0.3, s * 0.2, chrome);
    sparkle(s * 0.2, s * 0.18, s * 0.07, "#ff8cf0");
    sparkle(s * 0.82, s * 0.36, s * 0.09, "#2bd4c9");
    sparkle(s * 0.78, s * 0.1, s * 0.04, "#ffe14d");
    ctx.textAlign = "center";
    ctx.font = `${Math.round(s * 0.2)}px "Archivo Black"`;
    ctx.lineJoin = "round";
    for (const [word, y] of [["STAR", 0.7], ["CHILD", 0.89]]) {
      ctx.lineWidth = s * 0.025; ctx.strokeStyle = "#3c4dff"; ctx.strokeText(word, s / 2, s * y);
      ctx.fillStyle = chrome; ctx.fillText(word, s / 2, s * y);
    }
    ctx.textAlign = "left";
  }

  // 6. Bloom: layered flower illustration.
  function bloom(ctx, s) {
    const rnd = mulberry32(3);
    function flower(x, y, r, petals, c1, c2, core) {
      for (let i = 0; i < petals; i++) {
        const a = (i / petals) * TAU;
        ctx.save(); ctx.translate(x, y); ctx.rotate(a);
        const gr = ctx.createLinearGradient(0, 0, r, 0);
        gr.addColorStop(0, c2); gr.addColorStop(1, c1);
        ctx.beginPath(); ctx.ellipse(r * 0.55, 0, r * 0.5, r * 0.22, 0, 0, TAU);
        ctx.fillStyle = gr; ctx.fill(); ctx.restore();
      }
      ctx.beginPath(); ctx.arc(x, y, r * 0.22, 0, TAU); ctx.fillStyle = core; ctx.fill();
      for (let i = 0; i < 10; i++) {
        const a = rnd() * TAU, d = rnd() * r * 0.15;
        ctx.beginPath(); ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, r * 0.03, 0, TAU);
        ctx.fillStyle = "#1b1b1b"; ctx.fill();
      }
    }
    function leaf(x, y, l, a, col) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(a);
      ctx.beginPath(); ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(l * 0.5, -l * 0.3, l, 0); ctx.quadraticCurveTo(l * 0.5, l * 0.3, 0, 0);
      ctx.fillStyle = col; ctx.fill(); ctx.restore();
    }
    leaf(s * 0.5, s * 0.55, s * 0.34, -2.4, "#1f8a5c");
    leaf(s * 0.5, s * 0.55, s * 0.3, -0.6, "#289193");
    leaf(s * 0.48, s * 0.6, s * 0.28, 2.2, "#2bb673");
    leaf(s * 0.55, s * 0.58, s * 0.26, 0.6, "#1f8a5c");
    flower(s * 0.33, s * 0.4, s * 0.15, 9, "#ff4fa3", "#ffd1e8", "#ffc531");
    flower(s * 0.66, s * 0.36, s * 0.18, 12, "#ff7a3d", "#ffe0c2", "#ffe14d");
    flower(s * 0.52, s * 0.62, s * 0.13, 7, "#8a3ffc", "#e3d1ff", "#ffc531");
    flower(s * 0.24, s * 0.66, s * 0.08, 6, "#ffc531", "#fff4c2", "#ff7a3d");
    flower(s * 0.78, s * 0.64, s * 0.09, 8, "#2bd4c9", "#d4fbf8", "#ff4fa3");
    ctx.textAlign = "center";
    ctx.font = `${Math.round(s * 0.19)}px "League Gothic"`;
    ctx.fillStyle = "#1b1b1b";
    ctx.fillText("IN FULL BLOOM", s / 2 + s * 0.008, s * 0.93 + s * 0.008);
    ctx.fillStyle = "#ff4fa3";
    ctx.fillText("IN FULL BLOOM", s / 2, s * 0.93);
    ctx.textAlign = "left";
  }

  const designs = { sunClub, bauhaus, makeNoise, peaks, starChild, bloom };

  /** Draw a design into a new canvas of side `size` (px). */
  function render(name, size, doc) {
    const d = doc || g.document;
    const c = d.createElement("canvas");
    c.width = c.height = size;
    designs[name](c.getContext("2d"), size);
    return c;
  }

  const FONTS = ['48px "Archivo Black"', '48px "League Gothic"', "600 48px Montserrat", "700 48px Montserrat"];
  function fontsReady(doc) {
    const d = doc || g.document;
    return Promise.all(FONTS.map((f) => d.fonts.load(f)));
  }

  g.TashmakArt = { designs, names: Object.keys(designs), render, fontsReady, mulberry32 };
})(typeof window !== "undefined" ? window : globalThis);
