import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url));
const source={
 flutter:readFileSync(path.join(root,'ops/test-v2/Dockerfile.flutter-web'),'utf8'),
 compose:readFileSync(path.join(root,'ops/test-v4/compose.yaml'),'utf8'),
 api:readFileSync(path.join(root,'Dockerfile'),'utf8')
};
const dollar=String.fromCharCode(36);
const expansion=k=>dollar+'{'+k+'}';
function check(f,c,a){
 const last=f.split('FROM nginx:1.27-alpine\n')[1]||'';
 if(!last.includes('ARG CAREPOINT_RELEASE_SHA')||
    !last.includes('LABEL org.opencontainers.image.revision="'+expansion('CAREPOINT_RELEASE_SHA')+'"'))
  throw Error('Flutter final Docker image must carry the exact SHA revision label');
 if(!f.includes('test -n "'+expansion('CAREPOINT_RELEASE_SHA')+'"')||
    !f.includes("grep -Eq '^[0-9a-fA-F]{40}$'"))
  throw Error('Flutter release SHA must be validated during build');
 for(const svc of ['patient-web','doctor-web','provider-web','transport-provider-web']){
  const section=c.split('\n  '+svc+':\n')[1]?.split(/\n  [a-z][a-z0-9-]*:\n|\nnetworks:\n/)[0]||'';
  if(!section.includes('dockerfile: ops/test-v2/Dockerfile.flutter-web')||
     !section.includes('CAREPOINT_RELEASE_SHA: '+expansion('V4_RELEASE_SHA:?V4_RELEASE_SHA is required')))
   throw Error(svc+' must pass required release SHA to the stamped Flutter image');
 }
 for(const stage of ['api','admin']){
  const part=a.split(' AS '+stage+'\n')[1]?.split(/\nFROM /)[0]||'';
  if(!part.includes('org.opencontainers.image.revision="'+(dollar+'RELEASE_SHA')+'"'))
   throw Error('API/Admin '+stage+' image must preserve revision provenance');
 }
}
if(process.argv.length!==3||process.argv[2]!=='--self-test')
 throw Error('Usage: node .ci/v4-oci-image-revision-contract.mjs --self-test');
check(source.flutter,source.compose,source.api);
const invalid=[
 [source.flutter.replace('LABEL org.opencontainers.image.revision=','LABEL org.opencontainers.image.other='),source.compose,source.api],
 [source.flutter,source.compose.replaceAll('CAREPOINT_RELEASE_SHA: '+expansion('V4_RELEASE_SHA:?V4_RELEASE_SHA is required'),'CAREPOINT_RELEASE_SHA: unknown'),source.api],
 [source.flutter,source.compose,source.api.replace('org.opencontainers.image.revision="'+(dollar+'RELEASE_SHA')+'"','org.opencontainers.image.other="'+(dollar+'RELEASE_SHA')+'"')]
];
for(const [i,[f,c,a]] of invalid.entries()){
 let blocked=false;try{check(f,c,a)}catch{blocked=true}
 if(!blocked)throw Error('Tampered provenance setting must be rejected: case '+i);
}
console.log('V4 OCI image provenance PASS: API/Admin + four Flutter images stamped with exact V4 SHA; three tamper checks rejected');
