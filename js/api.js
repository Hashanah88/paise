/* ==========================================================================
   Paisa — Supabase API adapter
   Preserves the existing Api contract so the offline queue and UI can remain.
   All monetary values are stored as integer minor units in Postgres.
   ========================================================================== */

"use strict";

const Api = (() => {
  const client = () => {
    if (!window.PaisaSupabase) throw Object.assign(new Error("Cloud service is unavailable. Please try again later."), { offline: true });
    return window.PaisaSupabase;
  };
  const fail = (error) => {
    const e = new Error(error && error.message ? error.message : "The request could not be completed.");
    const network = !error || /fetch|network|timeout|offline/i.test(String(error.message || error.name || ""));
    e.status = network ? 0 : error && error.code === "42501" ? 403 : 400;
    e.offline = network;
    e.details = error;
    throw e;
  };
  const minor = (n) => Math.round((Number(n) || 0) * 100);
  const major = (n) => Number(n || 0) / 100;
  const userId = async () => {
    const { data, error } = await client().auth.getSession();
    if (error) fail(error);
    if (!data.session || !data.session.user) throw Object.assign(new Error("Please sign in to sync your data."), { status: 401 });
    return data.session.user.id;
  };
  const one = async (table, query) => {
    const { data, error } = await query;
    if (error) fail(error);
    return data;
  };
  const rows = async (table, uid) => one(table, client().from(table).select("*").eq("user_id", uid).is("deleted_at", null));
  const profileRev = async (uid) => {
    const p = await one("profiles", client().from("profiles").select("rev,name").eq("id", uid).single());
    return Number(p.rev) || 1;
  };
  const accountOut = r => ({id:r.id,name:r.name,type:r.type,institution:r.institution||"",last4:r.last4||"",opening:major(r.opening_minor),color:r.color||""});
  const categoryOut = r => ({id:r.id,name:r.name,group:r.group_name,icon:r.icon||"",weight:Number(r.weight)||0,budget:r.budget_minor==null?null:major(r.budget_minor)});
  const txOut = r => ({id:r.id,type:r.type,amount:major(r.amount_minor),accountId:r.account_id,toAccountId:r.to_account_id||null,categoryId:r.category_id||null,date:r.date,note:r.note||"",billId:r.bill_id||null,createdAt:r.created_at,updatedAt:r.updated_at});
  const billOut = r => ({id:r.id,name:r.name,amount:major(r.amount_minor),dueDay:Number(r.due_day)||1,categoryId:r.category_id||null,accountId:r.account_id||null,active:Number(r.active)!==0});
  const goalOut = r => ({id:r.id,name:r.name,emoji:r.emoji||"",target:major(r.target_minor),saved:major(r.saved_minor),categoryId:r.category_id||null});

  async function state() {
    const uid = await userId();
    const [p,s,a,c,t,b,g,rev] = await Promise.all([
      one("profiles",client().from("profiles").select("*").eq("id",uid).single()),
      one("settings",client().from("settings").select("*").eq("user_id",uid).single()),
      rows("accounts",uid),rows("categories",uid),rows("transactions",uid),rows("bills",uid),rows("goals",uid),profileRev(uid)
    ]);
    return {
      version:2,rev,onboarded:!!s.onboarded,theme:s.theme,
      profile:{name:p.name||"",income:major(s.income_minor),payDay:s.pay_day,split:{needs:s.split_needs,wants:s.split_wants,savings:s.split_savings},currency:s.currency,locale:s.locale},
      rules:{waitHours:s.wait_hours,bigPurchase:major(s.big_purchase_minor),treat:major(s.treat_minor)},
      accounts:a.map(accountOut),categories:c.map(categoryOut),transactions:t.map(txOut),bills:b.map(billOut),goals:g.map(goalOut)
    };
  }

  async function update(table, values, uid, key="user_id") {
    const q=client().from(table).upsert({...values,[key]:uid},{onConflict:key==="id"?"id":"user_id"});
    return one(table,q.select().single());
  }
  async function writeSettings(uid, patch) {
    const {error}=await client().from("settings").update(patch).eq("user_id",uid);
    if(error) fail(error);
  }
  async function request(method,path,body) {
    const url=new URL(path,location.href), parts=url.pathname.replace(/^\/?api\/?/,"").split("/").filter(Boolean);
    const key=parts[0]==="auth" ? "auth/"+(parts[1]||"") : parts[0];
    const id=parts[0]==="auth" ? (parts[2]?decodeURIComponent(parts[2]):null) : (parts[1]?decodeURIComponent(parts[1]):null);
    const uid=await userId();
    const rev=()=>profileRev(uid);
    if(method==="GET" && key==="auth/me") return {data:{user:(await client().auth.getUser()).data.user},rev:await rev()};
    if(method==="POST" && key==="auth/password"){
      const {data:current,error:currentError}=await client().auth.getUser();
      if(currentError)fail(currentError);
      const email=current.user&&current.user.email;
      if(!email)throw Object.assign(new Error("Could not verify the signed-in account."),{status:400});
      const {error:verifyError}=await client().auth.signInWithPassword({email,password:String(body.currentPassword||"")});
      if(verifyError)throw Object.assign(new Error("Your current password is incorrect."),{status:400});
      const {data,error}=await client().auth.updateUser({password:String(body.newPassword||"")});
      if(error)fail(error);
      return {data:{user:data.user,ok:true},rev:await rev()};
    }
    if(method==="POST" && key==="auth/logout"){const {error}=await client().auth.signOut();if(error)fail(error);return {data:{ok:true},rev:0};}
    if(method==="GET" && key==="state") return {data:await state(),rev:await rev()};
    if(method==="GET" && key==="sync"){
      const since=Math.max(0,Number(url.searchParams.get("since"))||0), s=await state();
      const [p,settings]=await Promise.all([one("profiles",client().from("profiles").select("rev").eq("id",uid).single()),one("settings",client().from("settings").select("rev").eq("user_id",uid).single())]);
      const pull=async table=>one(table,client().from(table).select("*").eq("user_id",uid).gt("rev",since));
      const [aa,cc,tt,bb,gg]=await Promise.all(["accounts","categories","transactions","bills","goals"].map(pull));
      const split=(list,map)=>({changed:list.filter(x=>!x.deleted_at).map(map),deleted:list.filter(x=>x.deleted_at).map(x=>x.id)});
      const A=split(aa,accountOut),C=split(cc,categoryOut),T=split(tt,txOut),B=split(bb,billOut),G=split(gg,goalOut);
      const changed=Number(settings.rev)>since;
      return {data:{since,rev:Number(p.rev)||1,full:since===0,profileChanged:changed,profile:changed?s.profile:null,rules:changed?s.rules:null,onboarded:changed?s.onboarded:null,theme:s.theme,accounts:A.changed,categories:C.changed,transactions:T.changed,bills:B.changed,goals:G.changed,deleted:{accounts:A.deleted,categories:C.deleted,transactions:T.deleted,bills:B.deleted,goals:G.deleted}},rev:Number(p.rev)||1};
    }
    if(method==="POST" && key==="import"){
      const d=body.data||{}, p=d.profile||{}, rules=d.rules||{};
      await one("profiles",client().from("profiles").update({name:p.name||""}).eq("id",uid).select().single());
      await writeSettings(uid,{income_minor:minor(p.income),pay_day:Number(p.payDay)||1,split_needs:Number((p.split||{}).needs)||50,split_wants:Number((p.split||{}).wants)||30,split_savings:Number((p.split||{}).savings)||20,currency:p.currency||"INR",locale:p.locale||"en-IN",theme:d.theme||"light",onboarded:d.onboarded?1:0,wait_hours:Number(rules.waitHours)||24,big_purchase_minor:minor(rules.bigPurchase),treat_minor:minor(rules.treat)});
      // Import/restore is a replacement, not a merge: remove stale cloud rows
      // first so deleted local records cannot reappear after a later sync.
      const replace=async(table,list,map)=>{
        const {error:deleteError}=await client().from(table).delete().eq("user_id",uid);
        if(deleteError)fail(deleteError);
        if(!list||!list.length)return;
        const {error}=await client().from(table).upsert(list.map(map),{onConflict:"user_id,id"});
        if(error)fail(error);
      };
      await replace("accounts",d.accounts,r=>({user_id:uid,id:r.id,name:r.name,type:r.type,institution:r.institution||"",last4:r.last4||"",opening_minor:minor(r.opening),color:r.color||""}));
      await replace("categories",d.categories,r=>({user_id:uid,id:r.id,name:r.name,group_name:r.group,icon:r.icon||"",weight:Number(r.weight)||0,budget_minor:r.budget==null?null:minor(r.budget)}));
      await replace("transactions",d.transactions,r=>({user_id:uid,id:r.id,type:r.type,amount_minor:minor(r.amount),account_id:r.accountId,to_account_id:r.toAccountId||null,category_id:r.categoryId||null,date:r.date,note:r.note||"",bill_id:r.billId||null,client_id:r.id}));
      await replace("bills",d.bills,r=>({user_id:uid,id:r.id,name:r.name,amount_minor:minor(r.amount),due_day:r.dueDay||1,category_id:r.categoryId||null,account_id:r.accountId||null,active:r.active===false?0:1}));
      await replace("goals",d.goals,r=>({user_id:uid,id:r.id,name:r.name,emoji:r.emoji||"",target_minor:minor(r.target),saved_minor:minor(r.saved),category_id:r.categoryId||null}));
      const fresh=await state();return {data:{state:fresh,rev:fresh.rev},rev:fresh.rev};
    }
    if(method==="POST" && key==="accounts"){
      const r=await one("accounts",client().from("accounts").insert({user_id:uid,id:body.id,name:body.name,type:body.type,institution:body.institution||"",last4:body.last4||"",opening_minor:minor(body.opening),color:body.color||""}).select().single());return {data:{account:accountOut(r),rev:r.rev},rev:await rev()};
    }
    if(method==="POST" && key==="transactions"){
      // Offline retries may repeat a request after the server committed it but
      // before the browser received the response. Resolve by clientId first.
      if(body.clientId){
        const prior=await one("transactions",client().from("transactions").select("*").eq("user_id",uid).eq("client_id",body.clientId).maybeSingle());
        if(prior)return {data:{transaction:txOut(prior),rev:prior.rev,duplicate:true},rev:await rev()};
      }
      const r=await one("transactions",client().from("transactions").insert({user_id:uid,id:body.id,type:body.type,amount_minor:minor(body.amount),account_id:body.accountId,to_account_id:body.toAccountId||null,category_id:body.categoryId||null,date:body.date,note:body.note||"",bill_id:body.billId||null,client_id:body.clientId||null}).select().single());return {data:{transaction:txOut(r),rev:r.rev},rev:await rev()};
    }
    if(method==="POST" && key==="bills"){
      const r=await one("bills",client().from("bills").insert({user_id:uid,id:body.id,name:body.name,amount_minor:minor(body.amount),due_day:body.dueDay||1,category_id:body.categoryId||null,account_id:body.accountId||null,active:body.active===false?0:1}).select().single());return {data:{bill:billOut(r),rev:r.rev},rev:await rev()};
    }
    if(method==="POST" && key==="goals"){
      const r=await one("goals",client().from("goals").insert({user_id:uid,id:body.id,name:body.name,emoji:body.emoji||"",target_minor:minor(body.target),saved_minor:minor(body.saved),category_id:body.categoryId||null}).select().single());return {data:{goal:goalOut(r),rev:r.rev},rev:await rev()};
    }
    if(method==="PATCH" && key==="profile"){
      const s=await state(),p={...s.profile,...body,split:{...s.profile.split,...(body.split||{})}};
      await one("profiles",client().from("profiles").update({name:p.name||""}).eq("id",uid).select().single());
      await writeSettings(uid,{income_minor:minor(p.income),pay_day:p.payDay||1,split_needs:p.split.needs,split_wants:p.split.wants,split_savings:p.split.savings,currency:p.currency||"INR",locale:p.locale||"en-IN"});
      return {data:{ok:true},rev:await rev()};
    }
    if(method==="PUT" && key==="rules"){
      await writeSettings(uid,{wait_hours:body.waitHours,big_purchase_minor:minor(body.bigPurchase),treat_minor:minor(body.treat)});return {data:{ok:true},rev:await rev()};
    }
    if((method==="PUT"||method==="PATCH") && key==="settings"){
      await writeSettings(uid,{onboarded:body.onboarded?1:0,theme:body.theme||"light"});return {data:{ok:true},rev:await rev()};
    }
    if((method==="PUT"||method==="PATCH") && key==="budgets"){
      for(const [catId,value] of Object.entries(body.budgets||{})){const {error}=await client().from("categories").update({budget_minor:value==null?null:minor(value)}).eq("user_id",uid).eq("id",catId);if(error)fail(error);}
      const c=await rows("categories",uid);return {data:{categories:c.map(categoryOut),rev:await rev()},rev:await rev()};
    }
    const tableMap={accounts:"accounts",transactions:"transactions",bills:"bills",goals:"goals"};
    const table=tableMap[key];
    if(table && id){
      const map={accounts:{name:"name",type:"type",institution:"institution",last4:"last4",opening:"opening_minor",color:"color"},transactions:{type:"type",amount:"amount_minor",accountId:"account_id",toAccountId:"to_account_id",categoryId:"category_id",date:"date",note:"note",billId:"bill_id"},bills:{name:"name",amount:"amount_minor",dueDay:"due_day",categoryId:"category_id",accountId:"account_id",active:"active"},goals:{name:"name",emoji:"emoji",target:"target_minor",saved:"saved_minor",categoryId:"category_id"}};
      if(method==="DELETE"){const {error}=await client().from(table).update({deleted_at:new Date().toISOString()}).eq("user_id",uid).eq("id",id);if(error)fail(error);return {data:{ok:true},rev:await rev()};}
      if(method==="PATCH"||method==="PUT"){
        const patch={};for(const [k,v] of Object.entries(body||{})){const col=map[table][k];if(col)patch[col]=["opening","amount","target","saved"].includes(k)?minor(v):(k==="active"?(v?1:0):v);}
        const r=await one(table,client().from(table).update(patch).eq("user_id",uid).eq("id",id).select().single());
        const out=table==="accounts"?accountOut:r=>r;
        return {data:{[key.slice(0,-1)]:table==="accounts"?accountOut(r):table==="transactions"?txOut(r):table==="bills"?billOut(r):goalOut(r),rev:r.rev},rev:await rev()};
      }
    }
    throw Object.assign(new Error("This Paisa action is not yet supported by the Supabase adapter: "+method+" "+path),{status:501});
  }
  const requestSafe=async(method,path,body)=>{try{return await request(method,path,body);}catch(e){if(e.status===401&&onUnauthorized)onUnauthorized();throw e;}};
  let onUnauthorized=null;
  const setUnauthorizedHandler=fn=>{onUnauthorized=fn;};
  const authSignUp=async({email,password,name})=>{const {data,error}=await client().auth.signUp({email,password,options:{data:{name},emailRedirectTo:location.origin+"/"}});if(error)fail(error);return data;};
  const authSignIn=async({email,password})=>{const {data,error}=await client().auth.signInWithPassword({email,password});if(error)fail(error);return data;};
  const get=(path)=>requestSafe("GET",path);
  const post=(path,body)=>requestSafe("POST",path,body||{});
  const patch=(path,body)=>requestSafe("PATCH",path,body||{});
  const put=(path,body)=>requestSafe("PUT",path,body||{});
  const del=(path)=>requestSafe("DELETE",path);
  const available=async()=>!!window.PaisaSupabase;
  return {get,post,patch,put,del,available,setUnauthorizedHandler,authSignUp,authSignIn};
})();
