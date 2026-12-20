'use strict';
// Build time only. These byte pins are for the standalone source artifacts,
// not for user recordings. Expose the existing APIs inside the batch closure.
const { createHash } = require('node:crypto');

function pinned(name, text, expected) {
  if (createHash('sha256').update(text).digest('hex') !== expected) {
    throw Error('Pinned source mismatch for ' + name);
  }
}

function between(text, start, end) {
  const i = text.indexOf(start), j = text.indexOf(end, i + start.length);
  if (i < 0 || j < 0) throw Error('Missing source boundary: ' + start);
  return text.slice(i + start.length, j);
}

// The controlled path reuses the pinned step function verbatim with just
// its retrieval dependency supplied lexically. Neither the ordinary step
// nor the original source file is rewritten. No runtime code generation.
function withRetrieval(text, step, lookup) {
  const start = text.indexOf('function ' + step + '(');
  const end = text.indexOf('\n}', start) + 2;
  const fn = text.slice(start, end);
  if (start < 0 || end < 2 || !fn.includes('const rec = ' + lookup + '(') ||
      !fn.includes('frame, events };')) throw Error('Unexpected observer step');
  return 'function controlled(' + lookup + ') { return ' + fn + '; }';
}

module.exports = function sources(recall, v2) {
  pinned('recall.html', recall, '7db227e7b82766fd00a3c9286da6e5a953e441cf9606e4ded56ee2765d97d484');
  pinned('v2/engine.js', v2, '9a7d12b95489a7c5db7aa59c405b4ba939fa3d1d241f1c79e61212b080a16300');
  const legacy = between(recall, 'const NativeR12=(()=>{', '// Re-run the recorded stimulus schedule');
  const meter = between(recall, '// rows with the same token replay checks used for a direct Meter recording.',
    'const $=id=>document.getElementById');
  const current = between(v2, 'const SDV2 = (() => {', 'return Object.freeze({ replay, fork, demo });');
  const body = [
    '// QOFT / QOSMOS, Donald Tuttle, MPL-2.0. Native and fixed-token implementations',
    '// from AI Meter recall.html, based on https://github.com/donaldtuttle/qoft-calculus/tree/0f440d8',
    'const v1 = (() => {', legacy,
    withRetrieval(legacy, 'xiStep', 'recall'),
    'return { createSession, restoreSession, seedToInt, initCtx, initPsi, warmStartSelfModel, xiStep, hashPsi, controlled, recall, stimulusVec, mulberry32, alignment };',
    '})();',
    'const meter = (() => {', meter,
    withRetrieval(meter, 'xiStep', 'recall'),
    'return { readMeter, replay, syntheticMeter, initCtx, initPsi, warmStartSelfModel, xiStep, hashPsi, controlled, recall, mulberry32, alignment };',
    '})();',
    v2.slice(0, v2.indexOf('const SDV2 = (() => {')),
    'const v2 = (() => {', current,
    withRetrieval(current, 'stepSimulation', 'retrieveSimilarMemory'),
    'return { createSession, replay, createContext, createInitialState, initializeSmoothedState, stepSimulation, hashState, controlled, recall: retrieveSimilarMemory, stimulusVec, mulberry32, alignment };',
    '})();',
  ].join('\n');
  // The non-ASCII characters in these pinned sources occur in strings and
  // comments only. Escaping them preserves the exact ID bytes used in hashes.
  return body.replace(/[^\x00-\x7f]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))
    .replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n');
};
