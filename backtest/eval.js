const E=require(process.env.ENGINE||__dirname+'/../app/src/main/assets/engine.js');
const rows=require(process.env.ROWS||__dirname+'/rows.json');
const mode=process.argv[3]||'report';
function conv(r){
  const f=L=>L.map(x=>({venue:x[0],ft:[x[1],x[2]],ht:[x[3],x[4]]}));
  return {venue:"A",league:{home:r.L[0],away:r.L[1],h1:r.L[2]},formA:f(r.fH),formB:f(r.fA),
    h2h:r.h2.map(x=>({venue:x[0],ft:[x[1],x[2]],ht:[x[3],x[4]]}))};
}
function outcomes(r){const [hh,ha,fh,fa]=r.r,a2=fh-hh,b2=fa-ha,t1=hh+ha,t2=a2+b2;
  return {x12:fh>fa?0:fh===fa?1:2,o25:fh+fa>2,btts:fh>0&&fa>0,bt1:hh>0&&ha>0,bt2:a2>0&&b2>0,h1o05:t1>0,h2o05:t2>0,more:t1>t2?0:t1===t2?2:1};}
// ancien modèle (H2H seulement), identique à l'appli actuelle
function pois(l,k){let p=Math.exp(-l);for(let i=1;i<=k;i++)p*=l/i;return p}
function oldModel(r){
  const v=r.h2.map((x,i)=>({a1:x[3],b1:x[4],a2:x[1]-x[3],b2:x[2]-x[4],A:x[1],B:x[2],w:Math.pow(0.85,i)}));
  const n=v.length,W=v.reduce((s,x)=>s+x.w,0),sum=f=>v.reduce((s,x)=>s+x.w*f(x),0),K=3;
  const sh=(t,p)=>(t+K*p)/(W+K);
  const lA1=sh(sum(x=>x.a1),.55),lB1=sh(sum(x=>x.b1),.55),lA2=sh(sum(x=>x.a2),.72),lB2=sh(sum(x=>x.b2),.72);
  const sc=l=>1-Math.exp(-l),LA=lA1+lA2,LB=lB1+lB2,L1=lA1+lB1,L2=lA2+lB2;
  const M={bt1:sc(lA1)*sc(lB1),bt2:sc(lA2)*sc(lB2),btts:sc(LA)*sc(LB),p1:0,pN:0,p2:0,o25:0,m1:0,m2:0,eq:0};
  for(let i=0;i<=10;i++)for(let j=0;j<=10;j++){const p=pois(LA,i)*pois(LB,j);if(i>j)M.p1+=p;else if(i<j)M.p2+=p;else M.pN+=p;if(i+j>2)M.o25+=p;
    const q=pois(L1,i)*pois(L2,j);if(i>j)M.m1+=q;else if(j>i)M.m2+=q;else M.eq+=q}
  const wE=n/(n+5),emp=f=>W?sum(x=>f(x)?1:0)/W:0,bl=(m,f)=>n?wE*emp(f)+(1-wE)*m:m;
  return {"1":bl(M.p1,x=>x.A>x.B),"N":bl(M.pN,x=>x.A===x.B),"2":bl(M.p2,x=>x.A<x.B),o25:bl(M.o25,x=>x.A+x.B>2),btts:bl(M.btts,x=>x.A&&x.B),
    bt1:bl(M.bt1,x=>x.a1&&x.b1),bt2:bl(M.bt2,x=>x.a2&&x.b2),h1o05:bl(1-Math.exp(-L1),x=>x.a1+x.b1>0),h2o05:bl(1-Math.exp(-L2),x=>x.a2+x.b2>0),
    more1:bl(M.m1,x=>x.a1+x.b1>x.a2+x.b2),more2:bl(M.m2,x=>x.a2+x.b2>x.a1+x.b1),eq:bl(M.eq,x=>x.a1+x.b1===x.a2+x.b2)};
}
const cl=p=>Math.min(1-1e-6,Math.max(1e-6,p));
function score(list,getP){
  const acc={x12:0,o25:0,btts:0,bt1:0,bt2:0,h1o05:0,h2o05:0,more:0},br={x12:0,o25:0,btts:0,bt1:0,bt2:0,more:0},cal=[];
  for(const r of list){const P=getP(r),o=outcomes(r);
    const p3=[P["1"],P["N"],P["2"]];acc.x12-=Math.log(cl(p3[o.x12]));
    br.x12+=p3.reduce((s,p,i)=>s+(p-(i===o.x12?1:0))**2,0);
    for(const k of ["o25","btts","bt1","bt2","h1o05","h2o05"]){const p=P[k];acc[k]-=Math.log(cl(o[k]?p:1-p));if(br[k]!==undefined)br[k]+=(p-(o[k]?1:0))**2;cal.push([p,o[k]?1:0])}
    const pm=[P.more1,P.more2,P.eq];acc.more-=Math.log(cl(pm[o.more]/(pm[0]+pm[1]+pm[2])));
    cal.push([P["1"],o.x12===0?1:0],[P["2"],o.x12===2?1:0],[P["N"],o.x12===1?1:0]);
  }
  const n=list.length,res={n};for(const k in acc)res[k]=acc[k]/n;for(const k in br)res["brier_"+k]=br[k]/n;
  res.total=["x12","o25","btts","bt1","bt2","more"].reduce((s,k)=>s+res[k],0);
  // calibration par tranches de 10 %
  const bins=Array.from({length:10},()=>[0,0,0]);for(const [p,y] of cal){const b=Math.min(9,Math.floor(p*10));bins[b][0]+=p;bins[b][1]+=y;bins[b][2]++}
  res.cal=bins.map(b=>b[2]?[+(b[0]/b[2]).toFixed(3),+(b[1]/b[2]).toFixed(3),b[2]]:null);
  return res;
}
module.exports={conv,score,oldModel,rows,E};
if(require.main===module){
  const train=rows.filter(r=>r.d<'2019-07-01'),test=rows.filter(r=>r.d>='2019-07-01');
  console.log('train',train.length,'test',test.length);
  const P=process.argv[2]?JSON.parse(process.argv[2]):{};
  const sets={test};
  for(const [nm,L] of Object.entries(sets)){
    const nw=score(L,r=>E.predict(conv(r),P).probs);
    const base=score(L,r=>{const c=conv(r);c.formA=[];c.formB=[];c.h2h=[];return E.predict(c,P).probs});
    const h2=L.filter(r=>r.h2.length>=3);
    const oldH=score(h2,oldModel),nwH=score(h2,r=>E.predict(conv(r),P).probs);
    const f=o=>JSON.stringify(Object.fromEntries(Object.entries(o).filter(([k])=>k!=='cal').map(([k,v])=>[k,+v.toFixed?+v.toFixed(4):v])));
    console.log(nm,'\n league-only',f(base),'\n new        ',f(nw),'\n [h2h>=3] old',f(oldH),'\n [h2h>=3] new',f(nwH));
    console.log(' calibration new', JSON.stringify(nw.cal));
  }
}
