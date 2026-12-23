for(const name of process.argv.slice(2)){
 let url;try{url=new URL(process.env[name])}catch{throw Error('Missing or invalid '+name)}
 if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw Error('Exact HTTPS origin required: '+name);
}
