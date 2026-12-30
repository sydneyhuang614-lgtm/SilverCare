"use client";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useRef, useState } from "react";


type DayRecord={bp?:Reading[];mood?:"happy"|"calm"|"low";earned?:string[];status?:"safe"|"help"|"rest"; time?:string; heart?:boolean; exercise?:boolean; medicine?:boolean};
type Journal=Record<string,DayRecord>;
function dayKey(offset=0){
 const date=new Date();date.setDate(date.getDate()+offset);
 return [date.getFullYear(),String(date.getMonth()+1).padStart(2,"0"),String(date.getDate()).padStart(2,"0")].join("-");
}
const careKey="warmday.care.v1";
function labelFor(status:DayRecord["status"],english:boolean){
 return status==="safe"?(english?"Checked in":"已報平安"):status==="help"?(english?"Help requested":"需要幫忙"):status==="rest"?(english?"Resting":"休息中"):(english?"No record":"尚無紀錄");
}

type Shared={days:Journal;growth:number;profile?:{seniorName:string;caregiverName:string;medicineTime:string;jokeStyle:string}};
const roomKey="warmday.pair.v1";
async function transfer(code:string,action:"create"|"remove"|"read"|"write",merge?:(v:Shared)=>Shared){
  const bytes=new TextEncoder().encode(code);
  const token=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),v=>v.toString(16).padStart(2,"0")).join("");
  const key=await crypto.subtle.importKey("raw",bytes,"AES-GCM",false,["encrypt","decrypt"]);
  async function call(op:string,payload="",previous=""){
    const r=await fetch("/api/care",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:op,token,payload,previous}),signal:AbortSignal.timeout(10000)});
    if(!r.ok)throw Error(String(r.status));
    return (await r.json()).payload as string;
  }
  if(action==="remove"){await call("remove");return}
  for(let attempt=0;attempt<3;attempt++){
    let data:Shared={days:{},growth:0},prior="";
    if(action!=="create"){
      prior=await call("read");
      const buf=Uint8Array.from(atob(prior),c=>c.charCodeAt(0));
      data=JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:buf.slice(0,12)},key,buf.slice(12))));
    }
    if(!merge)return data;
    data=merge(data);
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const encrypted=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,new TextEncoder().encode(JSON.stringify(data)));
    try{await call(action,btoa(String.fromCharCode(...iv,...new Uint8Array(encrypted))),prior);return data}
    catch(e){if(String(e)!=="Error: 409"||action==="create")throw e}
  }
  throw Error("Conflict");
}
function grow(saved:Shared,key:string,change:DayRecord){
 const days={...saved.days},before=days[key]||{};
 const next={...before,...change};
 if(change.bp)next.bp=[...change.bp,...(before.bp||[])].filter((r,i,a)=>a.findIndex(x=>x.id===r.id)===i).sort((a,b)=>b.at-a.at).slice(0,30);
 const events=["status","exercise","heart","mood"] as const;
 const earned=events.filter(k=>next[k]&&!before.earned?.includes(k));
 next.earned=[...(before.earned||[]),...earned];
 days[key]=next;
 for(const date in days)if(date<dayKey(-6))delete days[date];
 return {...saved,days,growth:(saved.growth||0)+earned.length};
}

type Reading={id:string;at:number;sys:number;dia:number;pulse:number;bt?:boolean};
function validReading(r:Reading){
 return [r.sys,r.dia,r.pulse].every(n=>Number.isInteger(n)&&n>=0&&n<=999)&&r.sys>r.dia&&r.dia>0;
}
function BP({en,save,entry}:{en:boolean;save:(value:DayRecord)=>boolean;entry:DayRecord}){
 const [message,setMessage]=useState("");
 const last=entry.bp?.[0];
 return <details className="care-extra"><summary>{en?"Record blood pressure":"手動記錄血壓"} {last&&" · "+last.sys+"/"+last.dia}</summary>
 <p>{en?"Recorded now. Paired devices share readings. Latest 30 per day for 7 days.":"以現在時間記錄，配對後與家人共享。保留近七天，每天最新 30 筆。"}</p>
 <form onSubmit={event=>{
   event.preventDefault();
   const form=event.currentTarget,fields=new FormData(form);
   const reading={id:crypto.randomUUID(),at:Date.now(),sys:Number(fields.get("sys")),dia:Number(fields.get("dia")),pulse:Number(fields.get("pulse"))};
   if(!validReading(reading)){setMessage(en?"Check the numbers and their order.":"請核對數字，收縮壓應大於舒張壓。");return}
   if(!confirm((en?"Record now? ":"確認記錄？ ")+reading.sys+"/"+reading.dia+" mmHg"+(reading.pulse?" · "+reading.pulse+" bpm":"")))return;
   const ok=save({bp:[reading]});form.reset();setMessage(ok?(en?"Recorded on this device":"已記錄於此裝置"):(en?"Temporary only":"僅暫時保留"));
 }}>
 {["sys","dia","pulse"].map((k,i)=><label key={k}>{(en?["Systolic","Diastolic","Pulse (optional)"]:["收縮壓","舒張壓","脈搏（選填）"])[i]} {i===2?"bpm":"mmHg"}<input name={k} type="number" inputMode="numeric" min="1" max="999" required={i!==2}/></label>)}
 <button>{en?"Save reading":"確認紀錄"}</button></form><p role="status">{message}</p></details>
}
function Memories({en,journal}:{en:boolean;journal:Journal}){
 const [date,select]=useState("");
 const days=Object.keys(journal).filter(k=>k>=dayKey(-6)&&k<=dayKey()).sort().reverse();
 const d=journal[date];
 return <details className="care-extra"><summary>{en?"Memory garden · 7 days":"回憶花園 · 最近七天"}</summary>
 <p>{days.length?(en?"Choose a flower to revisit a day.":"點一朵花，看看那一天。"):(en?"Your first activity will appear here.":"第一次留下紀錄，就會長出一朵花。")}</p>
 {days.map((k,i)=><button key={k} aria-pressed={date===k} onClick={()=>select(k)}>{["🌼","🌷","🌻"][i%3]} {k.slice(5).replace("-","/")}</button>)}
 {d&&days.includes(date)&&<div aria-live="polite"><h3>{date}</h3>
 {d.status&&<p>{d.time} {labelFor(d.status,en)}</p>}
 {d.mood&&<p>{({happy:en?"Happy":"開心",calm:en?"Calm":"平靜",low:en?"Low":"低落"})[d.mood]}</p>}
 {d.exercise&&<p>{en?"Completed a stretch":"完成伸展運動"}</p>}
 {d.heart&&<p>♥ {en?"Received a heart":"收到家人的愛心"}</p>}
 {d.medicine&&<p>{en?"Medication recorded":"已記錄用藥"}</p>}
 {d.bp?.map(r=><p key={r.id}>{new Date(r.at).toTimeString().slice(0,5)}　{r.sys}/{r.dia} mmHg</p>)}</div>}</details>
}

const jokes = [
  "有一位農夫叫阿華，他的夢想是擁有一片自己的——阿華田！",
  "拔罐師傅最容易犯什麼罪？你拔我罐罪！",
  "大樹跟小樹插在哪裡？插在土裡！",
  "為什麼白血球不用當兵？因為它們是免疫細胞！",
  "可可拿鐵，可可覺得很重！",
  "帳號不對外公開，也不對外婆開！",
  "小明很愛推卸責任，結果責任一直跌倒！",
  "隨隨便便，但隨隨忘記帶衛生紙！",
  "我今天塗太多髮膠，所以就硬著頭皮出門！",
  "津津有味？那就叫津津去洗澡！",
];
const jokeAudio = jokes.map((_,index) => `/audio/warmday/joke-${index+1}.mp3`);
const copy = {
  zh: { hello:"王奶奶，早安！", ask:"今天感覺好嗎？", safe:"我今天很好", safeHint:"按一下，讓家人放心", help:"我需要幫忙", noForm:"不用填資料，也不會催促您", noFormHint:"一天按一下，就完成今天的平安報到。" },
  en: { hello:"Good morning, Grandma Wang!", ask:"How are you feeling today?", safe:"I'm doing well today", safeHint:"Tap once to reassure your family", help:"I need some help", noForm:"No forms and no pressure", noFormHint:"One tap a day completes your daily check-in." },
};

