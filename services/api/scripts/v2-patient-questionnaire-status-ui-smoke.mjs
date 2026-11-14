import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const moduleSource = read("../src/modules/questionnaire/questionnaire.module.ts");
const service = read("../src/modules/questionnaire/questionnaire.service.ts");
const engine = read("../src/modules/questionnaire/questionnaire.engine.ts");
const api = read("../../../packages/mobile_core/lib/carepoint_api.dart");
const mobile = read("../../../packages/mobile_core/lib/questionnaire_requests.dart");
const main = read("../../../apps/patient-mobile/lib/main.dart");

// PAT-107 reuses the governed activation policy; no second staleness store.
assert.match(engine, /repeatDays/);
assert.match(engine, /PERIODIC_REVIEW/);
assert.match(engine, /dueAt/);
assert.match(moduleSource, /@Get\("status"\)/);
assert.match(moduleSource, /@Post\(":code\/confirm-no-changes"\)/);
assert.match(moduleSource, /PATIENT_MANAGE_QUESTIONNAIRE/);
assert.match(moduleSource, /Cache-Control/);

assert.match(service, /questionnaireVersionId: true/);
assert.match(service, /latestQuestionnaireVersionId/);
assert.match(service, /canConfirmNoChanges/);
assert.match(service, /previous\.questionnaireVersionId === item\.id/);
assert.match(service, /async confirmNoChangesMine/);
assert.match(service, /Questionnaire is not due for review/);
assert.match(service, /previous\.questionnaireVersionId !== active\.id/);
assert.match(service, /expectedQuestionnaireVersionId/);
assert.match(service, /Questionnaire version changed; complete the current questionnaire/);
assert.match(service, /answers: previousPayload\.answers/);
assert.match(service, /healthChanged: false/);
assert.match(service, /QUESTIONNAIRE_NO_CHANGES_CONFIRMED/);
assert.match(service, /activeVersion\?\.status !== "ACTIVE"/);

