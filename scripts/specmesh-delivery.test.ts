import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Fastify from "fastify";
import { appConfig } from "../server/config.js";
import { closeDbForTests } from "../server/db.js";
import { registerAuth } from "../server/auth.js";
import { registerApi } from "../server/api.js";
import { demoContract } from "../packages/specmesh/src/demo.ts";

test("two signed-in developers take separate stories from approved contracts to independently reviewed work", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "parallel-delivery-"));
  const previous = appConfig.dbPath;
  closeDbForTests();
  appConfig.dbPath = path.join(root, "team.sqlite");
  const app = Fastify();
  registerAuth(app);
  registerApi(app);
  const send = (method:any, url:string, cookie:string, payload?:unknown) =>
    app.inject({method,url,payload,headers:cookie ? {cookie} : {}});
  const ok = (res:any) => { assert.equal(res.statusCode,200,res.body); return res.json(); };
  const register = async (name:string, invite?:string) => {
    const r = await send("POST","/api/auth/register","",{username:name,name,password:"local-test-passphrase",invite});
    ok(r);
    return (r.headers["set-cookie"] as string).split(";")[0];
  };
  try {
    const lead = await register("lead");
    const team = ok(await send("POST","/api/workspace/teams",lead,{name:"Engineering"})).id;
    const invite = async (id:string) => ok(await send("POST",`/api/workspace/teams/${id}/invite`,lead,{})).token;
    const backend = await register("backend",await invite(team));
    const frontend = await register("frontend",await invite(team));
    const otherTeam = ok(await send("POST","/api/workspace/teams",lead,{name:"Other"})).id;
    const outsider = await register("outside",await invite(otherTeam));
    const base = "/api/workspace/specmesh";
    const {key} = ok(await send("POST",base,lead,{name:"Parallel work",teamId:team,demo:true}));
    const url = base+"/"+key;
    const get = async (who=lead) => ok(await send("GET",url,who));
    const put = (suffix:string, who:string, body:any) => send("PUT",url+suffix,who,body);
    let state = await get();
    const update = (id:string,who:string,status:string,version:number,note="",link="") =>
      put("/stories/"+id+"/execution",who,{status,note,link,expectedVersion:version,expectedRevision:state.revision});
    assert.equal((await update("US-1",backend,"working",0)).statusCode,409);
    for (const dep of state.analysis.dependencies)
      ok(await put("/dependencies/"+dep.id,lead,{confirmed:true}));
    for (const q of state.analysis.decisions)
      ok(await put("/decisions/"+q.id,lead,{status:"RESOLVED",resolution:"Agreed for synthetic rehearsal."}));
    for (const [id,providerStory] of [["IdentityAPI","US-1"],["BankAccountAPI","US-2"],["TransferAPI","US-3"]]) {
      state = ok(await send("POST",url+"/contracts",lead,{id,version:"1.0.0",providerStory,document:demoContract(id)}));
      const draft = state.contracts.find((c:any)=>c.id===id);
      state = ok(await send("POST",url+`/contracts/${id}/1.0.0/approve`,lead,{hash:draft.hash,rationale:"Reviewed the synthetic example",confirmed:true}));
    }
    assert.equal(state.deliveryPlan.stories.find((s:any)=>s.storyId==="US-1").lane,"start");
    assert.equal(state.deliveryPlan.stories.find((s:any)=>s.storyId==="US-2").lane,"prepare");
    assert.equal((await send("GET",url+"/stories/US-2/handoff",outsider)).statusCode,403);
    assert.equal((await update("US-2",outsider,"working",0)).statusCode,403);
    const handoff = ok(await send("GET",url+"/stories/US-2/handoff",frontend));
    assert.deepEqual(handoff.contracts.map((c:any)=>c.id).sort(),["BankAccountAPI","IdentityAPI"]);
    assert.ok(handoff.contracts.every((c:any)=>c.document.openapi && c.hash));
    assert.match(handoff.prompt,/US-2/);
    state = ok(await put("/stories/US-2",lead,{assignee:"frontend",service:"Accounts"}));
    assert.equal((await update("US-2",backend,"working",0)).statusCode,403);
    const claims = await Promise.all([update("US-1",backend,"working",0),update("US-1",frontend,"working",0)]);
    assert.deepEqual(claims.map(r=>r.statusCode).sort(),[200,409]);
    const provider = claims[0].statusCode === 200 ? backend : frontend;
    state = ok(await update("US-2",frontend,"working",0));
    assert.equal(state.execution.length,2);
    assert.equal((await update("US-2",backend,"blocked",1,"Waiting on provider")).statusCode,403);
    assert.equal((await update("US-2",frontend,"in_review",1)).statusCode,400);
    ok(await update("US-2",frontend,"blocked",1,"Need a second fixture"));
    assert.equal((await update("US-2",frontend,"working",1)).statusCode,409);
    const link = "https://example.org/reviews/42";
    ok(await update("US-2",frontend,"in_review",2,"Added failure fixture",link));
    assert.equal((await update("US-2",frontend,"done",3,"Looks good")).statusCode,403);
    state = ok(await update("US-2",lead,"done",3,"Reviewed both fixture results"));
    const done = state.execution.find((item:any)=>item.storyId==="US-2");
    assert.equal(done.link,link);
    assert.equal(done.name,"frontend");
    assert.equal(done.history[0].actorName,"lead");
    assert.equal(done.history.length,4);
    assert.equal(state.readiness.find((r:any)=>r.story.id==="US-2").integrationReady,false);
    assert.equal((await get(frontend)).executionRevision,state.executionRevision);
    const change = ok(await send("POST",url+"/contracts",lead,{
      id:"BankAccountAPI",version:"1.0.1",providerStory:"US-2",document:demoContract("BankAccountAPI","1.0.1")
    })).contracts.find((c:any)=>c.id==="BankAccountAPI" && c.version==="1.0.1");
    state = ok(await send("POST",url+"/contracts/BankAccountAPI/1.0.1/approve",lead,{
      hash:change.hash,rationale:"Reviewed the new patch version",confirmed:true,
    }));
    assert.equal(state.execution.find((item:any)=>item.storyId==="US-2").stale,true);
    state = ok(await update("US-2",lead,"working",4,"Recheck the approved patch"));
    assert.equal(state.execution.find((item:any)=>item.storyId==="US-2").userId,done.userId);
    assert.equal((await update("US-2",frontend,"in_review",5,"Using the previous pin",link)).statusCode,409);
    state = ok(await put("/stories/US-2",lead,{assignee:"backend",service:"Accounts"}));
    assert.equal((await update("US-2",frontend,"in_review",5,"Ready",link)).statusCode,403);
    state = ok(await update("US-2",backend,"working",5,"Taking over the patch"));
    assert.equal(state.execution.find((item:any)=>item.storyId==="US-2").username,"backend");
    ok(await update("US-4",lead,"working",0));
    ok(await update("US-4",lead,"in_review",1,"Review requested",link));
    assert.equal((await update("US-4",lead,"done",2,"Self review")).statusCode,403);
    const pin = state.contracts.find((c:any)=>c.id==="IdentityAPI");
    const snapshot = path.join(root,"specmesh-projects",key,".specmesh","contracts","approved",pin.id,"1.0.0.json");
    fs.writeFileSync(snapshot,"{}");
    assert.equal((await send("GET",url+"/stories/US-2/handoff",frontend)).statusCode,409);
    assert.equal((await update("US-1",provider,"in_review",1,"Ready",link)).statusCode,409);
    assert.equal((await get()).execution.find((item:any)=>item.storyId==="US-1").version,1);

    const separate = base + "/" + ok(await send("POST",base,lead,{name:"Independent story",teamId:team})).key;
    const file = {path:"stories.md", content:"# US-9 — Update report\n\n## Acceptance Criteria\n- Provide a CSV export.\n"};
    const imported = ok(await send("POST",separate+"/import",lead,{files:[file]}));
    const analyzed = ok(await send("POST",separate+"/proposals",lead,{
      sourceHash:imported.sourceHash, provider:"manual", proposal:{dependencies:[],decisions:[]}
    }));
    ok(await send("PUT",separate+"/stories/US-9/execution",backend,{
      status:"working",expectedVersion:0,expectedRevision:analyzed.revision
    }));
    assert.equal((await send("POST",separate+"/import",lead,{files:[{...file,content:"# US-10 — Replacement"}]})).statusCode,409);
  } finally {
    await app.close();
    closeDbForTests();
    appConfig.dbPath = previous;
    fs.rmSync(root,{recursive:true,force:true});
  }
});
