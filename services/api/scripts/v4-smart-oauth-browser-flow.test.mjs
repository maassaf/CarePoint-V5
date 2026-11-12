// SMART OAuth/OIDC protocol workflow across actual candidate services.
// Ephemeral RedisSecurityService uses its documented in-memory development lane;
// synthetic patient directory and native identity boundary, no external network.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {createHash,createPublicKey,randomBytes,verify} from 'node:crypto';
import vm from 'node:vm';
import test from 'node:test';
const require=createRequire(import.meta.url);
const ts=require(process.env.TYPESCRIPT_PATH || 'typescript');
const src=r=>fileURLToPath(new URL(r,import.meta.url));
const common=require(process.env.CP_NEST_COMMON_PATH||'@nestjs/common');
const identity=await import(process.env.CP_IDENTITY_URL||'@carepoint/identity');
function load(relative,imports={}){
 const filename=src(relative),mod={exports:{}};
 const compiled=ts.transpileModule(readFileSync(filename,'utf8'),{fileName:filename,reportDiagnostics:true,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,experimentalDecorators:true}});
 assert.deepEqual((compiled.diagnostics||[]).filter(x=>x.category===ts.DiagnosticCategory.Error),[]);
 vm.runInThisContext(`(function(require,module,exports){\n${compiled.outputText}\n})`,{filename})(name=>{
  if(!Object.hasOwn(imports,name))throw Error('Unexpected SMART import '+name);return imports[name];
 },mod,mod.exports);
 return mod.exports;
}
const redisTypes=load('../src/infrastructure/redis/redis-security.module.ts',{
 '@nestjs/common':common,'node:crypto':require('node:crypto'),'ioredis':class {},'./redis-production-config':{redisRuntimeConnection:()=>null},
});
const configTypes=load('../src/security/smart-configuration.service.ts',{'@nestjs/common':common});
const tokenTypes=load('../src/security/smart-token.service.ts',{'@nestjs/common':common,'@carepoint/identity':identity});
const grantTypes=load('../src/modules/smart/smart-public-grant-policy.ts',{'@nestjs/common':common});
const oidcTypes=load('../src/modules/smart/smart-oidc.service.ts',{'@nestjs/common':common,'node:crypto':require('node:crypto')});
const oauthTypes=load('../src/modules/smart/smart-oauth.service.ts',{
 '@nestjs/common':common,'node:crypto':require('node:crypto'),'@carepoint/identity':identity,
 './smart-public-grant-policy':grantTypes,
});
const browserTypes=load('../src/modules/smart/smart-browser.service.ts',{'@nestjs/common':common,'@carepoint/identity':identity});
const verifier='dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
const challenge=createHash('sha256').update(verifier).digest('base64url');
const clientId='synthetic-standalone-client',callback='https://client.example/callback';
const patientId='synthetic-patient',userId='synthetic-user';
const scopes=['launch/patient','patient/Observation.s','offline_access','openid','fhirUser'];
const backendScope='system/Observation.s';
const required={resourceType:'Observation',interaction:'s'};
function fixture(){
 const events=[];
 const config=new configTypes.SmartConfigurationService();
 // Configure only the in-process synthetic instance. Never alter process-wide
 // env or system Redis. A registered public client is the sole trust root.
 config.clients.set(clientId,{clientId,name:'Synthetic client',redirectUris:[callback],allowedScopes:scopes});
 config.issuer='https://carepoint.example/api/v1';config.fhirBase='https://carepoint.example/api/v1/fhir/R4';
 const redis=new redisTypes.RedisSecurityService();
 const prisma={
  patientProfile:{async findUnique({where}){return where.userId===userId?{id:patientId}:null}},
  user:{async findUnique({where}){return where.id===userId?{id:userId,role:'PATIENT',status:'ACTIVE',patientProfile:{id:patientId}}:null}},
 };
 const audit={async write(event){events.push(event)}};
 const tokens=new tokenTypes.SmartTokenService(redis,prisma,audit,config);
 const oidc=new oidcTypes.SmartOidcService(config);oidc.onModuleInit();
 const oauth=new oauthTypes.SmartOAuthService(config,redis,prisma,audit,tokens,oidc);
 let revoked=0;
 const auth={
  async login(email,password){
   if(email!=='synthetic@carepoint.test'||password!=='synthetic-password')throw new common.UnauthorizedException();
   return {accessToken:'synthetic-host-token',sessionId:'synthetic-host-session',refreshToken:'synthetic-host-refresh'};
  },
  async validateAccessToken(token){
   if(token!=='synthetic-host-token')throw new common.UnauthorizedException();
   return {accountId:userId,role:'PATIENT',sessionId:'synthetic-host-session'};
  },
  async revokeSession(){revoked++;},
 };
 const browser=new browserTypes.SmartBrowserService(oauth,auth,prisma,redis,audit);
 const parameters=(overrides={})=>({response_type:'code',client_id:clientId,redirect_uri:callback,aud:config.fhirBaseUrl(),state:'synthetic-state',scope:scopes.join(' '),code_challenge_method:'S256',code_challenge:challenge,nonce:'synthetic-nonce-123',...overrides});
 const issue=async()=>{
  const start=await browser.begin(parameters());
  const login=await browser.login(start.transactionId,'synthetic@carepoint.test','synthetic-password');
  assert.equal(login.stage,'consent');
  const consent=await browser.decide(start.transactionId,'approve');
  const code=new URL(consent.redirectTo).searchParams.get('code');
  assert.ok(code);return {start,code,consent};
 };
 const exchange=code=>oauth.exchange({grant_type:'authorization_code',client_id:clientId,code,redirect_uri:callback,code_verifier:verifier});
 return {oauth,browser,config,redis,oidc,tokens,events,issue,exchange,parameters,auth,getRevoked:()=>revoked};
}
async function expectCode(promise,code){await assert.rejects(promise,error=>error.getStatus?.()===code)}
let f,approved,issued;
test('Browser authorization creates an opaque one-time transaction',async()=>{
 f=fixture();const start=await f.browser.begin(f.parameters());
 assert.match(start.transactionId,/^[A-Za-z0-9_-]{30,}$/);
 assert.equal(start.clientName,'Synthetic client');
 const stored=await f.redis.getEphemeral('carepoint:smart:browser:'+identity.tokenHash(start.transactionId));
 assert.ok(stored);
});
test('Browser login and patient consent issue code and retain state',async()=>{
 approved=await f.issue();
 assert.equal(new URL(approved.consent.redirectTo).searchParams.get('state'),'synthetic-state');
 await expectCode(f.browser.decide(approved.start.transactionId,'approve'),400);
 assert.equal(f.getRevoked(),1,'Temporary native login must be revoked after binding identity');
});
test('SMART PKCE code exchange returns OIDC ID token and refresh family',async()=>{
 issued=await f.exchange(approved.code);
 assert.equal(issued.token_type,'Bearer');assert.equal(issued.patient,patientId);
 assert.equal(issued.expires_in,900);
 assert.ok(issued.refresh_token);assert.ok(issued.id_token);
 const ctx=await f.tokens.validateAccessToken(issued.access_token);
 assert.equal(ctx.patientId,patientId);await f.tokens.assertFhirAccess(ctx,required,null);
});
test('JWT ID token RS256 signature verifies with published JWKS and nonce',()=>{
 const [h,p,s]=issued.id_token.split('.');const header=JSON.parse(Buffer.from(h,'base64url').toString('utf8'));
 const body=JSON.parse(Buffer.from(p,'base64url').toString('utf8'));
 assert.equal(header.alg,'RS256');assert.equal(body.nonce,'synthetic-nonce-123');
 assert.equal(body.aud,clientId);assert.equal(body.fhirUser,f.config.fhirBaseUrl()+'/Patient/'+patientId);
 assert.ok(verify('RSA-SHA256',Buffer.from(h+'.'+p),createPublicKey({key:f.oidc.jwks().keys[0],format:'jwk'}),Buffer.from(s,'base64url')));
});
test('SMART authorization code replay is invalid_grant',async()=>{
 await expectCode(f.exchange(approved.code),400);
});
test('Wrong PKCE verifier does not consume authorization code',async()=>{
 const next=await f.issue();
 await expectCode(f.oauth.exchange({grant_type:'authorization_code',client_id:clientId,code:next.code,redirect_uri:callback,code_verifier:randomBytes(32).toString('base64url')}),400);
 assert.ok((await f.exchange(next.code)).access_token);
});
test('Wrong callback URI does not consume authorization code',async()=>{
 const next=await f.issue();
 await expectCode(f.oauth.exchange({grant_type:'authorization_code',client_id:clientId,code:next.code,redirect_uri:'https://wrong.example/callback',code_verifier:verifier}),400);
 assert.ok((await f.exchange(next.code)).access_token);
});
test('Invalid client, requested scope and audience are rejected before consent',async()=>{
 await expectCode(f.browser.begin(f.parameters({client_id:'unknown-client'})),400);
 await expectCode(f.browser.begin(f.parameters({scope:'system/Observation.s'})),400);
 await expectCode(f.browser.begin(f.parameters({aud:'https://other.example/fhir/R4'})),400);
});
test('Denied patient consent never issues a code',async()=>{
 const s=await f.browser.begin(f.parameters());
 const login=await f.browser.login(s.transactionId,'synthetic@carepoint.test','synthetic-password');
 assert.equal(login.stage,'consent');
 const r=await f.browser.decide(s.transactionId,'deny');
 assert.equal(new URL(r.redirectTo).searchParams.get('error'),'access_denied');
 assert.equal(new URL(r.redirectTo).searchParams.has('code'),false);
});
test('SMART refresh token rotates and generates new patient access token',async()=>{
 const r=await f.oauth.exchange({grant_type:'refresh_token',client_id:clientId,refresh_token:issued.refresh_token});
 assert.ok(r.access_token);assert.notEqual(r.access_token,issued.access_token);
 assert.ok(r.refresh_token);assert.notEqual(r.refresh_token,issued.refresh_token);
 f.rotated=r;
});
test('Refresh replay revokes family and associated tokens',async()=>{
 await expectCode(f.oauth.exchange({grant_type:'refresh_token',client_id:clientId,refresh_token:issued.refresh_token}),400);
 await expectCode(f.tokens.validateAccessToken(f.rotated.access_token),401);
});
test('SMART token revocation invalidates an active access and family',async()=>{
 const next=await f.issue();const tokens=await f.exchange(next.code);
 const ctx=await f.tokens.validateAccessToken(tokens.access_token);assert.equal(ctx.authorizationType,'patient');
 await f.oauth.revoke({client_id:clientId,token:tokens.refresh_token});
 await expectCode(f.tokens.validateAccessToken(tokens.access_token),401);
});
test('Two competing SMART refreshes cannot both rotate same token',async()=>{
 const next=await f.issue();const tokens=await f.exchange(next.code);
 const both=await Promise.allSettled([
  f.oauth.exchange({grant_type:'refresh_token',client_id:clientId,refresh_token:tokens.refresh_token}),
  f.oauth.exchange({grant_type:'refresh_token',client_id:clientId,refresh_token:tokens.refresh_token}),
 ]);
 assert.equal(both.filter(x=>x.status==='fulfilled').length,1);
 assert.equal(both.filter(x=>x.status==='rejected').length,1);
});

