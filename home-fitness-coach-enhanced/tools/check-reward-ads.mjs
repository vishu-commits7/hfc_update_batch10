// No ad-network requests. Exercise the Android events and the show's independent promise.
import { transformSync } from "esbuild";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const {code} = transformSync(readFileSync(new URL("../src/core/ads.ts", import.meta.url), "utf8"), {
  format: "cjs", loader: "ts", define: {"import.meta.env":"{}"},
});
// Collectibles are durable and scoped to the player's saved locker.
{
  const locker = { exports:{} };
  const source = readFileSync(new URL("../src/core/styleRewards.ts",import.meta.url),"utf8");
  runInNewContext(transformSync(source,{format:"cjs",loader:"ts"}).code,{module:locker});
  const { restoreLocker, grantBonus, restoreReceipts } = locker.exports;
  const original = restoreLocker(null);
  const won = grantBonus(original,"Blossom",1000);
  const saved = restoreLocker(JSON.stringify(won));
  assert.equal(saved.scene,"Blossom");
  assert.equal(saved.until.Blossom,86401000);
  assert.equal(saved.collected[0],"Blossom");
  assert.equal(grantBonus(saved,"Blossom",90000000).collected.length,1);
  assert.equal(original.collected.length,0);
  const restored=restoreReceipts(original,{Blossom:1000,cooldown:2000,unknown:1,Solar:Infinity,Aurora:6000},5000);
  assert.equal(restored.scene,"Blossom");
  assert.equal(restored.until.cooldown,86402000);
  assert.equal(restored.until.unknown,undefined);
  assert.equal(restored.collected.length,1);
  const classic=grantBonus(restored,"Classic",5000,true);
  assert.equal(classic.scene,"Classic");
  assert.equal(restoreReceipts(classic,{Blossom:1000},6000),classic,"recovery cannot reset selection or extend a reward");
  const expired=restoreReceipts(original,{Blossom:3000},90000000);
  assert.equal(expired.scene,"Classic");assert.equal(expired.collected[0],"Blossom");
  assert(expired.until.Blossom<90000000);
  assert.equal(grantBonus(original,"bogus",500),original);
  assert.equal(restoreLocker(null).collected.length,0);
  assert.equal(restoreLocker(JSON.stringify({until:{Blossom:1}})).collected[0],"Blossom");
  assert.equal(restoreLocker(JSON.stringify({until:{Blossom:0}})).collected.length,0);
  assert.equal(restoreLocker(JSON.stringify({...saved,until:{}})).collected[0],"Blossom");
}
// Controlled time tests exercise a real minute without making CI wait for one.
function clock() {
  let now=1_800_000_000_000,seq=0;
  const timers=new Map();
  return {
    Date:class extends Date { static now(){return now;} },
    window:{
      setTimeout(fn,ms){timers.set(++seq,{at:now+ms,fn});return seq;},
      clearTimeout(key){timers.delete(key);},
    },
    advance(ms){
      const end=now+ms;
      for(;;){
        const next=[...timers].filter(([,t])=>t.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];
        if(!next)break;
        timers.delete(next[0]); now=next[1].at;next[1].fn();
      }
      now=end;
    },
  };
}
const tick = () => new Promise(resolve => setImmediate(resolve));
function mock({allowed = true, offline = false, demo = false} = {}) {
  const listeners = new Map();
  const calls = {loads:0, shows:0, interstitial:0, banners:0};
  const sdk = {
    initialize: async () => {},
    requestConsentInfo: async () => {
      if (offline) throw new Error("offline");
      return {canRequestAds:allowed, status:"NOT_REQUIRED"};
    },
    prepareRewardVideoAd: async () => { calls.loads++; },
    prepareInterstitial: async () => {},
    showInterstitial: async () => { calls.interstitial++; },
    showBanner: async () => { calls.banners++; },
    removeBanner: async () => { calls.banners--; },
    addListener: async (name, cb) => {
      listeners.set(name,cb);
      return {remove:async () => { listeners.delete(name); }};
    },
    showRewardVideoAd: () => { calls.shows++; return new Promise(()=>{}); },
  };
  const dependencies = {
    "./demo":{DEMO:demo},
    "@capacitor/core":{Capacitor:{isNativePlatform:()=>true, getPlatform:()=>"android"}},
    "@capacitor-community/admob":{
      AdMob:sdk, MaxAdContentRating:{}, BannerAdSize:{}, BannerAdPosition:{}, AdmobConsentStatus:{},
      RewardAdPluginEvents:{Rewarded:"reward",Dismissed:"close",FailedToShow:"failed"},
    },
  };
  const module={exports:{}};
  const document={hidden:false};
  const time=clock();
  let serial=0;
  runInNewContext(code,{module,document,window:time.window,Date:time.Date,crypto:{randomUUID:()=>"attempt-"+(++serial)},require:name=>dependencies[name]});
  const reward=()=>listeners.get("reward")({amount:1,apexAttempt:"attempt-"+serial});
  return {ads:module.exports, sdk, calls, listeners, document,time,reward};
}