const taiwaneseSpeechReplacements: Array<[RegExp,string]> = [
  [/王奶奶/g,"王阿媽"], [/早安/g,"早起"], [/今天/g,"今仔日"], [/一天/g,"一工"],
  [/家人/g,"厝內人"], [/沒關係/g,"無要緊"], [/不用/g,"免"], [/不需要/g,"免"],
  [/幫忙/g,"鬥相共"], [/按一下/g,"揤一下"], [/再說一次/g,"閣講一擺"],
  [/很好/g,"真好"], [/慢慢來/g,"慢慢仔來"], [/您/g,"你"],
];
const helpChoices = ["身體不舒服", "心情不太好", "想找家人"];
const exercises = [
  {title:"坐姿肩膀伸展",image:"/gentle-shoulder-stretch.png",alt:"坐姿肩膀伸展示意圖",hint:"坐穩，將手臂輕輕拉向胸前。",steps:["雙腳平放地面","維持 10 秒，正常呼吸","左右各做一次，不需要勉強"],voice:"請坐穩，雙腳平放地面。將一隻手臂輕輕拉向胸前，維持十秒，正常呼吸。",audio:"/audio/warmday/exercise-shoulder-natural.mp3"},
  {title:"坐姿抬膝活動",image:"/gentle-seated-knee-lift.png",alt:"坐姿輕輕抬膝示意圖",hint:"扶穩椅子，慢慢抬起一邊膝蓋。",steps:["背部保持直立","膝蓋只需抬到舒服高度","左右各做 5 次，動作放慢"],voice:"請坐穩並扶好椅子，慢慢抬起一邊膝蓋，再輕輕放下。左右各做五次。",audio:"/audio/warmday/exercise-knee-natural.mp3"},
  {title:"坐姿腳踝繞圈",image:"/gentle-ankle-circle.png",alt:"坐姿腳踝繞圈示意圖",hint:"腿向前伸一點，腳踝慢慢畫圓。",steps:["身體靠穩椅背","順時針與逆時針各 5 圈","幅度小一點也沒關係"],voice:"請坐穩，將一隻腳稍微向前伸。用腳踝慢慢畫圓，兩個方向各五圈。",audio:"/audio/warmday/exercise-ankle-natural.mp3"},
];
const memoryCards = ["☎","☕","📻","☎","☕","📻"];
const englishJokes = [
  "A farmer named Ah-Hua dreamed of owning his own Ovaltine field.",
  "What crime might a cupping therapist commit? Taking away my cups!",
  "Where are big trees and small trees planted? In the soil!",
  "Why don't white blood cells serve in the army? Because they are immune cells!",
  "Cocoa ordered a latte, but Cocoa thought it was very heavy!",
  "The account is not open to the public—or to Grandma!",
  "Xiaoming loves passing the buck, so Responsibility keeps falling over!",
  "Whatever you do, don't forget the tissues!",
  "I used too much hair gel today, so I went out with a stiff upper head!",
  "Enjoying it with relish? Then ask Jin-Jin to take a bath!",
];
const englishExercises = [
  {title:"Seated shoulder stretch",hint:"Sit comfortably and gently pull one arm toward your chest.",steps:["Keep both feet on the floor","Hold for 10 seconds and breathe normally","Repeat once on each side without forcing it"]},
  {title:"Seated knee lift",hint:"Hold the chair and slowly lift one knee.",steps:["Keep your back upright","Lift only as high as feels comfortable","Repeat 5 times on each side, slowly"]},
  {title:"Ankle circles",hint:"Extend one foot slightly and slowly circle your ankle.",steps:["Rest your back against the chair","Make 5 circles in each direction","Small circles are perfectly fine"]},
];
const englishSpeech: Record<string,string> = {
  "沒關係。我陪您慢慢看。綠色大按鈕是告訴家人您今天很好。紅色愛心按鈕是需要幫忙。":"It's okay. I will guide you slowly. The green button tells your family you are doing well. The red heart button asks for help.",
  "綠色按鈕是我今天很好。愛心按鈕是我需要幫忙。":"The green button means I am doing well today. The heart button means I need help.",
  "請坐穩，雙腳平放地面。將一隻手臂輕輕拉向胸前，維持十秒，正常呼吸。不舒服就馬上停止。":"Sit comfortably with both feet on the floor. Gently pull one arm toward your chest. Hold for ten seconds and breathe normally. Stop if you feel uncomfortable.",
  "請坐穩並扶好椅子，慢慢抬起一邊膝蓋，再輕輕放下。左右各做五次。不舒服就馬上停止。":"Sit comfortably and hold the chair. Slowly lift one knee, then lower it gently. Repeat five times on each side. Stop if you feel uncomfortable.",
  "請坐穩，將一隻腳稍微向前伸。用腳踝慢慢畫圓，兩個方向各五圈。不舒服就馬上停止。":"Sit comfortably and extend one foot slightly. Slowly circle your ankle five times in each direction. Stop if you feel uncomfortable.",
  ...Object.fromEntries(jokes.map((joke,index)=>[joke,englishJokes[index]])),
};

