import React, { useState, useMemo, useEffect } from "react"
import { supabase } from "./supabase.js"

var CONCEPTS = {
  none:               { label:"— No shift —",       aov:0,    aovTo:0,  toBase:0,  gp:0,   disc:0, hrs:0,  b50:0,   f50:0,   bPct:30, spc:18, tb50:0,   tf50:0,   bRate:13.5, fRate:12.5 },
  cafe_deli:          { label:"Café / Deli",          aov:6.80, aovTo:8.80, toBase:80,  gp:72, disc:2, hrs:9,  b50:1.5, f50:2.0, bPct:25, spc:14, tb50:0.5, tf50:1.5, bRate:13.5, fRate:12.5 },
  wine_bar:           { label:"Wine Bar",             aov:40,   aovTo:0,  toBase:0,   gp:76, disc:3, hrs:7,  b50:1.0, f50:2.5, bPct:25, spc:16, tb50:0,   tf50:0,   bRate:13.5, fRate:12.5 },
  bar:                { label:"Bar / Late Night",     aov:35,   aovTo:0,  toBase:0,   gp:78, disc:3, hrs:8,  b50:1.0, f50:3.0, bPct:20, spc:12, tb50:0,   tf50:0,   bRate:13.5, fRate:12.5 },
  restaurant_casual:  { label:"Restaurant — Casual",  aov:22,   aovTo:18, toBase:15,  gp:71, disc:6, hrs:9,  b50:2.0, f50:2.5, bPct:30, spc:16, tb50:0.5, tf50:0.5, bRate:13.5, fRate:12.5 },
  restaurant_premium: { label:"Restaurant — Premium", aov:58,   aovTo:0,  toBase:0,   gp:74, disc:8, hrs:10, b50:3.0, f50:3.0, bPct:35, spc:20, tb50:0,   tf50:0,   bRate:14.5, fRate:13.5 },
};
var TURNS = { none:0, cafe_deli:3, wine_bar:1.5, bar:1.2, restaurant_casual:2.0, restaurant_premium:1.5 };
var RAMP  = { "0":[1,1,1,1,1,1,1,1,1,1,1,1], "3":[0.45,0.60,0.75,1,1,1,1,1,1,1,1,1], "6":[0.35,0.50,0.65,0.78,0.88,0.95,1,1,1,1,1,1], "9":[0.30,0.42,0.55,0.65,0.75,0.83,0.90,0.95,1,1,1,1] };
var MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
var DAYS   = [31,28,31,30,31,30,31,31,30,31,30,31];
var ONC    = 0.2887;
var IS     = { width:"100%", background:"#ffffff", border:"1px solid #c8cce0", borderRadius:6, color:"#1a1d2e", padding:"7px 10px", fontSize:13, fontFamily:"'DM Mono',monospace", outline:"none", boxSizing:"border-box" };

function cov(type, sqft) {
  var p = CONCEPTS[type] || CONCEPTS.none;
  return Math.max(0, Math.round(sqft * (1 - p.bPct / 100) / p.spc));
}
function staff(type, covers, toOrders, turns) {
  var p  = CONCEPTS[type] || CONCEPTS.none;
  var tm = 1 + (Math.max(1, turns) - 1) * 0.2;
  var u  = covers / 50, t = (toOrders || 0) / 50;
  return { boh: Math.max(0, Math.round((p.b50 * u + t * p.tb50) * tm)), foh: Math.max(1, Math.round((p.f50 * u + t * p.tf50) * tm)) };
}
function mkShift(type, sqft, covers, turns, aov) {
  var p  = CONCEPTS[type] || CONCEPTS.none;
  var to = Math.round(p.toBase * Math.max(0.3, sqft / 1500));
  var t  = turns > 0 ? turns : (TURNS[type] || 1.5);
  var a  = aov   > 0 ? aov   : p.aov;
  var st = staff(type, covers, to, t);
  return { type:type, active:type!=="none", turns:t, aov:a, aovTo:p.aovTo, gp:p.gp, disc:p.disc, hrs:p.hrs, to:to, boh:st.boh, foh:st.foh, bRate:p.bRate, fRate:p.fRate };
}
function calcS(s, covers, days, ramp) {
  if (!s.active || s.type==="none" || days===0) return { rev:0, disc:0, net:0, cos:0, gp:0, wages:0 };
  var grossDay = covers * s.turns * s.aov + s.to * s.aovTo;
  var grossRev = grossDay * days * ramp / 1000;
  var discAmt  = grossRev * s.disc / 100;
  var net      = grossRev - discAmt;
  var cos      = net * (1 - s.gp / 100);
  var wages    = ((s.boh * s.bRate + s.foh * s.fRate) * s.hrs * days / 1000) * (1 + ONC);
  return { rev:grossRev, disc:discAmt, net:net, cos:cos, gp:net-cos, wages:wages };
}
function fmt(n, d) {
  d = d || 0;
  if (n==null || isNaN(n)) return "-";
  var s = Math.abs(n).toFixed(d).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return n < 0 ? "(" + s + ")" : s;
}
function fp(n) { return (isNaN(n)||!isFinite(n)) ? "-" : (n*100).toFixed(1) + "%"; }
function fk(n) { return (n==null||isNaN(n)) ? "-" : "\u00a3" + fmt(n/1000, 1) + "k"; }

var SQFT = 1500;
var DEF_COV = cov("cafe_deli", SQFT);
var DEF_INP = {
  name:"New Concept", openMonth:2, sqft:SQFT, covers:DEF_COV, ramp:"3",
  aboveSite:0, eventRev:0, rent:15000, propOther:2000,
  opexPct:5, mktPct:4, itPct:0.5, adminPct:2,
  dayType:"cafe_deli", dayDays:6, day:mkShift("cafe_deli",SQFT,DEF_COV,0,0),
  eveType:"wine_bar",  eveDays:4, eve:mkShift("wine_bar", SQFT,DEF_COV,0,0),
};
var DEF_Q = { dayType:"cafe_deli", eveType:"wine_bar", openMonth:2, sqft:1500, covers:0, locked:false, dayDays:6, eveDays:4, dayTurns:0, eveTurns:0, dayAov:0, eveAov:0 };

function ce(type, props, children) {
  var args = [type, props];
  if (Array.isArray(children)) { for (var i=0; i<children.length; i++) args.push(children[i]); }
  else if (children !== undefined) args.push(children);
  return React.createElement.apply(React, args);
}

