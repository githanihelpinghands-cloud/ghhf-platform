import {RecordThumbnail} from '../../components/RecordThumbnail';
import {CmsStories,Crop} from '../../components/CmsStories';
import type {Metadata} from 'next';
import Link from 'next/link';
import {notFound} from 'next/navigation';
import {ArrowRight} from 'lucide-react';
import {pages} from '../../lib/site';
import {published,publicImage,homepageContent} from '../../lib/public-data';
import {HorizontalShowcase} from '../../components/HorizontalShowcase';
import {ProjectListing} from '../../components/ProjectListing';

type Props={params:Promise<{slug:string[]}>};
const owns=(slug:string)=>Object.hasOwn(pages,slug);
export function generateStaticParams(){return Object.keys(pages).map(path=>({slug:path.split('/')}));}
export async function generateMetadata({params}:Props):Promise<Metadata>{
 const slug=(await params).slug.join('/');
 if(!owns(slug))return {};
 const seo=(await published('seo')).items.find(item=>item.slug===slug.replaceAll('/','-'));
 return {title:seo?.title??pages[slug].title,description:seo?.summary??pages[slug].description};
}
export default async function Page({params}:Props){
 const parts=(await params).slug;
 const full=parts.join('/');
 const detail=parts.length===2&&['projects','events','campaigns','news'].includes(parts[0]);
 const slug=detail?parts[0]:full;
 if(!owns(slug))notFound();
 const page=pages[slug];
 const president=slug==='presidents-message'?(await homepageContent()).get('homepage')?.find(item=>item.slug==='president'):undefined;
 const collection=page.collection?await published(page.collection):undefined;
 const company=slug==='about'?await published('company'):undefined;
 const mediaKind=slug==='gallery'||slug==='certifications'?slug:null;
 const publicMedia=mediaKind?(collection?.items??[]).flatMap(item=>{
  const image=publicImage(item);
  const pdf=mediaKind==='certifications'&&item.document?'/public-media/certifications/'+item.slug+'/document':undefined;
  return image||pdf?[{id:item.slug,title:item.title,caption:item.summary,image,pdf,alt:item.imageAlt,issuer:item.issuer,date:item.date}]:[];
 }):[];
 const article=detail?collection?.items.find(item=>item.slug===parts[1]):undefined;
 if(detail&&!article)notFound();
 return <main id="main" className="inner-page">
  <nav aria-label="Breadcrumb"><Link href="/">Home</Link>{article&&<> / <Link href={'/'+slug}>{page.title}</Link></>}</nav>
  <div className="hope-inner-hero"><h1>{article?.title??president?.title??page.title}</h1>
  <p className="lead">{article?.summary??president?.summary??page.description}</p></div>
  {mediaKind&&publicMedia.length>0&&<HorizontalShowcase items={publicMedia} kind={mediaKind} layout="grid"/>}
  {article?.image&&<div className={"cms-detail cms-"+slug}><Crop item={article}/></div>}
  {article&&(article.location||article.status||article.date)&&<p className="record-meta">{[article.date,article.location,article.status].filter(Boolean).join(' · ')}</p>}
  {(article?.body||president?.body)&&<article className="copy">{article?.body??president?.body}</article>}
  {!detail&&slug==='projects'&&!!collection?.items.length&&<ProjectListing items={collection.items}/>}
  {!detail&&collection&&(collection.items.length?slug==='projects'?null:!mediaKind?<CmsStories kind={page.collection!} items={collection.items}/>:<ul className="record-list">{collection.items.map(item=>{
    const thumbnail=mediaKind?undefined:publicImage(item);
    const copy=<><h2>{['projects','events','campaigns','news'].includes(slug)?<Link href={'/'+slug+'/'+item.slug}>{item.title}</Link>:item.title}</h2><p>{item.summary}</p></>;
    return <li key={item.slug}>{thumbnail?<><RecordThumbnail key={thumbnail} src={thumbnail} alt={item.imageAlt??''}/><div>{copy}</div></>:copy}</li>;
  })}</ul>:company?.items.length?null:<p className="empty">{collection.available?'No approved entries have been published.':'Published information is currently unavailable.'}</p>)}
  {!!company?.items.length&&<CmsStories kind="company" items={company.items}/>}
  {page.link&&<Link className="solid" href={page.link[1]}>{page.link[0]} <ArrowRight size={17}/></Link>}
  {slug==='work'&&<div className="work-index">
    {[['Beti Yojana','Education support','/beti-yojana'],['Shaadi Yojana','Marriage assistance','/shaadi-yojana'],['Foundation membership','Member services','/membership']].map(([label,description,href])=><Link key={href} href={href}><small>{description}</small><strong>{label}</strong><ArrowRight size={19}/></Link>)}
  </div>}
  {detail&&slug==='projects'&&!!collection?.items.some(item=>item.slug!==article?.slug)&&<aside className="related"><h2>Related projects</h2><ul>{collection.items.filter(item=>item.slug!==article?.slug).slice(0,3).map(item=><li key={item.slug}><Link href={'/projects/'+item.slug}>{item.title}</Link></li>)}</ul></aside>}
  {slug==='faq'&&<div className="faq">{[
    ['Where do I sign in?','Choose the role associated with your Foundation account.','/login'],
    ['Where do I get my identity card?','Eligible users can access their existing digital ID services after sign-in.','/digital-id'],
    ['Can I make an online donation?','Check the donations page for availability and approved options.','/donate'],
  ].map(([question,answer,href])=><details key={question}><summary>{question}</summary><p>{answer}</p><Link href={href}>More information</Link></details>)}</div>}
 </main>;
}
