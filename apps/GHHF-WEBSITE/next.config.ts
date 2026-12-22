import type {NextConfig} from 'next';

const config:NextConfig = {
  distDir:process.env.GHHF_NEXT_R9_QA==='true'?'.next-r9-qa':process.env.GHHF_NEXT_R8_QA==='true'?'.next-r8-qa':'.next',
  poweredByHeader:false,
  async headers(){
    return [{source:'/:path*',headers:[
      {key:'X-Content-Type-Options',value:'nosniff'},
      {key:'X-Frame-Options',value:'DENY'},
      {key:'Referrer-Policy',value:'same-origin'},
      {key:'Permissions-Policy',value:'camera=(), microphone=(), geolocation=(), payment=()'},
      {key:'X-Robots-Tag',value:'noindex, nofollow'},
    ]}];
  },
};
export default config;

