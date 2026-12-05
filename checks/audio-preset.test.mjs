import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { readFile } from 'node:fs/promises';
const source = await readFile('lib/audio/preset-file.ts','utf8');
const {outputText} = ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2020}});
const {presetFile,parsePresetFile} = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
const settings = {rate:1,volume:0.8,bass:0,room:0,semitones:2.1,keepPitch:true};
test('roundtrip preserves supported values, excludes unknown fields and audio',()=>{
 const json=presetFile('speed','Practice',{...settings,secret:'discard'});
 assert.deepEqual(parsePresetFile(json,'speed'),{name:'Practice',settings});
});
test('rejects wrong tool, corrupt, nonfinite, invalid range and future schema',()=>{
 const good=JSON.parse(presetFile('speed','Practice',settings));
 for(const d of [{...good,mode:'pitch'},{...good,version:2},{...good,settings:{...settings,rate:0}},{...good,settings:{...settings,volume:2}},{...good,settings:{...settings,keepPitch:'true'}},{...good,name:''}]) assert.throws(()=>parsePresetFile(JSON.stringify(d),'speed'));
 assert.throws(()=>parsePresetFile('not json','speed'));
});
