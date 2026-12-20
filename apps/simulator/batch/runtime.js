// Only trusted, bundled functions enter the worker script. Messages carry data.
function batchWorker() {
  const core = createCore(), stats = createStats();
  let source, plan;
  self.onmessage = ({data}) => {
    try {
      if (data.type === 'prepare') {
        self.postMessage({value:core.prepare(data.input,data.length,data.runIndex)});
      } else if (data.type === 'init') {
        source = data.source;
        plan = data.plan;
        self.postMessage({ready:true});
      } else {
        const summary = data.type === 'stats';
        const gen = summary ? stats.benchmark(data.rows,data.seed) : core.pair(source,data.seed,plan);
        let step;
        while (!(step=gen.next()).done) {
          if (summary && Math.round(step.value*200)%4===0) self.postMessage({progress:step.value});
        }
        self.postMessage({value:step.value});
      }
    } catch (error) {
      self.postMessage({error:error.message});
    }
  };
}

function buildRunner() {
  const core = createCore(), stats = createStats();
  const metrics = ['coherence','confidence','update','drift','entropy','events','distance','prediction'];
  const modes = ['basin','align','disrupt','quiet','periodic'];
  const masterRule = 'Weyl32 + fmix32 v1, first word after increment';
  const wait = () => new Promise(resolve => setTimeout(resolve,0));
  const requireValue = (condition, message) => { if (!condition) throw Error(message); };
  const integer = (x,lo=0,hi=0xffffffff) => Number.isInteger(x) && x>=lo && x<=hi;
  const same = (x,y) => JSON.stringify(x)===JSON.stringify(y);
  function resolveSeeds(spec) {
    const {type,values,start,end,master,count} = spec || {};
    let seeds, description;
    if (type==='list') {
      requireValue(Array.isArray(values) && integer(values.length,1,4096) &&
        values.every(v=>integer(v) || (typeof v==='string' && /^0x[0-9a-f]+$/i.test(v))), 'Check the seed list.');
      seeds = values.map(core.normalizeSeed);
      description = {type,values:values.slice()};
    } else if (type==='range') {
      requireValue(integer(start)&&integer(end)&&integer(end-start,0,4095),'Check the inclusive seed range.');
      seeds = Array.from({length:end-start+1},(_,i)=>start+i);
      description = {type,start,end};
    } else {
      requireValue(type==='master'&&integer(master)&&integer(count,1,4096),'Check the master seed and count.');
      let state = master;
      seeds = Array.from({length:count},()=>{
        let z = state = (state + 0x9e3779b9)>>>0;
        z = Math.imul(z^(z>>>16),0x85ebca6b);
        z = Math.imul(z^(z>>>13),0xc2b2ae35);
        return (z^(z>>>16))>>>0;
      });
      description = {type,master,count};
    }
    requireValue(new Set(seeds).size===seeds.length,'Two entries resolve to the same observer seed.');
    return {seeds,description};
  }
  function validate(p,input) {
    const {k,a,b,intervention,mode,primary,bootstrapSeed} = input || {};
    const {seeds,description} = resolveSeeds(input?.seeds);
    requireValue(metrics.includes(primary),'Choose a primary metric before running.');
    requireValue(integer(bootstrapSeed),'Invalid bootstrap seed.');
    requireValue(integer(k,-1,p.steps-2)&&integer(a,0,p.steps-1)&&integer(b,a,p.steps-1),'Check the intervention and window.');
    requireValue(['recall','writes','input'].includes(intervention),'Invalid intervention.');
    requireValue(intervention!=='input'||(p.kind!=='meter'&&modes.includes(mode)),'Only native sessions can change the input.');
    const plan={seeds:description, k,a,b,intervention,mode:modes.includes(mode)?mode:'basin',primary,bootstrapSeed};
    return {plan,seeds};
  }

  // One message in flight per worker. An unavailable worker is a transport
  // failure; scientific validation errors are never retried as successes.
  class TransportError extends Error {}
  function makeWorker() {
    let worker,url;
    try {
      const js = [createCore.toString(),createStats.toString(),'('+batchWorker.toString()+')();'].join('\n');
      url=URL.createObjectURL(new Blob([js],{type:'text/javascript'}));
      worker=new Worker(url);
    } catch {
      if (url) URL.revokeObjectURL(url);
      throw new TransportError();
    }
    let finish;
    function request(message,progress) {
      return new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>finish(null,new TransportError()),60000);
        finish=(value,error)=>{
          clearTimeout(timer);
          finish=null;
          if (error) reject(error); else resolve(value);
        };
        worker.onerror=e=>{e.preventDefault();finish?.(null,new TransportError());};
        worker.onmessageerror=()=>finish?.(null,new TransportError());
        worker.onmessage=({data})=>{
          if (data.progress!==undefined) return progress?.(data.progress);
          if (data.error) finish?.(null,new Error(data.error));
          else finish?.(data.value);
        };
        try {worker.postMessage(message);} catch {finish(null,new TransportError());}
      });
    }
    function close() {
      worker.terminate();
      URL.revokeObjectURL(url);
      finish?.(null,new TransportError());
    }
    return {request,close};
  }
  async function prepare(input,length,runIndex) {
    if (typeof Worker==='function') {
      let w;
      try {
        w=makeWorker();
        return await w.request({type:'prepare',input,length,runIndex});
      } catch(e) { if (!(e instanceof TransportError)) throw e; }
      finally { w?.close(); }
    }
    await wait();
    return core.prepare(input,length,runIndex);
  }
  function csv(job) {
    const fields=['coherence','prediction','deltaCoherence','deltaPrediction','hash'];
    const enabled=job.plan.intervention==='recall' &&
      (job.source.config.ablations ?? job.source.config.mechanisms).memory;
    const extra=enabled ? ['matched','active','maxNormError',
      ...core.controls.flatMap(k=>fields.map(f=>k+'_'+f))] : [];
    const header=['seed','status','verified','baselineHash','interventionHash','baselineEvents','interventionEvents',
      ...metrics.flatMap(key=>['baseline_'+key,'intervention_'+key,'delta_'+key]),'deltaEvents','pairedSteps',...extra,'reason'];
    const table=job.seeds.map((seed,i)=>{
      const r=job.done[i];
      if (r.error) return [seed,'excluded',...Array(header.length-3).fill(''),r.error];
      return [seed,'included',r.verified,r.baselineHash,r.interventionHash,r.baselineEvents,r.interventionEvents,
        ...metrics.flatMap(key=>[r.baseline[key],r.intervention[key],r.delta[key]]),
        r.interventionEvents-r.baselineEvents,job.plan.b-job.plan.a+1,
        ...(enabled ? [r.controlAudit.matched,r.controlAudit.active,r.controlAudit.maxNormError,
          ...core.controls.flatMap(k=>fields.map(f=>r.controls[k][f]))] : []),''];
    });
    return [header,...table].map(row=>row.map(v=>typeof v==='string' && /[",\r\n]/.test(v)
      ? '"'+v.replaceAll('"','""')+'"' : String(v)).join(',')).join('\r\n')+'\r\n';
  }
  function schedule(source,planInput) {
    const {seeds,plan}=validate(source,planInput);
    return {source,plan,seeds,done:Array(seeds.length).fill(null),cancelled:false,pool:[]};
  }
  function cancel(job) {
    if (!job) return;
    job.cancelled=true;
    for (const w of job.pool.splice(0)) w.close();
  }
  async function execute(job,notify) {
    job.cancelled=false;
    const {seeds,source,plan,done,pool}=job;
    const total=seeds.length;
    let count=done.filter(Boolean).length, execution='workers', last=0;
    function progress(fraction, stage, force=false) {
      const now=performance.now();
      if (!force && now-last<40) return;
      last=now;
      notify({fraction,done:count,total,stage,execution});
    }
    const mark=()=>progress(.85*count/total,'Running paired seeds');
    const infer=f=>progress(.85+.15*f,'bootstrap');
    const nextFrame=async function(gen,report) {
      let slice=performance.now(), result;
      while (!(result=gen.next()).done) {
        if (job.cancelled) return;
        if (report) report(result.value);
        if (performance.now()-slice>8) {await wait();slice=performance.now();}
      }
      return result.value;
    };
    const exclude=(seed,e)=>{
      // Never pass through imported text or parser messages.
      const known=/^(Recorded baseline hash mismatch at (?:step -?\d+|the initial state \(step -1\))\.|Shared history differs at step \d+\.|Initial states differ\.|Unusable control direction at step \d+\.|Non-finite output at step \d+\.)$/;
      if (!known.test(e.message)) throw Error('The paired engine run failed. No result was saved.');
      return {seed,error:e.message};
    };
    const finish=async worker=>{
      const rows=done.filter(r=>r&&!r.error),excluded=done.filter(r=>r?.error);
      if (source.sourceHashError && !seeds.includes(source.seed)) {
        excluded.push({seed:source.seed,error:source.sourceHashError,sourceOnly:true});
      }
      let batch=null;
      progress(.85,'bootstrap',true);
      if (rows.length) {
        batch=worker ? await worker.request({type:'stats',rows,seed:plan.bootstrapSeed},infer)
          : await nextFrame(stats.benchmark(rows,plan.bootstrapSeed),infer);
      }
      if (job.cancelled) return {cancelled:true};
      const {summary=null,controls=null}=batch || {};
      const controlAudit=controls ? rows.reduce((total,row)=>{
        const audit=row.controlAudit;
        total.matched+=audit.matched;
        total.active+=audit.active;
        total.maxNormError=Math.max(total.maxNormError,audit.maxNormError);
        return total;
      },{matched:0,active:0,maxNormError:0}) : null;
      progress(1,'Complete',true);
      return {rows,excluded,verified:rows.filter(r=>r.verified).length,summary,controls,controlAudit,execution,cancelled:false};
    };
    const drain=async worker=>{
      let slice=performance.now();
      while (!job.cancelled) {
        const i=pending.shift();
        if (i===undefined) return;
        const seed=seeds[i];
        let value;
        try {
          value=worker ? await worker.request({type:'pair',seed}) : await nextFrame(core.pair(source,seed,plan));
        } catch(e) {
          if (e instanceof TransportError) throw e;
          value=exclude(seed,e);
        }
        if (job.cancelled || !value) return;
        done[i]=value;
        count++;
        mark();
        if (!worker && performance.now()-slice>8) {await wait();slice=performance.now();}
      }
    };
    const unfinished=()=>seeds.map((_,i)=>i).filter(i=>done[i]===null);
    let pending=unfinished();
    progress(.85*count/total,'Starting',true);
    if (typeof Worker==='function') {
      try {
        const size=Math.min(4,Math.max(1,navigator.hardwareConcurrency||2),Math.max(1,pending.length));
        for (let i=0;i<size;i++) pool.push(makeWorker());
        await Promise.all(pool.map(w=>w.request({type:'init',source,plan})));
        if (!job.cancelled) await Promise.all(pool.map(drain));
        if (!job.cancelled) return await finish(pool[0]);
      } catch(e) {
        if (!(e instanceof TransportError)) throw e;
      } finally {for (const w of pool.splice(0)) w.close();}
    }
    if (job.cancelled) return {cancelled:true};
    execution='main thread';
    pending=unfinished();
    progress(.85*count/total,'Resuming in short local tasks',true);
    await drain(null);
    return job.cancelled?{cancelled:true}:finish(null);
  }
  return {metrics,masterRule,prepare,validate,schedule,cancel,execute,csv,bootstrap:stats.bootstrap};
}
