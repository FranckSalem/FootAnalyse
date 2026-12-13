const {conv,score,rows,E}=require('./eval.js');
const test=rows.filter(r=>r.d>='2019-07-01');
const P={"decay":0.9,"kAtt":10,"kDef":15,"h2hDecay":0.85,"kH2H":25,"kHalf":1e6,"rho":0,"rhoHalf":0.03};
const C=test.map(conv);
const outs=test.map(r=>{const [hh,ha,fh,fa]=r.r;return {h:fh>fa,d:fh===fa,a:fh<fa,o25:fh+fa>2,btts:fh>0&&fa>0,bt1:hh>0&&ha>0,bt2:(fh-hh)>0&&(fa-ha)>0,m2:(fh+fa-hh-ha)>(hh+ha)}});
const preds=C.map(c=>E.predict(c,P).probs);
function cal(name,pk,ok){const b=Array.from({length:10},()=>[0,0,0]);preds.forEach((p,i)=>{const x=p[pk];const k=Math.min(9,Math.floor(x*10));b[k][0]+=x;b[k][1]+=outs[i][ok]?1:0;b[k][2]++});
 console.log(name.padEnd(6),b.filter(x=>x[2]>200).map(x=>`${Math.round(x[0]/x[2]*100)}→${Math.round(x[1]/x[2]*100)}(${x[2]})`).join(' '))}
cal('1','1','h');cal('N','N','d');cal('2','2','a');cal('o25','o25','o25');cal('btts','btts','btts');cal('bt1','bt1','bt1');cal('bt2','bt2','bt2');cal('more2','more2','m2');
// avec / sans confrontations
for(const k of [1e6,25,10]){let i=0;const s=score(test.filter(r=>r.h2.length>=3),r=>E.predict(conv(r),{...P,kH2H:k}).probs);console.log('kH2H',k,s.total.toFixed(4),'x12',s.x12.toFixed(4),'o25',s.o25.toFixed(4))}
