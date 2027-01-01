/* Compare isolation boundaries to the previously tested final v0.41.1 module sources. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto'),Module=require('node:module');
const {manifest,build}=require('../scripts/build.cjs');
const root=path.resolve(__dirname,'..');
const base=JSON.parse(fs.readFileSync(path.join(root,'reference/v0.41.1-motor-sha256.json')));
const actual=manifest.modules.map(m=>m.path).sort();
assert.equal(actual.length,new Set(actual).size);
assert.deepEqual(actual,[...Object.keys(base.hashes).filter(f=>!base.removed.includes(f)),...base.newMotors].sort());
const adapted=[],unchanged=[];
for(const [file,hash] of Object.entries(base.hashes)){
 if(base.removed.includes(file)){assert(!fs.existsSync(path.join(root,file)),file);continue;}
 const current=crypto.createHash('sha256').update(fs.readFileSync(path.join(root,file))).digest('hex');
 if(current===hash)unchanged.push(file);else adapted.push(file);
}
assert.deepEqual(adapted.sort(),base.intentionalChanges.slice().sort());
// Test bundles expose private functions; production does not.
const interfaces=new Map(manifest.modules.map(m=>[m.id,new Set(m.exports)]));
for(const m of manifest.modules){
 const source=fs.readFileSync(path.join(root,m.path),'utf8');
 for(const match of source.matchAll(/\bengines\.([\w]+)\.([\w]+)\s*\(/g)){
  assert(interfaces.get(match[1])?.has(match[2]),m.id+' calls nonexistent/non-public motor API: '+match[1]+'.'+match[2]);
 }
}
assert(!build().includes('memoryMonitor')&&!build().includes('AI Memory Monitor'));
console.log('PASS removed diagnostic and instrumentation; production cross-motor call interfaces');
const internal=process.binding('natives')['internal/deps/acorn/acorn/dist/acorn'];
if(internal){const acornModule=new Module('acorn');acornModule._compile(internal,'acorn.js');acornModule.exports.parse(build(),{ecmaVersion:5});console.log('PASS production bundle parses as ES5');}
else console.log('ES5 grammar test skipped (no bundled Acorn); runtime syntax checked by build');
console.log('PASS '+unchanged.length+' unchanged original module files (SHA-256)');
console.log('PASS '+adapted.length+' explicitly adapted original modules');
console.log('PASS '+base.newMotors.length+' new end-to-end registered motors');
console.log('Changed files: '+adapted.join(', '));
