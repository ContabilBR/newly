import sharp from 'sharp';
await sharp('assets/images/a5f61478-e56b-406f-941e-de1de9631fdf.jpeg')
  .png()
  .toFile('assets/images/app-icon.png');
console.log('Converted');
