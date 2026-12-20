// No application storage, page-to-page messages or network writes. Private
// files are read once and identified on future visits by a SHA-256 digest.
function createController(current) {
  const runner=buildRunner();
  const schemaVersion='research-batch/v1';
  const same=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
  let source, prepared, pendingReplay, job, manifest, active=false;
  function check(ok,why) { if (!ok) throw Error(why); }
  async function digest(bytes) {
    check(globalThis.crypto?.subtle,'Use a secure local file or HTTPS for input verification.');
    const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
    return Array.from(hash,x=>x.toString(16).padStart(2,'0')).join('');
  }
  const bytes=text=>new TextEncoder().encode(text);
  function decode(data) {
    try {
      const parsed=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(data));
      if (!parsed || typeof parsed!=='object' || Array.isArray(parsed)) throw Error();
      return parsed;
    } catch {throw Error('Choose a complete JSON file. No content was sent or saved.');}
  }
  function details() {
    return {source:source.type, kind:prepared.kind, steps:prepared.steps, seed:prepared.seed,
      config:prepared.config, runCount:prepared.runCount||1, runIndex:prepared.runIndex||0,
      canSetLength:source.canSetLength, sourceHashError:prepared.sourceHashError};
  }
  async function prepare(which,length=160,runIndex,refresh=false) {
    check(!active,'Cancel the active batch before switching sources.');
    const type=which==='demo'?'demo':which==='lab'?'lab':'file';
    let input=null, data;
    if (type==='lab') {
      check(current,'Open the original Lab session in State Dynamics Lab first.');
      input=current();
      // Match the Lab's native file serialization for later offline replay.
      data=bytes(JSON.stringify(input,null,2));
    } else if (type==='file') {
      data=await which.arrayBuffer();
      input=decode(data);
    } else data=bytes('research-batch:meter-demo:v1:160');
    const fingerprint=await digest(data);
    if (refresh && type==='lab' && source?.digest===fingerprint) return null;
    const next=await runner.prepare(input,length,runIndex);
    const canSetLength=next.kind!=='meter' && input.frameCount===0;
    source={type,digest:fingerprint,kind:next.kind,seed:next.seed,steps:next.steps,
      runIndex:next.runIndex??0,canSetLength};
    prepared=next;
    job=manifest=pendingReplay=null;
    return details();
  }
  function validateReplay(saved) {
    check(saved.schemaVersion===schemaVersion && saved.version===BUILD.version &&
      same(saved.engines,BUILD.engines) && saved.build===BUILD.build,
      'Manifest version mismatch. Use the same Batch build that produced this file.');
    const {type,steps,runIndex,digest:hash}=saved.source||{};
    check(['demo','lab','file'].includes(type) && Number.isInteger(steps) && steps>0 && steps<=16384 &&
      /^[a-f0-9]{64}$/.test(hash) && Number.isInteger(runIndex) && runIndex>=0 && runIndex<=1,
      'Invalid manifest source.');
  }
  async function reload(file) {
    check(!active,'Wait for the active run.');
    const saved=decode(await file.arrayBuffer());
    validateReplay(saved);
    const previous=[source,prepared,job,manifest,pendingReplay];
    try {
      const {type,digest:hash,steps,runIndex}=saved.source;
      if (type==='demo') await prepare('demo');
      else if (source?.digest!==hash && type==='lab' && current) await prepare('lab',steps);
      check(source?.digest===hash && source.runIndex===runIndex && source.steps===steps,
        'Select the matching original JSON, run and length first, then reopen the manifest. Private inputs stay local.');
      check(same(prepared.config,saved.config) && saved.source.kind===prepared.kind &&
        saved.source.seed===prepared.seed,'The source configuration differs from this manifest.');
      const {seeds,plan}=runner.validate(prepared,saved.plan);
      check(same(seeds,saved.seeds) && same(plan,saved.plan) &&
        same(saved.bootstrap,{...runner.bootstrap,seed:plan.bootstrapSeed}), 'Manifest settings are inconsistent.');
      pendingReplay=saved;
      job=manifest=null;
      return {source:details(),plan};
    } catch(e) {
      [source,prepared,job,manifest,pendingReplay]=previous;
      throw e;
    }
  }
  async function start(plan,progress,resume=false) {
    check(!active && prepared,'Select a source before starting.');
    if (resume) check(job?.cancelled,'There is no paused batch.');
    else job=runner.schedule(prepared,plan);
    active=true;
    manifest=null;
    try {
      const result=await runner.execute(job,progress);
      if (result.cancelled) return result;
      // Immutable run order means worker completion order cannot affect ranks,
      // bootstrap draws, floating point accumulation, or exported rows.
      const checksum=await digest(bytes(runner.csv(job)));
      manifest={schemaVersion,...BUILD,source:{...source},config:prepared.config,
        plan:job.plan,seeds:job.seeds,derivation:job.plan.seeds.type==='master'?runner.masterRule:
          job.plan.seeds.type==='list'?'Ordered list. Named seeds use native seedToInt.':'Inclusive ascending uint32 range',
        bootstrap:{...runner.bootstrap,seed:job.plan.bootstrapSeed},
        window:{start:job.plan.a,end:job.plan.b,pairedStepsPerSeed:job.plan.b-job.plan.a+1},
        unit:'seed',primary:job.plan.primary,exploratory:runner.metrics.filter(k=>k!==job.plan.primary),
        direction:'intervention minus baseline',eventScale:'events per step; raw counts also in CSV',
        distance:'Euclidean separation per step against the same-seed baseline, nonnegative',
        prediction:'Input-tracking error (identity forecast). L2 of entering latent vs current clean 12D observation before noise, recall or update. Lower means closer tracking.',
        coherence:'Internal state-input alignment and steering. Alone it cannot establish memory utility or correctness.',
        controls:result.controls,controlAudit:result.controlAudit,
        controlProtocol:result.controls ? {
          reference:'Recall ON per seed and step. All contrasts subtract ON. Zero strength means no injection.',
          strength:'L2 of the actual reference injection. Six rescaled directions, including reversed reference.',
          random:'Mulberry32(seed XOR 0x5eed5eed), uniform index into own current summaries on active steps',
          least:'Minimum alignment to entering state in own summaries, first on ties',
          selfavg:'Updated running state, no store after cutoff',echo:'Entering state, no store after cutoff',
          const:'One normalized 12-vector of 2u-1 using Mulberry32(seed XOR 0x00c0ffee)',
          negate:'Opposite of the reference injection',role:'Controls are exploratory'
        } : null,
        execution:result.execution,summary:result.summary,excluded:result.excluded,
        verified:result.verified,rowsSha256:checksum,browser:navigator.userAgent,timestamp:new Date().toISOString()};
      if (pendingReplay && same(job.plan,pendingReplay.plan)) {
        result.matched=same(result.controls,pendingReplay.controls) &&
          same(result.controlAudit,pendingReplay.controlAudit) &&
          same(manifest.controlProtocol,pendingReplay.controlProtocol) &&
          same(result.summary,pendingReplay.summary) && checksum===pendingReplay.rowsSha256 &&
          same(result.excluded,pendingReplay.excluded) && result.verified===pendingReplay.verified;
      }
      return result;
    } finally { active=false; }
  }
  function save(kind) {
    check(manifest && !active,'Complete the batch before downloading.');
    const csv=kind==='csv';
    const data=csv ? runner.csv(job) : JSON.stringify(manifest,null,2);
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([data],{type:csv?'text/csv;charset=utf-8':'application/json'}));
    link.download='research-batch-'+job.plan.primary+(csv?'.csv':'.json');
    link.hidden=true;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  }
  return {current,prepare,reload,start,resume:progress=>start(null,progress,true),
    cancel:()=>runner.cancel(job),save};
}

