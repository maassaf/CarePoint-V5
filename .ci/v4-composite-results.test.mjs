import {test} from 'node:test';import assert from 'node:assert/strict';
import {compositePhases} from './v4-composite-results.mjs';
test('extracts complete phase outcomes from real composite-style mixed output',()=>{
 assert.deepEqual(compositePhases('log\n'+JSON.stringify({status:'passed',phase:'B1'},null,2)+'\n'+JSON.stringify({status:'passed',phase:'B2',nested:{x:'quoted } brace'}})+'\n'),['B1','B2']);
});
test('does not accept fragments, failed status, or embedded summary strings',()=>{
 assert.deepEqual(compositePhases('"status":"passed","phase":"B2"\n{"status":"failed","phase":"B3"}\n'+JSON.stringify({message:'{"status":"passed","phase":"B4"}'})+'\n{"status":"passed","phase":"B5"'),[]);
});
test('preserves duplicates so acceptance can reject ambiguous outcomes',()=>{
 assert.deepEqual(compositePhases('{"status":"passed","phase":"B2"}\n{"status":"passed","phase":"B2"}'),['B2','B2']);
});
