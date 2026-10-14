export function observeResponse(method,path,status,payload){
 const routes=[['/provider/finance/','provider-finance'],['/clinical/','clinical'],['/billing/','billing'],['/iam/','iam'],['/health/','health']];
 return {method:['GET','POST'].includes(method)?method:'OTHER',category:routes.find(([prefix])=>path.startsWith(prefix))?.[1]||'other',httpStatus:Number.isInteger(status)&&status>=100&&status<=599?status:null,state:['PENDING','SUCCEEDED','FAILED','PAID','REFUNDED','CARE_STARTED'].includes(payload?.status)?payload.status:null};
}
