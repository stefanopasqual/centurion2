"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const code=fs.readFileSync(path.join(__dirname,"sw_cifrato.js"),"utf8");

function fixture({key=true,missing=true,invalid=false,offline=false}={}){
  const root="https://example.test/centurion2/";
  let resets=0,gateLoads=0;
  const context=vm.createContext({
    self:{registration:{scope:root},addEventListener(){}},
    URL,TextEncoder,TextDecoder,Response,
    fetch:async url=>{
      assert.equal(url,root+"index.html");
      gateLoads++;
      return new Response("LOGIN");
    },
    testKey:async()=>key?{}:null,
    testName:async()=>"file",
    testDownload:async()=>{
      if(offline)throw Error("network unavailable");
      return missing?null:new Uint8Array([1]);
    },
    testReset:async()=>{resets++;},
    testDecrypt:async()=>{
      if(invalid)throw Error("bad key");
      return {tipo:"text/html",corpo:new TextEncoder().encode("APP")};
    }
  });
  vm.runInContext(code,context);
  vm.runInContext("chiaviCorrenti=testKey; nome=testName; scarica=testDownload; blocca=testReset; decifra=testDecrypt;",context);
  return {
    request:(p="index.html",mode="navigate",query="")=>context.servi(
      {mode,headers:new Headers()},new URL(root+p+query),p
    ),
    counts:()=>({resets,gateLoads})
  };
}
test("stale login key: missing encrypted home returns login instead of 404",async()=>{
  const f=fixture();
  const r=await f.request();
  assert.equal(r.status,200);assert.equal(await r.text(),"LOGIN");
  assert.deepEqual(f.counts(),{resets:1,gateLoads:1});
});
test("ordinary missing assets and nested pages retain 404 without clearing login",async()=>{
  const f=fixture();
  for(const [p,mode] of [["js/missing.js","cors"],["missing.html","navigate"]]){
    const r=await f.request(p,mode);
    assert.equal(r.status,404);
  }
  assert.deepEqual(f.counts(),{resets:0,gateLoads:0});
});
test("valid login is preserved; no key never serves protected data",async()=>{
  const valid=fixture({missing:false});
  assert.equal(await (await valid.request()).text(),"APP");
  assert.deepEqual(valid.counts(),{resets:0,gateLoads:0});
  const locked=fixture({key:false});
  assert.equal(await (await locked.request()).text(),"LOGIN");
  assert.equal((await locked.request("js/app.js","cors")).status,403);
});
test("offline errors do not clear a valid login; explicit logout still resets",async()=>{
  const f=fixture({offline:true});
  assert.equal((await f.request()).status,503);
  assert.deepEqual(f.counts(),{resets:0,gateLoads:0});
  assert.equal(await (await f.request("index.html","navigate","?blocca")).text(),"LOGIN");
  assert.deepEqual(f.counts(),{resets:1,gateLoads:1});
});
