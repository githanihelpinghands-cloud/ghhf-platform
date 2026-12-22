import type {Metadata} from 'next';
import Link from 'next/link';
import Image from 'next/image';
import {homepageContent} from '../../lib/public-data';
import {ArrowRight,Heart} from 'lucide-react';

export const metadata:Metadata={
 title:'गिथानी हेल्पिंग हैंड्स फाउंडेशन',
 description:'फाउंडेशन के कार्यक्रमों और डिजिटल सेवाओं की जानकारी।',
};
export default async function HindiHome(){
 const slide=(await homepageContent()).get('hero')?.find(item=>item.titleHi);

 return <main id="main" lang="hi" className="hope-home">
  <section className="hope-hero photo-hero">
   <div className="hero-frame"><Image src="/hope/gathering.webp" alt="" fill sizes="100vw" preload/></div>
   <div className="hope-shell hero-copy">
    <p className="eyebrow">गिथानी हेल्पिंग हैंड्स फाउंडेशन</p>
    <h1>{slide?.titleHi??<>आइए मिलकर बनाएँ<br/><em>एक उज्ज्वल भविष्य।</em></>}</h1>
    <p className="hero-intro">{slide?.summaryHi??'फाउंडेशन के कार्यक्रमों, सहायता और डिजिटल सेवाओं की जानकारी प्राप्त करें।'}</p>
    <div className="actions"><Link className="hope-button ivory" href="/work">कार्यक्रम देखें (अंग्रेज़ी) <ArrowRight size={16}/></Link><Link className="hope-button amber" href="/donate">दान की जानकारी <Heart size={16}/></Link></div>
   </div><span className="image-note">सांकेतिक चित्र</span>
  </section>
 </main>;
}
