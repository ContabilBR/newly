import sharp from 'sharp';

const files = [
  'assets/icon.png',
  'assets/images/newly.png',
  'assets/splash-icon.png',
];

for (const f of files) {
  const m = await sharp(f).metadata();
  console.log(`${f}: ${m.width}x${m.height} channels=${m.channels} hasAlpha=${m.hasAlpha} format=${m.format}`);
}
