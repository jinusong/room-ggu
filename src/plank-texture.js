import * as T from 'three';

const planks = new Map();
export function plankTexture(color) {
  if (planks.has(color)) return planks.get(color);
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  const base = new T.Color(color);
  const rows = 6,
    rh = 512 / rows;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 3) * 170 + (r % 2) * 60;
    for (let k = -2; k < 3; k++) {
      const x = offset + k * 300,
        tone = base.clone().offsetHSL(0, 0, (((((r * 7 + k * 13) % 9) + 9) % 9) - 4) * 0.005);
      g.fillStyle = `#${tone.getHexString()}`;
      g.fillRect(x, r * rh, 300, rh);
      g.fillStyle = 'rgba(40,28,16,0.12)';
      g.fillRect(x, r * rh, 2, rh);
    }
    g.fillStyle = 'rgba(40,28,16,0.1)';
    g.fillRect(0, r * rh, 512, 2);
    for (let i = 0; i < 7; i++) {
      g.strokeStyle = `rgba(60,40,20,${0.035 + (i % 3) * 0.015})`;
      g.beginPath();
      const y = r * rh + 8 + i * (rh / 7);
      for (let x = 0; x <= 512; x += 32) g.lineTo(x, y + Math.sin(x / 50 + r + i) * 1.5);
      g.stroke();
    }
  }
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.anisotropy = 4;
  tex.userData.shared = true;
  planks.set(color, tex);
  return tex;
}
