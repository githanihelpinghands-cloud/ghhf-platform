import Image from 'next/image';
import {CmsStories,Crop} from './CmsStories';
import Link from 'next/link';
import {ArrowRight,BookOpen,HeartHandshake,Mail,MapPin,Phone,Sprout} from 'lucide-react';
import type {ReactNode} from 'react';
import {publicImage,type PublicRecord} from '../lib/public-data';
import {editorialPaths} from '../lib/editorial';
import {HorizontalShowcase,type ShowcaseItem} from './HorizontalShowcase';
import {ContactDraft} from './ContactDraft';
import {ImpactNumber} from './ImpactNumber';
import {publicContactDetails} from './PublicContacts';

function showcase(records:PublicRecord[]):ShowcaseItem[]{
 return records.filter(item=>item.visible!==false).flatMap(item=>{
  const image=publicImage(item);
  const pdf=item.document?'/public-media/certifications/'+item.slug+'/document':undefined;
  return image||pdf?[{id:item.slug,title:item.title,caption:item.summary,image,alt:item.imageAlt,issuer:item.issuer,date:item.date,pdf}]:[];
 });
}
type Props={content:Map<string,PublicRecord[]>;options:Map<string,PublicRecord>};
export function HopeEditorialSections({content,options}:Props){
 const get=(key:string)=>content.get(key)??[];
 const label=(key:string,fallback:string)=>options.get(key)?.title??fallback;
 const summary=(key:string,fallback:string)=>options.get(key)?.summary??fallback;
 function action(key:string,text:string,destination='/'+key){
  const config=options.get(key);
  return <Link prefetch={false} className="hope-button forest" href={config?.href&&editorialPaths.has(config.href)?config.href:destination}>
   {config?.cta??text}<ArrowRight size={16}/>
  </Link>;
 }
 const sections:{key:string;body:ReactNode}[]=[];
 function add(key:string,body:ReactNode){if(options.get(key)?.visible!==false)sections.push({key,body});}

 if(get('management').length)add('management',<section className="cms-preview" data-reveal>
  <div className="r5-section-intro"><h2>{label('management','Meet Our Management')}</h2>{action('management','Meet Our Management')}</div>
  <CmsStories kind="management" items={get('management').slice(0,3)} preview/>
 </section>);
 if(get('team').length)add('team',<section className="cms-preview" data-reveal>
  <div className="r5-section-intro"><h2>{label('team','The People Behind the Work')}</h2>{action('team','View Our Team')}</div>
  <CmsStories kind="team" items={get('team').slice(0,4)} preview/>
 </section>);
 if(get('achievements').length)add('achievements',<section className="cms-preview" data-reveal>
  <div className="r5-section-intro"><h2>{label('achievements','Our Achievements')}</h2>{action('achievements','View All Achievements')}</div>
  <CmsStories kind="achievements" items={get('achievements').slice(0,3)} preview/>
 </section>);
 // MASTER25-R7-FIX: Gallery and Certifications are mandatory homepage sections.
 // They render even with zero published CMS records (empty states inside the showcase).
 const gallery=showcase(get('gallery'));
 const galleryOptions=options.get('gallery');
 sections.push({key:'gallery',body:!content.has('gallery')?<p role="status">Published gallery temporarily unavailable. Please reload to retry.</p>:<HorizontalShowcase items={gallery} kind="gallery"
  heading={galleryOptions?.title} description={galleryOptions?.summary} cta={galleryOptions?.cta}/>});
 const certificateOptions=options.get('certifications');
 const certificates=showcase(get('certifications'));
 sections.push({key:'certifications',body:!content.has('certifications')?<p role="status">Published certifications temporarily unavailable. Please reload to retry.</p>:<HorizontalShowcase items={certificates} kind="certifications" heading={certificateOptions?.title} description={certificateOptions?.summary} cta={certificateOptions?.cta}/>});
 if(get('testimonials').length)add('testimonials',<section className="cms-preview" data-reveal>
  <div className="r5-section-intro"><h2>{label('testimonials','Impact Stories')}</h2>{action('testimonials','Read More Stories')}</div>
  <CmsStories kind="testimonials" items={get('testimonials').slice(0,3)} preview/>
 </section>);
 if(get('news').length)add('news',<section className="cms-preview" data-reveal>
  <div className="r5-section-intro"><h2>{label('news','News and Updates')}</h2>{action('news','View All News')}</div>
  <CmsStories kind="news" items={get('news').slice(0,4)} preview/>
 </section>);
 add('solutions',<section className="r5-solutions" data-reveal aria-labelledby="r5-solutions">
  <div className="r5-section-intro"><div><p className="eyebrow">Programmes and services</p><h2 id="r5-solutions">{label('solutions','Find the Right Support')}</h2></div>{action('solutions','Explore Our Solutions')}</div>
  {get("solutions").length?<CmsStories kind="solutions" items={get("solutions").slice(0,3)} preview/>:<>
  <div className="r5-service"><figure><Image src="/hope/beti.webp" alt="" width={750} height={410} sizes="(max-width:700px) 92vw, 44vw"/><figcaption>Programme illustration</figcaption></figure>
   <div className="r5-copy"><BookOpen size={29}/><h3>Education support</h3><p>Beti Yojana brings together education-support information and scheme guidance. Review the published requirements and find the next step for an eligible applicant.</p><Link href="/beti-yojana" className="text-link" prefetch={false}>Explore Beti Yojana <ArrowRight size={17}/></Link></div>
  </div>
  <div className="r5-service"><figure><Image src="/hope/shaadi.webp" alt="" width={750} height={410} sizes="(max-width:700px) 92vw, 44vw"/><figcaption>Programme illustration</figcaption></figure>
   <div className="r5-copy"><HeartHandshake size={29}/><h3>Marriage assistance</h3><p>Find Shaadi Yojana information, eligibility guidance and access to the existing member services used to manage applications.</p><Link href="/shaadi-yojana" className="text-link" prefetch={false}>Explore Shaadi Yojana <ArrowRight size={17}/></Link></div>
  </div></>}
 </section>);

 add('assistance',<section className="r5-assistance" data-reveal aria-labelledby="r5-assistance">
  <div className="r5-copy"><p className="eyebrow">Your Problems</p><h2 id="r5-assistance">{label('assistance','Know Where to Turn')}</h2>
   <p>{summary('assistance','If you need help with a Foundation scheme or an existing application, start with the relevant programme guidance. Members can sign in to use the services available to their account.')}</p>
   {action('assistance','Get Assistance')}</div>
  <figure><Image src="/hope/about.webp" alt="" width={900} height={480} sizes="(max-width:700px) 92vw, 46vw"/><figcaption>Illustrative image</figcaption></figure>
 </section>);

 const impact=get('impact');
 if(impact.length)add('impact',<section className="cms-intro cms-impact" data-reveal aria-labelledby="r5-impact">
  <div className="r5-copy"><p className="eyebrow">Published outcomes</p><h2 id="r5-impact">{label('impact','Our Impact')}</h2>
   <ul>{impact.slice(0,4).map(item=><li key={item.slug} data-story={item.slug}><Crop item={item}/>{item.metric!==undefined&&<strong><ImpactNumber value={item.metric}/></strong>}<h3>{item.title}</h3><p>{item.summary}</p></li>)}</ul>
   {action('impact','Explore Our Impact')}</div>
 </section>);

 add('membership-apply',<section className="r5-membership" data-reveal aria-labelledby="r5-membership">
  <figure><Image src="/hope/gathering.webp" alt="" width={1040} height={440} sizes="(max-width:700px) 92vw, 48vw"/><figcaption>Illustrative image</figcaption></figure>
  <div className="r5-copy"><p className="eyebrow">Foundation membership</p><h2 id="r5-membership">{label('membership-apply','Membership and Member Services')}</h2>
   <p>{summary('membership-apply','Members can access eligible schemes, application information and digital services through their existing accounts. Check the membership page for current application options.')}</p>
   {action('membership-apply','Apply Now','/membership/apply')}</div>
 </section>);

 const {phone,address,location,socials}=publicContactDetails([...get('contact'),...get('social')]);
 add('contact',<section className="r5-contact" data-reveal aria-labelledby="r5-contact">
  <div className="r5-copy"><p className="eyebrow">Contact Us</p><h2 id="r5-contact">{label('contact','Reach the Foundation')}</h2>
   <p>{summary('contact','For programme and application questions, check the scheme guidance or sign in to the portal connected to your account. The contact page lists Foundation channels when they are published.')}</p>
   {action('contact','Contact Us')}</div>
  <div className="r5-channels">
   {phone&&<a href={'tel:'+phone.replace(/[^+0-9]/g,'')}><Phone size={19}/>{phone}</a>}
   {address&&<a href={'mailto:'+address}><Mail size={19}/>{address}</a>}
   {location&&<p><MapPin size={19}/>{location}</p>}
   {!!socials.length&&<nav aria-label="Foundation social links">{socials.map(({name,url})=><a key={name} href={url}>{name}</a>)}</nav>}
   {address?<ContactDraft recipient={address}/>:<div><Sprout size={31}/><h3>Choose the right starting point</h3>
    <Link href="/eligibility" prefetch={false}>Programme eligibility <ArrowRight size={16}/></Link>
    <Link href="/faq" prefetch={false}>Frequently asked questions <ArrowRight size={16}/></Link>
   </div>}
  </div>
 </section>);
 return <div className="r5-editorial">{sections.map((section,index)=>({...section,order:options.get(section.key)?.order??index*10}))
  .sort((a,b)=>a.order-b.order).map(({key,body})=><div key={key} data-editorial={key}>{body}</div>)}</div>;
}
