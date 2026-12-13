const {conv,score,oldModel,rows,E}=require('./eval.js');
const test=rows.filter(r=>r.d>='2019-07-01');
const seasons=[...new Set(test.map(r=>r.d.slice(0,4)))].sort();
function hits(list,getP){let x12=0,o25=0,btts=0,bt2=0,more=0,n=list.length;let hi=[0,0];
 for(const r of list){const P=getP(r),[hh,ha,fh,fa]=r.r,t1=hh+ha,t2=fh+fa-t1;
  const best=[["1",fh>fa],["N",fh===fa],["2",fh<fa]].sort((a,b)=>P[b[0]]-P[a[0]])[0];if(best[1])x12++;
  if((P.o25>=.5)===(fh+fa>2))o25++;if((P.btts>=.5)===(fh>0&&fa>0))btts++;if((P.bt2>=.5)===((fh-hh)>0&&(fa-ha)>0))bt2++;
  const m=[["more1",t1>t2],["more2",t2>t1],["eq",t1===t2]].sort((a,b)=>P[b[0]]-P[a[0]])[0];if(m[1])more++;
  for(const k of ["1","2","o25","u25","btts","h1o05","h2o05","1N","N2"]){if(P[k]>=0.7){hi[1]++;const ok={"1":fh>fa,"2":fh<fa,o25:fh+fa>2,u25:fh+fa<3,btts:fh>0&&fa>0,h1o05:t1>0,h2o05:t2>0,"1N":fh>=fa,"N2":fh<=fa}[k];if(ok)hi[0]++}}}
 const f=v=>(100*v/n).toFixed(1);return {n,x12:f(x12),o25:f(o25),btts:f(btts),bt2:f(bt2),more:f(more),p70:(100*hi[0]/hi[1]).toFixed(1),n70:hi[1]};}
console.log('periode',test[0].d,test[test.length-1].d,'ligues',new Set(test.map(r=>r.l)).size);
const h2=test.filter(r=>r.h2.length>=3);
console.log('NEW all',JSON.stringify(hits(test,r=>E.predict(conv(r)).probs)));
console.log('NEW h2h3',JSON.stringify(hits(h2,r=>E.predict(conv(r)).probs)));
console.log('OLD h2h3',JSON.stringify(hits(h2,oldModel)));
const s=score(test,r=>E.predict(conv(r)).probs);console.log('score',s.x12.toFixed(4),s.o25.toFixed(4),s.total.toFixed(4));