export default function Home() {
  const [loggedIn, setLoggedIn] = useState(false);
  const [mode, setMode] = useState<"home"|"checkin"|"done">("home");
  const [role, setRole] = useState<"senior"|"family">("senior");
  const [language, setLanguage] = useState<"zh"|"en">("zh");
  const [fontSize, setFontSize] = useState(1);
  const [helpReason, setHelpReason] = useState("");
  const [jokeIndex, setJokeIndex] = useState(0);
  const [exerciseOpen, setExerciseOpen] = useState(false);
  const [exerciseIndex, setExerciseIndex] = useState(0);
  const [exerciseSeconds, setExerciseSeconds] = useState(10);
  const [exerciseRunning, setExerciseRunning] = useState(false);
  const [completedExercises, setCompletedExercises] = useState<number[]>([]);
  const [tipOpen, setTipOpen] = useState(false);
  const [resting, setResting] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [gameOpen, setGameOpen] = useState(false);
  const [selectedCards, setSelectedCards] = useState<number[]>([]);
  const [matchedCards, setMatchedCards] = useState<number[]>([]);
  const [familyMessage, setFamilyMessage] = useState("媽，今天早上有點涼，記得多穿一件外套。我晚上再打電話給您。");
  const [voiceRate, setVoiceRate] = useState<"slow"|"normal"|"quick">("slow");
  const [introStep, setIntroStep] = useState<number|null>(null);
  const [callOpen, setCallOpen] = useState(false);
  const [lineStatus, setLineStatus] = useState<"idle"|"sending"|"sent"|"failed">("idle");
  const [profile,setProfile]=useState({seniorName:"王奶奶",caregiverName:"小芳",medicineTime:"08:00",jokeStyle:"全部隨機"});
  const [sosHolding,setSosHolding]=useState(false);
  const sosTimer=useRef<number|null>(null);
  const speechSession = useRef(0);
  const recordedAudio = useRef<HTMLAudioElement|null>(null);

  const [journal,setJournal]=useState<Journal>({});
  const [today,setToday]=useState("");
  const [storageError,setStorageError]=useState(false);
  const [clock,setClock]=useState("");
  const [room,setRoom]=useState("");
  const [simple,setSimple]=useState(false);
  const [more,setMore]=useState(false);
  const [scan,setScan]=useState(false);
  useEffect(()=>{
    const match=location.hash.match(/^#pair=([a-f0-9]{32})$/);
    if(match){
      history.replaceState(null,"",location.pathname+location.search);
      if(localStorage.getItem(roomKey)){alert("已有配對，請先確認目前的家人配對。 Already paired.")}else{setDraft(match[1]);setScan(true);setRole("family");setLoggedIn(true)}
    }
    setSimple(localStorage.getItem("warmday.simple")==="yes");
  },[]);
  const [draft,setDraft]=useState("");
  const [growth,setGrowth]=useState(0);
  const [issue,setIssue]=useState(false);
  const [busy,setBusy]=useState(false);
  const [connected,setConnected]=useState(false);
  const pending=useRef(Promise.resolve());
  const currentRoom=useRef("");
  const [copied,setCopied]=useState(false);
  const retry=useRef<Array<(v:Shared)=>Shared>>([]);
  const failed=useRef(false);
  function show(data:Shared,refreshProfile=false){
    setGrowth(data.growth||0);setJournal(data.days);
    if(data.profile&&(refreshProfile||role==="senior"))setProfile(data.profile);
  }
  function localData():Shared{return JSON.parse(localStorage.getItem(careKey)||'{"days":{},"growth":0}')}
  useEffect(()=>{
    function refresh(){
      try{
        const code=localStorage.getItem(roomKey)||"";
        currentRoom.current=code;setRoom(code);
        show(localData(),true);
      }catch{setStorageError(true)}
    }
    function tick(){setToday(dayKey());setClock(new Date().toTimeString().slice(0,5))}
    function receive(e:StorageEvent){if(e.key===careKey||e.key===roomKey)refresh()}
    refresh();tick();window.addEventListener("storage",receive);
    const timer=setInterval(tick,15000);
    return ()=>{clearInterval(timer);window.removeEventListener("storage",receive)};
  },[]);
  function save(data:Shared,refresh=false){
    show(data,refresh);
    try{localStorage.setItem(careKey,JSON.stringify(data));setStorageError(false);return true}
    catch{setStorageError(true);return false}
  }
  function queue(code:string,merge?:(v:Shared)=>Shared){
    pending.current=pending.current.then(async()=>{
      if(currentRoom.current!==code)return;
      if(failed.current){if(merge)retry.current.push(merge);return}
      const data=await transfer(code,merge?"write":"read",merge);
      if(data&&currentRoom.current===code){
        save(data);setIssue(false);setConnected(true);
      }
    }).catch(error=>{if(currentRoom.current===code){if(String(error)==="Error: 404"){currentRoom.current="";setRoom("");setConnected(false);localStorage.removeItem(roomKey);retry.current=[];setIssue(true);return}setIssue(true);if(merge){retry.current.push(merge);failed.current=true}}});
  }
  useEffect(()=>{
    if(!room)return;
    queue(room);
    const t=setInterval(()=>{if(!document.hidden&&!failed.current)queue(room)},15000);
    return ()=>clearInterval(t);
  },[room,role]);
  async function pair(action:"create"|"read"|"remove"){
    setBusy(true);
    try{
      const code=action==="create"?crypto.randomUUID().replaceAll("-",""):action==="remove"?room:draft.trim().toLowerCase();
      if(!/^[a-f0-9]{32}$/.test(code))throw Error();
      await pending.current;
      const data=await transfer(code,action,action==="create"?()=>({...localData(),profile}):undefined);
      const next=action==="remove"?"":code;
      if(next)localStorage.setItem(roomKey,next);else localStorage.removeItem(roomKey);
      currentRoom.current=next;setScan(false);setRoom(next);retry.current=[];setCopied(false);setDraft("");failed.current=false;
      if(data)save(data,true);
      setIssue(false);setConnected(!!next);
    }catch{setIssue(true)}finally{setBusy(false)}
  }
  function updateCare(change:DayRecord={},saveProfile=false){
    const key=dayKey();setToday(key);
    const merge=(data:Shared)=>saveProfile?{...data,profile}:grow(data,key,change);
    let prior:Shared={days:journal,growth};
    try{prior=localData()}catch{}
    const ok=save(merge(prior));
    if(room)queue(room,merge);
    return ok;
  }
  function mark(status:DayRecord["status"]){
    updateCare({status,time:new Date().toTimeString().slice(0,5),heart:false});
  }
  const entry=journal[today]||{};
  const english=language==="en";
  const contact=english&&profile.caregiverName==="小芳"?"Sophia":profile.caregiverName;
  const noticeId=useRef(0);
  useEffect(()=>{if(completedExercises.length)updateCare({exercise:true})},[completedExercises.length]);
  useEffect(()=>{setCompletedExercises([])},[today]);

  const t:{hello:string;ask:string;safe:string;safeHint:string;help:string;noForm:string;noFormHint:string} = {...copy[language],hello:profile.seniorName==="王奶奶"?copy[language].hello:english?"Good morning, "+profile.seniorName+"!":profile.seniorName+"，早安！"};
  const localizedHelpChoices = language === "en" ? ["I feel unwell", "I'm feeling down", "I want my family"] : helpChoices;
  const exercise = exercises[exerciseIndex];
  const exerciseText = language === "en" ? englishExercises[exerciseIndex] : exercise;
  const displayedJokes = language === "en" ? englishJokes : jokes;
  useEffect(()=>{if(!exerciseRunning)return;const timer=window.setInterval(()=>setExerciseSeconds(value=>{if(value<=1){window.clearInterval(timer);setExerciseRunning(false);setCompletedExercises(done=>done.includes(exerciseIndex)?done:[...done,exerciseIndex]);return 0}return value-1}),1000);return()=>window.clearInterval(timer)},[exerciseRunning,exerciseIndex]);
  useEffect(()=>{if(!exerciseRunning||exerciseSeconds>3)return;try{const AudioContextClass=window.AudioContext||(window as typeof window & {webkitAudioContext:typeof AudioContext}).webkitAudioContext;const context=new AudioContextClass();const oscillator=context.createOscillator();const gain=context.createGain();oscillator.frequency.value=exerciseSeconds===1?660:520;gain.gain.setValueAtTime(.0001,context.currentTime);gain.gain.exponentialRampToValueAtTime(.07,context.currentTime+.02);gain.gain.exponentialRampToValueAtTime(.0001,context.currentTime+.16);oscillator.connect(gain);gain.connect(context.destination);oscillator.start();oscillator.stop(context.currentTime+.18)}catch{}if("vibrate" in navigator)navigator.vibrate(exerciseSeconds===1?[90,50,90]:70)},[exerciseSeconds,exerciseRunning]);
  useEffect(()=>{const pause=()=>{if(document.hidden)setExerciseRunning(false)};document.addEventListener("visibilitychange",pause);return()=>document.removeEventListener("visibilitychange",pause)},[]);
  useEffect(()=>{let active=true;const refresh=async()=>{try{const response=await fetch("/api/family-message",{cache:"no-store"});const data=await response.json() as {message?:string|null};if(active&&data.message)setFamilyMessage(data.message)}catch{}};void refresh();const timer=window.setInterval(refresh,15000);return()=>{active=false;window.clearInterval(timer)}},[]);

  function speak(text:string,useRecording=true) {
    const originalText = text;
    if (jokes.includes(text)) useRecording = true;
    if (language === "en" && useRecording) {
      const exerciseNumber = exercises.findIndex(item => originalText.startsWith(item.voice));
      const jokeNumber = jokes.findIndex(joke => joke === originalText);
      if (exerciseNumber >= 0) { playRecordedVoice(`/audio/warmday/exercise-${["shoulder","knee","ankle"][exerciseNumber]}-en.mp3`,englishSpeech[originalText] || originalText); return; }
      if (jokeNumber >= 0) { playRecordedVoice(`/audio/warmday/joke-${jokeNumber+1}-en.mp3`,englishSpeech[originalText] || originalText); return; }
    }
    if (language === "en") text = englishSpeech[text] || text;
    if (useRecording) {
      const exerciseNumber = exercises.findIndex(item => text.startsWith(item.voice));
      const jokeNumber = jokes.findIndex(joke => joke === text);
      if (exerciseNumber >= 0) { playRecordedVoice(exercises[exerciseNumber].audio,text); return; }
      if (jokeNumber >= 0) { playRecordedVoice(jokeAudio[jokeNumber],text); return; }
    }
    if (!("speechSynthesis" in window)) return;
    speechSession.current += 1;
    const session = speechSession.current;
    window.speechSynthesis.cancel();
    const voices = window.speechSynthesis.getVoices();
    const isEnglish = language === "en";
    const englishVoices = voices.filter(voice => /^en[-_]/i.test(voice.lang));
    const chineseVoices = voices.filter(voice => /zh[-_](tw|hant)|chinese.*taiwan/i.test(`${voice.lang} ${voice.name}`));
    const candidates = isEnglish && englishVoices.length ? englishVoices : chineseVoices;
    const preferredVoice = candidates
      .sort((a,b) => {
        const gentleScore = (voice:SpeechSynthesisVoice) => {
          const label = voice.name.toLowerCase();
          return (/(natural|premium|enhanced|neural|高品質)/.test(label)?12:0)
            + (/(hsiaochen|xiaoxiao|mei-jia|meijia|tingting|sin-ji|jenny|ava|aria|samantha|female|女)/.test(label)?7:0)
            + (/compact|eloquence/.test(label)?-4:0)
            + (voice.localService?1:0);
        };
        return gentleScore(b)-gentleScore(a);
      })[0];
    const localizedText = text;
    const naturalText = localizedText.replace(/：/g,"，").replace(/\s+/g," ").trim();
    const phrases = naturalText.match(/[^，。！？；,.!?;]+[，。！？；,.!?;]?/g)?.map(value=>value.trim()).filter(Boolean) || [naturalText];
    const speakPhrase = (index:number) => {
      if (session !== speechSession.current || index >= phrases.length) return;
      const phrase = phrases[index];
      const utterance = new SpeechSynthesisUtterance(phrase);
      utterance.lang = isEnglish ? (preferredVoice?.lang || "en-US") : "zh-TW";
      utterance.rate = {slow:.72,normal:.84,quick:.96}[voiceRate];
      utterance.pitch = isEnglish ? 1.0 : 1.04;
      utterance.volume = .92;
      if (preferredVoice) utterance.voice = preferredVoice;
      utterance.onend = () => {
        const isLongPause = /[。！？]$/.test(phrase);
        window.setTimeout(()=>speakPhrase(index+1), isLongPause ? 300 : 150);
      };
      utterance.onerror = () => {
        if (session === speechSession.current) window.setTimeout(()=>speakPhrase(index+1),100);
      };
      window.speechSynthesis.speak(utterance);
    };
    speakPhrase(0);
  }
  function playRecordedVoice(path:string,text:string) {
    if (language === "en") {
      const englishPaths: Record<string,string> = {
        "/audio/warmday/simple-help-natural.mp3":"/audio/warmday/simple-help-en.mp3",
        "/audio/warmday/guide-repeat.mp3":"/audio/warmday/guide-repeat-en.mp3",
        "/audio/warmday/family-default.mp3":"/audio/warmday/family-default-en.mp3",
        "/audio/warmday/family-slow.mp3":"/audio/warmday/family-slow-en.mp3",
        "/audio/warmday/family-call.mp3":"/audio/warmday/family-call-en.mp3",
        "/audio/warmday/family-coat.mp3":"/audio/warmday/family-coat-en.mp3",
      };
      path = englishPaths[path] || path;
    }
    if (language === "en" && !path.includes("-en.")) { speak(englishSpeech[text] || text,false); return; }
    speechSession.current += 1;
    window.speechSynthesis.cancel();
    recordedAudio.current?.pause();
    const audio = new Audio(path);
    recordedAudio.current = audio;
    audio.volume = .95;
    audio.onerror = () => speak(text,false);
    void audio.play().catch(()=>speak(text,false));
  }
  function familyAudioPath(message:string) {
    if (message.startsWith("今天")) return "/audio/warmday/family-slow.mp3";
    if (message.startsWith("晚上")) return "/audio/warmday/family-call.mp3";
    if (message.startsWith("天氣")) return "/audio/warmday/family-coat.mp3";
    return "/audio/warmday/family-default.mp3";
  }
  function switchRole() { setRole(role === "senior" ? "family" : "senior"); setMode("home"); }
  async function notifyLine(type:"safe"|"help",detail="") {
    const id=++noticeId.current;setLineStatus("sending");
    try {
      const response=await fetch("/api/line/notify",{method:"POST",headers:{"Content-Type":"application/json"},signal:AbortSignal.timeout(12000),body:JSON.stringify({type,detail})});
      const result=await response.json(); if(id===noticeId.current)setLineStatus(response.ok&&result.ok===true?"sent":"failed");
    } catch { if(id===noticeId.current)setLineStatus("failed"); }
  }
  function chooseRandomJoke(){
    setJokeIndex(current=>{
      const pool=profile.jokeStyle==="生活笑話"?[2,6,7,8,9]:profile.jokeStyle==="諧音笑話"?[0,1,3,4,5]:jokes.map((_,i)=>i);
      const choices=pool.filter(i=>i!==current);
      return choices[Math.floor(Math.random()*choices.length)];
    });
  }
  function reportSafe() { mark("safe"); setResting(false); setHelpReason(""); chooseRandomJoke(); setMode("done"); void notifyLine("safe"); }
  function takeRest() { mark("rest"); setResting(true); setHelpReason(""); setMode("done"); }
  function requestHelp(value:string) { mark("help"); setResting(false); setHelpReason(value); setMode("done"); void notifyLine("help",value); }
  function startSos(){if(sosTimer.current)return;setSosHolding(true);sosTimer.current=window.setTimeout(()=>{sosTimer.current=null;setSosHolding(false);if("vibrate" in navigator)navigator.vibrate([180,80,180]);requestHelp(language==="en"?"Emergency help requested":"緊急求助")},3000)}
  function cancelSos(){if(sosTimer.current){window.clearTimeout(sosTimer.current);sosTimer.current=null}setSosHolding(false)}
  function chooseCard(index:number){if(selectedCards.includes(index)||matchedCards.includes(index)||selectedCards.length===2)return;const next=[...selectedCards,index];setSelectedCards(next);if(next.length===2){if(memoryCards[next[0]]===memoryCards[next[1]]){window.setTimeout(()=>{setMatchedCards(current=>[...current,...next]);setSelectedCards([])},450)}else{window.setTimeout(()=>setSelectedCards([]),850)}}}

  function enterAs(selectedRole:"senior"|"family") {
    setRole(selectedRole); setMode("home"); setLoggedIn(true);
    if(selectedRole==="senior"&&!window.localStorage.getItem("warmday-intro-seen")) setIntroStep(0);
  }
  function finishIntro(){window.localStorage.setItem("warmday-intro-seen","yes");setIntroStep(null)}

  const night=!!clock&&(clock>="18:00"||clock<"06:00");
  useEffect(()=>{document.documentElement.classList.toggle("evening",night)},[night]);
  if(clock&&(night||clock>="12:00"))t.hello=english?(night?"Good evening!":"Good afternoon!"):profile.seniorName+(night?"，晚上好！":"，午安！");
  if (!loggedIn) return <main className="login-page">
    <section className="login-panel">
      <div className="login-brand"><span>暖</span><strong>暖日 <small>WarmDay</small></strong></div>
      <p className="login-eyebrow">方便一點，溫暖多一點</p>
      <h1>歡迎回來</h1>
      <h2>請選擇您今天要使用的方式</h2>
      <div className="role-choices">
        <button className="role-choice senior-choice" onClick={()=>enterAs("senior")}><span className="role-picture">☺</span><span><strong>我是長輩</strong><small>平安報到、提醒與每日笑話</small></span><b>直接進入　›</b></button>
        <button className="role-choice caregiver-choice" onClick={()=>enterAs("family")}><span className="role-picture">♥</span><span><strong>我是家人／照顧者</strong><small>查看關懷狀況與血壓紀錄</small></span><b>進入家人端　›</b></button>
      </div>
      <div className="login-note"><span>✓</span><p><strong>展示模式不需要輸入密碼</strong><br/>正式版本會使用手機號碼或生物辨識安全登入。</p></div>
    </section>
    <aside className="login-warmth"><div className="sun-shape"/><p>每天一句問候，<br/>讓關心不成為負擔。</p><small>暖日陪您慢慢來</small></aside>
  </main>;

  return <main className="senior-app" style={{"--font-scale":fontSize} as React.CSSProperties}>
    <header className="senior-header">
      <div className="senior-brand"><span>暖</span><div><strong>暖日 WarmDay</strong><small>{language==="en"?(role === "senior" ? "Your caring wellness companion" : "Family Care Center"):(role === "senior" ? "您的貼心健康管家" : "家人照顧者中心")}</small></div></div>
      <div className="header-tools"><div className="font-tools" aria-label="Adjust font size"><button onClick={() => setFontSize(Math.max(.9,fontSize-.1))}>A−</button><span>{language==="en"?"Text":"字體"}</span><button onClick={() => setFontSize(Math.min(1.3,fontSize+.1))}>A＋</button></div><div className="language-tools"><button className={language === "zh" ? "selected" : ""} onClick={() => setLanguage("zh")}>中文</button><button className={language === "en" ? "selected" : ""} onClick={() => setLanguage("en")}>English</button></div><button className="family-entry" onClick={switchRole}><span>{role === "senior" ? "家" : "伴"}</span>{language==="en"?(role === "senior" ? "Family" : "Senior view"):(role === "senior" ? "家人模式" : "回長輩端")}</button><button className="logout-button" onClick={()=>setLoggedIn(false)}>{language==="en"?"Log out":"登出"}</button></div>
    </header>
    <details className="pairing" open={scan} onToggle={e=>{if(!e.currentTarget.open)setScan(false)}}><summary>{english?"Family pairing":"家人配對"} · {issue?(english?"Check connection":"請檢查連線"):room?(connected?(english?"Connected":"已連線"):"…"):(english?"This device":"僅此裝置")}</summary>
      <p>{english?"Only share with trusted family. The code grants read and edit access to seven days of activity, blood pressure, mood, hearts, garden and preferences. Expires after seven days without changes.":"配對碼只給信任的家人。持有者可讀寫七日活動、血壓、心情、愛心、花園與設定。連續七天未更新後配對失效。"}</p>
      {room?<>{role==="senior"&&<><details className="qr-local"><summary>{english?"Show private QR code":"顯示私人配對 QR Code"}</summary>
 <QRCodeSVG value={"https://warmday-sydney.sydneyhuang614.chatgpt.site/#pair="+room} size={204} marginSize={4}/>
 <p>{english?"Scan with the family phone camera and confirm. Keep this code private.":"請家人用手機相機掃描，開啟後按確認配對。請勿公開此碼或截圖。"}</p></details><input aria-label="Pairing code" readOnly value={room} onFocus={e=>e.target.select()}/><button onClick={async()=>{try{await navigator.clipboard.writeText(room);setCopied(true)}catch{setCopied(false)}}}>{copied?(english?"Copied":"已複製"):(english?"Copy private code":"複製私人配對碼")}</button></>}
      <button disabled={busy} onClick={()=>{if(confirm(english?"Erase shared copy and stop syncing on both devices? Local copies remain.":"刪除雲端副本並中止雙方同步？各裝置仍保留本機紀錄。"))pair("remove")}}>{english?"End pairing":"解除配對"}</button></>:role==="senior"?<button disabled={busy} onClick={()=>pair("create")}>{english?"Share my records and create code":"同意分享並建立配對碼"}</button>:<><input aria-label="Pairing code" autoComplete="off" value={draft} placeholder={english?"Paste senior’s code":"貼上長輩的配對碼"} onChange={e=>setDraft(e.target.value)}/><button disabled={busy||!draft} onClick={()=>{if(confirm(english?"Replace this browser’s care records with the senior’s records?":"確認來自您信任的長輩？配對會共享血壓等資料，並取代本機陪伴紀錄與設定。"))pair("read")}}>{english?"Pair":"確認配對"}</button></>}
    </details>
    {issue&&<div className="warm-note" role="alert">{english?"Sync unavailable. Check the code and network.":"同步未完成，請確認配對碼及網路。"}{room&&<button onClick={()=>{failed.current=false;const tasks=retry.current.splice(0);tasks.forEach(fn=>queue(room,fn));queue(room)}}>{english?"Retry":"重試"}</button>}</div>}

    {storageError&&<p role="alert">{english?"Changes only kept temporarily":"瀏覽器無法儲存，資料僅暫時保留"}</p>}
    {role==="senior"&&entry.heart&&<div role="status" className="warm-note">♥ {contact}{english?" saw your check-in!":"看到你的平安報到了！"}</div>}
    {role === "family" ? <FamilyView journal={journal} today={today} updateCare={updateCare} language={language} profile={profile} onProfileChange={setProfile} onBack={switchRole} onSendMessage={setFamilyMessage}/> : <>
      {mode === "home" && <section className={"senior-home"+(simple&&!more?" compact-care":"")}>
        <button className="view-switch" aria-pressed={simple} onClick={()=>{setSimple(!simple);setMore(false);localStorage.setItem("warmday.simple",simple?"no":"yes")}}>{simple?(english?"Full view":"切回完整模式"):(english?"Simple view":"極簡模式")}</button>
        <div className="greeting"><p>{today}</p><h1>{t.hello}</h1><h2>{t.ask}</h2><button className="gentle-voice" onClick={() => night||clock>="12:00"||profile.seniorName!=="王奶奶"?speak(t.hello+t.ask,false):language==="en"?playRecordedVoice("/audio/warmday/greeting-en.mp3",`${t.hello} ${t.ask}`):playRecordedVoice("/audio/warmday/greeting-gemini-v1.wav",`${t.hello}${t.ask}`)}>🔊 {language==="en"?"Read aloud":"自然女聲朗讀"}</button><div className="voice-speed" aria-label="Voice speed"><span>{language==="en"?"Voice speed":"系統語音速度"}</span>{([['slow',language==="en"?'Slow':'慢慢說'],['normal',language==="en"?'Normal':'一般速度'],['quick',language==="en"?'A little faster':'稍快一點']] as const).map(([value,label])=><button key={value} className={voiceRate===value?'selected':''} onClick={()=>setVoiceRate(value)}>{label}</button>)}</div></div>
        <section className="companion-card" aria-label={language==="en"?"Today's companion message":"今日陪伴卡"}><div className="companion-avatar">芳</div><div><p>{language==="en"?`Today's companion · ${contact}`:`今天的陪伴・${contact}`}</p><h2>「{language==="en"?"Mom, it is a little cool this morning. Remember to wear another layer. I will call you tonight.":familyMessage}」</h2><small>{language==="en"?"No need to reply. Just listen and take your time.":"不用回覆，聽到就好。"}</small></div><button onClick={()=>playRecordedVoice(familyAudioPath(familyMessage),`${contact}說：${familyMessage}`)}>▶ {language==="en"?`Listen to ${contact}`:`聽${contact}說`}</button></section>
        <div className="one-tap-actions"><button className="checkin-button" onClick={reportSafe}><span className="mic-circle">✓</span><span><strong>{t.safe}</strong><small>{t.safeHint}</small></span><b>›</b></button><button className="help-button" onClick={() => setMode("checkin")}><span>♥</span><strong>{t.help}</strong></button><button className="call-family-button" onClick={()=>setCallOpen(true)}><span>☎</span><strong>{language==="en"?`Call ${contact}`:`打給${contact}`}</strong><small>{language==="en"?"One tap to contact family":"一按就能聯絡家人"}</small></button></div><button className="rest-today" onClick={takeRest}>☁ {language==="en"?"I want to rest today, and that's okay":"今天想休息，不做也沒關係"}</button>
        <button className={sosHolding?"sos-hold holding":"sos-hold"} onPointerDown={startSos} onPointerUp={cancelSos} onPointerLeave={cancelSos} onPointerCancel={cancelSos} onKeyDown={event=>{if(event.key==="Enter"||event.key===" ")startSos()}} onKeyUp={cancelSos} onContextMenu={event=>event.preventDefault()}><span>＋</span><strong>{language==="en"?(sosHolding?"Keep holding…":"Hold 3 seconds for emergency help"):(sosHolding?"請繼續按住…":"緊急求助・長按 3 秒")}</strong><small>{language==="en"?"Release to cancel":"放開就會取消，避免誤觸"}</small></button>
        {simple&&<div className="simple-choices">
          <button onClick={()=>speak(english?"Medication reminder at "+profile.medicineTime+". You can stretch when ready.":"用藥提醒時間是"+profile.medicineTime+"。有空時，可以做做伸展。",false)}>{english?"Hear reminders":"聽今天的提醒"}</button>
          <button onClick={()=>setCallOpen(true)}>{english?"Contact family (demo)":"聯絡家人（示範）"}</button>
          <button aria-expanded={more} onClick={()=>setMore(!more)}>{more?(english?"Show less":"收起功能"):(english?"More":"更多功能")}</button></div>}
        <div className="voice-tip"><span>🌿</span><p><strong>{t.noForm}</strong><br/>{t.noFormHint}</p></div>
        <section className="garden">
          <div><span aria-hidden="true">{["🪴","🌱","🌿","🌷","🌻"][Math.min(4,growth)]}</span><div><h2>{english?"My little garden":"暖日小花園"}</h2><p>{english?"Check-ins, moods, stretches and hearts help it grow. Rest anytime.":"報到、心情、伸展和愛心都能養花。休息也不會枯萎。"}</p></div></div>
          <p>{english?"Sunshine collected":"累積陽光"} ☀ {growth}　{growth>=4?"🌼 × "+Math.floor(growth/4):""}</p>
          <h3>{english?"How do you feel? Optional":"今天心情如何？想說再選就好"}</h3>
          <div className="moods">{(["happy","calm","low"] as const).map((m,i)=><button key={m} aria-pressed={entry.mood===m} onClick={()=>updateCare({mood:m})}>{["😊","😌","😔"][i]} {(english?["Happy","Calm","Low"]:["開心","平靜","低落"])[i]}</button>)}</div>
          {entry.mood&&<div className="mood-answer" role="status"><p>{({happy:english?"What a lovely day! Want a joke?":"今天心情真好，想聽個笑話嗎？",calm:english?"Enjoy this quiet moment.":"慢慢來，享受這段安靜的時光。",low:english?"Take your time. Would you like to reach out?":"今天辛苦了。想找家人聊聊嗎？"})[entry.mood]}</p>
          {entry.mood==="happy"&&<button onClick={()=>speak(jokes[Math.floor(Math.random()*jokes.length)],false)}>{english?"Listen":"聽笑話"}</button>}
          {entry.mood==="low"&&<button onClick={()=>setMode("checkin")}>{english?"See help options":"看看求助選項"}</button>}</div>}
          <Memories en={english} journal={journal}/>
        </section>
        <BP en={english} entry={entry} save={updateCare}/>
        <section className="today-simple"><div className="today-title"><div><p>{language==="en"?"Today's gentle reminders":"今天的小提醒"}</p><h2>{language==="en"?"Three simple things":"簡單三件事"}</h2></div><span>{language==="en"?"Completed":"已完成"} {Number(!!entry.medicine)+(completedExercises.length===exercises.length?1:0)}／3</span></div><div className="simple-tasks"><button className={"simple-task exercise-task"+(entry.medicine?" task-done":"")} onClick={()=>updateCare({medicine:!entry.medicine})}><span><svg aria-hidden="true" width="30" height="30" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round"><g transform="rotate(42 16 16)"><rect x="9" y="2" width="14" height="28" rx="7" fill="#fffaf1"/><path d="M9 16h14v7a7 7 0 0 1-14 0Z" fill="#eea183"/><path d="M13 10q0-3 3-4"/></g></svg></span><div><time>{profile.medicineTime}</time><h3>{english?"Medication":"用藥紀錄"}</h3></div><b>{entry.medicine?(english?"Recorded · Undo":"已記錄，按此取消"):clock>=profile.medicineTime?(english?"Time to check":"時間到了，請確認"):(english?"Not recorded":"尚未記錄")}</b></button><article className="simple-task"><span><svg aria-hidden="true" width="30" height="30" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="26" height="24" rx="5" fill="#fffaf1"/><path d="M6.5 14h5l2.5-5 4 10 2.5-5H26"/><circle cx="16" cy="23.5" r="2" fill="#eea183" strokeWidth="1.5"/></svg></span><div><time>09:30</time><h3>{language==="en"?"Check blood pressure":"量一次血壓"}</h3></div><b>{language==="en"?"Later":"等等做"}</b></article><button className={completedExercises.length===exercises.length?"simple-task exercise-task task-done":"simple-task exercise-task"} onClick={()=>setExerciseOpen(true)}><span><svg aria-hidden="true" width="30" height="30" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round"><circle cx="16" cy="6" r="3.4" fill="#ffd08c"/><path d="M3 5q4 8 13 8T29 5M16 13v6M7 29l9-10 9 10" strokeWidth="3"/></svg></span><div><time>15:00</time><h3>{language==="en"?"Gentle stretches":"伸展運動"}</h3></div><b>{completedExercises.length===exercises.length?(language==="en"?"Done":"已完成"):(language==="en"?`${completedExercises.length} of ${exercises.length} exercises`:`${completedExercises.length}／${exercises.length} 個動作 ›`)}</b></button></div></section>
        <section className={tipOpen?"daily-tip open":"daily-tip"}><span className="tip-mark">{language==="en"?"Tip":"知"}</span><div><p>{language==="en"?"Today's wellness tip":"今天懂一點"}</p><h3>{language==="en"?"Move your ankles before standing after sitting":"坐久了，起身前先動動腳踝"}</h3>{tipOpen&&<div className="tip-detail">{language==="en"?"Gently circle each ankle a few times. Hold the chair and stand up slowly.":"雙腳輪流輕輕轉動幾圈，準備站起時扶穩椅子，慢慢來就好。"}<small>{language==="en"?"General wellness reminder. Follow medical advice if you feel unwell.":"一般生活提醒；若有不適，請依醫療人員建議。"}</small></div>}</div><button onClick={()=>setTipOpen(!tipOpen)}>{tipOpen?(language==="en"?"Close":"收起"):(language==="en"?"View":"看一下")}</button></section>
        <section className="memory-entry"><span>{language==="en"?"Play":"玩"}</span><div><p>{language==="en"?"A little memory moment":"回憶小時光"}</p><h3>{language==="en"?"Would you like a gentle matching game?":"今天要不要輕鬆配對？"}</h3><small>{language==="en"?"No score and no timer. It is okay not to play.":"沒有分數、沒有倒數，不想玩也沒關係。"}</small></div><button onClick={()=>setGameOpen(true)}>{language==="en"?"Play":"玩一下"}</button></section>
        <footer className="safe-footer"><span>♥</span><p>{language==="en"?`${contact} is here with you`:`${contact}正在陪伴您`}<br/><small>{language==="en"?"Last checked: Today at 08:15":"最近查看：今天 08:15"}</small></p><button>{language==="en"?`Call ${contact}`:`打電話給${contact}`}</button></footer>
        <button className="dont-understand" onClick={()=>{setGuideOpen(true);playRecordedVoice("/audio/warmday/simple-help-natural.mp3","沒關係。我陪您慢慢看。綠色大按鈕是告訴家人您今天很好。紅色愛心按鈕是需要幫忙。")}}>？ {language==="en"?"I don't understand":"我看不懂"}</button>
        {guideOpen&&<div className="simple-help-overlay"><section><button className="exercise-close" onClick={()=>setGuideOpen(false)}>×</button><span className="help-big-mark">？</span><p>{language==="en"?"It's okay. We can go slowly.":"沒關係，我們慢慢來"}</p><h1>{language==="en"?"Choose just one thing today":"今天只要選一件事"}</h1><button className="guide-safe" onClick={()=>{setGuideOpen(false);reportSafe()}}>✓ {language==="en"?"I'm doing well today":"我今天很好"}</button><button className="guide-help" onClick={()=>{setGuideOpen(false);setMode("checkin")}}>♥ {language==="en"?"I need some help":"我需要幫忙"}</button><button className="guide-repeat" onClick={()=>playRecordedVoice("/audio/warmday/guide-repeat.mp3","綠色按鈕是我今天很好。愛心按鈕是我需要幫忙。")}>🔊 {language==="en"?"Say it again":"再說一次"}</button></section></div>}
        {introStep!==null&&<div className="intro-overlay" role="dialog" aria-modal="true"><section><p>{language==="en"?`First visit · Step ${introStep+1} of 3`:`第一次使用・第 ${introStep+1} 步，共 3 步`}</p><div className="intro-symbol">{['✓','🔊','♥'][introStep]}</div><h1>{(language==="en"?['Tap once to reassure your family','Tap the speaker to hear it read gently','Tap “I need help” when you feel unwell']:['按一下，向家人報平安','按喇叭，就會溫柔唸給您聽','不舒服時，按「需要幫忙」'])[introStep]}</h1><h2>{(language==="en"?['One tap a day. No forms needed.','No need to read small text. Just listen slowly.','Check the LINE status. Call directly in emergencies.']:['每天按一次就完成，不用填資料。','不用看小字，慢慢聽就好。','請查看 LINE 傳送結果，緊急時請直接打電話。'])[introStep]}</h2><button className="intro-next" onClick={()=>introStep<2?setIntroStep(introStep+1):finishIntro()}>{introStep<2?(language==="en"?'Next':'下一步'):(language==="en"?'Got it, start':'知道了，開始使用')}</button><button className="intro-skip" onClick={finishIntro}>{language==="en"?"Skip":"略過教學"}</button></section></div>}
        {callOpen&&<div className="call-overlay" role="dialog" aria-modal="true"><section><button className="exercise-close" onClick={()=>setCallOpen(false)}>×</button><div className="call-avatar">芳</div><p>{language==="en"?"Contact family with one tap":"一鍵聯絡家人"}</p><h1>{language==="en"?`Ready to call ${contact}`:`準備打給${contact}`}</h1><h2>{language==="en"?"Demo mode will not make a real call. The full version connects to your family's saved number.":"展示模式不會真的撥號；正式版本會連到家人設定的電話。"}</h2><button className="call-demo" onClick={()=>{setCallOpen(false);speak(language===`en`?`Demo only. No call was placed.`:`示範模式，未撥出電話。`)}}>☎ {language===`en`?"Confirm call":`確認聯絡${contact}`}</button><button className="call-cancel" onClick={()=>setCallOpen(false)}>{language==="en"?"Not now":"先不用"}</button></section></div>}
        {gameOpen&&<div className="game-overlay" role="dialog" aria-modal="true"><section className="memory-game"><button className="exercise-close" onClick={()=>setGameOpen(false)}>×</button><p>{language==="en"?"A little memory moment":"回憶小時光"}</p><h1>{language==="en"?"Find the matching old friends":"找找一樣的老朋友"}</h1><h2>{language==="en"?"Take your time. There is no time limit.":"慢慢翻，沒有時間限制。"}</h2><div className="memory-grid">{memoryCards.map((card,index)=>{const shown=selectedCards.includes(index)||matchedCards.includes(index);return <button key={index} className={shown?"memory-card shown":"memory-card"} onClick={()=>chooseCard(index)}><span>{shown?card:"？"}</span></button>})}</div>{matchedCards.length===memoryCards.length?<div className="memory-complete">☺ {language==="en"?"You found them all! So many familiar memories.":"都找到了！一起想起好多熟悉的東西。"}</div>:<small>{language==="en"?`Found ${matchedCards.length/2} of ${memoryCards.length/2} pairs`:`找到 ${matchedCards.length/2}／${memoryCards.length/2} 組`}</small>}<button className="memory-reset" onClick={()=>{setMatchedCards([]);setSelectedCards([])}}>{language==="en"?"Play again":"重新玩一次"}</button></section></div>}
        {exerciseOpen&&<div className="exercise-overlay" role="dialog" aria-modal="true" aria-label={language==="en"?"Gentle exercise guide":"伸展運動教學"}><section className="exercise-modal"><button className="exercise-close" onClick={()=>{setExerciseOpen(false);setExerciseRunning(false);setExerciseSeconds(10)}}>×</button><div className="exercise-image"><img src={exercise.image} alt={language==="en"?exerciseText.title:exercise.alt}/><div className="exercise-nav"><button disabled={exerciseIndex===0} onClick={()=>{setExerciseIndex(exerciseIndex-1);setExerciseSeconds(10);setExerciseRunning(false)}}>← {language==="en"?"Previous":"上一個"}</button><span>{completedExercises.includes(exerciseIndex)?`✓ ${language==="en"?"Done":"已完成"}`:`${exerciseIndex+1}／${exercises.length}`}</span><button disabled={exerciseIndex===exercises.length-1} onClick={()=>{setExerciseIndex(exerciseIndex+1);setExerciseSeconds(10);setExerciseRunning(false)}}>{language==="en"?"Next":"下一個"} →</button></div></div><div className="exercise-guide"><p>{language==="en"?`Today's gentle exercise · ${completedExercises.length} of ${exercises.length} completed`:`今日輕鬆運動・已完成 ${completedExercises.length}／${exercises.length}`}</p><h1>{exerciseText.title}</h1><h2>{exerciseText.hint}</h2>{(exerciseRunning||exerciseSeconds<10)&&<div className={exerciseRunning?"big-countdown ticking":"big-countdown"}><strong key={exerciseSeconds}>{exerciseSeconds===0?(language==="en"?"Done":"完成"):exerciseSeconds}</strong><small>{exerciseSeconds===0?(language==="en"?"Great job!":"做得很好！"):exerciseRunning?(language==="en"?"Hold gently":"慢慢保持"):(language==="en"?"Paused":"已暫停")}</small></div>}<ul>{exerciseText.steps.map(step=><li key={step}>{step}</li>)}</ul><div className="exercise-caution">{language==="en"?"Stop and rest immediately if you feel pain or dizziness.":"若感到疼痛或頭暈，請立即停止並休息。"}</div><div className="exercise-actions"><button onClick={()=>speak(`${exercise.voice}不舒服就馬上停止。`)}>🔊 {language==="en"?"Read aloud":"唸給我聽"}</button><button className="start-exercise" onClick={()=>{if(exerciseSeconds===0)setExerciseSeconds(10);setExerciseRunning(!exerciseRunning)}}>{exerciseRunning?(language==="en"?"Pause":"暫停"):exerciseSeconds===0?(language==="en"?"Do it again":"再做一次"):exerciseSeconds<10?(language==="en"?"Continue":"繼續"):(language==="en"?"Start 10 seconds":"開始 10 秒")}</button></div>{exerciseSeconds===0&&exerciseIndex<exercises.length-1&&<button className="next-after-complete" onClick={()=>{setExerciseIndex(exerciseIndex+1);setExerciseSeconds(10)}}>{language==="en"?"Great job, next exercise":"做得很好，下一個動作"} →</button>}</div></section></div>}
      </section>}
      {mode === "checkin" && <section className="checkin-screen"><div className="step-row"><button onClick={() => setMode("home")}>← {language==="en"?"Home":"回首頁"}</button><span>{language==="en"?"Need help":"需要幫忙"}</span></div><div className="question-card help-card-screen"><span className="question-icon">♥</span><p>{language==="en"?"We are here with you":"我們在這裡陪您"}</p><h1>{language==="en"?"How can we help?":"想要我們怎麼幫忙？"}</h1><h2>{language==="en"?"Choose the one that feels closest.":"只要選一個最接近的就好。"}</h2><div className="help-choice-grid">{localizedHelpChoices.map((choice,index)=><button key={choice} onClick={()=>requestHelp(choice)}><span>{["＋","☀","☎"][index]}</span><strong>{choice}</strong></button>)}</div></div></section>}
      {mode === "done" && <section className="checkin-screen"><div className="complete-card"><div className={helpReason?"complete-mark caring":resting?"complete-mark resting":"complete-mark"}>{helpReason?"♥":resting?"☁":"✓"}</div><h1>{labelFor(resting?"rest":helpReason?"help":"safe",english)}</h1>
        {resting?<p>{english?"Take your time.":"今天慢慢來，好好休息。"}</p>:<div role="status" className="warm-note">
        {lineStatus==="sent"?(english?"LINE accepted the message. Read status unknown.":"LINE 已接受訊息，尚未確認家人已讀。"):lineStatus==="failed"?(english?"Unable to confirm sending.":"無法確認是否送出，請直接聯絡家人。"):(english?"Sending via LINE…":"正在傳送 LINE…")}
        {lineStatus==="failed"&&<button className="save-profile" onClick={()=>notifyLine(helpReason?"help":"safe",helpReason)}>{english?"Retry":"重新傳送"}</button>}</div>}
        {helpReason?<div className="warm-note">{language==="en"?"For emergencies call local emergency services directly.":"緊急時請直接撥打當地緊急電話，勿等待回覆。"}</div>:resting?<div className="warm-note rest-note">{language==="en"?"You do not need to finish anything today. Go at your own pace.":"今天不需要完成任何事情，照自己的步調就好。"}</div>:<div className="joke-card"><div className="joke-label"><span>☺</span><strong>{language==="en"?"A smile for today":"今日笑一個"}</strong></div><p>{displayedJokes[jokeIndex]}</p><div className="joke-actions"><button onClick={()=>speak(jokes[jokeIndex],false)}>🔊 {language==="en"?"Read gently":"溫柔唸給我聽"}</button><button onClick={chooseRandomJoke}>{language==="en"?"Random joke":"隨機換一個"}</button></div></div>}<button className="home-return" onClick={()=>setMode("home")}>{language==="en"?"Back home":"回到首頁"}</button></div></section>}
    </>}
  </main>;
}

function FamilyView({journal,today,updateCare,language,profile,onProfileChange,onBack,onSendMessage}:{journal:Journal;today:string;updateCare:(change:DayRecord,save?:boolean)=>boolean;language:"zh"|"en";profile:{seniorName:string;caregiverName:string;medicineTime:string;jokeStyle:string};onProfileChange:(profile:{seniorName:string;caregiverName:string;medicineTime:string;jokeStyle:string})=>void;onBack:()=>void;onSendMessage:(message:string)=>void}) {
  const en=language==="en";
  const entry=journal[today]||{};
  const label=labelFor(entry.status,en);
  const days=Array.from({length:7},(_,i)=>dayKey(i-6));
  const contact=en&&profile.caregiverName==="小芳"?"Sophia":profile.caregiverName;
  const [deviceName,setDeviceName]=useState("");
  const [connection,setConnection]=useState<"idle"|"connecting"|"connected"|"unsupported"|"failed">("idle");
  const [selectedMessage,setSelectedMessage]=useState("今天也要慢慢來喔，記得喝水。");
  const [messageSent,setMessageSent]=useState(false);
  const [profileSaved,setProfileSaved]=useState(false);
  const readings=Object.entries(journal).filter(([k])=>k>=dayKey(-6)).flatMap(([,v])=>v.bp||[]).sort((a,b)=>b.at-a.at);
  const pretty=(r:Reading)=>new Date(r.at).toLocaleString(en?"en-US":"zh-TW",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit",hour12:false});
  function decodeSfloat(value:number){const mantissa=value&0x0fff;const exponent=value>>12;const signedMantissa=mantissa>=0x0800?mantissa-0x1000:mantissa;const signedExponent=exponent>=8?exponent-16:exponent;return signedMantissa*Math.pow(10,signedExponent)}
  function handleMeasurement(event:Event){const target=event.target as {value?:DataView};const data=target.value;if(!data||data.byteLength<7)return;const flags=data.getUint8(0);const kiloPascal=(flags&1)!==0;let sys=decodeSfloat(data.getUint16(1,true));let dia=decodeSfloat(data.getUint16(3,true));if(kiloPascal){sys*=7.50062;dia*=7.50062}let offset=7;if(flags&2)offset+=7;let pulse=0;if((flags&4)&&data.byteLength>=offset+2)pulse=Math.round(decodeSfloat(data.getUint16(offset,true)));const reading={id:crypto.randomUUID(),at:Date.now(),sys:Math.round(sys),dia:Math.round(dia),pulse,bt:true};if(validReading(reading))updateCare({bp:[reading]})}
  async function connectBloodPressure(){
    const bluetooth=(navigator as unknown as {bluetooth?:{requestDevice:(options:unknown)=>Promise<any>}}).bluetooth;
    if(!bluetooth){setConnection("unsupported");return}setConnection("connecting");
    try{const device=await bluetooth.requestDevice({filters:[{services:["blood_pressure"]}],optionalServices:["blood_pressure"]});setDeviceName(device.name||(en?"Bluetooth monitor":"藍牙血壓計"));const server=await device.gatt?.connect();const service=await server?.getPrimaryService("blood_pressure");const characteristic=await service?.getCharacteristic("blood_pressure_measurement");await characteristic?.startNotifications();characteristic?.addEventListener("characteristicvaluechanged",handleMeasurement);setConnection("connected")}catch(error){if((error as Error).name==="NotFoundError")setConnection("idle");else setConnection("failed")}
  }
  return <section className="family-dashboard"><div className="family-welcome"><div><p>{en?"Family caregiver view":"家人照顧者端"}</p><h1>{en?`Good morning, ${contact}`:`早安，${contact}`}</h1><h2>{en?"Pair devices above to share activity and hearts.":"上方「家人配對」可同步活動和愛心。"}</h2></div><span className="all-good">{label}</span></div>
    <div className="family-grid"><article className="family-status main-status checkin-card">
      <div className="checkin-scene">
        <div className="checkin-copy">
          <p>{profile.seniorName}</p>
          <h2>{entry.time} {label}</h2>
          {entry.mood&&<span className="mood-tag">{en?"Mood":"今日心情"} · {({happy:en?"Happy":"開心",calm:en?"Calm":"平靜",low:en?"Low":"低落"})[entry.mood]}</span>}
        </div>
        <svg className="mood-landscape" viewBox="0 0 220 140" aria-hidden="true">
          <g transform="translate(118 58)" strokeLinecap="round">
            {Array.from({length:12},(_,i)=><path key={i} transform={"rotate("+i*30+")"} d="M0 -42V-49" stroke="#e3a041" strokeWidth="4"/>)}
            <circle r="35" fill={entry.mood==="low"?"#eed398":"#ffce62"}/>
            <g fill="#ef9966"><ellipse cx="-20" cy="7" rx="6" ry="3.5"/><ellipse cx="20" cy="7" rx="6" ry="3.5"/></g>
            <g stroke="#62442e" fill="none" strokeWidth="3">
              <path d={entry.mood==="happy"?"M-18 0q5-9 10 0M8 0q5-9 10 0":entry.mood==="calm"?"M-18 -2q5 6 10 0M8 -2q5 6 10 0":"M-13 -4v4M13 -4v4"}/>
              <path d={entry.mood==="low"?"M-6 13Q0 6 6 13":entry.mood==="happy"?"M-8 8Q0 20 8 8":"M-5 10Q0 13 5 10"}/>
            </g>
          </g>
          <path fill="#c7dfca" d="M4 125Q53 64 123 104Q178 63 216 104L216 132H4Z"/>
          <path fill="#89b99b" d="M4 125Q55 94 110 113T216 104V132H4Z"/>
          {[[39,86],[69,104],[178,89],[197,110]].map(([x,y],i)=><g key={x} transform={"translate("+x+" "+y+")"}>
            <path d="M0 0V50" stroke="#387358" strokeWidth="3" strokeDasharray={(130-y)+" 150"}/>
            <path fill="#387358" d="M0 20Q-15 18 -14 9Q-4 9 0 20M0 15Q3 5 13 6Q12 14 0 15"/>
            {Array.from({length:6},(_,j)=><ellipse key={j} transform={"rotate("+j*60+")"} cy="-7" rx="4.6" ry="6" fill={i%2?"#fff9dc":"#ed916f"}/>)}
            <circle r="4.5" fill="#ffcf53"/>
          </g>)}
        </svg>
      </div>
      {entry.status==="safe"&&<button className="save-profile" disabled={entry.heart} onClick={()=>updateCare({heart:true})}>♥ {entry.heart?(en?"You sent a heart to ":"已送出愛心給 ")+profile.seniorName:(en?"Send a heart":"回個愛心")}</button>}
    </article>
    <article className="family-status"><p>{profile.medicineTime} {en?"Medication":"用藥提醒"}</p><h2>{entry.medicine?(en?"Recorded":"已記錄"):(en?"No record":"尚無紀錄")}</h2></article><article className="family-status"><p>{en?"Latest blood pressure":"最近血壓"}</p>{readings.length?<><h2>{readings[0].sys} / {readings[0].dia} mmHg</h2><small>{pretty(readings[0])}</small></>:<h2>{en?"No readings":"尚無紀錄"}</h2>}</article></div>
    <section className="pressure-panel"><div className="pressure-head"><div><p>{en?"Blood pressure records":"血壓紀錄"}</p><h2>{en?"7 days · Shared when paired":"最近七天 · 配對後同步"}</h2><small>{en?"For daily records only. Contact a medical professional if you feel unwell.":"僅供日常紀錄；身體不適時請聯絡醫療人員。"}</small></div><button className={`connect-device ${connection}`} onClick={()=>{if(confirm(en?"Pairing shares monitor readings with family. Connect?":"配對後藍牙血壓讀值會與家人共享。要連接血壓計嗎？"))connectBloodPressure()}} disabled={connection==="connecting"||connection==="connected"}>{connection==="connecting"?(en?"Searching…":"正在尋找…"):connection==="connected"?`✓ ${en?"Connected":"已連接"} ${deviceName}`:(en?"＋ Connect monitor":"＋ 連接血壓計")}</button></div>{connection==="unsupported"&&<div className="device-message warning">{en?"This browser does not support Bluetooth. Please use a Web Bluetooth browser or the mobile app.":"此瀏覽器不支援藍牙連線，請使用支援 Web Bluetooth 的瀏覽器或手機 App。"}</div>}{connection==="failed"&&<div className="device-message warning">{en?"Unable to connect. Make sure Bluetooth is enabled and the monitor uses the standard blood pressure service.":"無法連線。請確認血壓計已開啟藍牙，且採用標準血壓服務。"}</div>}<BP en={en} save={updateCare} entry={entry}/><div className="pressure-table"><div className="pressure-row pressure-labels"><span>{en?"Time":"測量時間"}</span><span>{en?"Systolic":"收縮壓"}</span><span>{en?"Diastolic":"舒張壓"}</span><span>{en?"Pulse":"脈搏"}</span></div>{readings.map(item=><div className="pressure-row" key={item.id}><strong>{pretty(item)} · {item.bt?(en?"Device":"藍牙"):(en?"Manual":"手動")}</strong><span><b>{item.sys}</b> mmHg</span><span><b>{item.dia}</b> mmHg</span><span><b>{item.pulse||"—"}</b> bpm</span></div>)}</div></section>
    <section className="weekly-trend"><div className="trend-head"><div><p>{en?"Last seven days":"最近七天"}</p><h2>{profile.seniorName} · {en?"Daily activity":"每日紀錄"}</h2><small>{en?"Latest status per day":"近七天的每日最後狀態"}</small></div></div>
    {days.map(day=><div key={day} style={{display:"flex",justifyContent:"space-between",gap:8,flexWrap:"wrap",padding:"12px 0",borderBottom:"1px solid #d5e3db"}}><strong>{day.slice(5).replace("-","/")}</strong><span>{labelFor(journal[day]?.status,en)}</span><span>{journal[day]?.exercise?(en?"Stretch ✓":"伸展 ✓"):"—"}</span></div>)}</section>
    <section className="personal-panel"><div><p>{en?"Personal companion settings":"個人化陪伴設定"}</p><h2>{en?"Make WarmDay feel familiar":"讓暖日更像家人做的"}</h2><small>{en?"Changes stay simple and can be adjusted anytime.":"只設定常用內容，之後隨時可以修改。"}</small></div><div className="personal-form"><label>{en?"Senior's preferred name":"長輩稱呼"}<input value={profile.seniorName} onChange={event=>{onProfileChange({...profile,seniorName:event.target.value});setProfileSaved(false)}}/></label><label>{en?"Family contact":"家人稱呼"}<input value={profile.caregiverName} onChange={event=>{onProfileChange({...profile,caregiverName:event.target.value});setProfileSaved(false)}}/></label><label>{en?"Medicine reminder":"吃藥提醒時間"}<input type="time" value={profile.medicineTime} onChange={event=>{onProfileChange({...profile,medicineTime:event.target.value});setProfileSaved(false)}}/></label><label>{en?"Favorite joke type":"喜歡的笑話"}<select value={profile.jokeStyle} onChange={event=>{onProfileChange({...profile,jokeStyle:event.target.value});setProfileSaved(false)}}><option value="諧音笑話">{en?"Wordplay":"諧音笑話"}</option><option value="生活笑話">{en?"Everyday jokes":"生活笑話"}</option><option value="全部隨機">{en?"Surprise me":"全部隨機"}</option></select></label></div><button className="save-profile" onClick={()=>setProfileSaved(updateCare({},true))}>{profileSaved?(en?"✓ Saved on device":"✓ 已儲存於本機"):(en?"Save companion settings":"儲存陪伴設定")}</button></section>
    <div className="family-lower"><article className="voice-message-panel"><div><p>{en?"Family voice message":"家人語音留言"}</p><h2>{en?"Let Mom hear a familiar, caring voice":"讓媽媽聽見熟悉的關心"}</h2><small>{en?"Choose a greeting and WarmDay will play it gently.":"選一句問候，暖日會用溫柔語音播放。"}</small></div><div className="quick-messages"><button className={selectedMessage.startsWith("今天")?"selected":""} onClick={()=>{setSelectedMessage("今天也要慢慢來喔，記得喝水。");setMessageSent(false)}}>{en?"Take it slowly today 🌿":"今天慢慢來 🌿"}</button><button className={selectedMessage.startsWith("晚上")?"selected":""} onClick={()=>{setSelectedMessage("晚上我再打電話給您，想您喔。");setMessageSent(false)}}>{en?"I'll call tonight ♥":"晚上打給您 ♥"}</button><button className={selectedMessage.startsWith("天氣")?"selected":""} onClick={()=>{setSelectedMessage("天氣有點涼，出門記得穿外套。");setMessageSent(false)}}>{en?"Remember your jacket":"記得穿外套"}</button></div><div className="message-preview">「{en?(selectedMessage.startsWith("今天")?"Take it slowly today, and remember to drink some water.":selectedMessage.startsWith("晚上")?"I will call you tonight. I miss you.":"It is a little cool. Remember your jacket when you go out."):selectedMessage}」</div><button className="send-voice-message" onClick={()=>{onSendMessage(selectedMessage);setMessageSent(true)}}>{messageSent?(en?"✓ Added to Mom's companion card":"✓ 已放到媽媽的陪伴卡"):(en?"Send voice message":"送出語音留言")}</button></article><article><p>{en?"Needs attention":"需要留意"}</p><div className="no-alert">✓ {en?"No unusual activity right now":"目前沒有異常狀況"}</div><small>{en?"You will only be notified after a missed check-in or a request for help.":"只有未報到或主動求助時才會通知您。"}</small></article></div><button className="family-back" onClick={onBack}>← {en?"Back to senior view":"回到長輩端"}</button></section>;
}
