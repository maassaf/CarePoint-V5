import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=readFileSync(new URL("../src/modules/telehealth/telehealth.service.ts",import.meta.url),"utf8");
function section(start,end) {
 const i=source.indexOf(start),j=source.indexOf(end,i+start.length);
 assert.ok(i>=0&&j>i);return source.slice(i,j);
}
test("join refuses uncleared payment before issuing a token",()=>{
 const s=section("  async join(","  async end(");
 const proof=s.indexOf("this.financialClearance(appointment)");
 assert.ok(proof>=0);
 assert.ok(s.indexOf("this.provider.issueJoinToken(")>proof);
 assert.ok(s.indexOf("this.envelope.decryptSessionKey(")>proof);
 assert.ok(s.includes("TELEHEALTH_FINANCIAL_CLEARANCE_DENIED"));
 assert.ok(s.includes("throw new ConflictException"));
});
test("canJoin requires the same financial evidence as actual join",()=>{
 const s=section("  private async view(","  private assertReadinessWindow(");
 // Readiness may evaluate payment and care-start gates in parallel; both must precede canJoin.
 const clearanceAt = s.indexOf("this.financialClearance(appointment)");
 const careStartAt = s.indexOf('this.careStart.evaluate(appointment.id, "VIDEO_JOIN")');
 const canJoinAt = s.indexOf("canJoin:");
 assert.ok(clearanceAt >= 0 && careStartAt >= 0 && canJoinAt > clearanceAt && canJoinAt > careStartAt);
 assert.match(s, /canJoin:\s*careStartDecision\.allowed\s*&&\s*financialClearance\.cleared\s*&&/);
 assert.ok(s.includes("financialClearance,"));
});
test("only persisted evidence is consulted",()=>{
 const s=section("  private async financialClearance(","  private async view(");
 for(const key of ["prisma.invoice.findUnique","prisma.pricingSnapshot.findUnique",
 "prisma.paymentReceipt.findMany","prisma.insuranceEligibilityCheck.findFirst",
 "prisma.insuranceCoverage.findUnique","prisma.priorAuthorization.findFirst",
 "decideTelehealthFinancialClearance"]){assert.ok(s.includes(key),key);}
});
