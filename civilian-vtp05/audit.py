import csv,json,math,hashlib
from pathlib import Path
import numpy as np
from scipy.integrate import solve_ivp
from scipy.interpolate import PchipInterpolator
p=Path(__file__).parent
M=json.loads((p/'model.json').read_text()); S=json.loads((p/'simulation.json').read_text());P=M['protocol'];L=P['numeric'];g,rho,area=[M['constants'][x] for x in ['g','rho','S']];knots=np.array(M['knots']);f=PchipInterpolator(knots[:,0],knots[:,1],extrapolate=False)
checks=[];metrics={};data={}
def check(id,ok,detail=None):checks.append(dict(id=id,status='PASS' if ok else 'FAIL',detail=detail))
for row in csv.DictReader((p/'dynamic-flight.csv').open()):data.setdefault(row['case'],[]).append([float(row[k]) for k in ['t_s','x_m','z_m','vx_ground_mps','vz_mps','tas_mps','energy_j']])
for a in S['runs']:
 name=a['name'];m,cl,wind=a['m'],a['cl'],a['wind'];cd=float(f(cl));x,z=a['start']['r'][0],a['start']['r'][2];u=a['start']['v'][0]-wind;w=a['start']['v'][2];v=math.hypot(u,w);ga=math.atan2(w,u)
 def ode(t,y):
  x,z,v,ga=y;q=.5*rho*area*v*v;return [v*math.cos(ga)+wind,v*math.sin(ga),-q*cd/m-g*math.sin(ga),(q*cl/m-g*math.cos(ga))/v]
 sol=solve_ivp(ode,(0,a['duration']),[x,z,v,ga],rtol=1e-11,atol=1e-12,method='DOP853',dense_output=True);assert sol.success
 def cart(y):
  x,z,v,ga=y;return np.array([x,z,v*np.cos(ga)+wind,v*np.sin(ga)])
 end=np.array([a['final']['r'][0],a['final']['r'][2],a['final']['v'][0],a['final']['v'][2]]);err=end-cart(sol.y[:,-1]);pos=float(np.linalg.norm(err[:2]));vel=float(np.linalg.norm(err[2:]));d=dict(positionErrorM=pos,velocityErrorMps=vel)
 if name in data:
  rows=np.array(data[name]);err=rows[:,1:5]-cart(sol.sol(rows[:,0])).T;d.update(maxTracePositionErrorM=float(np.max(np.linalg.norm(err[:,:2],axis=1))),maxTraceVelocityErrorMps=float(np.max(np.linalg.norm(err[:,2:],axis=1)))); check(name+'_trace',len(rows)==a['duration']*10+1 and np.all(np.isfinite(rows)) and np.max(np.abs(np.diff(rows[:,0])-.1))<1e-10 and d['maxTracePositionErrorM']<L['tracePositionM'] and d['maxTraceVelocityErrorMps']<L['traceVelocityMps'],d)
 metrics[name]=d;check(name+'_energy',a['energyResidual']<L['energyResidualRelative'] and a['maxEnergyIncrease']<L['maxEnergyIncreaseJ'],dict(residual=a['energyResidual'],maxIncrease=a['maxEnergyIncrease']));check(name+'_clock',a['ticks']==a['duration']*a['hz'] and a['dropped']==0)
 if name.startswith('polar_'):
  _,mass,speed=name.split('_');r=next(r for r in M['rows'] if r['m']==int(mass) and r['speed']==float(speed));actual=-a['final']['v'][2];check(name+'_steady_prediction',abs(actual-r['predicted']['sink'])<1e-8,dict(dynamicSinkMps=actual,polarPredictionMps=r['predicted']['sink']))
check('trace_hash',hashlib.sha256((p/'dynamic-flight.csv').read_bytes()).hexdigest()==S['traceSHA256'])
a,b=[next(x for x in S['runs'] if x['name']==name) for name in ['transient120','transientWind']]; check('wind_translation',abs(b['final']['r'][0]-a['final']['r'][0]-300)<L['windPositionM'] and abs(b['final']['r'][2]-a['final']['r'][2])<L['windPositionM'])
a,b,c=[metrics[x]['positionErrorM'] for x in ['transient60','transient120','transient240']];check('convergence',min(a/b,b/c)>L['convergenceFactorMinimum'],[a/b,b/c]);groups={}
for mass in [470,570]:
 rows=[r for r in M['rows'] if r['m']==mass and r['split']=='holdout'];e=[r for r in rows if r['predicted'] is not None];groups[str(mass)]=dict(total=len(rows),passCount=sum(r['status']=='PASS' for r in rows),failCount=sum(r['status']=='FAIL' for r in rows),unevaluable=sum(r['status']=='NOT_EVALUABLE' for r in rows),rms=float(np.sqrt(np.mean([r['error']**2 for r in e]))),baselineRms=float(np.sqrt(np.mean([(r['baselineSink']-r['sink'])**2 for r in e]))),maxAbsError=max(abs(r['error']) for r in e));
 check('group_rms_'+str(mass),groups[str(mass)]['rms']<=.08,groups[str(mass)])
failed=[x for x in checks if x['status']=='FAIL'];polar_hold=any(r['status'] in ['FAIL','NOT_EVALUABLE'] for r in M['rows']);out=dict(scope=M['protocol']['scope'],numericPass=len(checks)-len(failed),numericFail=len(failed),checks=checks,metrics=metrics,polarGroups=groups,polarRows=M['rows'],diagnostic=M['diagnostic'],samples=S['samples'],ticks=S['ticks'],runs=len(S['runs']),verdict='HOLD' if failed or polar_hold else 'GO_LIMITED_POLAR_SCREEN_ONLY',polarHold=polar_hold,protocolSHA256=hashlib.sha256((p/'protocol.json').read_bytes()).hexdigest());(p/'audit-report.json').write_text(json.dumps(out,indent=2)+'\n');print(json.dumps({k:out[k] for k in ['numericPass','numericFail','polarGroups','diagnostic','samples','ticks','runs','verdict']},indent=2));print('numeric failures',failed);print('max sampled errors',max(d.get('maxTracePositionErrorM',0) for d in metrics.values()),max(d.get('maxTraceVelocityErrorMps',0) for d in metrics.values()));raise SystemExit(2 if out['verdict']=='HOLD' else 0)