for(const config of [{allowed:false},{offline:true},{demo:true}]) {
  const {ads,calls}=mock(config);
  assert.equal(await ads.initAds(),false);
  assert.equal((await ads.showRewardedAd(()=>true)).earned,false);
  assert.equal(calls.loads+calls.shows,0);
}
for (const order of ["event-after-close","promise-after-close","duplicate","cancel-late","failure-after-reward"]) {
  const {ads,sdk,listeners,calls,reward}=mock();
  await ads.initAds(); await tick();
  let resolve, reject;
  sdk.showRewardVideoAd=()=>new Promise((r,j)=>{resolve=r;reject=j;});
  const result=ads.showRewardedAd(()=>true);
  await tick();
  if(order==="failure-after-reward") {
    reward();
    listeners.get("failed")();
  } else {
    if(order==="cancel-late") reject({code:"REWARDED_AD_CANCELLED"});
    listeners.get("close")();
    await tick();
    if (order==="promise-after-close") resolve({amount:1,type:"badge"});
    else reward();
    if(order==="duplicate") {reward();resolve({amount:1});}
  }
  assert.equal((await result).earned,true,order);
  assert.equal(listeners.size,0);
  assert.equal(calls.loads,2);
}
for (const delay of [0,1_701,25_000,59_999,60_000,60_001]) {
  const {ads,sdk,listeners,time,reward}=mock();
  await ads.initAds(); await tick();
  let grant=0,deadline=0,option;
  sdk.showRewardVideoAd=o=>{option=o;return new Promise(()=>{});};
  const task=ads.showRewardedAd(()=>true,{scope:"alice",prize:"Solar",onEarned:()=>grant++,onWaiting:d=>deadline=d});
  await tick();
  assert.equal(option.apexPrize,"Solar");assert.equal(option.apexScope,"alice");
  const emit=listeners.get("reward");
  const close=listeners.get("close");
  close({apexAttempt:"older"});
  assert.equal(deadline,0);
  close({apexAttempt:option.apexAttempt});
  const start=time.Date.now();
  assert.equal(deadline,start+60_000);
  emit({apexAttempt:"older",amount:1});
  for(const amount of [0,-1,NaN,Infinity,undefined,"1"])emit({apexAttempt:option.apexAttempt,amount});
  assert.equal(grant,0);
  time.advance(delay);
  close();
  assert.equal(deadline,start+60_000,"repeated close cannot increase timer");
  reward(); reward();
  const result=await task;
  assert.equal(result.earned,delay<60_000);
  assert.equal(grant,delay<60_000?1:0);
  assert.equal(listeners.size,0);
  await tick();
  const second=ads.showRewardedAd(()=>true);
  await tick();
  const stale={apexAttempt:"attempt-1",amount:1};
  emit(stale); listeners.get("reward")(stale);
  listeners.get("failed")();
  assert.equal((await second).earned,false,"a prior reward must not unlock a second prize");
}
{
  const {ads,time,listeners,reward}=mock();
  await ads.initAds();await tick();
  let saved=0;
  const task=ads.showRewardedAd(()=>true,{scope:"first",prize:"Aurora",onEarned:()=>saved++,onWaiting:()=>assert.fail()});
  await tick();
  reward(); reward();
  assert.equal(saved,1,"save immediately even if the dismissal message never arrives");
  time.advance(180_000);
  assert.equal((await task).earned,true);assert.equal(listeners.size,0);
}
{
  const {ads,time,listeners,reward}=mock();
  await ads.initAds(); await tick();
  const task=ads.showRewardedAd(()=>true);
  await tick(); time.advance(179_000);
  listeners.get("close")(); time.advance(59_999);reward();
  assert.equal((await task).earned,true,"long ad retains the entire confirmation window");
}
for(const ending of ["close","failed","reward"]) {
  const {ads, calls, listeners,time,reward}=mock();
  await ads.initAds();
  await tick();
  assert.equal(ads.getRewardedState(),"ready");
  assert.equal((await ads.showRewardedAd(()=>false)).earned,false);
  const first=ads.showRewardedAd(()=>true);
  const duplicate=ads.showRewardedAd(()=>true);
  await tick();
  assert.equal((await duplicate).earned,false);
  assert.equal(calls.shows,1);
  assert.equal(await ads.showPostWorkoutInterstitial(2,false),false);
  if(ending==="reward")reward();else listeners.get(ending)();
  if(ending==="close")time.advance(60_000);
  if(ending==="reward") {
    let settled=false;
    void first.then(()=>{ settled=true; });
    await tick();
    assert(!settled);
    listeners.get("close")();
  }
  assert.equal((await first).earned,ending==="reward");
  assert.equal(listeners.size,0);
  assert.equal(calls.loads,2);
  assert.equal(await ads.showPostWorkoutInterstitial(2,false),false);
}
{
  const {ads, calls, document, sdk}=mock();
  await ads.initAds();
  await tick();
  for(const args of [[1,false],[3,false],[2,true],[2,false,true]]) {
    assert.equal(await ads.showPostWorkoutInterstitial(...args),false);
  }
  document.hidden=true;
  assert.equal(await ads.showPostWorkoutInterstitial(2,false),false);
  document.hidden=false;
  assert.equal(await ads.showPostWorkoutInterstitial(2,false),true);
  assert.equal(await ads.showPostWorkoutInterstitial(4,false),false);
  assert.equal(calls.interstitial,1);
  let resolve;
  sdk.showBanner=()=>new Promise(done=>{resolve=()=>{calls.banners++;done();};});
  const showing=ads.setBannerVisible(true);
  await tick();
  const hiding=ads.setBannerVisible(false);
  resolve();
  await Promise.all([showing,hiding]);
  assert.equal(calls.banners,0);
}
console.log("Reward, cancellation, failed show, double tap, consent, cooldown, overlay and banner checks passed.");
