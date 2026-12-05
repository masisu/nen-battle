const fs=require('fs');const assert=require('assert');
const E=eval('(function(){var module={exports:{}};'+fs.readFileSync(__dirname+'/../src/engine.js','utf8')+';return module.exports})()');
const mk=(a,b)=>{const s=E.newGame(['A','B']);assert(E.setBuild(s,0,a).ok);assert(E.setBuild(s,1,b).ok);return s;};
const turn=(s,x,y)=>{assert(E.submit(s,0,x).ok);assert(E.submit(s,1,y).ok);};
const plain={name:'n',cond:'turn3',eff:'peek',vow:null};
// build validation
assert(!E.evalBuild({cond:'turn3',eff:'kill',vow:null}).ok); assert(!E.evalBuild({cond:'zero',eff:'kill',vow:'once'}).ok);
assert(E.evalBuild({cond:'same',eff:'kill',vow:'kaijo'}).ok); assert(!E.evalBuild({cond:'turn3',eff:'cap',vow:null}).ok);
// damage + simultaneous KO draw
let s=mk(plain,plain); turn(s,{attack:10},{attack:10}); assert.equal(s.players[0].hp,30-10); 
s.players[0].hp=5; s.players[1].hp=5; turn(s,{attack:10},{attack:10}); assert.equal(s.result.winner,-1);
// seal + kaijo vow loss
s=mk({name:'x',cond:'turn3',eff:'triple',vow:'kaijo'},plain); turn(s,{attack:5},{attack:5,guess:{cond:'turn3',eff:'triple'}});
assert.equal(s.result.winner,1,'kaijo loss');
// wrong guess penalty
s=mk(plain,plain); turn(s,{attack:5},{attack:5,guess:{cond:'zero',eff:'kill'}}); assert.equal(s.players[1].pen,2); assert.equal(E.viewFor(s,1).you.avail,8);
// seal without vow, effect cancelled
s=mk({name:'x',cond:'turn3',eff:'nulldmg',vow:null},plain); for(let k=0;k<2;k++) turn(s,{attack:0},{attack:0}); // turn3 pending
turn(s,{attack:0},{attack:0}); assert(s.players[0].nullT>0);
turn(s,{attack:5},{attack:5,guess:{cond:'turn3',eff:'nulldmg'}}); assert(s.players[0].sealed&&s.players[0].nullT===0);
// triple multiplier (explained -> boosted x5)
s=mk({name:'x',cond:'turn3',eff:'triple',vow:null},plain); E.explain(s,0,'turn3','triple'); for(let k=0;k<3;k++) turn(s,{attack:0},{attack:10});
assert.equal(s.players[0].mult,5); const hp1=s.players[1].hp; turn(s,{attack:10},{attack:10}); assert.equal(hp1-s.players[1].hp,50); assert.equal(s.result.winner,0);
// false explanation -> x3
s=mk({name:'x',cond:'turn3',eff:'triple',vow:null},plain); E.explain(s,0,'same','triple'); for(let k=0;k<3;k++) turn(s,{attack:0},{attack:0}); assert.equal(s.players[0].mult,3);
// control + vow def3 clamp
s=mk({name:'x',cond:'turn3',eff:'control',vow:'once'},{name:'y',cond:'turn3',eff:'peek',vow:'def3'}); for(let k=0;k<3;k++) turn(s,{attack:0},{attack:7});
assert(s.players[0].ctrl===1); assert(E.submit(s,1,{attack:null}).ok); assert(E.submit(s,0,{attack:5,forced:0}).ok); assert.equal(s.players[1].history.slice(-1)[0],'7/3');
// cooldown: control once only
// vow def3 tamper => loss
s=mk(plain,{name:'y',cond:'turn3',eff:'peek',vow:'def3'}); turn(s,{attack:5},{attack:2}); assert.equal(s.result.winner,0);
// kill
s=mk({name:'k',cond:'zero',eff:'kill',vow:'kaijo'},plain); turn(s,{attack:0},{attack:0}); assert.equal(s.result.winner,0);
// view leak
const v=JSON.stringify(E.viewFor(mk({name:'SECRET',cond:'zero',eff:'kill',vow:'kaijo'},plain),1)); assert(!v.includes('SECRET')&&!v.includes('kaijo')&&!v.includes('"zero"'));
// rematch
s=mk(plain,plain); s.phase='over'; E.requestRematch(s,0); assert(s.phase==='over'); E.requestRematch(s,1); assert.equal(s.phase,'build');
console.log('unit tests passed');
