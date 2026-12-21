// Génère les icônes de l'appli (PNG) à partir d'un SVG : npm run icones
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');

// Haltère verte sur fond sombre. `marge` réduit le dessin pour les icônes « maskable ».
const svg = (marge = 0) => {
  const e = 1 - marge * 2;
  const t = (v) => 256 + (v - 256) * e;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="${marge ? 0 : 112}" fill="#0f1115"/>
  <g fill="#4fd17a">
    <rect x="${t(96)}" y="${t(156)}" width="${56 * e}" height="${200 * e}" rx="${16 * e}"/>
    <rect x="${t(360)}" y="${t(156)}" width="${56 * e}" height="${200 * e}" rx="${16 * e}"/>
    <rect x="${t(48)}" y="${t(206)}" width="${40 * e}" height="${100 * e}" rx="${12 * e}"/>
    <rect x="${t(424)}" y="${t(206)}" width="${40 * e}" height="${100 * e}" rx="${12 * e}"/>
    <rect x="${t(152)}" y="${t(236)}" width="${208 * e}" height="${40 * e}" rx="${10 * e}"/>
  </g>
</svg>`;
};

await writeFile(join(PUBLIC, 'favicon.svg'), svg());
const png = (s, taille, nom) => sharp(Buffer.from(s)).resize(taille, taille).png().toFile(join(PUBLIC, nom));
await png(svg(), 192, 'icon-192.png');
await png(svg(), 512, 'icon-512.png');
await png(svg(0.12), 512, 'icon-maskable-512.png');
// iOS arrondit lui-même les coins : fond plein.
await png(svg(0.04).replace('rx="0"', 'rx="0"'), 180, 'apple-touch-icon.png');
console.log('Icônes générées dans public/');
