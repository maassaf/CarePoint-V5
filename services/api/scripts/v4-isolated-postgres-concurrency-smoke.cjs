"use strict";
// Disposable lab/CI database only. Real PostgreSQL/Prisma transactions with
// synthetic rows; DOES NOT invoke CarePoint production service methods.
// Explicit opt-in and strict synthetic DB target guards prevent production use.
const assert=require("node:assert/strict");
const {PrismaClient,Prisma}=require("@prisma/client");
const {randomBytes,randomUUID}=require("node:crypto");
const {readdirSync}=require("node:fs");
const {join}=require("node:path");

// This script is fail-closed: it must never connect to live/tenant databases.
function assertEphemeralCiDatabase() {
  if (process.env.CAREPOINT_V4_ISOLATED_PG_CONCURRENCY !== "1" || !process.env.DATABASE_URL) {
    throw new Error("Explicit isolated synthetic PostgreSQL test opt-in required");
  }
  let url;
  try { url = new URL(process.env.DATABASE_URL); }
  catch { throw new Error("Malformed isolated synthetic PostgreSQL test URL"); }
  const allowedCi=(url.username==="carepoint_v4_ci" && url.pathname==="/carepoint_v4_ci_test"
    && (url.hostname==="127.0.0.1" || url.hostname==="postgres"));
  const allowedLab=(url.username==="cpv4_lab" && url.pathname==="/cpv4_lab"
    && url.hostname==="127.0.0.1" && url.port!=="" && url.port!=="5432");
  if (url.protocol!=="postgresql:" || !(allowedCi || allowedLab)) {
    throw new Error("Refusing non-isolated CarePoint synthetic PostgreSQL test target");
  }
}
assertEphemeralCiDatabase();
const db=new PrismaClient({log:[]});
const schema="cpv4_synth_"+randomBytes(6).toString("hex");
const q=(text,...params)=>db.$queryRawUnsafe(text,...params);
const x=(text,...params)=>db.$executeRawUnsafe(text,...params);
async function main(){
 let tests=0;
 try{
  const migration=await q('SELECT count(*)::int AS count FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL');
  const migrationCount=readdirSync(join(__dirname,"..","prisma","migrations"),{withFileTypes:true})
    .filter((entry)=>entry.isDirectory()).length;
  assert.equal(migration[0].count,migrationCount);
  console.log("REAL_PG16_PRISMA_MIGRATIONS_PASS="+migrationCount);tests++;

  await x('CREATE SCHEMA "'+schema+'"');
  await x('CREATE TABLE "'+schema+'".requests (id text PRIMARY KEY,status text NOT NULL,provider text NULL)');
  await x('CREATE TABLE "'+schema+'".events (id bigserial PRIMARY KEY,request_id text NOT NULL, provider text NOT NULL)');
  await x('INSERT INTO "'+schema+'".requests(id,status,provider) VALUES (\'synthetic-request\',\'REQUESTED\',NULL)');
  const attempts=await Promise.allSettled(["provider-A","provider-B"].map(async(provider)=>
    db.$transaction(async(tx)=>{
      const matched=await tx.$executeRawUnsafe('UPDATE "'+schema+'".requests SET status=\'ASSIGNED\',provider=$1 WHERE id=\'synthetic-request\' AND status=\'REQUESTED\' AND provider IS NULL',provider);
      if(matched===1) await tx.$executeRawUnsafe('INSERT INTO "'+schema+'".events(request_id,provider) VALUES (\'synthetic-request\',$1)',provider);
      return matched;
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:5000,maxWait:5000})
  ));
  const results=attempts.filter(t=>t.status==="fulfilled"&&t.value===1);
  assert.equal(results.length,1,"only one assignment may win");
  for(const result of attempts) if(result.status==="rejected") {
    const code=String(result.reason?.code||"");
    const sqlstate=String(result.reason?.meta?.code||"");
    assert.ok(code==="P2034" || (code==="P2010" && sqlstate==="40001"),
      "expected genuine PostgreSQL serialization conflict");
  }
  const assigned=await q('SELECT status,provider FROM "'+schema+'".requests WHERE id=\'synthetic-request\'');
  const events=await q('SELECT provider FROM "'+schema+'".events');
  assert.equal(assigned[0].status,"ASSIGNED");assert.equal(events.length,1);
  assert.equal(events[0].provider,assigned[0].provider);
  console.log("REAL_PG16_SERIALIZABLE_ASSIGNMENT_CAS_PASS");tests++;

  await x('CREATE TABLE "'+schema+'".refund_ledger (id text PRIMARY KEY,refund_id text NOT NULL UNIQUE,amount_cents integer NOT NULL CHECK (amount_cents > 0))');
  const refunds=await Promise.allSettled([1,2].map(()=>x('INSERT INTO "'+schema+'".refund_ledger(id,refund_id,amount_cents) VALUES ($1,\'synthetic-refund-1\',100)',"attempt-"+randomUUID())));
  assert.equal(refunds.filter(t=>t.status==="fulfilled").length,1);
  assert.equal((await q('SELECT count(*)::int AS count FROM "'+schema+'".refund_ledger'))[0].count,1);
  console.log("REAL_PG16_ONCE_ONLY_LEDGER_UNIQUE_PASS");tests++;

  await x('CREATE TABLE "'+schema+'".sessions (id text PRIMARY KEY,owner_id text NOT NULL,revoked boolean NOT NULL DEFAULT false)');
  await x('CREATE TABLE "'+schema+'".contexts (session_id text PRIMARY KEY REFERENCES "'+schema+'".sessions(id),patient_id text NOT NULL,mode text NOT NULL)');
  await x('INSERT INTO "'+schema+'".sessions(id,owner_id) VALUES (\'old-session\',\'guardian-A\')');
  await x('INSERT INTO "'+schema+'".contexts(session_id,patient_id,mode) VALUES (\'old-session\',\'dependent-D\',\'DEPENDENT\')');
  await assert.rejects(db.$transaction(async(tx)=>{
    const n=await tx.$executeRawUnsafe('UPDATE "'+schema+'".sessions SET revoked=true WHERE id=\'old-session\' AND revoked=false');
    assert.equal(n,1);
    await tx.$executeRawUnsafe('INSERT INTO "'+schema+'".sessions(id,owner_id) VALUES (\'new-session\',\'guardian-A\')');
    await tx.$executeRawUnsafe('INSERT INTO "'+schema+'".contexts(session_id,patient_id,mode) VALUES (\'new-session\',\'dependent-D\',\'DEPENDENT\')');
    throw Error("synthetic-after-context-insert-abort");
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:5000}),/synthetic-after-context-insert-abort/);
  const unchanged=await q('SELECT revoked FROM "'+schema+'".sessions WHERE id=\'old-session\'');
  assert.equal(unchanged[0].revoked,false);
  assert.equal((await q('SELECT count(*)::int AS count FROM "'+schema+'".sessions'))[0].count,1);
  assert.equal((await q('SELECT count(*)::int AS count FROM "'+schema+'".contexts'))[0].count,1);
  console.log("REAL_PG16_ATOMIC_SESSION_ROLLBACK_PASS");tests++;

  await db.$transaction(async(tx)=>{
    const n=await tx.$executeRawUnsafe('UPDATE "'+schema+'".sessions SET revoked=true WHERE id=\'old-session\' AND revoked=false');
    assert.equal(n,1);
    await tx.$executeRawUnsafe('INSERT INTO "'+schema+'".sessions(id,owner_id) VALUES (\'new-session\',\'guardian-A\')');
    await tx.$executeRawUnsafe('INSERT INTO "'+schema+'".contexts(session_id,patient_id,mode) SELECT \'new-session\',patient_id,mode FROM "'+schema+'".contexts WHERE session_id=\'old-session\'');
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:5000});
  const moved=await q('SELECT patient_id,mode FROM "'+schema+'".contexts WHERE session_id=\'new-session\'');
  assert.equal(moved[0].patient_id,"dependent-D");
  assert.equal(moved[0].mode,"DEPENDENT");
  assert.equal((await q('SELECT revoked FROM "'+schema+'".sessions WHERE id=\'old-session\''))[0].revoked,true);
  console.log("REAL_PG16_ATOMIC_DEPENDENT_CONTEXT_ROTATION_PASS");tests++;
  console.log("REAL_PG16_SYNTHETIC_PRISMA_TESTS_PASS="+tests);
 }finally{
  try{await x('DROP SCHEMA IF EXISTS "'+schema+'" CASCADE');}
  finally{await db.$disconnect();}
 }
}
main().catch(error=>{
 // Avoid printing private DB connection strings or row contents.
 console.error("SYNTHETIC_PRISMA_PROBE_FAILED",String(error?.code||error?.name||"UNKNOWN"));
 process.exitCode=1;
});
