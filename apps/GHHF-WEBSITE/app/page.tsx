import Image from 'next/image';
import {CmsStories,Crop} from '../components/CmsStories';
import Link from 'next/link';
import {ArrowRight,BookOpen,HeartHandshake,Users,Target,Eye,IdCard,Sprout,Heart} from 'lucide-react';
import {HopeHero} from '../components/HopeHero';
import {HopeEditorialSections} from '../components/HopeEditorialSections';
import {EditorialMotion} from '../components/EditorialMotion';
import {homepageContent} from '../lib/public-data';
import {editorialPaths} from '../lib/editorial';

const categories=[
 ['Education','Beti Yojana','/beti-yojana',BookOpen,'../editorial/community-hero'],
 ['Family assistance','Shaadi Yojana','/shaadi-yojana',HeartHandshake,'../editorial/community-about'],
 ['Membership','Foundation benefits','/membership',Users,'community'],
 ['Community services','Find support','/assistance',Sprout,'about'],
 ['Digital services','Foundation ID','/digital-id',IdCard,'services'],
] as const;

type Content=Awaited<ReturnType<typeof homepageContent>>;
const collection=(records:Content,key:string)=>records.get(key)??[];

export default async function Home(){
 const content=await homepageContent();
 const options=new Map(collection(content,'homepage').map(item=>[item.slug,item]));
 const visible=(id:string)=>options.get(id)?.visible!==false;
 const title=(id:string,fallback:string)=>options.get(id)?.title??fallback;
 function more(id:string,label:string,path='/'+id){
  const custom=options.get(id);
  return <Link prefetch={false} className="hope-button forest" href={custom?.href&&editorialPaths.has(custom.href)?custom.href:path}>{custom?.cta??label} <ArrowRight size={15}/></Link>;
 }
 const work=collection(content,'work').slice(0,5);
 const projects=collection(content,'projects').slice(0,3);
 const campaigns=collection(content,'campaigns').slice(0,2);
 const events=collection(content,'events').filter(item=>!item.date||!/^\d{4}-\d{2}-\d{2}$/.test(item.date)||item.date>=new Date().toISOString().slice(0,10)).slice(0,2);
 const president=collection(content,'president')[0]??options.get('president');
 const aboutRecord=collection(content,'about')[0]??collection(content,'company')[0];

 return <main id="main" className="hope-home editorial">
  <EditorialMotion/><HopeHero slides={collection(content,'hero').filter(item=>item.image)}/>
  <section className="foundation-intro" aria-labelledby="foundation-heading">
    <p className="foundation-name">GITHANII HELPING HANDS FOUNDATION</p>
    <h1 id="foundation-heading">Together for a<br/><em>Brighter Tomorrow.</em></h1>
    <p>Empowering lives. Strengthening communities.</p>
    <div className="foundation-actions">
      <Link prefetch={false} href="/work" className="hope-button forest">Explore Our Work <ArrowRight size={17}/></Link>
      <Link prefetch={false} href="/donate" className="hope-button amber">Donate Now <Heart size={17}/></Link>
    </div>
  </section>
  <div className="hope-shell">
   <nav className="hope-categories" aria-label="Foundation services">{categories.map(([name,sub,path,Icon])=><Link prefetch={false} href={path} key={path}><span><Icon size={23}/></span><div><strong>{name}</strong><small>{sub}</small></div></Link>)}</nav>
   {!!collection(content,'announcements').length&&<aside className="hope-notices" aria-label="Announcements">{collection(content,'announcements').slice(0,3).map(item=><Link prefetch={false} href="/news" key={item.slug}>{item.title} <ArrowRight size={14}/></Link>)}</aside>}
   {visible('about')&&<section className="cms-intro cms-about" data-reveal>
    <Crop item={aboutRecord}/>
    <div><h2>{title('about',aboutRecord?.title??'About the Foundation')}</h2><p>{options.get('about')?.summary??aboutRecord?.summary??'Explore the programmes and community services of Githanii Helping Hands Foundation.'}</p>
      <div className="mission-links"><Link prefetch={false} href="/mission"><Target size={24}/> Mission &amp; Vision</Link><Link prefetch={false} href="/objectives"><Eye size={24}/> Our Objectives</Link></div>
      {more('about','Read More About Us')}</div>
   </section>}
   {president&&visible('president')&&<section className="cms-intro cms-president" data-reveal>
    <Crop item={president}/><div><p className="eyebrow">President’s Message</p><h2>{president.title}</h2>
    <p>{president.summary}</p>{more('president','Read Full Message','/presidents-message')}</div>
   </section>}
   {visible('work')&&<section className="hope-band r7-work" data-section="work" data-reveal>
    <header><div><p className="eyebrow">Our Work</p><h2>{title('work','Our Areas of Work')}</h2><p>Explore Foundation programmes and services.</p></div>{more('work','View All Our Work')}</header>
    {work.length?<CmsStories kind="work" items={work} preview/>:<div className="hope-work">{
    categories.map(([name,,path,Icon,photo])=><Link prefetch={false} key={path} href={path}><Image src={(photo.startsWith('../editorial/')?photo.slice(2):'/hope/'+photo)+'.webp'} width={380} height={300} alt="" sizes="(max-width:780px) 44vw, 18vw"/><span><Icon size={18}/>{name}</span></Link>)}</div>}
   </section>}
   {visible('projects')&&projects.length>0&&<section className="hope-band" data-section="projects" data-reveal>
    <header><p className="eyebrow">Our Projects</p><h2>{title('projects','Projects Making a Difference')}</h2><p>Explore published project details and progress.</p>{more('projects','View All Projects')}</header>
    <CmsStories kind="projects" items={projects} preview/>
   </section>}
   <div className="hope-schemes" data-reveal>{[['beti-yojana','Beti Yojana','Education support and programme guidance.','beti',BookOpen],['shaadi-yojana','Shaadi Yojana','Marriage assistance and programme guidance.','shaadi',Heart]] .map(([id,label,description,photo,Icon])=>{
     if(typeof id!=='string'||!visible(id)||typeof Icon==='string')return null;
     const programme=collection(content,id)[0];
     return <section key={id} className="cms-scheme"><Crop item={programme}/><div><h2>{title(id,String(label))}</h2><p>{options.get(id)?.summary??programme?.summary??String(description)}</p>{more(id,'Learn More')}</div><Icon className="scheme-icon" size={30}/></section>;
   })}</div>
   {((visible('campaigns')&&campaigns.length>0)||(visible('events')&&events.length>0))&&<div className="hope-feature-pair" data-reveal>
    {visible('campaigns')&&campaigns.length>0&&<section><header><p className="eyebrow">Crowdfunding</p><h2>{title('campaigns','Support Our Campaigns')}</h2>{more('campaigns','View All Campaigns')}</header><CmsStories kind="campaigns" items={campaigns} preview/></section>}
    {visible('events')&&events.length>0&&<section><header><p className="eyebrow">Upcoming Events</p><h2>{title('events','Take Part in Our Next Event')}</h2>{more('events','View All Events')}</header><CmsStories kind="events" items={events} preview/></section>}
   </div>}
   <HopeEditorialSections content={content} options={options}/>
  </div>
  {visible('donate')&&<section className="hope-donate"><div className="hope-shell"><Sprout size={48}/><h2>{title('donate','Your support can change lives.')}</h2><p>{options.get('donate')?.summary??'See how to support the Foundation’s work.'}</p><Link prefetch={false} className="hope-button amber" href="/donate">Donate Now <Heart size={17}/></Link></div></section>}
 </main>;
}
