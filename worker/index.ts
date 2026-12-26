import { DurableObject } from 'cloudflare:workers'
import { createHash, randomBytes, createCipheriv, createDecipheriv, timingSafeEqual } from 'node:crypto'
import { generateRequestDetails, type PushSubscription } from 'web-push'
import { initial, emptyFeed, stateSchema, type State, type Feed } from '../shared/model'
import { calendar } from '../shared/calendar'
import { pastedCalendar, calendarUrl, isAttendance } from '../shared/moodle'
import { plan, type Job } from '../server/reminders'
interface Env {
 ASSETS: Fetcher; USERS: DurableObjectNamespace<UserData>
 DATA_KEY: string; OWNER_KEY: string; VAPID_PUBLIC_KEY: string; VAPID_PRIVATE_KEY: string; VAPID_SUBJECT: string
}
const hash = (s: string) => createHash('sha256').update(s).digest('hex')
const json = (value: unknown, status=200) => Response.json(value,{status,headers:{'Cache-Control':'no-store'}})
function seal(s: string, secret: string) {
 const iv=randomBytes(12), c=createCipheriv('aes-256-gcm',Buffer.from(secret,'base64'),iv)
 return Buffer.concat([iv,c.update(s,'utf8'),c.final(),c.getAuthTag()]).toString('base64')
}
function unseal(s: string, secret: string) {
 const b=Buffer.from(s,'base64'), c=createDecipheriv('aes-256-gcm',Buffer.from(secret,'base64'),b.subarray(0,12))
 c.setAuthTag(b.subarray(-16)); return Buffer.concat([c.update(b.subarray(12,-16)),c.final()]).toString()
}
const allowedEndpoint=(s:string)=> {
 const u=new URL(s)
 return u.protocol==='https:' && !u.port && !u.username && !u.password && /^(?:fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)?push\.apple\.com|(?:[a-z0-9-]+\.)?notify\.windows\.com)$/.test(u.hostname)
}
const moodleHeaders = {
  Accept: 'text/calendar, */*;q=0.8',
  'User-Agent': 'ioStudy/1.0 (+https://iostudy.bakdaulet-yer.workers.dev)',
}
class MoodleError extends Error {
  constructor(
    code: string,
    readonly meta: { status?: number; contentType?: string; byteLength?: number; cause?: string } = {},
  ) {
    super(code)
  }
}
async function download(value:string) {
 let url=calendarUrl(value)
 for(let i=0;i<3;i++) {
 let r:Response
 try {
 r=await fetch(url.href,{redirect:'manual',headers:moodleHeaders,signal:AbortSignal.timeout(9000)})
 } catch(err) {
 const name=err instanceof Error?err.name:'FetchError'
 throw new MoodleError(name==='TimeoutError'?'timeout':'upstream',{cause:name})
 }
 if(r.status>=300 && r.status<400) { await r.body?.cancel(); url=calendarUrl(new URL(r.headers.get('location')||'',url).href); continue }
 const contentType=(r.headers.get('content-type')||'').split(';')[0].trim().slice(0,80)
 if(!r.ok) {await r.body?.cancel();throw new MoodleError([401,403].includes(r.status)?'access':'upstream',{status:r.status,contentType})}
 const reader=r.body!.getReader(); let size=0, text=''; const decoder=new TextDecoder()
 for(;;) {const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>2000000){await reader.cancel();throw new MoodleError('size',{status:r.status,contentType,byteLength:size})}text+=decoder.decode(value,{stream:true})}
 text+=decoder.decode()
 const trimmed=text.trim()
 if(/invalid authentication/i.test(trimmed))throw new MoodleError('access',{status:r.status,contentType,byteLength:size})
 if(/^\s*</.test(trimmed))throw new MoodleError('login',{status:r.status,contentType,byteLength:size})
 try{return (await calendar(text,'moodle')).tasks}catch(err){const cause=err instanceof Error?err.message:'ICS';throw new MoodleError(cause==='limit'?'size':'format',{status:r.status,contentType,byteLength:size,cause})}
 }
 throw new MoodleError('access',{cause:'redirects'})
}
function pruneAttendance(d: RecordData) {
  const removed = new Set<string>()
  const nextEvents = d.feed.events.filter((x) => {
    if (isAttendance(x)) {
      removed.add(x.id)
      return false
    }
    return true
  })
  const nextTasks = d.state.tasks.filter((x) => {
    if (x.source !== 'personal' && isAttendance(x)) {
      removed.add(x.id)
      return false
    }
    return true
  })
  if (!removed.size) return false
  d.feed = { ...d.feed, events: nextEvents }
  d.state = { ...d.state, tasks: nextTasks }
  d.jobs = d.jobs.filter((j) => !removed.has(j.path.replace(/^\/tasks\//, '')))
  return true
}
type RecordData = { state: State; feed: Feed; url?:string; subscription?:string; refresh:number; expires:number; pushFrom:number; jobs:Job[]; sent:Record<string,number> }
export class UserData extends DurableObject<Env> {
 async fetch(request:Request) {
 // Serialize external I/O with state mutations. Each operation has a bounded fetch timeout.
 return this.ctx.blockConcurrencyWhile(async()=>{
 const path=new URL(request.url).pathname
 let d=await this.ctx.storage.get<RecordData>('data')
 if(path==='/api/session') {
 if(!d) {d={state:initial,feed:emptyFeed,refresh:0,expires:Date.now()+31536000000,pushFrom:0,jobs:[],sent:{}};await this.ctx.storage.put('data',d);await this.next(d)}
 return json({})
 }
 if(!d || d.expires<Date.now()) return json({code:'401'},401)
 const minute=Math.floor(Date.now()/60000), limit=await this.ctx.storage.get<{minute:number,n:number}>('limit')
 const n=limit?.minute===minute?limit.n+1:1
 if(n>120)return json({code:'429'},429)
 await this.ctx.storage.put('limit',{minute,n})
 if(path==='/api/moodle/connect'||path==='/api/moodle/refresh'){
 const mlimit=await this.ctx.storage.get<{minute:number,n:number}>('mlimit')
 const mn=mlimit?.minute===minute?mlimit.n+1:1
 if(mn>6)return json({code:'429'},429)
 await this.ctx.storage.put('mlimit',{minute,n:mn})
 }
 if(pruneAttendance(d)){await this.ctx.storage.put('data',d);await this.next(d)}
 if(path==='/api/status')return json({alarm:await this.ctx.storage.getAlarm(),lastAlarm:await this.ctx.storage.get('lastAlarm'),lastPush:await this.ctx.storage.get('lastPush'),tasks:d.state.tasks.length,jobs:d.jobs.length,claimed:Object.keys(d.sent).length,connected:d.feed.connected,pushActive:!!d.subscription&&d.state.prefs.enabled})
 if(path==='/api/key')return json({key:this.env.VAPID_PUBLIC_KEY})
 if(path==='/api/delete') {await this.ctx.storage.deleteAlarm();await this.ctx.storage.deleteAll();return json({})}
 const old=structuredClone(d)
 try{
 const body=await request.json() as Record<string,unknown>
 if(path==='/api/sync'){
 const s=stateSchema.parse(body)
 if(s.tasks.some(x=>x.source==='moodle'))return json({code:'400'},400)
 // Profile and appearance are never retained. A neutral profile enables the shared planner.
 s.profile=null;s.theme='system'
 if(!d.subscription)s.prefs.enabled=false
 if(!d.state.prefs.enabled && s.prefs.enabled)d.pushFrom=Date.now()
 d.state=s
 } else if(path==='/api/subscribe'){
 const sub=body as unknown as PushSubscription
 if(!allowedEndpoint(sub.endpoint)|| !/^[\w-]{87}$/.test(sub.keys.p256dh)|| !/^[\w-]{22}$/.test(sub.keys.auth))return json({code:'400'},400)
 d.subscription=seal(JSON.stringify(sub),this.env.DATA_KEY)
 }else if(path==='/api/unsubscribe'){delete d.subscription;d.state.prefs.enabled=false}
 else if(path==='/api/moodle/disconnect'){delete d.url;d.feed=emptyFeed;d.refresh=0}
 else if(path==='/api/moodle/connect'||path==='/api/moodle/refresh'){
 if(d.refresh>Date.now()+840000 && path.endsWith('refresh'))return json({code:'429'},429)
 const url=path.endsWith('connect')?pastedCalendar(String(body.url)):d.url?unseal(d.url,this.env.DATA_KEY):''
 if(!url)return json({code:'url'},400)
 await this.refresh(d,url)
 }else return json({code:'404'},404)
 this.schedule(d,old);pruneAttendance(d);await this.ctx.storage.put('data',d);await this.next(d)
 return json({...d.feed,pushActive:!!d.subscription&&d.state.prefs.enabled,subscribed:!!d.subscription})
 }catch(e){
 const code=e instanceof Error?e.message:'upstream'
 const safe=['url','login','access','format','size','upstream','timeout'].includes(code)?code:'upstream'
 const diag=JSON.stringify({op:path.slice(12),code:safe,...(e instanceof MoodleError?e.meta:{cause:e instanceof Error?e.name:'Error'})})
 if(path.startsWith('/api/moodle/')) console.warn('moodle_sync_error',diag)
 return new Response(JSON.stringify({code:safe}),{status:502,headers:{'Content-Type':'application/json','Cache-Control':'no-store',...(path.startsWith('/api/moodle/')?{'X-Moodle-Diag':diag}:{})}})
 }
 })
 }
 planner(s:State){return {...s,profile:{name:'',program:'Software Engineering',year:1,group:'owner'}}}
 schedule(d:RecordData,old?:RecordData) {
 const now=Date.now()
 const jobs=d.subscription?plan(this.planner(d.state),d.feed,now,old?this.planner(old.state):undefined,old?.feed).filter(j=>j.at>=d.pushFrom):[]
 const events=d.jobs.filter(j=>!old && !/^[cd]-/.test(j.tag) && j.at>now-75000)
 d.jobs=d.state.prefs.enabled&&d.subscription?[...new Map([...events,...jobs].filter(j=>!d.sent[j.tag]).map(j=>[j.tag,j])).values()]:[]
 for(const [tag,at] of Object.entries(d.sent))if(at<now-259200000)d.sent[tag]=0
 d.sent=Object.fromEntries(Object.entries(d.sent).filter(([,at])=>at>0))
 }
 async next(d:RecordData) {
 const candidates=[d.expires,...d.jobs.map(j=>Math.max(Date.now()+100,j.at))]
 if(d.url)candidates.push(d.refresh)
 // Extend the existing planner's 48-hour horizon without minute polling.
 if(d.subscription && d.state.prefs.enabled)candidates.push(Date.now()+86400000)
 await this.ctx.storage.setAlarm(Math.max(Date.now()+100,Math.min(...candidates)))
 }
 async refresh(d:RecordData,url:string){
 const events=await download(url)
 d.url=seal(url,this.env.DATA_KEY);d.feed={events,connected:true,error:false,last:Date.now()};d.refresh=Date.now()+900000
 }
 async alarm(){
 await this.ctx.blockConcurrencyWhile(async()=>{
 const d=await this.ctx.storage.get<RecordData>('data');if(!d)return
 await this.ctx.storage.put('lastAlarm',Date.now())
 if(d.expires<Date.now()){await this.ctx.storage.deleteAll();return}
 pruneAttendance(d)
 const old=structuredClone(d)
 if(d.url && d.refresh<=Date.now()) {
 try{await this.refresh(d,unseal(d.url,this.env.DATA_KEY))}catch(e){
 console.warn('moodle_sync_error',JSON.stringify({op:'alarm',code:e instanceof MoodleError?e.message:'upstream',...(e instanceof MoodleError?e.meta:{cause:e instanceof Error?e.name:'Error'})}))
 d.feed.error=true;d.refresh=Date.now()+900000
 }
 }
 pruneAttendance(d)
 this.schedule(d,old.feed.last!==d.feed.last?old:undefined)
 await this.ctx.storage.put('data',d)
 // Reschedule before delivery so a runtime interruption cannot strand the object.
 await this.next(d)
 for(const j of [...d.jobs]){
 if(j.at>Date.now()||j.at<Date.now()-75000||d.sent[j.tag])continue
 // Persist claim before delivery. Ambiguous network failures may lose a notification,
 // but an Alarm retry must never submit the same notification twice.
 d.sent[j.tag]=Date.now();d.jobs=d.jobs.filter(x=>x.tag!==j.tag)
 await this.ctx.storage.put('data',d)
 try{
 const sub=JSON.parse(unseal(d.subscription!,this.env.DATA_KEY))
 const payload=d.state.prefs.private?{...j,title:'ioStudy',body:'Напоминание'}:j
 const detail=generateRequestDetails(sub,JSON.stringify(payload),{TTL:90,urgency:'high',vapidDetails:{subject:this.env.VAPID_SUBJECT,publicKey:this.env.VAPID_PUBLIC_KEY,privateKey:this.env.VAPID_PRIVATE_KEY}})
 const r=await fetch(detail.endpoint,{method:'POST',headers:detail.headers,body:new Uint8Array(detail.body),redirect:'error',signal:AbortSignal.timeout(9000)})
 await r.body?.cancel()
 await this.ctx.storage.put('lastPush',r.status)
 if([404,410].includes(r.status)){delete d.subscription;d.state.prefs.enabled=false;d.jobs=[];break}
 }catch{await this.ctx.storage.put('lastPush','transport')}
 }
 await this.ctx.storage.put('data',d);await this.next(d)
 })
 }
}
export default {
 async fetch(request:Request,env:Env):Promise<Response>{
 const url=new URL(request.url)
 if(!url.pathname.startsWith('/api/'))return env.ASSETS.fetch(request)
 if(request.method!=='POST'||request.headers.get('Origin')!==url.origin||request.headers.get('X-Aitu')!=='1'||!request.headers.get('Content-Type')?.startsWith('application/json'))return json({code:'403'},403)
 if(Number(request.headers.get('Content-Length')||0)>3000000)return json({code:'size'},413)
 if(!env.DATA_KEY)return json({code:'unavailable'},503)
 if(url.pathname==='/api/status'){
 if(!env.OWNER_KEY)return json({code:'unavailable'},503)
 const supplied=request.headers.get('X-Owner')||''
 if(!timingSafeEqual(Buffer.from(hash(supplied)),Buffer.from(hash(env.OWNER_KEY))))return json({code:'owner'},403)
 }
 let token=request.headers.get('Cookie')?.match(/(?:^|; *)__Host-iostudy=([\w-]{43})(?:;|$)/)?.[1]
 const fresh=url.pathname==='/api/session' && (await request.clone().json() as {fresh?:boolean}).fresh
 const created=!token||fresh
 if(created){if(url.pathname!=='/api/session')return json({code:'401'},401);token=randomBytes(32).toString('base64url')}
 const stub=env.USERS.get(env.USERS.idFromName(hash(token!)))
 const response=await stub.fetch(request)
 const out=new Response(response.body,response)
 const diag=out.headers.get('X-Moodle-Diag')
 if(diag){console.warn('moodle_sync_error',diag);out.headers.delete('X-Moodle-Diag')}
 if(created)out.headers.set('Set-Cookie','__Host-iostudy='+token+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=31536000')
 if(url.pathname==='/api/delete')out.headers.set('Set-Cookie','__Host-iostudy=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0')
 return out
 }
}