function install(button,current) {
  const dialog=document.createElement('dialog');
  dialog.id='batch-dialog';
  dialog.setAttribute('aria-label','Batch experiments');
  dialog.innerHTML=`<style>
    #batch-dialog{margin:auto;width:min(1280px,98vw);height:96dvh;max-width:none;max-height:96vh;padding:0;overflow:hidden;border-radius:13px;border:1px solid #414143;background:#0a0b0d;color:#ecece8;color-scheme:dark}
    #batch-dialog[open]{display:flex;flex-direction:column}
    #batch-dialog::backdrop{background:rgba(0,0,0,.82)}
    #batch-toolbar{display:flex;align-items:center;justify-content:space-between;flex:none;padding:7px 16px;gap:8px;background:#121318;border-bottom:1px solid #333438;font:12px/1.4 "IBM Plex Mono",monospace}
    #batch-toolbar button{border:1px solid #62583b;color:#e8d59a;background:#1a1b21;font:inherit;border-radius:7px;padding:8px 14px;min-height:38px;cursor:pointer}
    #batch-host{display:block;flex:1;min-height:0;overflow:auto;overscroll-behavior:contain}
    @media(max-width:680px){#batch-dialog{width:100vw;height:100dvh;max-height:100dvh;border:0;border-radius:0}#batch-toolbar{padding:5px 12px}}
    body:has(#batch-dialog[open]){overflow:hidden}
  </style><div id="batch-toolbar"><span>Research Suite / Batch</span><button type="button" id="leave-batch">Back</button></div><div id="batch-host"></div>`;
  document.body.append(dialog);
  const root=dialog.querySelector('#batch-host').attachShadow({mode:'open'});
  const back=dialog.querySelector('#leave-batch');
  back.textContent=current?'Back to Lab':'Back to Recall';
  const api=createController(current);
  let view;
  function leave() {
    if (view?.running) api.cancel();
    dialog.close();
  }
  back.addEventListener('click',leave);
  dialog.addEventListener('cancel',event=>{event.preventDefault();leave();});
  dialog.addEventListener('keydown',e=>e.stopPropagation());
  button.addEventListener('click',()=>{
    dialog.showModal();
    if (!view) view=mountBatch(root,api);
    else view.refresh();
  });
}
window.ResearchBatch=Object.freeze({install});
