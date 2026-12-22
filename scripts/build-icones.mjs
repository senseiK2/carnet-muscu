// Génère les icônes de l'appli (PNG) à partir d'un SVG : npm run icones
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');

// « La fonte » : le bout d'une barre chargée, aux couleurs des disques olympiques.
// `marge` réduit le dessin pour les icônes « maskable » ; la barre touche toujours le bord gauche.
const disque = (x, largeur, hauteur, couleur) => `
    <rect x="${x}" y="${256 - hauteur / 2}" width="${largeur}" height="${hauteur}" rx="14" fill="${couleur}"/>
    <rect x="${x + largeur - 14}" y="${266 - hauteur / 2}" width="14" height="${hauteur - 20}" fill="#000" fill-opacity="0.22"/>`;
const svg = (marge = 0, coins = 0) => {
  const e = 1 - marge * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="${coins}" fill="#1b1a19"/>
  <g transform="translate(${512 * marge} ${512 * marge}) scale(${e})">
    <rect x="-100" y="238" width="190" height="36" fill="#a7a39b"/>
    <rect x="84" y="190" width="32" height="132" rx="4" fill="#d2cec5"/>${disque(124, 92, 340, '#c8261c')}${disque(224, 82, 340, '#1d55b0')}${disque(314, 68, 280, '#f2bd1d')}
    <rect x="390" y="224" width="74" height="64" rx="10" fill="#d2cec5"/>
  </g>
</svg>`;
};

await writeFile(join(PUBLIC, 'favicon.svg'), svg(0, 112).replace('<g ', '<clipPath id="c"><rect width="512" height="512" rx="112"/></clipPath><g clip-path="url(#c)"><g ').replace('</g>', '</g></g>'));
const png = (s, taille, nom) => sharp(Buffer.from(s)).resize(taille, taille).png().toFile(join(PUBLIC, nom));
await png(svg(0, 112), 192, 'icon-192.png');
await png(svg(0, 112), 512, 'icon-512.png');
await png(svg(0.12), 512, 'icon-maskable-512.png');
// iOS arrondit lui-même les coins : fond plein.
await png(svg(0.02), 180, 'apple-touch-icon.png');
console.log('Icônes générées dans public/');
