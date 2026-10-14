// Read complete JSON values from mixed smoke output without trusting text fragments.
export function compositePhases(text) {
 const phases=[];
 for(let start=0;start<text.length;start++) {
  if(text[start]!=='{')continue;
  let depth=0,quoted=false,escaped=false;
  for(let end=start;end<text.length;end++) {
   const c=text[end];
   if(quoted){if(escaped)escaped=false;else if(c==='\\')escaped=true;else if(c==='"')quoted=false;continue;}
   if(c==='"'){quoted=true;continue;}
   if(c==='{')depth++;
   if(c==='}'&&--depth===0){
    try{const value=JSON.parse(text.slice(start,end+1));if(value.status==='passed'&&/^B[1-5]$/.test(value.phase))phases.push(value.phase);}catch{}
    start=end;break;
   }
  }
 }
 return phases;
}
