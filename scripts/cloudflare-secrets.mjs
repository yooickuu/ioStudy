import { randomBytes } from 'node:crypto'
import { generateVAPIDKeys } from 'web-push'
import { mkdir, writeFile, access } from 'node:fs/promises'
const path='data/cloudflare-secrets.json'
await mkdir('data',{recursive:true,mode:0o700})
try { await access(path); console.log('Existing secrets preserved') }
catch { const keys=generateVAPIDKeys();await writeFile(path,JSON.stringify({DATA_KEY:randomBytes(32).toString('base64'),OWNER_KEY:randomBytes(32).toString('base64url'),VAPID_PUBLIC_KEY:keys.publicKey,VAPID_PRIVATE_KEY:keys.privateKey,VAPID_SUBJECT:'https://github.com/yooickuu/ioStudy'}),{mode:0o600,flag:'wx'});console.log('Secrets created in ignored data directory') }
