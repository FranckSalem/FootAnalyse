import json,glob,os,sys,collections
src=sys.argv[1]; out=sys.argv[2]
leagues=collections.defaultdict(list)
for f in sorted(glob.glob(os.path.join(src,'*/*.json'))):
    code=os.path.basename(f)[:-5]
    try:d=json.load(open(f))
    except Exception:continue
    ms=d.get('matches') or [m for r in d.get('rounds',[]) for m in r.get('matches',[])]
    for m in ms:
        s=m.get('score')
        if not isinstance(s,dict) or 'ht' not in s or 'ft' not in s or not m.get('date'):continue
        ht,ft=s['ht'],s['ft']
        if not(isinstance(ht,list) and isinstance(ft,list) and len(ht)==2 and len(ft)==2):continue
        if ht[0]>ft[0] or ht[1]>ft[1]:continue
        leagues[code].append((m['date'],m['team1'],m['team2'],ht[0],ht[1],ft[0],ft[1]))
rows=[];stats={}
for code,ms in leagues.items():
    ms=sorted(set(ms))
    hist=collections.defaultdict(list)   # team -> list of (date,venue,gf,ga,hf,ha,opp)
    recent=[]
    for (d,h,a,hh,ha,fh,fa) in ms:
        fH=hist[h][-10:][::-1];fA=hist[a][-10:][::-1]
        h2=[x for x in hist[h] if x[6]==a][-8:][::-1]
        if len(fH)>=6 and len(fA)>=6 and len(recent)>=300:
            R=recent[-600:]
            hg=sum(x[0] for x in R)/len(R);ag=sum(x[1] for x in R)/len(R)
            tot=sum(x[0]+x[1] for x in R);h1=sum(x[2] for x in R)/max(tot,1)
            conv=lambda L:[[x[1],x[2],x[3],x[4],x[5]] for x in L]
            rows.append({"l":code,"d":d,"L":[round(hg,3),round(ag,3),round(h1,3)],
              "fH":conv(fH),"fA":conv(fA),
              "h2":[[ 'A' if x[1]=='H' else 'B', x[2],x[3],x[4],x[5]] for x in h2],
              "r":[hh,ha,fh,fa]})
        hist[h].append((d,'H',fh,fa,hh,ha,a));hist[a].append((d,'A',fa,fh,ha,hh,h))
        recent.append((fh,fa,hh+ha))
json.dump(rows,open(out,'w'))
print(len(rows),"matchs",len(leagues),"ligues")
