#!/usr/bin/env python3
"""Read-only public/private environment bindings for approved CarePoint-V4 UAT.

This script must not assign clinical PASS; loopback TLS checks do not establish
external reachability, and a Next BUILD_ID is NOT a served commit SHA.
"""
from __future__ import annotations
from datetime import datetime,timezone
import hashlib
import json
from pathlib import Path
import re
import sqlite3
import subprocess
import urllib.request

HERE=Path(__file__).resolve().parent
OUTPUT=HERE/"V4_DUAL_TARGET_EVIDENCE_PREFLIGHT_20261118.json"
EXPECTED_PUBLIC="e8f29e5effe125c8304f76b2cb67858e4c8e0cdd"
EXPECTED_F3="f3c9194308d1c6efeb0d3fdfeb07c2f0a8bb241e"
EXPECTED_CANONICAL="49d44a1c8f47d00d474982b01c1829786ac68838ff36816d2ccc627e45c7fec6"
EXPECTED_APPROVAL="CAREPOINT-V4-D001-20261118-OPTION-A-CANONICAL52-49d44a1c"
DOMAIN_STEMS=("apiv4","adminv4","patientv4","doctorv4","providerv4","transportproviderv4")
FRONTENDS={"admin":18781,"patient":18782,"doctor":18783,"provider":18784,"transport":18785}
TIMEOUT=7

def sha(raw:bytes)->str:return hashlib.sha256(raw).hexdigest()

def preflight_state():
    with sqlite3.connect("file:/var/lib/cpv4-closeout/closure.db?mode=ro",uri=True) as cx:
        revision,raw=cx.execute("SELECT revision,body FROM workspace WHERE id=1").fetchone()
        obj=json.loads(raw)
        assert revision>=7
        assert obj["canonical52"]["approved"]
        assert obj["canonical52"]["definitionSha"]==EXPECTED_CANONICAL
        assert obj["canonical52"]["approvalReference"]==EXPECTED_APPROVAL
        assert obj["release"]["primaryReady"]=="BLOCKED"
        assert all(x["status"]!="PASS" for x in obj["uatCases"]+obj["environmentChecks"])
        assert cx.execute("PRAGMA quick_check").fetchone()[0]=="ok"
    d2=next(d for d in obj["decisions"] if d["id"]=="D-002")
    d3=next(d for d in obj["decisions"] if d["id"]=="D-003")
    assert d2["reference"]=="CAREPOINT-V4-OWNER-20261118-UAT-SCOPE-OPTION-A"
    assert d3["reference"]=="CAREPOINT-V4-OWNER-20261118-PUBLIC-ADMIN-SECURITY-OPTION-B"
    return {"revision":revision,"digest":sha(raw.encode())}

def run_http(url:str,resolve_host:str|None=None):
    cmd=["curl","--silent","--show-error","--no-progress-meter",
         "--proto","=http,https","--max-redirs","0",
         "--connect-timeout","2","--max-time",str(TIMEOUT)]
    if resolve_host:cmd.extend(["--resolve",resolve_host+":443:127.0.0.1"])
    cmd.extend(["--output","/dev/null","--write-out","%{http_code} %{ssl_verify_result} %{remote_ip}",url])
    r=subprocess.run(cmd,check=False,text=True,capture_output=True,timeout=TIMEOUT+4)
    assert r.returncode==0, "HTTP transport failed; return code "+str(r.returncode)
    code,tls,ip=r.stdout.strip().split(" ")
    status=int(code);assert 200<=status<500
    assert ip=="127.0.0.1"
    if resolve_host:assert tls=="0","TLS chain/hostname verification failed"
    return {"httpStatus":status,"tlsVerified":tls=="0" if resolve_host else None,"remoteIp":ip}

