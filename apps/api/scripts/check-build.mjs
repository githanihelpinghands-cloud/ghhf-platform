import fs from 'node:fs';import path from 'node:path';import {spawnSync} from 'node:child_process';
for(const file of fs.readdirSync('src').filter(f=>f.endsWith('.js'))){
 const result=spawnSync(process.execPath,['--check',path.join('src',file)],{stdio:'inherit'});
 if(result.status!==0)process.exit(result.status||1);
}
if(!fs.existsSync('src/assets/foundation.png'))throw Error('API branding asset missing');
console.log('API syntax and packaged asset checks passed; no database connection or migrations executed.');
