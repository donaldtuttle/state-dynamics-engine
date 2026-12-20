'use strict';
// Offline drift check. Never rewrite or execute the supplied engine sources.
// Node 24.24.0, qoft-calculus@0f440d8d45ea078c61f2fe06ee0a6b9b0f2646bd.
const {readFileSync} = require('node:fs');
const {createHash} = require('node:crypto');
const assert = require('node:assert/strict');
const sha = text => createHash('sha256').update(text).digest('hex');
const read = path => readFileSync(path, 'utf8');
const [simulator, meter, recall, reference] = process.argv.slice(2);
assert(recall, 'Supply simulator, Meter and Recall HTML paths and optionally pinned src/engine.ts');
const nativeDigest = '6b61a15ce37b3ba0890c25966cc814fe8f05d58068abf0ee5b2e710baa46ed7d';
if (reference) {
  const ts = read(reference);
  assert.equal(sha(ts), '4fe4f3da4eadb24347131a711985de4d211d6af333dcc4b5e9d2c5e9d2a970ee',
    'Expected qoft-calculus 0f440d8 src/engine.ts');
  const js = require('node:module').stripTypeScriptTypes(ts)
    .replace(/^export /gm, '').replace(/\{ hashPsi as hashPsiFull \};\s*$/, '').trim();
  assert.equal(sha(js), nativeDigest, 'Type-stripped v1 reference changed');
}
const marker = '/**\n * QOSMOS workbench v1 engine';
const stimulus = 'let data = stimulusVec(ctx.config.stimulus, ctx.step, ctx.config.D, rng);';
for (const [file, count] of [[simulator,1], [meter,2], [recall,2]]) {
  // The later generated Batch script has a separate byte-for-byte build check.
  const parts = read(file).split('</script>',1)[0].split(marker).slice(1);
  assert.equal(parts.length, count, file+' v1 copy count');
  const [native, token] = parts.map(part => {
    const start = part.indexOf('\nfunction run(');
    const end = part.indexOf('\n}',start);
    assert(start >= 0 && end > start, file+' missing v1 boundary');
    return marker + part.slice(0,end+2);
  });
  assert.equal(sha(native), nativeDigest, file+' native v1 drift');
  if (count === 2) {
    assert.equal(native.split(stimulus).length, 2, 'Expected one native stimulus read');
    const expected = native.replace(stimulus, 'let data = ctx.extra.slice();');
    assert.equal(sha(token), sha(expected), file+' token adapter differs outside its input substitution');
  }
}
console.log('Verified 3 native v1 copies and 2 token adapters against qoft-calculus 0f440d8');
