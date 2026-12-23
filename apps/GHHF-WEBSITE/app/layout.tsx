import type {Metadata} from 'next';
import {dashboardOrigin as getDashboardOrigin} from '../lib/deployment-origins';
import Link from 'next/link';
import {connection} from 'next/server';
import {Header} from '../components/Header';
import {footer} from '../lib/site';
import {Offline} from '../components/Offline';
import '@fontsource-variable/playfair-display/wght.css';
import '@fontsource-variable/manrope/wght.css';
import '@fontsource-variable/inter/wght.css';
import '@fontsource-variable/noto-sans-devanagari/wght.css';
import './site.css';
import './hope.css';
import {PublicContacts} from '../components/PublicContacts';
import HopeLoader from '../components/HopeLoader';
import '../components/hope-loader.css';
import {published} from '../lib/public-data';

const name='Githanii Helping Hands Foundation';
const defaultMetadata:Metadata={
  title:{default:name,template:'%s | '+name},
  description:'Explore Foundation programmes, public information and access to the six GHHF portals.',
  robots:{index:false,follow:false},
  icons:{icon:'/foundation.png'},
  openGraph:{type:'website',title:name,description:'Foundation programmes, public information and digital services.'},
};
export async function generateMetadata():Promise<Metadata>{
 const record=(await published('seo')).items.find(item=>item.slug==='home');
 return record?{...defaultMetadata,title:{default:record.title,template:'%s | '+name},description:record.summary}:defaultMetadata;
}
const themeInit="try{var t=localStorage.getItem('ghhf-theme');document.documentElement.dataset.theme=t==='light'||t==='dark'?t:'light'}catch(e){}";
export default async function RootLayout({children}:{children:React.ReactNode}){
 await connection();
 const dashboardOrigin=getDashboardOrigin();
 const [contacts,social,navigation,footerLinks]=await Promise.all([published('contact'),published('social'),published('navigation'),published('footer')]);
 const navLabels=Object.fromEntries(navigation.items.flatMap(item=>item.href?[[item.href,item.title]]:[]));
 const footerLabels=new Map(footerLinks.items.map(item=>[item.href,item.title]));
 return <html lang="en" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{__html:themeInit}}/></head><body><HopeLoader/>
  <PublicContacts items={[...contacts.items,...social.items]}/><Header dashboardOrigin={dashboardOrigin} labels={navLabels}/><Offline/>{children}
  <footer className="hope-footer"><div className="hope-shell">
   <div className="hope-footer-brand"><img src="/foundation.png" width="55" height="55" alt=""/><strong>{name}</strong></div>
   {[
    ['Discover',['Home','/'],['About Us','/about'],['Our Work','/work'],['Projects','/projects']],
    ['Schemes',['Beti Yojana','/beti-yojana'],['Shaadi Yojana','/shaadi-yojana'],['Membership','/membership']],
    ['Resources',['Events','/events'],['Gallery','/gallery'],['News and Updates','/news'],['Impact Stories','/testimonials'],['Achievements','/achievements'],['Certifications','/certifications']],
    ['Support',['Donate','/donate'],['Crowdfunding','/campaigns'],['Digital ID Services','/digital-id'],['Contact Us','/contact']],
   ].map(([title,...items])=><nav key={String(title)} aria-label={String(title)}><strong>{title}</strong>{items.map(([label,path])=><Link key={path} href={path}>{footerLabels.get(path)??label}</Link>)}</nav>)}
  </div><div className="footer-credit"><div className="hope-shell">
   <nav aria-label="Legal">{footer.map(([label,path])=><Link key={path} href={path}>{footerLabels.get(path)??label}</Link>)}</nav><strong>Developed by NEXSTACK</strong>
  </div></div></footer>
 </body></html>;
}
