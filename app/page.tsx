"use client";
import { useEffect, useRef, useState } from "react";

const jokes = [
  "有一位農夫叫阿華，他的夢想是擁有一片自己的——阿華田！",
  "拔罐師傅最容易犯什麼罪？你拔我罐罪！",
  "大樹跟小樹插在哪裡？插在土裡！",
  "為什麼拉拉不吃漢堡？因為裡面有沙拉醬！",
  "為什麼白血球不用當兵？因為它們是免疫細胞！",
];
const jokeAudio = [1,2,3,4,5].map(number => `/audio/warmday/joke-${number}.mp3`);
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
const englishSpeech: Record<string,string> = {
  "沒關係。我陪您慢慢看。綠色大按鈕是告訴家人您今天很好。紅色愛心按鈕是需要幫忙。":"It's okay. I will guide you slowly. The green button tells your family you are doing well. The red heart button asks for help.",
  "綠色按鈕是我今天很好。愛心按鈕是我需要幫忙。":"The green button means I am doing well today. The heart button means I need help.",
  "請坐穩，雙腳平放地面。將一隻手臂輕輕拉向胸前，維持十秒，正常呼吸。不舒服就馬上停止。":"Sit comfortably with both feet on the floor. Gently pull one arm toward your chest. Hold for ten seconds and breathe normally. Stop if you feel uncomfortable.",
  "請坐穩並扶好椅子，慢慢抬起一邊膝蓋，再輕輕放下。左右各做五次。不舒服就馬上停止。":"Sit comfortably and hold the chair. Slowly lift one knee, then lower it gently. Repeat five times on each side. Stop if you feel uncomfortable.",
  "請坐穩，將一隻腳稍微向前伸。用腳踝慢慢畫圓，兩個方向各五圈。不舒服就馬上停止。":"Sit comfortably and extend one foot slightly. Slowly circle your ankle five times in each direction. Stop if you feel uncomfortable.",
  ...Object.fromEntries(jokes.map((joke,index)=>[joke,["A farmer named Ah-Hua dreamed of owning his own Ovaltine field.","What crime might a cupping therapist commit? Taking away my cups!","Where are big trees and small trees planted? In the soil!","Why doesn't Lala eat hamburgers? Because they have salad dressing!","Why don't white blood cells serve in the army? Because they are immune cells!"][index]])),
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
  const speechSession = useRef(0);
  const recordedAudio = useRef<HTMLAudioElement|null>(null);
  const t = copy[language];
  const localizedHelpChoices = language === "en" ? ["I feel unwell", "I'm feeling down", "I want my family"] : helpChoices;
  const exercise = exercises[exerciseIndex];
  useEffect(()=>{if(!exerciseRunning)return;const timer=window.setInterval(()=>setExerciseSeconds(value=>{if(value<=1){window.clearInterval(timer);setExerciseRunning(false);setCompletedExercises(done=>done.includes(exerciseIndex)?done:[...done,exerciseIndex]);return 0}return value-1}),1000);return()=>window.clearInterval(timer)},[exerciseRunning,exerciseIndex]);
  useEffect(()=>{if(!exerciseRunning||exerciseSeconds>3)return;try{const AudioContextClass=window.AudioContext||(window as typeof window & {webkitAudioContext:typeof AudioContext}).webkitAudioContext;const context=new AudioContextClass();const oscillator=context.createOscillator();const gain=context.createGain();oscillator.frequency.value=exerciseSeconds===1?660:520;gain.gain.setValueAtTime(.0001,context.currentTime);gain.gain.exponentialRampToValueAtTime(.07,context.currentTime+.02);gain.gain.exponentialRampToValueAtTime(.0001,context.currentTime+.16);oscillator.connect(gain);gain.connect(context.destination);oscillator.start();oscillator.stop(context.currentTime+.18)}catch{}if("vibrate" in navigator)navigator.vibrate(exerciseSeconds===1?[90,50,90]:70)},[exerciseSeconds,exerciseRunning]);
  useEffect(()=>{const pause=()=>{if(document.hidden)setExerciseRunning(false)};document.addEventListener("visibilitychange",pause);return()=>document.removeEventListener("visibilitychange",pause)},[]);
  useEffect(()=>{let active=true;const refresh=async()=>{try{const response=await fetch("/api/family-message",{cache:"no-store"});const data=await response.json() as {message?:string|null};if(active&&data.message)setFamilyMessage(data.message)}catch{}};void refresh();const timer=window.setInterval(refresh,15000);return()=>{active=false;window.clearInterval(timer)}},[]);

  function speak(text:string,useRecording=true) {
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
            + (/(hsiaochen|xiaoxiao|mei-jia|meijia|tingting|sin-ji|female|女)/.test(label)?7:0)
            + (/compact|eloquence/.test(label)?-4:0)
            + (voice.localService?1:0);
        };
        return gentleScore(b)-gentleScore(a);
      })[0];
    const localizedText = text;
    const naturalText = localizedText.replace(/：/g,"，").replace(/\s+/g," ").trim();
    const phrases = naturalText.match(/[^，。！？；]+[，。！？；]?/g)?.map(value=>value.trim()).filter(Boolean) || [naturalText];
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
    if (language === "en") { speak(englishSpeech[text] || text,false); return; }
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
    setLineStatus("sending");
    try {
      const response=await fetch("/api/line/notify",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({type,detail})});
      setLineStatus(response.ok?"sent":"failed");
    } catch { setLineStatus("failed"); }
  }
  function reportSafe() { setResting(false); setHelpReason(""); setMode("done"); void notifyLine("safe"); }
  function takeRest() { setResting(true); setHelpReason(""); setMode("done"); }
  function requestHelp(value:string) { setResting(false); setHelpReason(value); setMode("done"); void notifyLine("help",value); }
  function chooseCard(index:number){if(selectedCards.includes(index)||matchedCards.includes(index)||selectedCards.length===2)return;const next=[...selectedCards,index];setSelectedCards(next);if(next.length===2){if(memoryCards[next[0]]===memoryCards[next[1]]){window.setTimeout(()=>{setMatchedCards(current=>[...current,...next]);setSelectedCards([])},450)}else{window.setTimeout(()=>setSelectedCards([]),850)}}}

  function enterAs(selectedRole:"senior"|"family") {
    setRole(selectedRole); setMode("home"); setLoggedIn(true);
    if(selectedRole==="senior"&&!window.localStorage.getItem("warmday-intro-seen")) setIntroStep(0);
  }
  function finishIntro(){window.localStorage.setItem("warmday-intro-seen","yes");setIntroStep(null)}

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

    {role === "family" ? <FamilyView onBack={switchRole} onSendMessage={setFamilyMessage}/> : <>
      {mode === "home" && <section className="senior-home">
        <div className="greeting"><p>{language==="en"?"August 20 · Thursday":"8 月 20 日・星期四"}</p><h1>{t.hello}</h1><h2>{t.ask}</h2><button className="gentle-voice" onClick={() => language==="en"?speak(`${t.hello} ${t.ask}`,false):playRecordedVoice("/audio/warmday/greeting-gemini-v1.wav",`${t.hello}${t.ask}`)}>🔊 {language==="en"?"Read aloud":"自然女聲朗讀"}</button><div className="voice-speed" aria-label="Voice speed"><span>{language==="en"?"Voice speed":"系統語音速度"}</span>{([['slow',language==="en"?'Slow':'慢慢說'],['normal',language==="en"?'Normal':'一般速度'],['quick',language==="en"?'A little faster':'稍快一點']] as const).map(([value,label])=><button key={value} className={voiceRate===value?'selected':''} onClick={()=>setVoiceRate(value)}>{label}</button>)}</div></div>
        <section className="companion-card" aria-label="今日陪伴卡"><div className="companion-avatar">芳</div><div><p>今天的陪伴・女兒小芳</p><h2>「{familyMessage}」</h2><small>不用回覆，聽到就好。</small></div><button onClick={()=>playRecordedVoice(familyAudioPath(familyMessage),`小芳說：${familyMessage}`)}>▶ 聽小芳說</button></section>
        <div className="one-tap-actions"><button className="checkin-button" onClick={reportSafe}><span className="mic-circle">✓</span><span><strong>{t.safe}</strong><small>{t.safeHint}</small></span><b>›</b></button><button className="help-button" onClick={() => setMode("checkin")}><span>♥</span><strong>{t.help}</strong></button><button className="call-family-button" onClick={()=>setCallOpen(true)}><span>☎</span><strong>{language==="en"?"Call Sophia":"打給小芳"}</strong><small>{language==="en"?"One tap to contact family":"一按就能聯絡家人"}</small></button></div><button className="rest-today" onClick={takeRest}>☁ {language==="en"?"I want to rest today, and that's okay":"今天想休息，不做也沒關係"}</button>
        <div className="voice-tip"><span>🌿</span><p><strong>{t.noForm}</strong><br/>{t.noFormHint}</p></div>
        <section className="today-simple"><div className="today-title"><div><p>今天的小提醒</p><h2>簡單三件事</h2></div><span>已完成 {1+(completedExercises.length===exercises.length?1:0)}／3</span></div><div className="simple-tasks"><article className="simple-task task-done"><span>✓</span><div><time>08:00</time><h3>早餐後吃藥</h3></div><b>已完成</b></article><article className="simple-task"><span>壓</span><div><time>09:30</time><h3>量一次血壓</h3></div><b>等等做</b></article><button className={completedExercises.length===exercises.length?"simple-task exercise-task task-done":"simple-task exercise-task"} onClick={()=>setExerciseOpen(true)}><span>{completedExercises.length===exercises.length?"✓":"動"}</span><div><time>15:00</time><h3>伸展運動</h3></div><b>{completedExercises.length===exercises.length?"已完成":`${completedExercises.length}／${exercises.length} 個動作 ›`}</b></button></div></section>
        <section className={tipOpen?"daily-tip open":"daily-tip"}><span className="tip-mark">知</span><div><p>今天懂一點</p><h3>坐久了，起身前先動動腳踝</h3>{tipOpen&&<div className="tip-detail">雙腳輪流輕輕轉動幾圈，準備站起時扶穩椅子，慢慢來就好。<small>一般生活提醒；若有不適，請依醫療人員建議。</small></div>}</div><button onClick={()=>setTipOpen(!tipOpen)}>{tipOpen?"收起":"看一下"}</button></section>
        <section className="memory-entry"><span>玩</span><div><p>回憶小時光</p><h3>今天要不要輕鬆配對？</h3><small>沒有分數、沒有倒數，不想玩也沒關係。</small></div><button onClick={()=>setGameOpen(true)}>玩一下</button></section>
        <footer className="safe-footer"><span>♥</span><p>女兒小芳正在陪伴您<br/><small>最近查看：今天 08:15</small></p><button>打電話給小芳</button></footer>
        <button className="dont-understand" onClick={()=>{setGuideOpen(true);playRecordedVoice("/audio/warmday/simple-help-natural.mp3","沒關係。我陪您慢慢看。綠色大按鈕是告訴家人您今天很好。紅色愛心按鈕是需要幫忙。")}}>？ 我看不懂</button>
        {guideOpen&&<div className="simple-help-overlay"><section><button className="exercise-close" onClick={()=>setGuideOpen(false)}>×</button><span className="help-big-mark">？</span><p>沒關係，我們慢慢來</p><h1>今天只要選一件事</h1><button className="guide-safe" onClick={()=>{setGuideOpen(false);reportSafe()}}>✓ 我今天很好</button><button className="guide-help" onClick={()=>{setGuideOpen(false);setMode("checkin")}}>♥ 我需要幫忙</button><button className="guide-repeat" onClick={()=>playRecordedVoice("/audio/warmday/guide-repeat.mp3","綠色按鈕是我今天很好。愛心按鈕是我需要幫忙。")}>🔊 再說一次</button></section></div>}
        {introStep!==null&&<div className="intro-overlay" role="dialog" aria-modal="true"><section><p>第一次使用・第 {introStep+1} 步，共 3 步</p><div className="intro-symbol">{['✓','🔊','♥'][introStep]}</div><h1>{['按一下，向家人報平安','按喇叭，就會溫柔唸給您聽','不舒服時，按「需要幫忙」'][introStep]}</h1><h2>{['每天按一次就完成，不用填資料。','不用看小字，慢慢聽就好。','家人會收到訊息，再來關心您。'][introStep]}</h2><button className="intro-next" onClick={()=>introStep<2?setIntroStep(introStep+1):finishIntro()}>{introStep<2?'下一步':'知道了，開始使用'}</button><button className="intro-skip" onClick={finishIntro}>略過教學</button></section></div>}
        {callOpen&&<div className="call-overlay" role="dialog" aria-modal="true"><section><button className="exercise-close" onClick={()=>setCallOpen(false)}>×</button><div className="call-avatar">芳</div><p>一鍵聯絡家人</p><h1>準備打給小芳</h1><h2>展示模式不會真的撥號；正式版本會連到家人設定的電話。</h2><button className="call-demo" onClick={()=>{setCallOpen(false);speak('已經為您準備聯絡小芳。')}}>☎ 確認聯絡小芳</button><button className="call-cancel" onClick={()=>setCallOpen(false)}>先不用</button></section></div>}
        {gameOpen&&<div className="game-overlay" role="dialog" aria-modal="true"><section className="memory-game"><button className="exercise-close" onClick={()=>setGameOpen(false)}>×</button><p>回憶小時光</p><h1>找找一樣的老朋友</h1><h2>慢慢翻，沒有時間限制。</h2><div className="memory-grid">{memoryCards.map((card,index)=>{const shown=selectedCards.includes(index)||matchedCards.includes(index);return <button key={index} className={shown?"memory-card shown":"memory-card"} onClick={()=>chooseCard(index)}><span>{shown?card:"？"}</span></button>})}</div>{matchedCards.length===memoryCards.length?<div className="memory-complete">☺ 都找到了！一起想起好多熟悉的東西。</div>:<small>找到 {matchedCards.length/2}／{memoryCards.length/2} 組</small>}<button className="memory-reset" onClick={()=>{setMatchedCards([]);setSelectedCards([])}}>重新玩一次</button></section></div>}
        {exerciseOpen&&<div className="exercise-overlay" role="dialog" aria-modal="true" aria-label="伸展運動教學"><section className="exercise-modal"><button className="exercise-close" onClick={()=>{setExerciseOpen(false);setExerciseRunning(false);setExerciseSeconds(10)}}>×</button><div className="exercise-image"><img src={exercise.image} alt={exercise.alt}/><div className="exercise-nav"><button disabled={exerciseIndex===0} onClick={()=>{setExerciseIndex(exerciseIndex-1);setExerciseSeconds(10);setExerciseRunning(false)}}>← 上一個</button><span>{completedExercises.includes(exerciseIndex)?"✓ 已完成":`${exerciseIndex+1}／${exercises.length}`}</span><button disabled={exerciseIndex===exercises.length-1} onClick={()=>{setExerciseIndex(exerciseIndex+1);setExerciseSeconds(10);setExerciseRunning(false)}}>下一個 →</button></div></div><div className="exercise-guide"><p>今日輕鬆運動・已完成 {completedExercises.length}／{exercises.length}</p><h1>{exercise.title}</h1><h2>{exercise.hint}</h2>{(exerciseRunning||exerciseSeconds<10)&&<div className={exerciseRunning?"big-countdown ticking":"big-countdown"}><strong key={exerciseSeconds}>{exerciseSeconds===0?"完成":exerciseSeconds}</strong><small>{exerciseSeconds===0?"做得很好！":exerciseRunning?"慢慢保持":"已暫停"}</small></div>}<ul>{exercise.steps.map(step=><li key={step}>{step}</li>)}</ul><div className="exercise-caution">若感到疼痛或頭暈，請立即停止並休息。</div><div className="exercise-actions"><button onClick={()=>speak(`${exercise.voice}不舒服就馬上停止。`)}>🔊 唸給我聽</button><button className="start-exercise" onClick={()=>{if(exerciseSeconds===0)setExerciseSeconds(10);setExerciseRunning(!exerciseRunning)}}>{exerciseRunning?"暫停":exerciseSeconds===0?"再做一次":exerciseSeconds<10?"繼續":"開始 10 秒"}</button></div>{exerciseSeconds===0&&exerciseIndex<exercises.length-1&&<button className="next-after-complete" onClick={()=>{setExerciseIndex(exerciseIndex+1);setExerciseSeconds(10)}}>做得很好，下一個動作 →</button>}</div></section></div>}
      </section>}
      {mode === "checkin" && <section className="checkin-screen"><div className="step-row"><button onClick={() => setMode("home")}>← {language==="en"?"Home":"回首頁"}</button><span>{language==="en"?"Need help":"需要幫忙"}</span></div><div className="question-card help-card-screen"><span className="question-icon">♥</span><p>{language==="en"?"We are here with you":"我們在這裡陪您"}</p><h1>{language==="en"?"How can we help?":"想要我們怎麼幫忙？"}</h1><h2>{language==="en"?"Choose the one that feels closest.":"只要選一個最接近的就好。"}</h2><div className="help-choice-grid">{localizedHelpChoices.map((choice,index)=><button key={choice} onClick={()=>requestHelp(choice)}><span>{["＋","☀","☎"][index]}</span><strong>{choice}</strong></button>)}</div></div></section>}
      {mode === "done" && <section className="checkin-screen"><div className="complete-card"><div className={helpReason?"complete-mark caring":resting?"complete-mark resting":"complete-mark"}>{helpReason?"♥":resting?"☁":"✓"}</div><p>{helpReason?"關懷訊息已送出":resting?"今天慢慢來":"今日平安報到"}</p><h1>{helpReason?"收到，我們陪著您":resting?"好的，今天休息一下":"收到，今天也辛苦了！"}</h1><h2>{helpReason?`已告訴小芳：「${helpReason}」，她會來關心您。`:resting?"沒有未完成，也不會扣分。有需要時再回來找暖日。":"已經幫您告訴小芳，今天一切都好。"}</h2>{!resting&&lineStatus!=="idle"&&<div className={lineStatus==="failed"?"line-notice failed":"line-notice"}>{lineStatus==="sending"?"LINE 通知傳送中…":lineStatus==="sent"?"✓ 已傳送 LINE 給小芳":"LINE 尚未送達，請確認已加入暖日官方帳號"}</div>}{helpReason?<div className="warm-note">現在先坐下休息，不用著急。</div>:resting?<div className="warm-note rest-note">今天不需要完成任何事情，照自己的步調就好。</div>:<div className="joke-card"><div className="joke-label"><span>☺</span><strong>今日笑一個</strong></div><p>{jokes[jokeIndex]}</p><div className="joke-actions"><button onClick={()=>speak(jokes[jokeIndex])}>🔊 溫柔唸給我聽</button><button onClick={()=>setJokeIndex((jokeIndex+1)%jokes.length)}>再說一個</button></div></div>}<button className="home-return" onClick={()=>setMode("home")}>回到首頁</button></div></section>}
    </>}
  </main>;
}

