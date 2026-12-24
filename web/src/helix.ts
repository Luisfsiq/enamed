import { Component, ElementRef, viewChild } from "@angular/core";

// A small, deterministic illustration. Draw once at high resolution, even on mobile.
@Component({
  selector: "mt-helix",
  template:
    '<canvas #art aria-hidden="true" width="1320" height="620"></canvas>',
  styles: `
    :host {
      display: block;
      pointer-events: none;
      overflow: hidden;
    }
    canvas {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
      object-position: center;
    }
  `,
})
export class Helix {
  art = viewChild.required<ElementRef<HTMLCanvasElement>>("art");
  ngAfterViewInit() {
    const c = this.art().nativeElement.getContext("2d");
    if (!c) return;
    c.scale(2, 2);
    c.globalCompositeOperation = "lighter";
    let seed = 128;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const dot = (x: number, y: number, r: number, color: string) => {
      c.fillStyle = color;
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
    };
    const mint = "64,244,202",
      blue = "77,157,255";
    const glow = (
      x: number,
      y: number,
      r: number,
      color: string,
      alpha: number,
    ) => {
      const gradient = c.createRadialGradient(x, y, 0, x, y, r);
      gradient.addColorStop(0, "rgba(" + color + "," + alpha + ")");
      gradient.addColorStop(1, "rgba(" + color + ",0)");
      c.fillStyle = gradient;
      c.fillRect(x - r, y - r, r * 2, r * 2);
    };
    glow(285, 190, 200, mint, 0.12);
    glow(485, 120, 195, blue, 0.18);
    for (let i = 0; i < 700; i++) {
      dot(
        rand() * 660,
        rand() * 310,
        rand() ** 3 * 1.3,
        "rgba(138,215,255," + rand() * 0.6 + ")",
      );
    }
    c.translate(350, 155);
    c.lineWidth = 0.7;
    for (const radius of [146, 171, 240]) {
      c.strokeStyle = "#78cfff29";
      c.setLineDash(radius === 171 ? [2, 6] : []);
      c.beginPath();
      c.arc(0, 0, radius, 0, 2 * Math.PI);
      c.stroke();
    }
    c.setLineDash([]);
    for (const [x, y] of [
      [-236, -42],
      [183, 90],
      [42, -117],
      [-96, 127],
      [242, -91],
    ]) {
      c.fillStyle = "#8cf7fd9c";
      c.fillRect(x - 4, y, 9, 1);
      c.fillRect(x, y - 4, 1, 9);
    }
    c.rotate(-0.38);
    // Project a pair of helices with opposite phases, varying the light by depth.
    const point = (x: number, strand: number, angle = 0, r = 79) => {
      const t = x / 59 + 0.48 + strand * Math.PI + angle;
      const z = Math.cos(t);
      const scale = 1 + z * 0.105;
      return { x: x * scale, y: r * Math.sin(t) * scale, z: (z + 1) / 2 };
    };
    for (let x = -390; x <= 390; x += 13) {
      const a = point(x, 0),
        b = point(x, 1);
      const pigment = c.createLinearGradient(a.x, a.y, b.x, b.y);
      pigment.addColorStop(0, "#36ffdbcc");
      pigment.addColorStop(0.5, "#5cefff39");
      pigment.addColorStop(1, "#6794ffcf");
      c.lineWidth = 1.4;
      c.strokeStyle = pigment;
      c.beginPath();
      c.moveTo(a.x, a.y);
      c.lineTo(b.x, b.y);
      c.stroke();
      for (let j = 0; j <= 1; j += 0.09) {
        dot(a.x * (1 - j) + b.x * j, a.y * (1 - j) + b.y * j, 1, "#8bf8ff9c");
      }
    }
    for (const [strand, color] of [mint, blue].entries()) {
      for (let i = -4; i <= 4; i++) {
        c.beginPath();
        for (let x = -390; x < 390; x += 2) {
          const p = point(x, strand, i * 0.02, 79 + i * 1.5);
          c.lineTo(p.x, p.y);
        }
        c.strokeStyle = "rgba(" + color + ",.27)";
        c.lineWidth = i === 0 ? 1.6 : 0.5;
        c.stroke();
      }
      for (let x = -390; x <= 390; x += 0.25) {
        const p = point(
          x,
          strand,
          (rand() - 0.5) * 0.28,
          79 + (rand() - 0.5) * 20,
        );
        const light = 0.26 + p.z * 0.72;
        dot(
          p.x,
          p.y,
          (0.35 + rand() ** 3 * 1.6) * light,
          "rgba(" + color + "," + light + ")",
        );
        if (x % 13 === 0) {
          const node = point(x, strand);
          glow(node.x, node.y, 23, color, light * 0.52);
          dot(
            node.x,
            node.y,
            1.8 + light * 1.6,
            "rgba(" + color + "," + light + ")",
          );
          dot(node.x, node.y, light * 1.9, "#ddffff");
        }
      }
    }
  }
}
