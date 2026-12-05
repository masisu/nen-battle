const fs=require('fs');
const src=fs.readFileSync(__dirname+'/../src/engine.js','utf8');
const E=eval('(function(){var module={exports:{}};'+src+';return module.exports})()');
function mulberry(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const stats={win0:0,win1:0,draw:0,turns:0,reasons:{},effTrig:{},n:0};
const N=+process.argv[2]||3000;
for(let g=0;g<N;g++){
  const rng=mulberry(g+1);
  const st=E.newGame(['A','B']);
  for(const i of [0,1]) {const r=E.setBuild(st,i,E.cpuBuild(rng,{level:i})); if(!r.ok) throw new Error(r.error);}
  let guard=0;
  while(st.phase==='battle'){
    if(++guard>100) throw new Error('loop');
    for(const i of [0,1]){
      const act=E.cpuAct(st,i,rng,i);
      if(act.explain){const r=E.explain(st,i,act.explain.cond,act.explain.eff); if(!r.ok) throw new Error(r.error);}
      const r=E.submit(st,i,act.submit); if(!r.ok) throw new Error(r.error+JSON.stringify(act.submit));
    }
    for(const p of st.players){ if(p.cap<E.CFG.AURA_MIN) throw new Error('cap'); }
  }
  const w=st.result.winner; if(w===0)stats.win0++;else if(w===1)stats.win1++;else stats.draw++;
  stats.turns+=st.turn; stats.n++;
  stats.reasons[st.result.reason]=(stats.reasons[st.result.reason]||0)+1;
  for(const p of st.players){const k=p.ability.eff+(p.ability.vow?'+'+p.ability.vow:'');stats.effTrig[k]=stats.effTrig[k]||{w:0,n:0};}
  st.players.forEach((p,i)=>{const k=p.ability.eff;stats.effTrig[k+(p.ability.vow?'+'+p.ability.vow:'')].n++; if(w===i)stats.effTrig[k+(p.ability.vow?'+'+p.ability.vow:'')].w++;});
  // view leak check
  const v=E.viewFor(st,0); 
}
stats.avgTurns=stats.turns/stats.n; console.log(JSON.stringify(stats,null,1));
const t={};Object.entries(stats.effTrig).forEach(([k,v])=>t[k]=(v.w/v.n).toFixed(2)+' ('+v.n+')');console.log(t);