function FamilyView({onBack,onSendMessage}:{onBack:()=>void;onSendMessage:(message:string)=>void}) {
  const [deviceName,setDeviceName]=useState("");
  const [connection,setConnection]=useState<"idle"|"connecting"|"connected"|"unsupported"|"failed">("idle");
  const [selectedMessage,setSelectedMessage]=useState("今天也要慢慢來喔，記得喝水。");
  const [messageSent,setMessageSent]=useState(false);
  const [readings,setReadings]=useState([
    {date:"8/20 09:35",sys:128,dia:76,pulse:72},
    {date:"8/19 09:42",sys:131,dia:78,pulse:70},
    {date:"8/18 09:28",sys:126,dia:75,pulse:73},
  ]);
  function decodeSfloat(value:number){const mantissa=value&0x0fff;const exponent=value>>12;const signedMantissa=mantissa>=0x0800?mantissa-0x1000:mantissa;const signedExponent=exponent>=8?exponent-16:exponent;return signedMantissa*Math.pow(10,signedExponent)}
  function handleMeasurement(event:Event){const target=event.target as {value?:DataView};const data=target.value;if(!data||data.byteLength<7)return;const flags=data.getUint8(0);const kiloPascal=(flags&1)!==0;let sys=decodeSfloat(data.getUint16(1,true));let dia=decodeSfloat(data.getUint16(3,true));if(kiloPascal){sys*=7.50062;dia*=7.50062}let offset=7;if(flags&2)offset+=7;let pulse=0;if((flags&4)&&data.byteLength>=offset+2)pulse=Math.round(decodeSfloat(data.getUint16(offset,true)));setReadings(current=>[{date:"剛剛",sys:Math.round(sys),dia:Math.round(dia),pulse},...current])}
  async function connectBloodPressure(){
    const bluetooth=(navigator as unknown as {bluetooth?:{requestDevice:(options:unknown)=>Promise<any>}}).bluetooth;
    if(!bluetooth){setConnection("unsupported");return}setConnection("connecting");
    try{const device=await bluetooth.requestDevice({filters:[{services:["blood_pressure"]}],optionalServices:["blood_pressure"]});setDeviceName(device.name||"藍牙血壓計");const server=await device.gatt?.connect();const service=await server?.getPrimaryService("blood_pressure");const characteristic=await service?.getCharacteristic("blood_pressure_measurement");await characteristic?.startNotifications();characteristic?.addEventListener("characteristicvaluechanged",handleMeasurement);setConnection("connected")}catch(error){if((error as Error).name==="NotFoundError")setConnection("idle");else setConnection("failed")}
  }
  return <section className="family-dashboard"><div className="family-welcome"><div><p>家人照顧者端</p><h1>早安，小芳</h1><h2>媽媽今天一切安好，不需要一直盯著 App。</h2></div><span className="all-good">✓ 今日已報平安</span></div><div className="family-grid"><article className="family-status main-status"><p>王美麗・媽媽</p><h2>今天 08:12 已回報</h2><strong>「我今天很好」</strong><small>最近 7 天皆有平安報到</small></article><article className="family-status"><p>今日提醒</p><h2>1／3 已完成</h2><div className="mini-progress"><i/></div><small>不催促，只在需要時提醒</small></article><article className="family-status"><p>最近血壓</p><h2>{readings[0].sys} / {readings[0].dia}</h2><strong className="stable">最新紀錄</strong><small>{readings[0].date}</small></article></div>
    <section className="pressure-panel"><div className="pressure-head"><div><p>藍牙血壓紀錄</p><h2>每一次測量，自動讓家人看見</h2><small>僅供日常紀錄；身體不適時請聯絡醫療人員。</small></div><button className={`connect-device ${connection}`} onClick={connectBloodPressure} disabled={connection==="connecting"||connection==="connected"}>{connection==="connecting"?"正在尋找…":connection==="connected"?`✓ 已連接 ${deviceName}`:"＋ 連接血壓計"}</button></div>{connection==="unsupported"&&<div className="device-message warning">此瀏覽器不支援藍牙連線，請使用支援 Web Bluetooth 的瀏覽器或手機 App。</div>}{connection==="failed"&&<div className="device-message warning">無法連線。請確認血壓計已開啟藍牙，且採用標準血壓服務。</div>}<div className="pressure-table"><div className="pressure-row pressure-labels"><span>測量時間</span><span>收縮壓</span><span>舒張壓</span><span>脈搏</span></div>{readings.map(item=><div className="pressure-row" key={item.date}><strong>{item.date}</strong><span><b>{item.sys}</b> mmHg</span><span><b>{item.dia}</b> mmHg</span><span><b>{item.pulse||"—"}</b> bpm</span></div>)}</div></section>
    <div className="family-lower"><article className="voice-message-panel"><div><p>家人語音留言</p><h2>讓媽媽聽見熟悉的關心</h2><small>選一句問候，暖日會用溫柔語音播放。</small></div><div className="quick-messages"><button className={selectedMessage.startsWith("今天")?"selected":""} onClick={()=>{setSelectedMessage("今天也要慢慢來喔，記得喝水。");setMessageSent(false)}}>今天慢慢來 🌿</button><button className={selectedMessage.startsWith("晚上")?"selected":""} onClick={()=>{setSelectedMessage("晚上我再打電話給您，想您喔。");setMessageSent(false)}}>晚上打給您 ♥</button><button className={selectedMessage.startsWith("天氣")?"selected":""} onClick={()=>{setSelectedMessage("天氣有點涼，出門記得穿外套。");setMessageSent(false)}}>記得穿外套</button></div><div className="message-preview">「{selectedMessage}」</div><button className="send-voice-message" onClick={()=>{onSendMessage(selectedMessage);setMessageSent(true)}}>{messageSent?"✓ 已放到媽媽的陪伴卡":"送出語音留言"}</button></article><article><p>需要留意</p><div className="no-alert">✓ 目前沒有異常狀況</div><small>只有未報到或主動求助時才會通知您。</small></article></div><button className="family-back" onClick={onBack}>← 回到長輩端</button></section>;
}

