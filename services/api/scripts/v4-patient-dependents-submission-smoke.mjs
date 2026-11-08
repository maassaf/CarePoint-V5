import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Source contract only: no Flutter runtime, network requests, or widget UAT.
const source = readFileSync(fileURLToPath(new URL('../../../packages/mobile_core/lib/patient_dependents.dart', import.meta.url)), 'utf8');
const edit = source.slice(source.indexOf('Future<void> _editRelation('), source.indexOf('Future<void> _revoke('));
const checks = [
  ['overlapping dialogs guarded', /if \(_relationDialogOpen \|\| !mounted\) return;/.test(edit)],
  ['busy submit guarded', /if \(submitting\) return;/.test(edit) && /onPressed: submitting \? null : \(\) async/.test(edit)],
  ['cancel and back blocked while saving', /onPressed: submitting \? null : \(\) => Navigator.pop/.test(edit) && /PopScope\(\s*canPop: !submitting/.test(edit) && /barrierDismissible: false/.test(edit)],
  ['POST and PATCH awaited before successful modal pop', ['await api.requestDependentRelation(', 'await api.updateDependentRelation('].every(call => edit.indexOf(call) >= 0 && edit.indexOf('Navigator.pop(dialogContext, true)') > edit.indexOf(call))],
  ['failed request stays inline with mounted safety', /catch \(value\) \{\s*if \(!mounted \|\| !dialogContext.mounted\) return;\s*setLocal\(\(\) \{\s*submitting = false;\s*validation = t\('submissionFailed'\)/.test(edit)],
  ['returned pending status acknowledged before refresh', /response\['status'\] == 'PENDING_REVIEW'/.test(edit) && edit.indexOf('_message(t(acknowledgement))') >= 0 && edit.indexOf('_message(t(acknowledgement))') < edit.indexOf('await _load()')],
  ['controllers disposed after modal completes', edit.indexOf('patientId.dispose()') > edit.indexOf('if (accepted == true && mounted)') && /finally \{[\s\S]*patientId.dispose\(\)[\s\S]*_relationDialogOpen = false/.test(edit)],
  ['status labels localized', /t\(relation\['status'\]\?\.toString\(\) \?\? 'unknownStatus'\)/.test(source)],
  ['pending cannot switch', /relation\['effective'\] != true \|\| relation\['clinicalAccessEnabled'\] != true/.test(source) && /onTap: effective && !active/.test(source)],
];
for (const locale of ['en', 'ar', 'fr', 'es']) {
  const map = source.split(`CarePointLocale.${locale}: {`)[1]?.split('\n    },')[0] ?? '';
  for (const key of ['saving', 'submissionFailed', 'submittedForReview', 'submissionAccepted', 'unknownStatus', 'PENDING_REVIEW', 'VERIFIED', 'REJECTED', 'REVOKED', 'EXPIRED']) {
    checks.push([`${locale}: ${key}`, map.includes(`'${key}':`)]);
  }
}
let failures = 0;
for (const [name, ok] of checks) {
  try { assert.ok(ok, name); } catch { console.error(`FAIL ${name}`); failures++; }
}
assert.equal(failures, 0, `${failures} dependent submission source contracts failed`);
console.log(`PASS ${checks.length} dependent submission source contracts (widget/network UAT NOT_RUN)`);
