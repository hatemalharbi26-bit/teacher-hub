
import pg from "pg";
import { Window } from "happy-dom";
import { randomBytes, createHash, timingSafeEqual } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";

const ORIGIN="https://hatemalharbi26-bit.github.io";
const ENGINE="https://raw.githubusercontent.com/hatemalharbi26-bit/teacher-hub/09caac15a3ee109a1adf043e4938857c1e3f949d/empire/index.html";
const COLL="empire_online_rooms_v1";
const databaseURL=Bun.env.DATABASE_URL||Bun.env.ATABASE_URL;
let pool=null,dbReady=false;
try{
 if(databaseURL){
  const u=new URL(databaseURL.trim());
  if(!["postgres:","postgresql:"].includes(u.protocol)||!u.hostname||!u.username||!u.password)throw Error("invalid-database-url");
  console.log("Database configuration:",u.hostname.startsWith("dpg-")?"Render database host":"other host",u.hostname.includes(".")?"qualified":"internal", "port",u.port||"5432");
  pool=new pg.Pool({connectionString:databaseURL.trim(),max:3,connectionTimeoutMillis:8000,idleTimeoutMillis:30000});
  pool.on("error",e=>console.error("Database idle connection error",e.code||"unknown"));
 }
}catch(e){console.error("Database configuration invalid",e?.code||"invalid-url")}
const db=async(parts,...values)=>{if(!pool)throw Error("database-not-configured");let sql=parts[0];for(let i=0;i<values.length;i++)sql+="$"+(i+1)+parts[i+1];return (await pool.query(sql,values)).rows};
let connecting=null;
async function connectDB(){if(!pool)return false;if(connecting)return connecting;connecting=(async()=>{try{await db`CREATE TABLE IF NOT EXISTS empire_rooms (code text PRIMARY KEY, state text NOT NULL, rev integer NOT NULL, created_at bigint NOT NULL, updated_at bigint NOT NULL)`;dbReady=true;console.log("Database connection verified");return true}catch(e){dbReady=false;console.error("Database initialization failed",e?.code||"unknown",e?.syscall||"",e?.message==="Connection terminated unexpectedly"?"connection terminated":"");return false}})();try{return await connecting}finally{connecting=null}}
await connectDB();
const headers={"content-type":"application/json; charset=utf-8","access-control-allow-origin":ORIGIN,"access-control-allow-methods":"GET, POST, OPTIONS","access-control-allow-headers":"content-type","cache-control":"no-store","vary":"Origin"};
const json=(x:any,status=200)=>new Response(JSON.stringify(x),{status,headers});
const secret=()=>randomBytes(32).toString("hex");
const hash=(s:string)=>createHash("sha256").update(s).digest("hex");
const match=(a:string,b:string)=>typeof a==="string"&&typeof b==="string"&&a.length===64&&b.length===64&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const nameOf=(v:any)=>String(v??"").replace(/[<>&"']/g,"").trim().slice(0,30);
const validCode=(s:any)=>typeof s==="string"&&/^[a-f0-9]{16}$/.test(s);
const validToken=(s:any)=>typeof s==="string"&&/^[a-f0-9]{64}$/.test(s);
class HttpError extends Error{status:number;constructor(message:string,status=400){super(message);this.status=status}}
let engineFactory:Function|null=null, engineError="", selfTest:any=null;
async function initEngine(){
 const html=await Bun.file(new URL("./index.html",import.meta.url)).text();let js=html.split("<script>")[1]?.split("</script>")[0];if(!js||!js.includes("function mpFullCommand("))throw Error("invalid engine source");
 js=js.replace(/function mpPersist\(\)\{[^\n]*\}/,"function mpPersist(){}");
 js=js.replace("(n==='next'&&p.id!==0)","false").replace("if(id!==0)return 'المضيف فقط ينهي اليوم';mpFullAdvance();","mpFullAdvance();");
 js=js.replace("المضيف ينهي اليوم للجميع.","يمكن لأي لاعب إنهاء اليوم للجميع بعد التأكيد.");
 // Reuse the original game engine, not a second simulation.
 engineFactory=new Function("document","localStorage","setInterval","alert","confirm","crypto",js+String.raw`
 return {
 create(name,bots,code,tokenHash){mpRoom=mpNewRoom(name,bots);mpCode=code;mpRoom.players[0].token=tokenHash;mpRole='host';mpMy=0;mpFullPublish();return mpRoom;},
 restore(room,code){mpRoom=room;mpCode=code;mpRole='host';mpMy=0;mpFullPublish();},
 room(){return mpRoom;},
 join(name,tokenHash){let old=mpRoom.players.find(p=>!p.bot&&p.token===tokenHash);if(old)return old;if(mpHumanCount()>=8)throw Error('room-full');if(mpRoom.players.some(p=>p.name===name))throw Error('name-taken');let p=mpNewPlayer(mpRoom.serial++,name,tokenHash);mpRoom.players.push(p);mpLog(name+' انضم للمدينة');mpFullPublish();return p;},
 command(id,cmd){return mpFullCommand(id,cmd)},
 view(id){let p=mpPlayer(id);if(!p||p.bot)throw Error('not-member');return {payload:mpFullDraw(p,false),view:mpPublic(),you:id,day:mpRoom.day}},
 close(){mpFullUIs.clear()}
 };
 `);
}
function makeEngine(){if(!engineFactory)throw new HttpError("محرك اللعبة غير جاهز",503);const w=new Window({settings:{disableJavaScriptEvaluation:true,disableJavaScriptFileLoading:true,disableCSSFileLoading:true,disableIframePageLoading:true,disableComputedStyleRendering:true}});w.document.body.innerHTML='<div id="modeTitle"></div><div id="modeSubtitle"></div><div id="stats"></div><div id="nav"></div><div id="notice"></div><div id="app"></div><div id="modeFooter"></div>';let store=new Map();let engine=engineFactory(w.document,{getItem:(k:string)=>store.get(k)||null,setItem:(k:string,v:string)=>store.set(k,v),removeItem:(k:string)=>store.delete(k)},()=>0,()=>{},()=>true,globalThis.crypto);return {engine,window:w}}
function verifyEngine(){let x=makeEngine();try{let e=x.engine;e.create("اختبار المضيف",10,"0123456789abcdef",hash("host"));let p=e.join("اختبار الضيف",hash("guest"));let a=e.view(0),b=e.view(p.id);if(!a.payload.nav.includes("عالم الأعمال")||!b.payload.nav.includes("المعارض"))throw Error("navigation");if(e.command(0,{name:"go",args:"'market'",fields:{}}))throw Error("market");if(e.command(0,{name:"go",args:"'home'",fields:{}}))throw Error("home");if(e.command(0,{name:"next",args:"",fields:{}}))throw Error("day");if(e.room().day!==2||e.room().states[p.id].day!==2)throw Error("sync");return {ok:true,players:2,bots:10,day:2}}finally{x.engine.close();x.window.close()}}
try{await initEngine();selfTest=verifyEngine()}catch(e:any){engineError=String(e?.message||e).slice(0,180);console.error("Engine test failed:",engineError)}
type Entry={engine:any,window:any,rev:number,touched:number,code:string};
const cache=new Map<string,Entry>(), locks=new Map<string,Promise<any>>();
function serial<T>(key:string,fn:()=>Promise<T>):Promise<T>{let old=locks.get(key)||Promise.resolve();let work=old.catch(()=>{}).then(fn);let tail=work.catch(()=>{});locks.set(key,tail);tail.finally(()=>{if(locks.get(key)===tail)locks.delete(key)});return work}
function drop(code:string){let x=cache.get(code);if(x){try{x.engine.close();x.window.close()}catch{}cache.delete(code)}}
function trimCache(){if(cache.size<12)return;let idle=[...cache.values()].filter(x=>!locks.has(x.code)).sort((a,b)=>a.touched-b.touched);while(cache.size>=12&&idle.length)drop(idle.shift()!.code)}
function packed(room:any){let copy={...room,states:Object.fromEntries(Object.entries(room.states||{}).map(([k,v]:any)=>{let {rivals,...rest}=v;return [k,rest]}))};let v=gzipSync(Buffer.from(JSON.stringify(copy))).toString("base64");if(v.length>900000)throw new HttpError("حجم الغرفة بلغ الحد المتاح؛ لم تحفظ العملية",409);return v}
function unpack(v:string){let room=JSON.parse(gunzipSync(Buffer.from(v,"base64")).toString("utf8"));if(!room.full||!Array.isArray(room.players))throw Error("invalid room");for(let s of Object.values(room.states||{}) as any[])s.rivals=room.rivals;return room}
async function ready(){if(!dbReady&&!await connectDB())throw new HttpError("قاعدة البيانات غير مهيأة",503);if(!selfTest?.ok)throw new HttpError("المحرك غير جاهز",503)}

async function load(code:string):Promise<Entry>{let old=cache.get(code);if(old){old.touched=Date.now();return old}let rows=await db!`SELECT state,rev FROM empire_rooms WHERE code=${code}`;if(!rows.length)throw new HttpError("الغرفة غير موجودة أو الرمز غير صحيح",404);let d=rows[0],x=makeEngine();try{x.engine.restore(unpack(d.state),code);let ent={...x,code,rev:Number(d.rev)||1,touched:Date.now()};trimCache();cache.set(code,ent);return ent}catch(e){x.window.close();throw e}}
async function commit(ent:Entry){let room=ent.engine.room(),state=packed(room),prev=ent.rev;let rows=await db!`UPDATE empire_rooms SET state=${state},rev=${prev+1},updated_at=${Date.now()} WHERE code=${ent.code} AND rev=${prev} RETURNING rev`;if(!rows.length)throw new HttpError("تغيرت الغرفة؛ أعد المحاولة",409);ent.rev++;ent.touched=Date.now()}
function auth(ent:Entry,token:any){if(!validToken(token))throw new HttpError("يلزم تسجيل الدخول للغرفة",401);let h=hash(token),p=ent.engine.room().players.find((p:any)=>!p.bot&&match(p.token,h));if(!p)throw new HttpError("رمز الجلسة غير صالح",401);return p}
function output(ent:Entry,p:any,token?:string){return {ok:true,code:ent.code,rev:ent.rev,...ent.engine.view(p.id),...(token?{token}:{})}}
const rates=new Map<string,{start:number,count:number}>();
function rate(req:Request){let key=(req.headers.get("x-forwarded-for")||req.headers.get("x-real-ip")||"unknown").split(",")[0].slice(0,80),now=Date.now(),r=rates.get(key);if(!r||now-r.start>60000){if(rates.size>5000)rates.clear();rates.set(key,{start:now,count:1});return}if(++r.count>160)throw new HttpError("طلبات كثيرة؛ انتظر دقيقة",429)}
async function handle(req:Request){
 let u=new URL(req.url);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method==="GET"&&u.pathname==="/")return json({app:"empire-online",health:"/health",engineReady:!!selfTest?.ok,databaseConfigured:dbReady});
 if(req.method==="GET"&&u.pathname==="/health"){let connected=false;if(dbReady||await connectDB())try{await db!`SELECT 1`;connected=true}catch{dbReady=false}return json({ok:!!selfTest?.ok&&connected,app:"empire-online",version:38,database:connected,engine:selfTest,engineError:engineError||undefined},selfTest?.ok&&connected?200:503)}
 if(req.method!=="POST"||u.pathname!=="/api/room")return json({error:"not-found"},404);
 if(req.headers.get("origin")!==ORIGIN)throw new HttpError("origin-not-allowed",403);
 rate(req);await ready();
 if(Number(req.headers.get("content-length")||0)>65536)throw new HttpError("طلب كبير",413);let raw=await req.text();if(raw.length>65536)throw new HttpError("طلب كبير",413);let b:any;try{b=JSON.parse(raw)}catch{throw new HttpError("طلب غير صالح")}
 if(!b||typeof b!=="object")throw new HttpError("طلب غير صالح");
 if(b.op==="create"){let name=nameOf(b.name),bots=Number(b.bots);if(name.length<1||![10,20,30,40,50].includes(bots))throw new HttpError("حدد الاسم وعدد المنافسين");let code=randomBytes(8).toString("hex"),token=secret(),x=makeEngine();try{let w=x.engine.create(name,bots,code,hash(token)),ent={...x,code,rev:1,touched:Date.now()};await db!`INSERT INTO empire_rooms (code,state,rev,created_at,updated_at) VALUES (${code},${packed(w)},1,${Date.now()},${Date.now()})`;trimCache();cache.set(code,ent);return json(output(ent,w.players[0],token))}catch(e){drop(code);try{x.window.close()}catch{}throw e}}
 let code=b.code;if(!validCode(code))throw new HttpError("أدخل رمز الغرفة المكون من 16 خانة");
 return await serial(code,async()=>{let ent=await load(code);try{
  if(b.op==="join"){if(validToken(b.token)){try{let p=auth(ent,b.token);return json(output(ent,p,b.token))}catch{}}let name=nameOf(b.name);if(!name)throw new HttpError("اكتب اسم اللاعب");let token=secret(),p;try{p=ent.engine.join(name,hash(token))}catch(e:any){throw new HttpError(e.message==="room-full"?"الغرفة ممتلئة":e.message==="name-taken"?"الاسم مستخدم؛ اختر اسمًا آخر":"تعذر الانضمام",409)}await commit(ent);return json(output(ent,p,token))}
  let p=auth(ent,b.token);
  if(b.op==="view"){if(Number(b.rev)===ent.rev)return json({ok:true,unchanged:true,rev:ent.rev});return json(output(ent,p))}
  if(b.op!=="action")throw new HttpError("عملية غير معروفة");
  let cmd=b.cmd;if(!cmd||typeof cmd.name!=="string"||typeof cmd.args!=="string"||cmd.name.length>60||cmd.args.length>200)throw new HttpError("أمر غير صالح");
  if(cmd.name==="next"&&Number(b.day)!==ent.engine.room().day)throw new HttpError("تقدم اليوم بالفعل؛ حدّث الصفحة",409);
  let rid=String(b.requestId||"");if(!/^[a-f0-9]{32}$/.test(rid))throw new HttpError("معرف العملية غير صالح");
  if(p.lastRequest===rid)return json(output(ent,p));
  let err=ent.engine.command(p.id,cmd);if(err)throw new HttpError(err,409);p.lastRequest=rid;await commit(ent);return json(output(ent,p));
 }catch(e){if(!(e instanceof HttpError)||b.op==="action"||b.op==="join")drop(code);throw e}})
}
Bun.serve({port:Number(Bun.env.PORT||3000),fetch:async(req)=>{try{return await handle(req)}catch(e:any){if(e instanceof HttpError)return json({ok:false,error:e.message},e.status);console.error("Empire request error",e?.code||"unknown");return json({ok:false,error:"تعذر حفظ أو تنفيذ العملية؛ أعد الاتصال"},503)}}});
console.log("Empire Online server ready",dbReady,selfTest?.ok===true);
