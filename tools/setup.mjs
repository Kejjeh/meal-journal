// Run once on a trusted machine. No secrets are printed or sent.
import {writeFileSync,mkdirSync} from 'node:fs'
import {randomBytes,generateKeyPairSync,createHash} from 'node:crypto'
import {homedir} from 'node:os'
import {join} from 'node:path'
const dir=join(homedir(),'.meal-journal')
mkdirSync(dir,{mode:0o700})
const token=randomBytes(32).toString('base64url')
const {privateKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'})
const jwk=privateKey.export({format:'jwk'})
const put=(name,value)=>writeFileSync(join(dir,name),value,{mode:0o600,flag:'wx'})
put('owner.txt',token)
put('secrets.json',JSON.stringify({OWNER_HASH:createHash('sha256').update(token).digest('hex'),VAPID:JSON.stringify(jwk)}))
console.log('Owner token and Worker secrets saved outside the repo in',dir)