// Confirmation is append-only: it goes through submitMine / questionnaireResponse.create.
assert.match(service, /this\.submitMine\(principal, normalizedCode/);
assert.match(service, /questionnaireResponse\.create/);
assert.doesNotMatch(service, /questionnaireResponse\.update\(/);
assert.doesNotMatch(service, /questionnaireResponse\.delete/);

// Client pins the active version for both edit and no-change paths.
assert.match(api, /patientQuestionnaireStatus/);
assert.match(api, /patientDueQuestionnaires/);
assert.match(api, /submitPatientQuestionnaire\(/);
assert.match(api, /confirmPatientQuestionnaireNoChanges/);
assert.match(api, /expectedQuestionnaireVersionId/);
assert.match(mobile, /class PatientQuestionnaireStatusCard/);
assert.match(mobile, /patient-questionnaire-stale-reminder/);
assert.match(mobile, /patient-questionnaire-update/);
assert.match(mobile, /patient-questionnaire-no-changes/);
assert.match(mobile, /canConfirmNoChanges/);
assert.match(mobile, /expectedQuestionnaireVersionId/);
assert.match(main, /PatientQuestionnaireStatusCard/);

for (const locale of ["CarePointLocale.en","CarePointLocale.ar","CarePointLocale.fr","CarePointLocale.es"]) {
  assert.ok(mobile.includes(locale), `Missing PAT-107 locale ${locale}`);
}

// Profile Health Questionnaire follows personal information. This is a
// deliberately layout-bound source contract, not a Dart parser or widget test.
function uniqueMatch(source, pattern, name) {
  const matches = [...source.matchAll(pattern)];
  assert.equal(matches.length, 1, `${name}: expected exactly one boundary`);
  return matches[0];
}

function profileActions(source) {
  assert.equal((source.match(/\bWidget accountTab\(\)\s*=>/g) || []).length, 1, "ambiguous accountTab");
  const account = uniqueMatch(source, /  Widget accountTab\(\) =>[\s\S]*?\n  @override\n  Widget build\(/g, "accountTab")[0];
  const wrap = uniqueMatch(account, /          return Wrap\(\n            spacing: gap,\n            runSpacing: gap,\n            children: \[\n([\s\S]*?)\n            \],\n          \);/g, "account Wrap children")[1];
  assert.equal((account.match(/\breturn Wrap\(/g) || []).length, 1, "ambiguous account Wrap");
  const actions = wrap.match(/              entry\((?:FilledButton\.tonalIcon|OutlinedButton\.icon)\(\n(?:                [^\n]*\n)*              \)\),/g) || [];
  assert.ok(actions.length > 0, "missing account actions");
  assert.equal(wrap, actions.join("\n"), "unexpected account children layout");
  return actions;
}

function checkProfile(source) {
  const actions = profileActions(source);
  const keys = ["patient-edit-profile-entry", "patient-profile-questionnaire-entry", "patient-emergency-contacts-entry"];
  const indices = keys.map((key) => {
    const valueKey = `ValueKey('${key}')`;
    const keyPattern = new RegExp(`ValueKey\\s*\\(\\s*['\"]${key}['\"]\\s*\\)`, "g");
    assert.equal((source.match(keyPattern) || []).length, 1, `profile_questionnaire_key_unique: ${key}`);
    const matches = actions.map((action, index) => action.includes(valueKey) ? index : -1).filter((index) => index >= 0);
    assert.equal(matches.length, 1, `profile action unique: ${key}`);
    return matches[0];
  });
  const [editIndex, profileIndex, emergencyIndex] = indices;
  assert.equal(profileIndex, editIndex + 1, "profile_questionnaire_follows_personal_information");
  assert.equal(emergencyIndex, profileIndex + 1, "profile_questionnaire_follows_personal_information");
  assert.match(actions[profileIndex], /onPressed: activePatientContext\['mode'\] == 'DEPENDENT'\s*\? null\s*: openRequestedQuestionnaires,/);
  assert.match(actions[profileIndex], /label: Text\(activePatientContext\['mode'\] == 'DEPENDENT'\s*\? patientDependentsText\(widget\.locale, 'questionnaireSelfOnly'\)\s*: questionnaireRequestText\(widget\.locale, 'patientTitle'\)\),/);
}

assert.match(main, /Future<void> openRequestedQuestionnaires\(\) async \{[\s\S]*?if \(activePatientContext\['mode'\] == 'DEPENDENT'\)[\s\S]*?questionnaireSelfOnly[\s\S]*?return;[\s\S]*?Navigator\.push<void>\(context, MaterialPageRoute/);
const safeClinicalCard = `        if (activePatientContext['mode'] == 'DEPENDENT')
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
            child: Text(patientDependentsText(widget.locale, 'questionnaireSelfOnly')),
          )
        else
          PatientQuestionnaireStatusCard(session: widget.session, locale: widget.locale),`;
function checkClinical(source) {
  assert.equal((source.match(/\bWidget healthTab\(\)\s*=>/g) || []).length, 1, "ambiguous healthTab");
  const health = uniqueMatch(source, /  Widget healthTab\(\) => PatientHealthOverviewPage\([\s\S]*?\n  \);\n\n  Widget _homeQuickActions\(/g, "healthTab")[0];
  assert.equal((health.match(/additionalTools: Column\(/g) || []).length, 1, "ambiguous clinical column");
  const children = uniqueMatch(health, /    additionalTools: Column\(\n      crossAxisAlignment: CrossAxisAlignment\.stretch,\n      children: \[\n([\s\S]*?)\n      \],\n    \),/g, "clinical children")[1];
  // Recognize the entire observed list so an early or nested closure fails closed.
  const masked = children.replace(safeClinicalCard, "        __QUESTIONNAIRE_CONTEXT_SAFE_CARD__");
  assert.notEqual(masked, children, "dependent questionnaire guard and SELF card must occur together");
  const items = masked.match(/(?:        Padding\(padding: [^\n]+\n          [^\n]+\n        \)\)\),|        __QUESTIONNAIRE_CONTEXT_SAFE_CARD__)/g) || [];
  assert.equal(masked, items.join("\n"), "unexpected clinical children layout");
  assert.equal(items.filter((item) => item.includes("__QUESTIONNAIRE_CONTEXT_SAFE_CARD__")).length, 1, "conditional clinical card missing or ambiguous");
  const entry = items.filter((item) => item.includes("ValueKey('patient-questionnaire-requests-entry')"));
  assert.equal(entry.length, 1, "clinical questionnaire entry missing or ambiguous");
  assert.match(entry[0], /onPressed: openRequestedQuestionnaires, icon: const Icon\(Icons\.fact_check_outlined\), label: Text\(questionnaireRequestText\(widget\.locale, 'patientTitle'\)\)/);
}
checkClinical(main);
checkProfile(main);

// Exercise the same source contract against in-memory negative mutations.
const actions = profileActions(main);
const profile = actions.find((action) => action.includes("ValueKey('patient-profile-questionnaire-entry')"));
const emergency = actions.find((action) => action.includes("ValueKey('patient-emergency-contacts-entry')"));
const mutants = {
  missing: main.replace(`${profile}\n`, ""),
  clinicalOnly: main.replace(profile, profile.replace("patient-profile-questionnaire-entry", "patient-questionnaire-requests-entry")),
  duplicate: main.replace(profile, `${profile}\n${profile}`),
  moved: main.replace(`${profile}\n${emergency}`, `${emergency}\n${profile}`),
  unkeyed: main.replace(profile, `${profile}\n              entry(OutlinedButton.icon(\n                onPressed: openProfile,\n                icon: const Icon(Icons.edit_outlined),\n                label: Text(patientProfileText(widget.locale, 'edit')),\n              )),`),
  callback: main.replace(profile, profile.replace(": openRequestedQuestionnaires,", ": openProfile,")),
  dependentUnsafe: main.replace(profile, profile.replace("? null", "? openRequestedQuestionnaires")),
  label: main.replace(profile, profile.replace("'patientTitle'", "'title'")),
};
for (const [name, mutant] of Object.entries(mutants)) {
  assert.notEqual(mutant, main, `mutant ${name} must change source`);
  assert.throws(() => checkProfile(mutant), undefined, `mutant ${name} must fail`);
}
console.log("Profile source-contract negative mutants passed: " + Object.keys(mutants).join(", "));
const clinicalCard = safeClinicalCard + "\n";
const clinicalEntry = /        Padding\(padding: [^\n]*OutlinedButton\.icon\(\n          key: const ValueKey\('patient-questionnaire-requests-entry'\)[^\n]*\n        \)\)\),\n/;
const clinicalAction = uniqueMatch(main, new RegExp(clinicalEntry.source, "g"), "clinical action fixture")[0];
for (const [name, fixture] of [["card", clinicalCard], ["action", clinicalAction]]) {
  const mutant = main.replace(fixture, "").replace("  Widget _homeQuickActions()", `${fixture}  Widget _homeQuickActions()`);
  assert.notEqual(mutant, main, `clinical ${name} mutant must change source`);
  assert.throws(() => checkClinical(mutant), undefined, `relocated clinical ${name} must fail`);
}
console.log("Clinical group negative mutants passed: relocated card, relocated action");
console.log("PAT-107 questionnaire staleness reminder acceptance passed");

function read(relative) {
  return readFileSync(new URL(relative, import.meta.url), "utf8");
}