def api_health(port:int,expected:str):
    rows={}
    for path in ("/api/v1/health","/api/v1/health/ready"):
        with urllib.request.urlopen(f"http://127.0.0.1:{port}{path}",timeout=TIMEOUT) as response:
            assert response.status==200
            raw=response.read(128*1024)
        row={"status":200,"responseSha256":sha(raw)}
        if path.endswith("/health"):
            data=json.loads(raw)
            assert data["release"]["sha"]==expected,"Served SHA mismatch"
            row["servedApiSha"]=data["release"]["sha"]
        rows[path]=row
    return {"port":port,"expectedSha":expected,"checks":rows}

def frontend_admin_build():
    c="cpv4uatf3private20261117-admin-1"
    p=subprocess.run(["docker","exec",c,"sh","-c",
        "test -r /workspace/apps/admin/.next/BUILD_ID && cat /workspace/apps/admin/.next/BUILD_ID"],
        capture_output=True,text=True,check=False,timeout=7)
    assert p.returncode==0
    build=p.stdout.strip()
    assert re.fullmatch(r"[A-Za-z0-9_-]{4,100}",build)
    return {"buildId":build,"buildIdSha256":sha(build.encode("utf8")),
            "source":"installed private F3 Admin Next.js BUILD_ID",
            "isCommitIdentity":False}

def main():
    assert not OUTPUT.exists(),"Do not overwrite a recorded evidence run"
    previous=preflight_state()
    public_api=api_health(4400,EXPECTED_PUBLIC)
    private_api=api_health(18780,EXPECTED_F3)
    https={}
    for stem in DOMAIN_STEMS:
        host=stem+".167.86.92.207.nip.io"
        https[stem]={"hostname":host,**run_http("https://"+host+"/",host)}
    frontends={name:{"port":port,**run_http(f"http://127.0.0.1:{port}/")}
               for name,port in FRONTENDS.items()}
    build=frontend_admin_build()
    after=preflight_state()
    assert previous==after, "read-only preflight changed Site workspace state"
    obj={
      "schema":"carepoint-v4-dual-target-readonly-evidence-preflight-v1",
      "status":"ENGINEERING_OBSERVATIONS_ONLY_AWAITING_INDEPENDENT_REVIEW",
      "observedAtUtc":datetime.now(timezone.utc).isoformat(),
      "decisionReference":"CAREPOINT-V4-OWNER-20261118-UAT-SCOPE-OPTION-A",
      "canonicalDefinitionSha256":EXPECTED_CANONICAL,
      "environmentCheckBinding":{
        "UAT-0001":{
          "approvedExpected":"API health and readiness respond on public port 4400",
          "publicApi":public_api,
          "selectedPrivateF3Api":private_api,
          "evidenceInterpretation":"Separate technical observations; both targets remain bound to exact served SHA",
        },
        "UAT-0003":{
          "approvedExpected":"Six public V4 domains respond over HTTPS",
          "publicHttps":https,
          "selectedPrivateF3Frontends":frontends,
          "selectedPrivateF3AdminBuildIdentity":build,
          "evidenceInterpretation":"VPS-local Nginx TLS checks plus private HTTP preflight; no claim of private F3 public TLS",
        },
      },
      "observationalLimitations":{
        "vpsLocalOnly":True,
        "independentExternalReachabilityVerified":False,
        "independentTester":None,
        "independentReviewer":None,
        "authenticatedBrowserUatCompleted":False,
        "frontendCommitShaAttested":False,
        "clinicalUatPassAccepted":0,
        "siteRecordVerificationChanged":False,
        "publicAccessRestrictionsChanged":False,
        "productionDeploymentAuthorized":False,
        "primaryReady":False,
      },
      "siteWorkspaceStateBeforeAndAfter":after,
    }
    OUTPUT.write_text(json.dumps(obj,ensure_ascii=False,indent=2)+"\n")
    print(json.dumps({"status":obj["status"],"httpsDomains":len(https),
      "privateFrontends":len(frontends),"publicApiSha":EXPECTED_PUBLIC,
      "privateF3ApiSha":EXPECTED_F3,
      "clinicalUatPass":0,"file":OUTPUT.name,"sha256":sha(OUTPUT.read_bytes())}))

if __name__=="__main__":
    main()
