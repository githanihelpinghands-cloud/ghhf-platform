import Link from 'next/link';
import {dashboardOrigin} from '../lib/deployment-origins';
import {connection} from 'next/server';
import {ArrowUpRight,Shield,Users,Network,Waypoints,BriefcaseBusiness,HeartHandshake} from 'lucide-react';
import {portals} from '../lib/site';

const icons=[Shield,Waypoints,Network,Users,BriefcaseBusiness,HeartHandshake];
export async function PortalGrid(){
 await connection();
 const origin=dashboardOrigin();
 return <div className="portals">{portals.map(([name,route],index)=>{
   const Icon=icons[index];
   return <Link key={name} href={origin+'/#'+route} className="portal">
    <Icon size={23}/><span>{name} Portal</span><ArrowUpRight size={17}/>
   </Link>;
 })}</div>;
}
