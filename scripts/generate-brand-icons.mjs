import sharp from 'sharp';
import { writeFile } from 'node:fs/promises';
const bars = [14,28,40,26,18].map((h,i)=>`<rect x="${10+i*9}" y="${32-h/2}" width="6" height="${h}" rx="3" fill="#2855ff"/>`).join('');
const svg = (radius=14) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="Voicetosong"><rect width="64" height="64" rx="${radius}" fill="#eef2ff"/>${bars}</svg>\n`;
await writeFile('public/brand/logo.svg',svg());
await writeFile('public/favicon.svg',svg());
const images=[];
for (const size of [16,32,48,96,192,512]) {
 const png=await sharp(Buffer.from(svg())).resize(size,size).png().toBuffer();
 await writeFile(`public/favicon-${size}.png`,png);
 if(size<=48) images.push({size,png});
 if(size===96) await writeFile('public/favicon.png',png);
}
await sharp(Buffer.from(svg(0))).resize(180,180).png().toFile('public/apple-touch-icon.png');
const header=Buffer.alloc(6+16*images.length);header.writeUInt16LE(1,2);header.writeUInt16LE(images.length,4);
let offset=header.length;
images.forEach(({size,png},i)=>{const n=6+16*i;header[n]=size;header[n+1]=size;header.writeUInt16LE(1,n+4);header.writeUInt16LE(32,n+6);header.writeUInt32LE(png.length,n+8);header.writeUInt32LE(offset,n+12);offset+=png.length;});
await writeFile('public/favicon.ico',Buffer.concat([header,...images.map(x=>x.png)]));