test('Actual Nest SMART browser HTTP authorize/login/consent/PKCE/token/JWKS/revoke loopback',async()=>{
 const requireCore=createRequire(import.meta.url);
 requireCore(process.env.CP_REFLECT_METADATA_PATH||'reflect-metadata');
 const core=requireCore(process.env.CP_NEST_CORE_PATH||'@nestjs/core');
 const pages=load('../src/modules/smart/smart-browser-pages.ts',{});
 class BackendStub {}
 class RateLimitStub {async assertAllowed(){}}
 const httpModule=load('../src/modules/smart/smart.module.ts',{
  '@nestjs/common':common,
  '../../infrastructure/redis/redis-security.module':{DistributedRateLimitService:RateLimitStub},
  '../../security/api-security.module':{
   CurrentPrincipal:common.createParamDecorator(()=>null),Public:()=>common.SetMetadata('synthetic-public-route',true),
  },
  '../../security/smart-configuration.service':{SmartConfigurationService:configTypes.SmartConfigurationService},
  './smart-backend.service':{SmartBackendService:BackendStub},
  './smart-browser-pages':pages,
  './smart-browser.service':{SmartBrowserService:browserTypes.SmartBrowserService},
  './smart-oauth.service':{SmartOAuthService:oauthTypes.SmartOAuthService},
  './smart-oidc.service':{SmartOidcService:oidcTypes.SmartOidcService},
 });
 const controllers=Reflect.getMetadata('controllers',httpModule.SmartModule);
 assert.equal(controllers.length,4);
 const [Discovery,OpenID,OAuth,Browser]=controllers;
 Reflect.defineMetadata('design:paramtypes',[configTypes.SmartConfigurationService],Discovery);
 Reflect.defineMetadata('design:paramtypes',[configTypes.SmartConfigurationService],OpenID);
 Reflect.defineMetadata('design:paramtypes',[
  oauthTypes.SmartOAuthService,BackendStub,oidcTypes.SmartOidcService,RateLimitStub,configTypes.SmartConfigurationService,
 ],OAuth);
 Reflect.defineMetadata('design:paramtypes',[browserTypes.SmartBrowserService,RateLimitStub],Browser);
 const h=fixture();
 class IsolatedSmartHttpModule {}
 common.Module({controllers,providers:[
  {provide:configTypes.SmartConfigurationService,useValue:h.config},
  {provide:oauthTypes.SmartOAuthService,useValue:h.oauth},
  {provide:browserTypes.SmartBrowserService,useValue:h.browser},
  {provide:oidcTypes.SmartOidcService,useValue:h.oidc},
  {provide:RateLimitStub,useValue:new RateLimitStub()},
  {provide:BackendStub,useValue:new BackendStub()},
 ]})(IsolatedSmartHttpModule);
 const app=await core.NestFactory.create(IsolatedSmartHttpModule,{logger:false});
 let checks=0;
 try {
  await app.listen(0,'127.0.0.1');
  const origin=await app.getUrl();assert.ok(origin.includes('127.0.0.1'));
  const get=async path=>fetch(origin+path);
  const post=async(path,body)=>fetch(origin+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),redirect:'manual'});
  const discovery=await get('/fhir/R4/.well-known/smart-configuration');
  assert.equal(discovery.status,200);
  assert.equal((await discovery.json()).token_endpoint,h.config.tokenEndpointUrl());checks++;
  const openid=await get('/.well-known/openid-configuration');
  assert.equal(openid.status,200);assert.equal((await openid.json()).issuer,h.config.issuerUrl());checks++;
  const jwks=await get('/smart/jwks');assert.equal(jwks.status,200);
  assert.equal((await jwks.json()).keys[0].alg,'RS256');checks++;
  const input=h.parameters();
  const query=new URLSearchParams(input).toString();
  const start=await get('/smart/browser/authorize?'+query);assert.equal(start.status,200);
  const page=await start.text();assert.ok(page.includes('Authorize SMART application'));
  const transaction=/name="transaction" value="([A-Za-z0-9_-]+)"/.exec(page)?.[1];
  assert.ok(transaction);checks++;
  const login=await post('/smart/browser/login',{
   transaction,email:'synthetic@carepoint.test',password:'synthetic-password',
  });
  assert.equal(login.status,200);assert.ok((await login.text()).includes('Review SMART access'));checks++;
  const decision=await post('/smart/browser/consent',{transaction,decision:'approve'});
  assert.equal(decision.status,302);
  const callbackURL=new URL(decision.headers.get('location'));
  assert.equal(callbackURL.searchParams.get('state'),'synthetic-state');
  const code=callbackURL.searchParams.get('code');assert.ok(code);checks++;
  const token=await post('/smart/token',{grant_type:'authorization_code',client_id:clientId,code,redirect_uri:callback,code_verifier:verifier});
  assert.equal(token.status,200);const payload=await token.json();
  assert.equal(payload.patient,patientId);assert.ok(payload.id_token);checks++;
  const replay=await post('/smart/token',{grant_type:'authorization_code',client_id:clientId,code,redirect_uri:callback,code_verifier:verifier});
  assert.equal(replay.status,400);checks++;
  const revoke=await post('/smart/revoke',{client_id:clientId,token:payload.refresh_token});
  assert.equal(revoke.status,200);checks++;
  await expectCode(h.tokens.validateAccessToken(payload.access_token),401);checks++;
  const denialStart=await get('/smart/browser/authorize?'+query);const denialPage=await denialStart.text();
  const denyTx=/name="transaction" value="([A-Za-z0-9_-]+)"/.exec(denialPage)?.[1];assert.ok(denyTx);
  assert.equal((await post('/smart/browser/login',{transaction:denyTx,email:'synthetic@carepoint.test',password:'synthetic-password'})).status,200);
  const denied=await post('/smart/browser/consent',{transaction:denyTx,decision:'deny'});
  assert.equal(denied.status,302);
  assert.equal(new URL(denied.headers.get('location')).searchParams.get('error'),'access_denied');checks++;
  console.log('SMART_NEST_HTTP_ACTUAL_CONTROLLER_CHECKS_PASS',checks);
 } finally {await app.close();}
});
