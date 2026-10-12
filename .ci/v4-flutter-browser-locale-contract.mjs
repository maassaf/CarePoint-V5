import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import vm from 'node:vm';

if(process.argv.length!==3||process.argv[2]!=='--self-test')
 throw Error('Usage: node .ci/v4-flutter-browser-locale-contract.mjs --self-test');

const root=fileURLToPath(new URL('../',import.meta.url));
const script=readFileSync(join(root,'packages/mobile_core/web/browser_locale_guard.js'),'utf8');
const docker=readFileSync(join(root,'ops/test-v2/Dockerfile.flutter-web'),'utf8');
if(!docker.includes('cp /workspace/packages/mobile_core/web/browser_locale_guard.js /out/browser_locale_guard.js'))
 throw Error('Final Flutter web build must include browser locale guard');

for(const app of ['patient-mobile','doctor-mobile','provider-mobile','transport-provider-mobile']){
 const html=readFileSync(join(root,'apps',app,'web/index.html'),'utf8');
 const guard=html.indexOf('<script src="browser_locale_guard.js"></script>');
 const bootstrap=html.indexOf('<script src="flutter_bootstrap.js" async></script>');
 if(guard<0||bootstrap<0||guard>=bootstrap)
  throw Error('Browser locale must be guarded synchronously BEFORE Flutter bootstrap: '+app);
}
let checked=0;
for(const [input,langs,expected,expectedList,needsPatch] of [
 ['en-US@posix',['en-US@posix'],'en-US',['en-US'],true],
 ['es_ES@euro',['es_ES@euro'],'es-ES',['es-ES'],true],
 ['ar_SA.UTF-8',['ar_SA.UTF-8'],'ar-SA',['ar-SA'],true],
 ['fr_FR.UTF-8',['fr_FR.UTF-8'],'fr-FR',['fr-FR'],true],
 ['es_ES.UTF-8',['es_ES.UTF-8'],'es-ES',['es-ES'],true],
 ['en-US',['en-US','fr-FR'],'en-US',['en-US','fr-FR'],false],
 ['es-ES',['es-ES','en-US'],'es-ES',['es-ES','en-US'],false],
 ['fr-FR',['fr-FR'],'fr-FR',['fr-FR'],false],
 ['ar-LB',['ar-LB','en-US'],'ar-LB',['ar-LB','en-US'],false],
 ['xx-INVALID-@',['xx-INVALID-@'],'en-US',['en-US'],true]
 ]){
 const nav={language:input,languages:langs};
 const context=vm.createContext({navigator:nav,Intl,Object});
 vm.runInContext(script,context,{filename:'browser_locale_guard.js',timeout:1500});
 const got=Array.from(nav.languages);
 if(nav.language!==expected||JSON.stringify(got)!==JSON.stringify(expectedList))
  throw Error('Incorrect normalized locale: '+input+' got '+JSON.stringify({language:nav.language,langs:got}));
 const patched=typeof Object.getOwnPropertyDescriptor(nav,'language')?.get==='function';
 if(patched!==needsPatch)throw Error('Valid locales must not be modified: '+input);
 checked++;
}
console.log('V4_FLUTTER_BROWSER_LOCALE_GUARD_PASS='+checked+'/10; all 4 Flutter portals include synchronous guard');
