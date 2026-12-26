import { describe,it,expect,vi } from 'vitest'
vi.mock('cloudflare:workers',()=>({DurableObject:class {constructor(public ctx:unknown,public env:unknown){}}}))
vi.mock('web-push',()=>({generateRequestDetails:()=>({endpoint:'https://fcm.googleapis.com/fake',headers:{},body:Buffer.from('encrypted')})}))
import { UserData } from '../worker/index'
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
