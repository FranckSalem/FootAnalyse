const {conv,score,rows,E}=require('./eval.js');
const train=rows.filter(r=>r.d<'2019-07-01');
const sub=train.filter((r,i)=>i%2===0);
const C=sub.map(conv);
let P={...E.PARAMS,"decay":0.95,"kAtt":15,"kDef":15,"h2hDecay":1,"kH2H":25,"kHalf":1e6,"rho":0,"rhoHalf":0.03,"gamma":1.4,"tau":0.4};
const obj=p=>{const s=score(sub,(r)=>null);return s};
function evalP(p){let i=0;return score(sub,()=>E.predict(C[i++],p).probs).total}
let best=evalP(P);console.log('start',best.toFixed(5));
const grid={tau:[0,0.15,0.25,0.3,0.4,0.5],gamma:[1.3,1.4,1.5,1.6,1.7,1.9],kAtt:[8,10,12,15,20,30],kDef:[8,10,12,15,20,30],decay:[0.9,0.93,0.95,0.97,1],kH2H:[15,25,40],rhoHalf:[0,0.03,0.06]};
for(let pass=0;pass<2;pass++)for(const k in grid){let bv=P[k];for(const v of grid[k]){if(v===P[k])continue;const t=evalP({...P,[k]:v});if(t<best-1e-6){best=t;bv=v}}P[k]=bv;console.log(pass,k,bv,best.toFixed(5))}
console.log(JSON.stringify(P));
