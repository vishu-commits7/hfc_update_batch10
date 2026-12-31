// No ad-network requests. Exercise the Android events and the show's independent promise.
import { transformSync } from "esbuild";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const {code} = transformSync(readFileSync(new URL("../src/core/ads.ts", import.meta.url), "utf8"), {
  format: "cjs", loader: "ts", define: {"import.meta.env":"{}"},
});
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
  runInNewContext(code,{module,document,window:{setTimeout,clearTimeout}, require:name=>dependencies[name]});
  return {ads:module.exports, sdk, calls, listeners, document};
}

for(const config of [{allowed:false},{offline:true},{demo:true}]) {
  const {ads,calls}=mock(config);
  assert.equal(await ads.initAds(),false);
  assert.equal((await ads.showRewardedAd(()=>true)).earned,false);
  assert.equal(calls.loads+calls.shows,0);
}
for(const ending of ["close","failed","reward"]) {
  const {ads, calls, listeners}=mock();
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
  listeners.get(ending)();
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
