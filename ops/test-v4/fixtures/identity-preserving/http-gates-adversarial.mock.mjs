/**
 * No-network transport shim, only loaded by the adversarial contract runner.
 * All requests are intercepted; unexpected routes throw instead of egressing.
 */
const scenario = process.env.CAREPOINT_UAT_MOCK_SCENARIO || 'baseline';
const response = (status, body = {}) => new Response(JSON.stringify(body), {
  status, headers: {'content-type':'application/json'},
});
let taskStatus='PENDING';
let unexpectedRequests=0;
const tasks=()=>[
  {code:'PREPARE_QUESTIONS',status:'PENDING',required:false},
  {code:'REVIEW_DOCUMENTS',status:'PENDING',required:false},
  {code:'UPDATE_MEASUREMENTS',status:'PENDING',required:false},
  {code:'DEVICE_CHECK',status:taskStatus,required:true},
];
globalThis.fetch=async (url,options={})=>{
  const path=new URL(url).pathname;
  const token=options.headers?.authorization ?? options.headers?.Authorization;
  if(path==='/api/v1/health/ready'){
    return response(200,{
      release:{sha:scenario==='stale_sha'?'7a8bb2464f79132ea3131abe0025599ef41a9405':'0f97c912040a8a82536c7335afea8a587db2ac0d'},
      dependencies:{postgres:scenario!=='pg_down',redis:scenario!=='redis_down'},
    });
  }
  if(path==='/api/v1/iam/login' && options.method==='POST'){
    const body=JSON.parse(options.body);
    const actor=body.email?.includes('pilot.patient.a@')?'a':'b';
    return response(201,{accessToken:'mock-token-'+actor+'-enough-characters'});
  }
  if(path==='/api/v1/patient/appointments/uat-tele-test-01/prep/DEVICE_CHECK'){
    if(!token) return response(401);
    if(scenario==='accepted_waiver'){
      taskStatus='NOT_APPLICABLE';return response(200,{tasks:tasks()});
    }
    if(scenario==='mutated_on_400') taskStatus='NOT_APPLICABLE';
    return response(400,{error:'Mandatory task cannot be waived'});
  }
  if(path==='/api/v1/patient/appointments/uat-tele-test-01/prep'){
    if(!token) return response(401);
    if(token.includes('mock-token-b')){
      return response(scenario==='cross_patient_leak'?200:404,scenario==='cross_patient_leak'?{tasks:tasks()}:{});
    }
    const list=scenario==='missing_device'?tasks().filter(t=>t.code!=='DEVICE_CHECK'):tasks();
    return response(200,{tasks:list,readiness:{ready:scenario==='premature_readiness'}});
  }
  if(path.startsWith('/api/v1/') && (path.includes('/patient/') || path.includes('/provider/') || path.includes('/clinical-orders/'))){
    return response(scenario==='anonymous_leak'&&path.endsWith('/clinical-orders/me')?200:401);
  }
  unexpectedRequests++;
  throw new Error('Unexpected UAT mock route, denied without external network');
};
process.on('exit',()=>{
  if(unexpectedRequests>0)process.exitCode=55;
});
