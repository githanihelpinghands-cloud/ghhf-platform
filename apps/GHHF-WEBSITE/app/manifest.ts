import type {MetadataRoute} from 'next';
export default function manifest():MetadataRoute.Manifest{
 return {id:'/',name:'Githanii Helping Hands Foundation',short_name:'GHHF',start_url:'/',scope:'/',
   display:'standalone',background_color:'#f7f8f3',theme_color:'#064e3b',
   icons:[{src:'/icon-192.png',sizes:'192x192',type:'image/png'},{src:'/icon-512.png',sizes:'512x512',type:'image/png'}]};
}
