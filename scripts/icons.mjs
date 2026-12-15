// Rasterize the existing two-peak Treeni mark for home-screen launchers.
import {crc32,deflateSync} from 'node:zlib';
import {writeFileSync} from 'node:fs';
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b};
const chunk=(type,bytes)=>{
 const data=Buffer.concat([Buffer.from(type),bytes]);
 return Buffer.concat([u32(bytes.length),data,u32(crc32(data))]);
};
const peaks=[[[0,32],[17,2],[25.4,17],[20.4,25.6],[16.9,19.2],[9.5,32]],
 [[19.4,32],[32.4,9.2],[46,32],[35.9,32],[32.3,25.3],[28.7,32]]];
function hit(x,y){
 if((x-30)**2+(y-5)**2<4.3**2)return [255,134,69];
 const on=peaks.some(points=>points.reduce((inside,[a,b],i)=>{
  const [c,d]=points[(i+1)%points.length];
  return (b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a?!inside:inside;
 },false));
 return on?[246,255,248]:[16,63,54];
}
for(const size of [192,512]){
 const buf=Buffer.alloc(size*(size*3+1));
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const i=y*(size*3+1)+1+x*3;
  const rgb=[0,0,0];
  for(const a of [.25,.75])for(const b of [.25,.75]){
   const sample=hit((x+a)*64/size-9,(y+b)*64/size-15);
   for(let j=0;j<3;j++)rgb[j]+=sample[j];
  }
  for(let j=0;j<3;j++)buf[i+j]=Math.round(rgb[j]/4);
 }
 writeFileSync(new URL('../public/treeni-'+size+'.png',import.meta.url),Buffer.concat([
  Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',Buffer.concat([u32(size),u32(size),Buffer.from([8,2,0,0,0])])),
  chunk('IDAT',deflateSync(buf)),chunk('IEND',Buffer.alloc(0))]));
}
