import { describe,it,expect,vi } from 'vitest'
vi.mock('cloudflare:workers',()=>({DurableObject:class {constructor(public ctx:unknown,public env:unknown){}}}))
vi.mock('web-push',()=>({generateRequestDetails:()=>({endpoint:'https://fcm.googleapis.com/fake',headers:{},body:Buffer.from('encrypted')})}))
import worker, { UserData } from '../worker/index'
import { initial,local } from '../shared/model'
function fixture(){
 const data=new Map<string,unknown>();let alarm:number|null=null
 const storage={get:async(k:string)=>structuredClone(data.get(k)),put:async(k:string,v:unknown)=>{data.set(k,structuredClone(v))},getAlarm:async()=>alarm,setAlarm:async(n:number)=>{alarm=n},deleteAlarm:async()=>{alarm=null},deleteAll:async()=>{data.clear()}}
 const ctx={storage,blockConcurrencyWhile:<T>(fn:()=>Promise<T>)=>fn()}
 const env={DATA_KEY:Buffer.alloc(32,1).toString('base64'),VAPID_PUBLIC_KEY:'public',VAPID_PRIVATE_KEY:'private',VAPID_SUBJECT:'https://example.com'}
 const user=new UserData(ctx as never,env as never)
 const call=async(path:string,body:unknown={})=>user.fetch(new Request('https://example.com/api/'+path,{method:'POST',body:JSON.stringify(body)}))
 return {user,call,data}
}
describe('Cloudflare storage and alarms',()=>{
 it('isolates independent user sessions and protects admin status with OWNER_KEY',async()=>{
  const objects=new Map<string,ReturnType<typeof fixture>>()
  const env={
   DATA_KEY:Buffer.alloc(32,1).toString('base64'),
   OWNER_KEY:'secret-owner',
   VAPID_PUBLIC_KEY:'public',VAPID_PRIVATE_KEY:'private',VAPID_SUBJECT:'https://example.com',
   ASSETS:{fetch:async()=>new Response('ok')},
   USERS:{
    idFromName:(name:string)=>name,
    get:(id:string)=>{if(!objects.has(id))objects.set(id,fixture());return {fetch:(r:Request)=>objects.get(id)!.user.fetch(r)}},
   },
  }
  const req=(path:string,body:unknown={},cookie='',owner='')=>worker.fetch(
   new Request('https://example.com/api/'+path,{
    method:'POST',
    headers:{Origin:'https://example.com','X-Aitu':'1','Content-Type':'application/json',...(cookie?{Cookie:cookie}:{}),...(owner?{'X-Owner':owner}:{})},
    body:JSON.stringify(body),
   }),
   env as never,
  )
  const s1=await req('session');const s2=await req('session')
  expect(s1.status).toBe(200);expect(s2.status).toBe(200)
  const c1=s1.headers.get('set-cookie')!.split(';')[0]
  const c2=s2.headers.get('set-cookie')!.split(';')[0]
  expect(c1).not.toBe(c2)
  const task={id:'t1',title:'Only A',subject:'',due:local(Date.now()+3600000),note:'',priority:1,remind:true,source:'personal',kind:'',link:''}
  expect((await req('sync',{...initial,tasks:[task]},c1)).status).toBe(200)
  expect((await req('status',{},c1)).status).toBe(403)
  const st1=(await (await req('status',{},c1,'secret-owner')).json()) as {tasks:number}
  const st2=(await (await req('status',{},c2,'secret-owner')).json()) as {tasks:number}
  expect(st1.tasks).toBe(1);expect(st2.tasks).toBe(0)
  expect((await req('key',{},c2)).status).toBe(200)
 })
 it('persists minimal state, schedules and claims once, disables future push, deletes data',async()=>{
 const {user,call,data}=fixture()
 await call('session')
 await call('subscribe',{endpoint:'https://fcm.googleapis.com/test',keys:{p256dh:'a'.repeat(87),auth:'a'.repeat(22)}})
 const now=Date.now();vi.spyOn(Date,'now').mockReturnValue(now)
 const state={...initial,prefs:{...initial.prefs,enabled:true,offsets:[15]},tasks:[{id:'one',title:'Task',subject:'',due:local(now+16*60000),note:'',priority:0,remind:true,source:'personal',kind:'',link:''}]}
 expect((await call('sync',state)).status).toBe(200)
 expect((data.get('data') as {state:typeof initial}).state.profile).toBe(null)
 expect(((await (await call('status')).json()) as {jobs:number}).jobs).toBe(1)
 const fetchMock=vi.spyOn(globalThis,'fetch').mockResolvedValue(new Response('',{status:201}))
 vi.spyOn(Date,'now').mockReturnValue(now+60000)
 await user.alarm();await user.alarm()
 expect(fetchMock).toHaveBeenCalledTimes(1)
 await call('sync',{...state,prefs:{...state.prefs,enabled:false}})
 expect(((await (await call('status')).json()) as {jobs:number}).jobs).toBe(0)
 await call('delete');expect((await call('key')).status).toBe(401)
 vi.restoreAllMocks()
 })
 it('rejects arbitrary calendar hosts without outbound requests',async()=>{
 const {call}=fixture();await call('session')
 const mock=vi.spyOn(globalThis,'fetch')
 const response=await call('moodle/connect',{url:'https://127.0.0.1/calendar/export_execute.php?token=x'})
 expect(response.status).toBe(502);expect(mock).not.toHaveBeenCalled()
 vi.restoreAllMocks()
 })
})
