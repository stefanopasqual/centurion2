import csv,json,math,hashlib
from pathlib import Path
import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.optimize import brentq
p=Path(__file__).parent
protocol=json.loads((p/'protocol.json').read_text()); assert hashlib.sha256((p/'protocol.json').read_bytes()).hexdigest()==(p/'protocol.sha256').read_text().split()[0]
source=(p/'polar-source.csv').read_bytes().replace(b'\n',b'\r\n'); assert hashlib.sha1(b'blob '+str(len(source)).encode()+b'\0'+source).hexdigest()==protocol['sourceGitBlob']
rows=[dict(m=int(r['mass_kg']),speed=float(r['speed_kmh']),sink=float(r['sink_m_s'])) for r in csv.DictReader((p/'polar-source.csv').open())]
g,rho,S=9.80665,1.225,17.95
train=[r for i,r in enumerate(rows) if r['m']==470 and (i%2==0 or i==17)]
assert len(train)==10
for r in rows:r['split']='calibration' if r in train else 'holdout'
def polar_point(r):
 v=r['speed']/3.6; w=r['sink']; q=.5*rho*S*v*v; mg=r['m']*g
 return mg*math.sqrt(1-(w/v)**2)/q, mg*w/v/q
knots=np.array(sorted(map(polar_point,train)))
f=PchipInterpolator(knots[:,0],knots[:,1],extrapolate=False)
lo,hi=knots[0,0],knots[-1,0]
def equilibrium(m,cl,cd):
 v=math.sqrt(2*m*g/(rho*S*math.hypot(cl,cd))); return v*3.6,v*cd/math.hypot(cl,cd)
def predict(m,speed,fun,a,b):
 vl=equilibrium(m,a,float(fun(a)))[0];vh=equilibrium(m,b,float(fun(b)))[0]
 if speed<vh-1e-9 or speed>vl+1e-9:return None
 if abs(speed-vh)<1e-9:cl=b
 elif abs(speed-vl)<1e-9:cl=a
 else:cl=brentq(lambda cl:equilibrium(m,cl,float(fun(cl)))[0]-speed,a,b,xtol=1e-14)
 cd=float(fun(cl));_,w=equilibrium(m,cl,cd)
 return dict(cl=cl,cd=cd,sink=w)
# Baseline v0.4; compare exactly the same evaluable points, no tuning.
prev=json.loads((p/'baseline-v04.json').read_text()); cd0,k=prev['CD0'],prev['k']
for r in rows:
 pred=predict(r['m'],r['speed'],f,lo,hi); base=predict(r['m'],r['speed'],lambda c:cd0+k*c*c,.01,3.)
 r.update(predicted=pred,baselineSink=None if base is None else base['sink'])
 r['error']=None if pred is None else pred['sink']-r['sink'];r['limit']=max(.05,.05*r['sink'])
 r['status']='CALIBRATION' if r['split']=='calibration' else ('NOT_EVALUABLE' if pred is None else 'PASS' if abs(r['error'])<=r['limit'] else 'FAIL')
# Domain integrity and monotonic airspeed mapping, independently of heldout results.
cl=np.linspace(lo,hi,10001);cd=f(cl);v=np.array([equilibrium(470,a,b)[0] for a,b in zip(cl,cd)])
assert np.all(cd>0) and np.all(np.diff(v)<0)
# The old minima are diagnostic. Report boundary minima without claiming the true extremum.
diagnostic=[]
for m,speed,ref in [(469,76,.68),(563,82,.75)]:
 vals=np.array([equilibrium(m,a,b) for a,b in zip(cl,cd)]);i=int(vals[:,1].argmin());at=predict(m,speed,f,lo,hi)
 diagnostic.append(dict(m=m,priorReferenceSpeedKmh=speed,priorReferenceSinkMps=ref,minimumWithinModelSpeedKmh=float(vals[i,0]),minimumWithinModelSinkMps=float(vals[i,1]),minimumAtBoundary=i in [0,len(cl)-1],sinkAtReferenceSpeedMps=at['sink'] if at else None))
report=dict(protocol=protocol,knots=knots.tolist(),pchipCoefficients=f.c.tolist(),constants=dict(g=g,rho=rho,S=S),rows=rows,diagnostic=diagnostic)
(p/'model.json').write_text(json.dumps(report,indent=2)+'\n')
for mass in [470,570]:
 R=[r for r in rows if r['m']==mass and r['split']=='holdout']; E=[r for r in R if r['predicted'] is not None]
 print(mass,len(E),len(R),[(r['speed'],r['status'],r['error']) for r in R]);print('rms',np.sqrt(np.mean([r['error']**2 for r in E])),'baseline',np.sqrt(np.mean([(r['baselineSink']-r['sink'])**2 for r in E])))
print(diagnostic)