export default function App() {
  var s1 = useState("quick"),    mode = s1[0], setMode = s1[1];
  var s2 = useState(DEF_Q),      q    = s2[0], setQ    = s2[1];
  var s3 = useState(DEF_INP),    inp  = s3[0], setInp  = s3[1];
  var s4 = useState("inputs"),   tab  = s4[0], setTab  = s4[1];
  var s5 = useState("day"),      stab = s5[0], setStab = s5[1];

  function qi(k,v) { setQ(function(p){ var o=Object.assign({},p); o[k]=v; return o; }); }
  function si(k,v) { setInp(function(p){ var o=Object.assign({},p); o[k]=v; return o; }); }
  function ss(sk,k,v) { setInp(function(p){ var o=Object.assign({},p); o[sk]=Object.assign({},p[sk]); o[sk][k]=v; return o; }); }

  function setCovers(c) {
    var cv = parseFloat(c)||0;
    setInp(function(p) {
      function rb(s) { if(!s.active||s.type==="none") return s; var st=staff(s.type,cv,s.to,s.turns); return Object.assign({},s,{boh:st.boh,foh:st.foh}); }
      return Object.assign({},p,{covers:cv,day:rb(p.day),eve:rb(p.eve)});
    });
  }
  function setTurns(sk, t) {
    setInp(function(p) { var s=p[sk]; var st=staff(s.type,p.covers||0,s.to,t); var ns=Object.assign({},s,{turns:t,boh:st.boh,foh:st.foh}); var o=Object.assign({},p); o[sk]=ns; return o; });
  }
  function applyType(tk, sk, type) {
    var p=CONCEPTS[type]||CONCEPTS.none; var sqft=inp.sqft; var cv=inp.covers||0;
    var to=Math.round(p.toBase*Math.max(0.3,sqft/1500));
    var t=(inp[sk]&&inp[sk].turns)?inp[sk].turns:(TURNS[type]||1.5);
    var st=staff(type,cv,to,t);
    setInp(function(prev){ var o=Object.assign({},prev); o[tk]=type; o[sk]={type:type,active:type!=="none",turns:t,aov:p.aov,aovTo:p.aovTo,gp:p.gp,disc:p.disc,hrs:p.hrs,to:to,boh:st.boh,foh:st.foh,bRate:p.bRate,fRate:p.fRate}; return o; });
  }
  function applyQuick() {
    var sqft=q.sqft||1500; var cv=q.locked?q.covers:cov(q.dayType,sqft);
    setInp(function(prev){ return Object.assign({},prev,{
      name:(CONCEPTS[q.dayType]?CONCEPTS[q.dayType].label:"")+"/"+( CONCEPTS[q.eveType]?CONCEPTS[q.eveType].label:""),
      openMonth:parseInt(q.openMonth,10), sqft:sqft, covers:cv,
      dayType:q.dayType, dayDays:q.dayDays, day:mkShift(q.dayType,sqft,cv,q.dayTurns,q.dayAov),
      eveType:q.eveType, eveDays:q.eveDays, eve:mkShift(q.eveType,sqft,cv,q.eveTurns,q.eveAov),
    }); });
    setMode("full"); setTab("inputs"); setStab("day");
  }

  var monthly = useMemo(function() {
    var ramp=RAMP[inp.ramp]||RAMP["3"];
    return MONTHS.map(function(month,mi) {
      var dD=mi<inp.openMonth?0:Math.round(DAYS[mi]*inp.dayDays/7);
      var eD=mi<inp.openMonth?0:Math.round(DAYS[mi]*inp.eveDays/7);
      if(Math.max(dD,eD)===0) return {month:month,revenue:0,grossBefore:0,discAmt:0,cos:0,grossProfit:0,shiftProfit:0,wages:0,opex:0,mkt:0,it:0,admin:0,prop:0,ebitda:0,gpPct:0,spPct:0,epPct:0,wpPct:0,zero:true,ramp:0,dayRev:0,eveRev:0};
      var ri=mi-inp.openMonth; var rm=ri>=0?ramp[Math.min(ri,11)]:0;
      var d=calcS(inp.day,inp.covers||0,dD,rm); var e=calcS(inp.eve,inp.covers||0,eD,rm);
      var evR=(inp.eventRev||0)/1000;
      var grossBefore=d.rev+e.rev+evR; var discAmt=d.disc+e.disc;
      var revenue=d.net+e.net+evR; var cos=d.cos+e.cos; var grossProfit=revenue-cos;
      var abv=(inp.aboveSite||0)/1000*(1+ONC);
      var wages=d.wages+e.wages+abv; var shiftProfit=grossProfit-wages;
      var opex=revenue*inp.opexPct/100; var mkt=revenue*inp.mktPct/100; var it=revenue*inp.itPct/100; var admin=revenue*inp.adminPct/100;
      var prop=((inp.rent||0)+(inp.propOther||0))/1000;
      var ebitda=shiftProfit-opex-mkt-it-admin-prop;
      return {month:month,revenue:revenue,grossBefore:grossBefore,discAmt:discAmt,cos:cos,grossProfit:grossProfit,shiftProfit:shiftProfit,wages:wages,opex:opex,mkt:mkt,it:it,admin:admin,prop:prop,ebitda:ebitda,gpPct:revenue>0?grossProfit/revenue:0,spPct:revenue>0?shiftProfit/revenue:0,epPct:revenue>0?ebitda/revenue:0,wpPct:revenue>0?wages/revenue:0,zero:false,ramp:rm,dayRev:d.net,eveRev:e.net};
    });
  },[inp]);

  var totals = useMemo(function() {
    function s(k){ return monthly.reduce(function(a,m){ return a+(m[k]||0); },0); }
    var rev=s("revenue"),gp=s("grossProfit"),sp=s("shiftProfit"),eb=s("ebitda"),w=s("wages");
    return {revenue:rev,grossBefore:s("grossBefore"),discAmt:s("discAmt"),cos:s("cos"),grossProfit:gp,shiftProfit:sp,wages:w,opex:s("opex"),mkt:s("mkt"),it:s("it"),admin:s("admin"),prop:s("prop"),ebitda:eb,dayRev:s("dayRev"),eveRev:s("eveRev"),gpPct:rev>0?gp/rev:0,spPct:rev>0?sp/rev:0,epPct:rev>0?eb/rev:0,wpPct:rev>0?w/rev:0};
  },[monthly]);

  // Annualised = full 12 months at full ramp (ramp=1). Used in Summary tab.
  var annualised = useMemo(function() {
    var revenue=0,cos=0,grossProfit=0,shiftProfit=0,wages=0,opex=0,mkt=0,it=0,admin=0,prop=0,dayRev=0,eveRev=0;
    for (var mi=0; mi<12; mi++) {
      var dD=Math.round(DAYS[mi]*inp.dayDays/7);
      var eD=Math.round(DAYS[mi]*inp.eveDays/7);
      var d=calcS(inp.day,inp.covers||0,dD,1);
      var e=calcS(inp.eve,inp.covers||0,eD,1);
      var evR=(inp.eventRev||0)/1000;
      var rev=d.net+e.net+evR; var c=d.cos+e.cos; var gp=rev-c;
      var abv=(inp.aboveSite||0)/1000*(1+ONC);
      var w=d.wages+e.wages+abv; var sp=gp-w;
      revenue+=rev; cos+=c; grossProfit+=gp; wages+=w; shiftProfit+=sp;
      opex+=rev*inp.opexPct/100; mkt+=rev*inp.mktPct/100;
      it+=rev*inp.itPct/100; admin+=rev*inp.adminPct/100;
      prop+=((inp.rent||0)+(inp.propOther||0))/1000;
      dayRev+=d.net; eveRev+=e.net;
    }
    var ebitda=shiftProfit-opex-mkt-it-admin-prop;
    return {revenue:revenue,cos:cos,grossProfit:grossProfit,shiftProfit:shiftProfit,wages:wages,opex:opex,mkt:mkt,it:it,admin:admin,prop:prop,ebitda:ebitda,dayRev:dayRev,eveRev:eveRev,gpPct:revenue>0?grossProfit/revenue:0,spPct:revenue>0?shiftProfit/revenue:0,epPct:revenue>0?ebitda/revenue:0,wpPct:revenue>0?wages/revenue:0};
  },[inp]);

  var s6 = useState(null); var modal = s6[0]; var setModal = s6[1];
  var s7 = useState(false); var storageReady = s7[0]; var setStorageReady = s7[1];
  var s8 = useState([]); var savedSlots = s8[0]; var setSavedSlots = s8[1];

  function refreshSlots() {
    supabase.from('pl_scenarios').select('id,name,updated_at').order('updated_at', { ascending: false })
      .then(function(res){ setSavedSlots(res.data || []); });
  }

  useEffect(function() { refreshSlots(); setStorageReady(true); }, []);

  function saveSlot(name) {
    if (!name || !name.trim()) { alert('Please enter a name'); return; }
    var trimmed = name.trim();
    supabase.from('pl_scenarios').select('id').eq('name', trimmed)
      .then(function(res) {
        if (res.data && res.data.length > 0) {
          return supabase.from('pl_scenarios').update({ inputs: inp, updated_at: new Date().toISOString() }).eq('id', res.data[0].id);
        }
        return supabase.from('pl_scenarios').insert({ name: trimmed, inputs: inp });
      })
      .then(function(){ refreshSlots(); setModal(null); })
      .catch(function(e){ alert('Save failed: ' + e.message); });
  }

  function loadSlot(id) {
    supabase.from('pl_scenarios').select('inputs').eq('id', id).single()
      .then(function(res){
        if (res.data) { setInp(res.data.inputs); setMode('full'); setTab('inputs'); setModal(null); }
        else { alert('Could not find scenario'); }
      }).catch(function(e){ alert('Load failed: ' + e.message); });
  }

  function deleteSlot(id) {
    supabase.from('pl_scenarios').delete().eq('id', id).then(function(){ refreshSlots(); });
  }

  function buildCSV() {
    var tab = "\t";
    var rows = [["Line Item"].concat(MONTHS).concat(["Year Total"]).join(tab)];
    rows.push(["Covers"].concat(monthly.map(function(m){return m.zero?"":inp.covers;})).concat([inp.covers]).join(tab));
    rows.push(["Ramp %"].concat(monthly.map(function(m){return m.zero?"":Math.round(m.ramp*100)+"%";})).concat([""]).join(tab));
    [{label:"Day Shift Revenue",key:"dayRev"},{label:"Evening Shift Revenue",key:"eveRev"},{label:"Total Revenue",key:"revenue"},{label:"Less Discounts",key:"discAmt"},{label:"Cost of Sales",key:"cos"},{label:"Gross Profit",key:"grossProfit"},{label:"GP %",key:"gpPct",pct:true},{label:"Total Wages",key:"wages"},{label:"Wages %",key:"wpPct",pct:true},{label:"Shift Profit",key:"shiftProfit"},{label:"Shift Profit %",key:"spPct",pct:true},{label:"Opex",key:"opex"},{label:"Marketing",key:"mkt"},{label:"IT",key:"it"},{label:"Admin & Professional",key:"admin"},{label:"Property",key:"prop"},{label:"EBITDA",key:"ebitda"},{label:"EBITDA %",key:"epPct",pct:true}]
    .forEach(function(row) {
      var vals = monthly.map(function(m){if(m.zero)return""; var v=m[row.key]||0; return row.pct?fp(v):fmt(v,1);});
      var tot = totals[row.key]||0;
      rows.push([row.label].concat(vals).concat([row.pct?fp(tot):fmt(tot,1)]).join(tab));
    });
    rows.push(["","Full Year Mature Trading (ramp excluded)"].join(tab));
    rows.push(["Revenue","","","","","","","","","","","","","","\u00a3"+fmt(annualised.revenue*1000,0)].join(tab));
    rows.push(["EBITDA","","","","","","","","","","","","","","\u00a3"+fmt(annualised.ebitda*1000,0)+" ("+fp(annualised.epPct)+")"].join(tab));
    return rows.join("\n");
  }

  function exportJSON() {
    setModal({title:"Save Inputs (JSON)", body:JSON.stringify(inp, null, 2), hint:"Copy this text and save it as a .json file. Use Load JSON to restore."});
  }

  function exportCSV() {
    setModal({title:"P&L Data (Tab-separated)", body:buildCSV(), hint:"Select All \u2192 Copy \u2192 open Excel \u2192 paste into cell A1.", csv:true});
  }

  function importJSON(text) {
    try { setInp(JSON.parse(text)); setMode("full"); setTab("inputs"); setModal(null); }
    catch(e) { alert("Invalid JSON"); }
  }

  var eCol=annualised.ebitda>=0?"#16a34a":"#dc2626";
  var R=React.createElement;

  function SH(t,color){ return R("div",{style:{fontSize:10,fontWeight:700,letterSpacing:"0.12em",color:color||"#2563eb",textTransform:"uppercase",padding:"14px 0 6px"}},t); }
  function IR(label,hint,child){ return R("div",{style:{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,alignItems:"center",padding:"8px 0",borderBottom:"1px solid #dde0ee"}}, R("div",null,R("div",{style:{fontSize:12,color:"#2a2d42",fontWeight:500}},label),hint?R("div",{style:{fontSize:10,color:"#8890aa",marginTop:2}},hint):null), R("div",null,child)); }
  function NI(key,step,min){ step=step||1;min=min||0; return R("input",{type:"number",defaultValue:inp[key]||0,min:min,step:step,style:IS,onBlur:function(e){var v=parseFloat(e.target.value);si(key,isNaN(v)?0:v);}}); }
  function SI(sk,key,step,min){ step=step||1;min=min||0; var val=(inp[sk]&&inp[sk][key]!==undefined)?inp[sk][key]:0; return R("input",{type:"number",defaultValue:val,min:min,step:step,style:IS,onBlur:function(e){var v=parseFloat(e.target.value);ss(sk,key,isNaN(v)?0:v);}}); }

  function plRow(label,key,bold) {
    var val=totals[key]||0; var bg=bold?"#e8ebf8":"transparent"; var cl=bold?"#1a1d2e":"#8890aa";
    return R("tr",{key:label,style:{background:bg}},
      R("td",{style:{padding:"6px 12px",fontSize:12,color:cl,fontWeight:bold?600:400,whiteSpace:"nowrap"}},label),
      monthly.map(function(m,mi){ var v=m[key]||0; return R("td",{key:mi,style:{padding:"6px 8px",textAlign:"right",fontSize:11,fontFamily:"'DM Mono',monospace",color:v<0?"#dc2626":(bold?"#1a1d2e":"#8890aa"),fontWeight:bold?600:400}}, m.zero&&key!=="revenue"&&key!=="ebitda"?"-":fmt(v,1)); }),
      R("td",{style:{padding:"6px 8px",textAlign:"right",fontSize:11,fontFamily:"'DM Mono',monospace",color:val<0?"#dc2626":(bold?"#1a4a8a":"#8890aa"),fontWeight:700,borderLeft:"1px solid #c8cce0"}},fmt(val,1)),
      R("td",{style:{padding:"6px 8px",textAlign:"right",fontSize:11,fontFamily:"'DM Mono',monospace",color:"#8890aa"}},key==="revenue"?"100.0%":totals.revenue>0?fp(val/totals.revenue):"-")
    );
  }
  function pctRow(label,key,color) {
    color=color||"#0891b2";
    return R("tr",{key:label,style:{background:"#f4f5fb"}},
      R("td",{style:{padding:"3px 12px",fontSize:11,fontFamily:"'DM Mono',monospace",color:color}},label),
      monthly.map(function(m,mi){ var v=m[key]||0; return R("td",{key:mi,style:{padding:"3px 8px",textAlign:"right",fontSize:11,fontFamily:"'DM Mono',monospace",color:v<0?"#dc2626":color}},m.zero?"-":fp(v)); }),
      R("td",{style:{padding:"3px 8px",textAlign:"right",fontSize:11,fontFamily:"'DM Mono',monospace",color:(totals[key]||0)<0?"#dc2626":color,borderLeft:"1px solid #c8cce0"}},fp(totals[key]||0)),
      R("td",null)
    );
  }

  function ShiftPanel(which, sk, color, label) {
    var shift=inp[sk]||{}; var covers=inp.covers||0;
    var eatRev=covers*(shift.turns||1)*(shift.aov||0); var toRev=(shift.to||0)*(shift.aovTo||0);
    var netDay=(eatRev+toRev)*(1-(shift.disc||0)/100);
    var wDay=((shift.boh||0)*(shift.bRate||13.5)+(shift.foh||0)*(shift.fRate||12.5))*(shift.hrs||8)*(1+ONC);
    var wPct=netDay>0?(wDay/netDay)*100:0;
    var dKey=which==="day"?"dayDays":"eveDays"; var dVal=which==="day"?inp.dayDays:inp.eveDays;
    var guests=covers*(shift.turns||1);

    return R("div",{style:{background:"#eef0f7",borderRadius:10,border:"1px solid "+color+"33",padding:16}},
      R("div",{style:{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:12}},
        R("div",{style:{fontSize:12,fontWeight:700,color:color,letterSpacing:"0.08em",textTransform:"uppercase"}},label),
        R("label",{style:{display:"flex",alignItems:"center",gap:6,cursor:"pointer"}},
          R("div",{style:{position:"relative",width:32,height:18}},
            R("input",{type:"checkbox",checked:shift.active||false,onChange:function(e){ss(sk,"active",e.target.checked);},style:{opacity:0,width:0,height:0,position:"absolute"}}),
            R("div",{style:{position:"absolute",top:0,left:0,right:0,bottom:0,background:shift.active?color:"#2a2d42",borderRadius:9}}),
            R("div",{style:{position:"absolute",top:2,left:shift.active?16:2,width:14,height:14,background:"#fff",borderRadius:"50%",transition:"left 0.15s"}})
          ),
          R("span",{style:{fontSize:11,color:shift.active?color:"#8890aa"}},shift.active?"Active":"Off")
        )
      ),
      R("div",{style:{marginBottom:12}},
        R("label",{style:{display:"block",fontSize:10,color:"#8890aa",letterSpacing:"0.08em",textTransform:"uppercase",marginBottom:5}},"Concept"),
        R("select",{value:shift.type||"none",onChange:function(e){applyType(which==="day"?"dayType":"eveType",sk,e.target.value);},style:Object.assign({},IS,{borderColor:color+"55"})},
          Object.keys(CONCEPTS).map(function(k){ return R("option",{key:k,value:k},CONCEPTS[k].label); })
        )
      ),
      shift.active&&shift.type!=="none" ? R(React.Fragment,null,
        R("div",{style:{background:"#e8eaf2",borderRadius:6,padding:"7px 10px",marginBottom:10,fontSize:11,color:"#8890aa"}},
          "Site covers: ",R("b",{style:{color:color}},covers),
          " \u00b7 AOV: ",R("span",{style:{color:"#2a2d42"}},"\u00a3"+(shift.aov||0).toFixed(2)),
          " \u00b7 GP: ",R("span",{style:{color:"#0891b2"}},(shift.gp||0)+"%"),
          " \u00b7 Discount: ",R("span",{style:{color:"#b45309"}},(shift.disc||0)+"%")
        ),
        SH("Trading",color),
        R("div",{style:{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12,padding:"10px 0",borderBottom:"1px solid #dde0ee"}},
          R("div",null,R("div",{style:{fontSize:11,color:"#2a2d42",fontWeight:500,marginBottom:6}},"Trading Days / Week"),R("select",{value:dVal,onChange:function(e){si(dKey,parseInt(e.target.value,10));},style:IS},[1,2,3,4,5,6,7].map(function(d){return R("option",{key:d,value:d},d+" day"+(d>1?"s":""));}))),
          R("div",null,R("div",{style:{fontSize:11,color:"#2a2d42",fontWeight:500,marginBottom:2}},"Turns per Shift"),R("div",{style:{fontSize:10,color:"#8890aa",marginBottom:6}},"All "+covers+" covers"),R("input",{type:"number",defaultValue:shift.turns||1,min:0.25,step:0.25,style:IS,onBlur:function(e){var v=parseFloat(e.target.value);setTurns(sk,isNaN(v)?1:Math.max(0.25,v));}}))
        ),
        SH("Revenue",color),
        R("div",{style:{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12,padding:"10px 0",borderBottom:"1px solid #dde0ee"}},
          R("div",null,R("div",{style:{fontSize:11,color:"#2a2d42",fontWeight:500,marginBottom:2}},"AOV (\u00a3/head, ex VAT)"),R("div",{style:{fontSize:10,color:"#8890aa",marginBottom:6}},"Blended food + drink"),SI(sk,"aov",0.5)),
          R("div",null,R("div",{style:{fontSize:11,color:"#2a2d42",fontWeight:500,marginBottom:2}},"AOV Takeout (\u00a3/order)"),SI(sk,"aovTo",0.5))
        ),
        R("div",{style:{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12,padding:"10px 0",borderBottom:"1px solid #dde0ee"}},
          R("div",null,R("div",{style:{fontSize:11,color:"#2a2d42",fontWeight:500,marginBottom:2}},"Takeout Orders / Shift"),R("div",{style:{fontSize:10,color:"#8890aa",marginBottom:6}},"From "+(inp.sqft||0)+" sqft"),SI(sk,"to",5)),
          R("div",null,R("div",{style:{fontSize:11,color:"#2a2d42",fontWeight:500,marginBottom:2}},"Discounts at POS %"),SI(sk,"disc",0.5))
        ),
        R("div",{style:{fontSize:11,color:"#8890aa",padding:"5px 0 8px",borderBottom:"1px solid #dde0ee"}},
          "Eat-in: ",R("b",{style:{color:color,fontFamily:"'DM Mono',monospace"}},guests+" guests \u00d7 \u00a3"+(shift.aov||0).toFixed(2)+" = \u00a3"+fmt(eatRev,0)+"/shift"),
          (shift.to||0)>0?R("span",null," \u00b7 Takeout: ",R("b",{style:{color:color,fontFamily:"'DM Mono',monospace"}},"\u00a3"+fmt(toRev,0)+"/shift")):null
        ),
        SH("GP & Costs",color),
        R("div",{style:{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12,padding:"10px 0",borderBottom:"1px solid #dde0ee"}},
          R("div",null,R("div",{style:{fontSize:11,color:"#2a2d42",fontWeight:500,marginBottom:2}},"Blended GP %"),R("div",{style:{fontSize:10,color:"#8890aa",marginBottom:6}},"After discounts, before wages"),SI(sk,"gp",0.5)),
          R("div",{style:{display:"flex",alignItems:"flex-end",paddingBottom:4}},R("div",{style:{fontSize:12,color:"#8890aa"}},"COS: ",R("span",{style:{color:"#dc2626",fontFamily:"'DM Mono',monospace"}},(100-(shift.gp||70))+"%")))
        ),
        SH("Labour",color),
        R("div",{style:{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12,padding:"10px 0",borderBottom:"1px solid #dde0ee"}},
          R("div",null,R("div",{style:{fontSize:11,color:"#2a2d42",fontWeight:500,marginBottom:2}},"BOH Staff"),SI(sk,"boh",1)),
          R("div",null,R("div",{style:{fontSize:11,color:"#2a2d42",fontWeight:500,marginBottom:2}},"FOH Staff"),SI(sk,"foh",1))
        ),
        R("div",{style:{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12,padding:"10px 0",borderBottom:"1px solid #dde0ee"}},
          R("div",null,R("div",{style:{fontSize:11,color:"#2a2d42",fontWeight:500,marginBottom:2}},"BOH Rate (\u00a3/hr)"),SI(sk,"bRate",0.5)),
          R("div",null,R("div",{style:{fontSize:11,color:"#2a2d42",fontWeight:500,marginBottom:2}},"FOH Rate (\u00a3/hr)"),SI(sk,"fRate",0.5))
        ),
        IR("Shift Length (hrs)",null,SI(sk,"hrs",0.5,1)),
        R("div",{style:{marginTop:12,background:"#e8eaf2",borderRadius:8,border:"1px solid #dde0ee",padding:"10px 12px"}},
          R("div",{style:{fontSize:10,color:"#8890aa",letterSpacing:"0.08em",textTransform:"uppercase",marginBottom:8}},"Per trading day (full ramp)"),
          R("div",{style:{display:"grid",gridTemplateColumns:"1fr 1fr 1fr 1fr",gap:8}},
            [{l:"Eat-in rev",v:"\u00a3"+fmt(eatRev,0)},{l:"Takeout rev",v:"\u00a3"+fmt(toRev,0)},{l:"Net rev/day",v:"\u00a3"+fmt(netDay,0),hi:true},{l:"Wages %",v:fmt(wPct,0)+"%",col:wPct>50?"#dc2626":wPct>38?"#d97706":"#16a34a"}]
            .map(function(item){ return R("div",{key:item.l,style:{textAlign:"center"}},R("div",{style:{fontSize:10,color:"#8890aa",marginBottom:3}},item.l),R("div",{style:{fontSize:13,fontFamily:"'DM Mono',monospace",fontWeight:700,color:item.col||(item.hi?color:"#2a2d42")}},item.v)); })
          )
        )
      ) : null
    );
  }

  var qCov = q.locked ? q.covers : cov(q.dayType, q.sqft||1500);

  return R("div",{style:{minHeight:"100vh",background:"#f0f2f8",fontFamily:"'DM Sans',sans-serif",color:"#1a1d2e"}},
    R("link",{href:"https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=DM+Mono:wght@400;500&display=swap",rel:"stylesheet"}),
    // Header
    R("div",{style:{background:"#ffffff",borderBottom:"1px solid #d0d4e8",padding:"0 24px"}},
      R("div",{style:{maxWidth:1600,margin:"0 auto",display:"flex",alignItems:"center",justifyContent:"space-between",height:56}},
        R("div",{style:{display:"flex",alignItems:"center",gap:16}},
          R("div",{style:{width:32,height:32,borderRadius:8,background:"linear-gradient(135deg,#2563eb,#8b5cf6)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:14}},"P"),
          R("div",null,R("div",{style:{fontSize:14,fontWeight:700}},"P&L Forecast Builder"),R("div",{style:{fontSize:11,color:"#8890aa"}},"Culinary Collective \u00b7 New Openings"))
        ),
        R("div",{style:{display:"flex",gap:8,alignItems:"center"}},
          mode==="full"?R(React.Fragment,null,
            R("div",{style:{background:annualised.ebitda>=0?"#f0fdf4":"#fef2f2",border:"1px solid "+(annualised.ebitda>=0?"#dcfce7":"#dc2626"),borderRadius:6,padding:"4px 14px",fontSize:13,fontFamily:"'DM Mono',monospace",color:eCol}},"EBITDA "+fk(annualised.ebitda*1000)),
            R("div",{style:{background:"#eef1fb",border:"1px solid #c8cce0",borderRadius:6,padding:"4px 14px",fontSize:13,fontFamily:"'DM Mono',monospace",color:"#1a4a8a"}},"Rev "+fk(annualised.revenue*1000))
          ):null,
          R("button",{onClick:function(){setMode(mode==="quick"?"full":"quick");},style:{background:"none",border:"1px solid #c8cce0",borderRadius:6,color:"#8890aa",padding:"5px 14px",fontSize:12,cursor:"pointer"}},mode==="quick"?"Skip to Full Inputs \u2192":"\u2190 Quick Setup"),
          mode==="full"?R(React.Fragment,null,
            R("button",{onClick:exportCSV,style:{background:"none",border:"1px solid #c8cce0",borderRadius:6,color:"#8890aa",padding:"5px 14px",fontSize:12,cursor:"pointer"}},"Export CSV"),
            R("button",{onClick:function(){setModal({type:"save"});},style:{background:"#f0fdf4",border:"1px solid #16a34a",borderRadius:6,color:"#16a34a",padding:"5px 14px",fontSize:12,cursor:"pointer"}},"\u2713 Save"),
            R("button",{onClick:function(){setModal({type:"load"});},style:{background:"none",border:"1px solid #c8cce0",borderRadius:6,color:"#8890aa",padding:"5px 14px",fontSize:12,cursor:"pointer"}},"\u2303 Load")
          ):null
        )
      ),
      mode==="full"?R("div",{style:{maxWidth:1600,margin:"0 auto",display:"flex"}},
        ["inputs","p&l","summary"].map(function(t){ return R("button",{key:t,onClick:function(){setTab(t);},style:{background:"none",border:"none",borderBottom:"2px solid "+(tab===t?"#2563eb":"transparent"),color:tab===t?"#2563eb":"#8890aa",padding:"10px 20px",fontSize:13,fontWeight:tab===t?600:400,cursor:"pointer"}},t==="p&l"?"P&L Monthly":t.charAt(0).toUpperCase()+t.slice(1)); })
      ):null
    ),

    R("div",{style:{maxWidth:1600,margin:"0 auto",padding:24}},

      // QUICK SETUP
      mode==="quick"?R("div",{style:{maxWidth:780,margin:"32px auto"}},
        R("h2",{style:{fontSize:22,fontWeight:700,margin:"0 0 6px"}},"Quick Setup"),
        R("p",{style:{fontSize:13,color:"#8890aa",margin:"0 0 20px"}},"Pick concepts and fill in a few numbers."),
        R("div",{style:{background:"#ffffff",borderRadius:14,border:"1px solid #d0d4e8",padding:28}},
          // Concept selectors
          R("div",{style:{display:"grid",gridTemplateColumns:"1fr 1fr",gap:16,marginBottom:24}},
            [{key:"dayType",label:"\u2600 Day Shift",color:"#d97706"},{key:"eveType",label:"\uD83C\uDF19 Evening Shift",color:"#7c3aed"}].map(function(cfg){
              return R("div",{key:cfg.key},
                R("div",{style:{fontSize:11,color:cfg.color,fontWeight:700,letterSpacing:"0.1em",textTransform:"uppercase",marginBottom:10}},cfg.label),
                R("div",{style:{display:"grid",gridTemplateColumns:"1fr 1fr",gap:6}},
                  Object.keys(CONCEPTS).map(function(k){
                    var sel=q[cfg.key]===k;
                    return R("button",{key:k,onClick:function(){qi(cfg.key,k); if(!q.locked){qi("covers",cov(k,q.sqft||1500));}},style:{padding:"8px",borderRadius:7,border:"1.5px solid "+(sel?cfg.color:"#1e2236"),background:sel?"#f5f3ff":"#eef0f7",color:sel?cfg.color:"#6a7090",fontSize:11,cursor:"pointer",fontWeight:sel?600:400,textAlign:"left",lineHeight:1.3}},CONCEPTS[k].label);
                  })
                )
              );
            })
          ),
          // Core inputs
          R("div",{style:{fontSize:10,color:"#2563eb",fontWeight:700,letterSpacing:"0.1em",textTransform:"uppercase",marginBottom:12}},"Core Inputs"),
          R("div",{style:{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:12,marginBottom:12}},
            R("div",null,
              R("label",{style:{display:"block",fontSize:10,color:"#8890aa",letterSpacing:"0.08em",textTransform:"uppercase",marginBottom:5}},"Opening Month"),
              R("select",{value:q.openMonth,onChange:function(e){qi("openMonth",parseInt(e.target.value,10));},style:IS},MONTHS.map(function(m,i){return R("option",{key:m,value:i},m);}))
            ),
            R("div",null,
              R("label",{style:{display:"block",fontSize:10,color:"#8890aa",letterSpacing:"0.08em",textTransform:"uppercase",marginBottom:5}},"Total Sq Ft"),
              R("input",{type:"number",defaultValue:q.sqft||1500,min:200,step:50,style:IS,onBlur:function(e){var sqft=parseFloat(e.target.value)||1500; setQ(function(p){var o=Object.assign({},p,{sqft:sqft}); if(!p.locked)o.covers=cov(p.dayType,sqft); return o;});}}),
              R("div",{style:{fontSize:10,color:"#404560",marginTop:3}},"Drives takeout orders")
            ),
            R("div",null,
              R("label",{style:{display:"block",fontSize:10,color:"#8890aa",letterSpacing:"0.08em",textTransform:"uppercase",marginBottom:5}},"Restaurant Covers ",!q.locked?R("span",{style:{fontSize:9,color:"#16a34a",background:"#f0fdf4",border:"1px solid #2a4a2a",borderRadius:3,padding:"1px 5px"}},"AUTO"):null),
              R("input",{type:"number",defaultValue:qCov,min:0,step:5,style:IS,onBlur:function(e){var v=parseFloat(e.target.value)||0; setQ(function(p){return Object.assign({},p,{covers:v,locked:true});});}}),
              R("div",{style:{fontSize:10,color:"#404560",marginTop:3,display:"flex",justifyContent:"space-between"}},R("span",null,"Edit to override"),q.locked?R("button",{onClick:function(){setQ(function(p){return Object.assign({},p,{locked:false});});},style:{background:"none",border:"none",color:"#2563eb",fontSize:10,cursor:"pointer",padding:0}},"reset"):null)
            )
          ),
          // Days + Turns
          R("div",{style:{display:"grid",gridTemplateColumns:"1fr 1fr 1fr 1fr",gap:12,marginBottom:12}},
            [{label:"\u2600 Day Days/Wk",key:"dayDays",color:"#d97706",sel:true},{label:"\u2600 Day Turns",key:"dayTurns",color:"#d97706",step:0.25},{label:"\uD83C\uDF19 Eve Days/Wk",key:"eveDays",color:"#7c3aed",sel:true},{label:"\uD83C\uDF19 Eve Turns",key:"eveTurns",color:"#7c3aed",step:0.25}]
            .map(function(cfg){
              return R("div",{key:cfg.key},
                R("label",{style:{display:"block",fontSize:10,color:cfg.color,letterSpacing:"0.08em",textTransform:"uppercase",marginBottom:5}},cfg.label),
                cfg.sel?R("select",{value:q[cfg.key]||6,onChange:function(e){qi(cfg.key,parseInt(e.target.value,10));},style:IS},[1,2,3,4,5,6,7].map(function(d){return R("option",{key:d,value:d},d+"d");})):
                R("input",{type:"number",defaultValue:q[cfg.key]||0,min:0,step:cfg.step||1,style:IS,onBlur:function(e){qi(cfg.key,parseFloat(e.target.value)||0);}})
              );
            })
          ),
          // AOV
          R("div",{style:{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12,marginBottom:20}},
            [{label:"\u2600 Day AOV (\u00a3/head)",key:"dayAov",color:"#d97706",type:"dayType"},{label:"\uD83C\uDF19 Eve AOV (\u00a3/head)",key:"eveAov",color:"#7c3aed",type:"eveType"}]
            .map(function(cfg){
              var def=CONCEPTS[q[cfg.type]]?CONCEPTS[q[cfg.type]].aov||0:0;
              var val=q[cfg.key]>0?q[cfg.key]:def;
              return R("div",{key:cfg.key},
                R("label",{style:{display:"block",fontSize:10,color:cfg.color,letterSpacing:"0.08em",textTransform:"uppercase",marginBottom:5}},cfg.label),
                R("input",{type:"number",defaultValue:val,min:0,step:0.5,style:IS,onBlur:function(e){qi(cfg.key,parseFloat(e.target.value)||0);}}),
                R("div",{style:{fontSize:10,color:"#404560",marginTop:3}},"Pre-filled from concept")
              );
            })
          ),
          R("button",{onClick:applyQuick,style:{width:"100%",padding:"14px 24px",background:"linear-gradient(135deg,#2563eb,#3b82f6)",border:"1px solid #3a6ab8",borderRadius:8,color:"#1a4a8a",fontSize:14,fontWeight:700,cursor:"pointer"}},"Generate P\u0026L \u2014 adjust all inputs \u2192")
        )
      ):null,

      // FULL INPUTS
      mode==="full"&&tab==="inputs"?R("div",{style:{display:"grid",gridTemplateColumns:"280px 1fr",gap:20}},
        R("div",null,
          R("div",{style:{background:"#ffffff",borderRadius:12,border:"1px solid #d0d4e8",padding:20,marginBottom:16}},
            SH("Venue"),
            IR("Name",null,R("input",{value:inp.name,onChange:function(e){si("name",e.target.value);},style:IS})),
            IR("Opening Month",null,R("select",{value:inp.openMonth,onChange:function(e){si("openMonth",parseInt(e.target.value,10));},style:IS},MONTHS.map(function(m,i){return R("option",{key:m,value:i},m);}))),
            IR("Ramp-up Period",null,R("select",{value:inp.ramp,onChange:function(e){si("ramp",e.target.value);},style:IS},R("option",{value:"0"},"No ramp"),R("option",{value:"3"},"3 months"),R("option",{value:"6"},"6 months"),R("option",{value:"9"},"9 months"))),
            IR("Total Sq Ft","Drives takeout orders",R("input",{type:"number",value:inp.sqft,min:200,step:50,style:IS,onChange:function(e){si("sqft",parseFloat(e.target.value)||1500);}})),
            IR("Restaurant Covers","Same for day and evening",R("input",{type:"number",value:inp.covers||0,min:0,step:5,style:IS,onChange:function(e){setCovers(e.target.value);}})),
            SH("Above-Site Labour"),
            IR("Salary/Month (\u00a3)","Ops mgr, exec chef",NI("aboveSite",500)),
            SH("Other Revenue"),
            IR("Event Revenue/Month (\u00a3)",null,NI("eventRev",500)),
            SH("Shared Overheads"),
            IR("Rent/Month (\u00a3)",null,NI("rent",500)),
            IR("Other Property/Month (\u00a3)","S/C, rates",NI("propOther",100)),
            IR("Opex % of Revenue",null,NI("opexPct",0.5)),
            IR("Marketing %",null,NI("mktPct",0.5)),
            IR("IT %",null,NI("itPct",0.1)),
            IR("Admin & Professional %",null,NI("adminPct",0.5))
          ),
          inp.day.active&&inp.eve.active?R("div",{style:{background:"#ffffff",borderRadius:10,border:"1px solid #d0d4e8",padding:14}},
            R("div",{style:{fontSize:10,color:"#8890aa",letterSpacing:"0.08em",textTransform:"uppercase",marginBottom:8}},"Annual Revenue Split"),
            R("div",{style:{display:"flex",height:8,borderRadius:4,overflow:"hidden",marginBottom:6}},
              R("div",{style:{width:(totals.revenue>0?(totals.dayRev/totals.revenue)*100:50)+"%",background:"#d97706"}}),
              R("div",{style:{flex:1,background:"#7c3aed"}})
            ),
            R("div",{style:{display:"flex",justifyContent:"space-between",fontSize:11,fontFamily:"'DM Mono',monospace"}},
              R("span",{style:{color:"#d97706"}},"\u2600 "+fk(totals.dayRev*1000)+" ("+fp(totals.revenue>0?totals.dayRev/totals.revenue:0)+")"),
              R("span",{style:{color:"#7c3aed"}},"\uD83C\uDF19 "+fk(totals.eveRev*1000)+" ("+fp(totals.revenue>0?totals.eveRev/totals.revenue:0)+")")
            )
          ):null
        ),
        R("div",null,
          R("div",{style:{display:"flex",gap:0,marginBottom:14}},
            [{key:"day",label:"\u2600 Day Shift",color:"#d97706",active:inp.day.active},{key:"evening",label:"\uD83C\uDF19 Evening Shift",color:"#7c3aed",active:inp.eve.active}].map(function(t){
              return R("button",{key:t.key,onClick:function(){setStab(t.key);},style:{padding:"10px 24px",border:"none",borderBottom:"2px solid "+(stab===t.key?t.color:"transparent"),background:"none",color:stab===t.key?t.color:"#8890aa",fontSize:13,fontWeight:stab===t.key?700:400,cursor:"pointer",display:"flex",alignItems:"center",gap:6}},
                t.label,!t.active?R("span",{style:{fontSize:9,background:"#fef2f2",border:"1px solid #dc2626",color:"#dc2626",borderRadius:3,padding:"1px 5px"}},"OFF"):null
              );
            })
          ),
          stab==="day"?ShiftPanel("day","day","#d97706","Day Shift"):null,
          stab==="evening"?ShiftPanel("evening","eve","#7c3aed","Evening Shift"):null
        )
      ):null,

      // P&L MONTHLY
      mode==="full"&&tab==="p&l"?R("div",{style:{overflowX:"auto"}},
        R("div",{style:{marginBottom:12,display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}},
          R("span",{style:{fontSize:12,color:"#8890aa"}},"GBP '000s"),
          R("span",{style:{fontSize:12,fontFamily:"'DM Mono',monospace",color:"#8890aa"}},"| "+inp.name),
          R("span",{style:{fontSize:11,background:"#eef1fb",border:"1px solid #c8cce0",borderRadius:4,padding:"2px 8px",color:"#8890aa"}},"Opens "+MONTHS[inp.openMonth]),
          inp.ramp!=="0"?R("span",{style:{fontSize:11,background:"#fef3c7",border:"1px solid #d97706",borderRadius:4,padding:"2px 8px",color:"#b45309"}},inp.ramp+"mo ramp"):null,
          inp.day.active?R("span",{style:{fontSize:11,background:"#fffbeb",border:"1px solid #e5a84a55",borderRadius:4,padding:"2px 8px",color:"#d97706"}},"\u2600 "+(CONCEPTS[inp.day.type]?CONCEPTS[inp.day.type].label:"")+" \u00b7 "+inp.dayDays+"d \u00b7 "+(inp.day.turns||0)+"x \u00b7 \u00a3"+(inp.day.aov||0)+" AOV"):null,
          inp.eve.active?R("span",{style:{fontSize:11,background:"#e8eaf5",border:"1px solid #7b61ff55",borderRadius:4,padding:"2px 8px",color:"#8b5cf6"}},"\uD83C\uDF19 "+(CONCEPTS[inp.eve.type]?CONCEPTS[inp.eve.type].label:"")+" \u00b7 "+inp.eveDays+"d \u00b7 "+(inp.eve.turns||0)+"x \u00b7 \u00a3"+(inp.eve.aov||0)+" AOV"):null
        ),
        R("table",{style:{width:"100%",borderCollapse:"collapse"}},
          R("thead",null,
            R("tr",{style:{background:"#eef0f7",borderBottom:"2px solid #c8cce0"}},
              R("th",{style:{textAlign:"left",padding:"8px 12px",fontSize:11,color:"#8890aa",fontWeight:600,width:200}},"Line Item"),
              MONTHS.map(function(m){return R("th",{key:m,style:{textAlign:"right",padding:"8px 8px",fontSize:11,color:"#8890aa",fontWeight:600,minWidth:66}},m);}),
              R("th",{style:{textAlign:"right",padding:"8px 8px",fontSize:11,color:"#2563eb",fontWeight:700,borderLeft:"1px solid #c8cce0",minWidth:76}},"Year"),
              R("th",{style:{textAlign:"right",padding:"8px 8px",fontSize:11,color:"#8890aa"}},"Vs Rev")
            ),
            R("tr",{style:{background:"#e8eaf2"}},
              R("td",{style:{padding:"4px 12px",fontSize:11,color:"#8890aa"}},"Covers"),
              monthly.map(function(m,mi){return R("td",{key:mi,style:{textAlign:"right",padding:"4px 8px",fontSize:11,fontFamily:"'DM Mono',monospace",color:"#8890aa"}},m.zero?"-":inp.covers);}),
              R("td",{style:{textAlign:"right",padding:"4px 8px",fontSize:11,fontFamily:"'DM Mono',monospace",color:"#8890aa",borderLeft:"1px solid #c8cce0"}},inp.covers),R("td",null)
            ),
            R("tr",{style:{background:"#e8eaf2",borderBottom:"1px solid #d0d4e8"}},
              R("td",{style:{padding:"4px 12px",fontSize:11,color:"#8890aa"}},"Ramp %"),
              monthly.map(function(m,mi){return R("td",{key:mi,style:{textAlign:"right",padding:"4px 8px",fontSize:11,fontFamily:"'DM Mono',monospace",color:"#b45309"}},m.zero?"-":Math.round(m.ramp*100)+"%");}),
              R("td",{style:{borderLeft:"1px solid #c8cce0"}}),R("td",null)
            )
          ),
          R("tbody",null,
            R("tr",null,R("td",{colSpan:15,style:{padding:"10px 12px 3px",fontSize:10,fontWeight:700,letterSpacing:"0.1em",color:"#2563eb",textTransform:"uppercase"}},"REVENUE")),
            inp.day.active?plRow("  \u2600 Day shift","dayRev"):null,
            inp.eve.active?plRow("  \uD83C\uDF19 Evening shift","eveRev"):null,
            plRow("Total Revenue","revenue",true),
            plRow("Less: Discounts","discAmt"),
            R("tr",null,R("td",{colSpan:15,style:{padding:"10px 12px 3px",fontSize:10,fontWeight:700,letterSpacing:"0.1em",color:"#2563eb",textTransform:"uppercase"}},"COST OF SALES")),
            plRow("Total Cost of Sales","cos",true),
            R("tr",null,R("td",{colSpan:15,style:{padding:"10px 12px 3px",fontSize:10,fontWeight:700,letterSpacing:"0.1em",color:"#0891b2",textTransform:"uppercase"}},"GROSS PROFIT")),
            plRow("Gross Profit","grossProfit",true),
            pctRow("GP %","gpPct"),
            R("tr",null,R("td",{colSpan:15,style:{padding:"10px 12px 3px",fontSize:10,fontWeight:700,letterSpacing:"0.1em",color:"#2563eb",textTransform:"uppercase"}},"WAGES & SALARIES")),
            plRow("Total Wages","wages",true),
            pctRow("Wages %","wpPct"),
            R("tr",{style:{background:"#e0eff8"}},
              R("td",{style:{padding:"6px 12px",fontSize:12,color:"#0891b2",fontWeight:600}},"Shift Profit (GP less labour)"),
              monthly.map(function(m,mi){var v=m.shiftProfit||0;return R("td",{key:mi,style:{padding:"6px 8px",textAlign:"right",fontSize:11,fontFamily:"'DM Mono',monospace",color:v<0?"#dc2626":"#0891b2",fontWeight:600}},m.zero?"-":fmt(v,1));}),
              R("td",{style:{padding:"6px 8px",textAlign:"right",fontSize:11,fontFamily:"'DM Mono',monospace",color:totals.shiftProfit<0?"#dc2626":"#0891b2",fontWeight:700,borderLeft:"1px solid #c8cce0"}},fmt(totals.shiftProfit||0,1)),
              R("td",{style:{padding:"6px 8px",textAlign:"right",fontSize:11,fontFamily:"'DM Mono',monospace",color:"#8890aa"}},fp(totals.spPct||0))
            ),
            pctRow("Shift Profit %","spPct","#0891b2"),
            R("tr",null,R("td",{colSpan:15,style:{padding:"10px 12px 3px",fontSize:10,fontWeight:700,letterSpacing:"0.1em",color:"#2563eb",textTransform:"uppercase"}},"OPERATING COSTS")),
            plRow("Opex","opex"),plRow("Marketing","mkt"),plRow("IT","it"),plRow("Admin & Professional","admin"),plRow("Property (rent + other)","prop"),
            R("tr",{style:{background:"#e8eaf5",borderTop:"2px solid #c8cce0"}},
              R("td",{style:{padding:"9px 12px",fontSize:13,fontWeight:700,color:"#1a1d2e"}},"EBITDA"),
              monthly.map(function(m,mi){return R("td",{key:mi,style:{textAlign:"right",padding:"9px 8px",fontSize:12,fontFamily:"'DM Mono',monospace",fontWeight:700,color:m.ebitda<0?"#dc2626":"#16a34a"}},m.zero?"-":fmt(m.ebitda,1));}),
              R("td",{style:{textAlign:"right",padding:"9px 8px",fontSize:13,fontFamily:"'DM Mono',monospace",fontWeight:700,color:totals.ebitda<0?"#dc2626":"#16a34a",borderLeft:"1px solid #c8cce0"}},fmt(totals.ebitda||0,1)),
              R("td",{style:{textAlign:"right",padding:"9px 8px",fontSize:12,fontFamily:"'DM Mono',monospace",fontWeight:700,color:totals.epPct<0?"#dc2626":"#16a34a"}},fp(totals.epPct||0))
            ),
            pctRow("EBITDA %","epPct")
          )
        )
      ):null,

      // SUMMARY
      mode==="full"&&tab==="summary"?R("div",{style:{display:"grid",gridTemplateColumns:"1fr 1fr",gap:24}},
        R("div",{style:{background:"#ffffff",borderRadius:12,border:"1px solid #d0d4e8",padding:24}},
          R("div",{style:{fontSize:11,fontWeight:700,letterSpacing:"0.12em",color:"#2563eb",textTransform:"uppercase",marginBottom:4}},"Annual KPIs"),
          R("div",{style:{fontSize:11,color:"#8890aa",marginBottom:16}},"Full year at mature trading \u2014 ramp excluded"),
          [{label:"Total Revenue",val:fk(annualised.revenue*1000),color:"#1a4a8a"},{label:"  \u2600 Day",val:fk(annualised.dayRev*1000)+" ("+fp(annualised.revenue>0?annualised.dayRev/annualised.revenue:0)+")",color:"#d97706"},{label:"  \uD83C\uDF19 Evening",val:fk(annualised.eveRev*1000)+" ("+fp(annualised.revenue>0?annualised.eveRev/annualised.revenue:0)+")",color:"#8b5cf6"},{label:"Gross Profit",val:fk(annualised.grossProfit*1000)+" ("+fp(annualised.gpPct)+")",color:"#0891b2"},{label:"Shift Profit",val:fk(annualised.shiftProfit*1000)+" ("+fp(annualised.spPct)+")",color:"#0891b2"},{label:"Total Wages",val:fk(annualised.wages*1000)+" ("+fp(annualised.wpPct)+")",color:"#dc2626"},{label:"Property",val:fk(annualised.prop*1000),color:"#d97706"},{label:"EBITDA",val:fk(annualised.ebitda*1000)+" ("+fp(annualised.epPct)+")",color:annualised.ebitda>=0?"#16a34a":"#dc2626"}]
          .map(function(row){return R("div",{key:row.label,style:{display:"flex",justifyContent:"space-between",alignItems:"baseline",padding:"9px 0",borderBottom:"1px solid #1e2030"}},R("span",{style:{fontSize:13,color:"#8890aa"}},row.label),R("span",{style:{fontSize:14,fontFamily:"'DM Mono',monospace",fontWeight:700,color:row.color}},row.val));})
        ),
        R("div",{style:{background:"#ffffff",borderRadius:12,border:"1px solid #d0d4e8",padding:24}},
          R("div",{style:{fontSize:11,fontWeight:700,letterSpacing:"0.12em",color:"#2563eb",textTransform:"uppercase",marginBottom:20}},"EBITDA by Month"),
          (function(){
            var nz=monthly.filter(function(m){return !m.zero;});
            var mx=Math.max.apply(null,nz.map(function(m){return Math.abs(m.ebitda);}).concat([1]));
            return nz.map(function(m,mi){
              var pos=m.ebitda>=0;
              return R("div",{key:mi,style:{display:"flex",alignItems:"center",gap:10,marginBottom:7}},
                R("div",{style:{width:32,fontSize:11,color:"#8890aa",textAlign:"right",fontFamily:"'DM Mono',monospace"}},m.month),
                R("div",{style:{flex:1,height:18,background:"#eef0f7",borderRadius:3,overflow:"hidden",position:"relative"}},
                  R("div",{style:{position:"absolute",top:0,height:"100%",width:(Math.abs(m.ebitda)/mx*100)+"%",left:pos?"0":"auto",right:pos?"auto":"0",background:pos?"linear-gradient(90deg,#86efac,#16a34a)":"linear-gradient(90deg,#fca5a5,#dc2626)",borderRadius:3}})
                ),
                R("div",{style:{width:56,textAlign:"right",fontSize:11,fontFamily:"'DM Mono',monospace",color:pos?"#16a34a":"#dc2626",fontWeight:600}},fmt(m.ebitda,1))
              );
            });
          })()
        )
      ):null
    ),

    // ── MODAL ──
    modal ? R("div",{style:{position:"fixed",top:0,left:0,right:0,bottom:0,background:"rgba(0,0,0,0.7)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:1000},onClick:function(e){if(e.target===e.currentTarget)setModal(null);}},
      R("div",{style:{background:"#ffffff",border:"1px solid #c8cce0",borderRadius:12,padding:28,maxWidth:620,width:"90%",maxHeight:"80vh",display:"flex",flexDirection:"column"}},
        // Export modal — show text to copy
        modal && modal.body ? R(React.Fragment,null,
          R("div",{style:{fontSize:14,fontWeight:700,color:"#1a1d2e",marginBottom:4}},modal.title),
          R("div",{style:{fontSize:12,color:"#0891b2",marginBottom:10}},modal.hint||""),
          R("textarea",{id:"export-ta",readOnly:true,value:modal.body,onClick:function(e){e.target.select();},style:{display:"block",height:300,background:"#e8eaf2",border:"1px solid #c8cce0",borderRadius:6,color:"#8890aa",padding:12,fontSize:11,fontFamily:"'DM Mono',monospace",width:"100%",boxSizing:"border-box",resize:"none"}}),
          R("div",{style:{display:"flex",gap:8,marginTop:12}},
            R("button",{onClick:function(){
              var ta=document.getElementById("export-ta");
              if(ta){ta.select(); try{document.execCommand("copy"); alert("Copied! Now paste into Excel (Ctrl+V / Cmd+V)");}catch(e){}}
            },style:{background:"#dbeafe",border:"1px solid #3a6ab8",borderRadius:6,color:"#1a4a8a",padding:"8px 20px",fontSize:13,cursor:"pointer",flex:1}},"Copy to Clipboard"),
            R("button",{onClick:function(){setModal(null);},style:{background:"none",border:"1px solid #c8cce0",borderRadius:6,color:"#8890aa",padding:"8px 20px",fontSize:13,cursor:"pointer"}},"Close")
          )
        ) : null,
        // Save slot modal
        modal && modal.type==="save" ? R(React.Fragment,null,
          R("div",{style:{fontSize:14,fontWeight:500,color:"#1a1d2e",marginBottom:4}},"Save scenario"),
          R("div",{style:{fontSize:11,color:"#8890aa",marginBottom:16}},"Give this scenario a name. Same name = overwrites existing."),
          R("input",{id:"save-name-input",type:"text",defaultValue:inp.name||"",placeholder:"e.g. Corner Unit — Option A",style:Object.assign({},IS,{marginBottom:12,fontSize:14})}),
          R("div",{style:{display:"flex",gap:8,marginTop:4}},
            R("button",{onClick:function(){var el=document.getElementById("save-name-input"); if(el)saveSlot(el.value||inp.name||"unnamed");},style:{background:"#dcfce7",border:"1px solid #16a34a",borderRadius:6,color:"#166534",padding:"8px 20px",fontSize:13,cursor:"pointer",flex:1}},"Save"),
            R("button",{onClick:function(){setModal(null);},style:{background:"none",border:"1px solid #c8cce0",borderRadius:6,color:"#8890aa",padding:"8px 20px",fontSize:13,cursor:"pointer"}},"Cancel")
          ),
          savedSlots.length > 0 ? R(React.Fragment,null,
            R("div",{style:{fontSize:10,color:"#8890aa",letterSpacing:"0.08em",textTransform:"uppercase",marginTop:20,marginBottom:8}},"Existing saves"),
            savedSlots.map(function(slot){
              return R("div",{key:slot.id,style:{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"6px 0",borderBottom:"1px solid #dde0ee",fontSize:12,color:"#5a6080"}},
                R("span",null,slot.name),
                R("button",{onClick:function(){deleteSlot(slot.id);},style:{background:"none",border:"none",color:"#dc2626",fontSize:11,cursor:"pointer",padding:"2px 6px"}},"delete")
              );
            })
          ) : null
        ) : null,
        // Load slot modal
        modal && modal.type==="load" ? R(React.Fragment,null,
          R("div",{style:{fontSize:14,fontWeight:500,color:"#1a1d2e",marginBottom:4}},"Load saved scenario"),
          savedSlots.length === 0
            ? R("div",{style:{fontSize:13,color:"#8890aa",padding:"20px 0"}},"No saved scenarios yet. Fill in your inputs and click Save.")
            : R(React.Fragment,null,
                R("div",{style:{fontSize:11,color:"#8890aa",marginBottom:12}},"Click a scenario to load it."),
                savedSlots.map(function(slot){
                  var when = new Date(slot.updated_at).toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric"});
                  return R("button",{key:slot.id,onClick:function(){loadSlot(slot.id);},style:{display:"flex",justifyContent:"space-between",alignItems:"center",width:"100%",textAlign:"left",background:"#f8f9fc",border:"1px solid #c8cce0",borderRadius:6,padding:"10px 14px",fontSize:13,cursor:"pointer",marginBottom:6}},
                    R("span",{style:{fontWeight:500,color:"#1a1d2e"}},slot.name),
                    R("span",{style:{fontSize:11,color:"#8890aa"}},when)
                  );
                })
              ),
          R("button",{onClick:function(){setModal(null);},style:{background:"none",border:"1px solid #c8cce0",borderRadius:6,color:"#8890aa",padding:"8px 20px",fontSize:13,cursor:"pointer",marginTop:12}},"Cancel")
        ) : null
      )
    ) : null
  );
}
