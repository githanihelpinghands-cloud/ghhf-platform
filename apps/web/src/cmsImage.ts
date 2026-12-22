export type CmsImageCrop = 'original' | 'wide' | 'square' | 'portrait';

export async function prepareCmsImage(file:File,crop:CmsImageCrop):Promise<File>{
 if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw new Error('Select a JPEG, PNG, or WebP image.');
 if(file.size>5*1024*1024)throw new Error('The original image exceeds the 5 MB CMS limit.');
 const image=await createImageBitmap(file);
 try{
  const ratios={original:image.width/image.height,wide:16/9,square:1,portrait:4/5};
  const ratio=ratios[crop];
  const width=Math.min(image.width,Math.round(image.height*ratio));
  const height=Math.min(image.height,Math.round(width/ratio));
  const scale=Math.min(1,1600/Math.max(width,height));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(width*scale));
  canvas.height=Math.max(1,Math.round(height*scale));
  const context=canvas.getContext('2d');
  if(!context)throw new Error('Image processing is unavailable in this browser.');
  context.drawImage(image,(image.width-width)/2,(image.height-height)/2,width,height,0,0,canvas.width,canvas.height);
  const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/webp',.84));
  if(!blob||blob.type!=='image/webp'||blob.size>5*1024*1024)throw new Error('The cropped WebP could not be saved.');
  return new File([blob],file.name.replace(/\.[^.]+$/,'')+'-'+crop+'.webp',{type:blob.type});
 }finally{image.close();}
}
