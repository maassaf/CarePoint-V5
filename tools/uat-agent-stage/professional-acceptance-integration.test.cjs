'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8');

test('visual agent uses shared safe evidence allowlist and recognizes other providers',()=>{
 const code=read('carepoint-visual-e2e.cjs');
 assert.match(code,/require\('\.\/professional-acceptance-contract\.cjs'\)/);
 assert.match(code,/caseId\.startsWith\('OTH-'\)/);
 assert.match(code,/candidate\.modality==='HOME_VISIT'/);
 assert.doesNotMatch(code,/const isOther=caseId==='OTH-C01'/);
});

test('home catalog discovery remains read-only until verified synthetic visit context exists',()=>{
 const code=read('fixtures.cjs');
 assert.match(code,/modality==='HOME_VISIT'&&stage!=='service'/);
 assert.match(code,/cobertura geográfica/);
});

test('runner supplies real Find Care screenshot for both new other-provider scenarios',()=>{
 const code=read('runner.cjs');
 assert.match(code,/\['OTH-H01','OTH-I01'\]\.includes\(id\)/);
 assert.match(code,/visualCare\(\{ctx,candidate:ctx\.candidates\[id\]/);
});
