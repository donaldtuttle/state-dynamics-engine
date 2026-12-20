// Batch inspector. The host owns the source, execution and private-safe exports.
function mountBatch(root, api) {
  'use strict'
  root.innerHTML = `
  <style>
    :host{display:block;min-width:0;color-scheme:dark}
    *{box-sizing:border-box;min-width:0}
    [hidden]{display:none!important}
    .page{
      --bg:#0a0b0d;--panel:#121318;--raised:#1a1b21;--line:#303137;--muted:#b0b2ba;
      --ink:#ecece8;--gold:#e8d59a;--warn:#efab98;
      --mono:"IBM Plex Mono",ui-monospace,"SFMono-Regular",Consolas,monospace;
      color:var(--ink);background:var(--bg);text-align:left;letter-spacing:normal;
      font:400 14px/1.5 "IBM Plex Sans",system-ui,-apple-system,"Segoe UI",sans-serif;
      font-variant-numeric:tabular-nums;container-type:inline-size;overflow-wrap:anywhere
    }
    .shell{width:min(1230px,96%);margin:auto;padding:18px 0 34px}
    input,select,button,textarea{
      color:inherit;background:var(--bg);border:1px solid #414249;border-radius:7px;
      font:inherit;line-height:1.35;width:100%;padding:8px 10px;min-height:38px;max-width:100%
    }
    button,select,summary{cursor:pointer}
    input,textarea{font-family:var(--mono);font-size:13px}
    textarea{resize:vertical}
    button{width:auto;background:var(--raised);font-weight:500;font-size:13px;padding:8px 13px}
    button:enabled:hover,select:enabled:hover,input:enabled:hover,textarea:enabled:hover{border-color:var(--gold)}
    :focus-visible{outline:2px solid var(--gold);outline-offset:3px}
    :disabled:not(fieldset):not(option){opacity:.48;cursor:default}
    button.main{background:var(--gold);color:#15130d;border-color:var(--gold);font-weight:600}
    button.main:enabled:hover{background:#f8eac0}
    button[aria-pressed=true]{color:var(--gold);border-color:#8d7d54;background:#26231e}
    fieldset{border:0;min-inline-size:0;padding:0;margin:0}
    h1,h2,h3,p,dl,dd,ul,figure{margin:0}
    h1,h2,h3{line-height:1.2;font-weight:560;letter-spacing:-.02em}
    h1{font-size:clamp(23px,3.3vw,29px)}
    h2{font-size:18px}
    h3{font-size:16px}
    p{margin-top:5px}
    p,small{color:var(--muted);font-size:13px}
    small{display:block;font-size:12px}
    strong{font-weight:600}
    .mono,output,dd{font-family:var(--mono)}
    .gold{color:var(--gold)}
    .kicker,.tag{font:500 11px/1.4 var(--mono);letter-spacing:.11em;text-transform:uppercase}
    .kicker{display:block;color:var(--gold);margin-bottom:5px}
    .tag{border-radius:5px;padding:4px 8px;letter-spacing:.055em;border:1px solid #575246;color:var(--gold)}
    .row,.between{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
    .between{justify-content:space-between;gap:12px}
    .two,.three{display:grid;gap:10px;grid-template-columns:repeat(2,minmax(0,1fr))}
    .three{grid-template-columns:repeat(3,minmax(0,1fr))}
    .panel{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:18px}
    .stack{display:grid;gap:14px;align-content:start}
    .layout{display:grid;grid-template-columns:minmax(340px,.93fr) minmax(0,1.88fr);align-items:start;gap:14px}
    .rule{border-top:1px solid var(--line);margin-top:14px;padding-top:14px}
    .source{padding:14px 18px;gap:10px}
    .source strong{font-size:15px}
    .source select{width:auto}
    #length{width:96px}
    #sourceMeta{margin-top:3px}
    label{display:block;color:var(--muted);font-size:12px;font-weight:500}
    label>select,label>input,label>textarea{display:block;margin-top:5px;color:var(--ink);font-weight:400;font-size:14px}
    label>input,label>textarea{font-size:13px}
    #settings .group{display:grid;gap:10px}
    #settings .group:first-child{padding-top:14px}
    #run{width:100%;font-size:14px;min-height:44px}
    #runHint{margin-top:7px}
    #error{color:var(--warn);padding:12px 15px;margin:0;border:1px solid #6c4d46;border-radius:8px;background:#241a19}
    #error:empty,#status:empty,#matched:empty{display:none}
    #status{color:var(--gold);font-size:13px;margin:0}
    #matched{padding-top:10px}
    .warn{color:var(--warn)}
    progress{width:100%;display:block;margin-top:12px;height:9px;accent-color:var(--gold)}
    .design{background:#0e0f13;border:1px solid var(--line);border-radius:9px;padding:16px 15px}
    .lane{display:grid;align-items:center;grid-template-columns:80px 1fr;gap:6px;color:var(--muted);font-size:12px;margin-top:12px}
    .track{position:relative;height:14px;background:#292a30;border-radius:3px}
    .track i,.track b{position:absolute;inset:0 0 0 var(--cut);background:#434652;border-radius:0 3px 3px 0}
    .track i.changes{background:#635940}
    .track b{left:var(--left);width:var(--span);background:#b6becc;border-radius:2px;min-width:1px}
    .track i.changes+b{background:var(--gold)}
    #windowNote{margin-top:14px}
    .legend{font-size:12px;color:var(--muted);gap:14px;margin-top:10px}
    .legend span{display:inline-flex;gap:7px;align-items:center}
    .legend span:before{content:"";display:inline-block;width:10px;height:10px;background:var(--gold);border-radius:2px}
    .legend .zero:before{width:2px;height:13px;background:#df9987}
    .legend .mean:before{width:16px;height:2px;background:#ecece8;box-shadow:0 0 0 1px #212124}
    .metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1px;background:var(--line);border-radius:8px;border:1px solid var(--line);overflow:hidden}
    .metrics>div{padding:11px 13px;background:#0e0f13}
    dt{font-size:12px;color:var(--muted);margin-bottom:3px}
    dd{font-size:14px;font-weight:500}
    #mean{font-size:clamp(22px,4.5vw,31px);font-weight:500;line-height:1.4;color:var(--gold);letter-spacing:-.04em}
    #ci{font:500 15px/1.5 var(--mono)}
    #chart svg{width:100%;height:auto;display:block}
    #chart{margin-top:8px}
    #metricRows{display:grid;gap:6px;margin-top:12px}
    #metricRows button{display:grid;grid-template-columns:1.4fr minmax(92px,.68fr) 1fr;gap:8px;align-items:center;text-align:left;padding:9px 12px}
    #metricRows button span:last-child{text-align:right}
    #metricRows small{font-size:11px}
    #metricRows .mono{font-size:12px;text-align:right}
    #metricRows button[aria-pressed=true] small{color:var(--gold)}
    .fork-fields{grid-template-columns:1.85fr 1fr}
    #control-results{container-type:inline-size}
    #control-results table{table-layout:fixed;width:100%;border-collapse:collapse;margin:14px 0 10px;background:#0e0f13}
    #control-results th,#control-results td{padding:8px 12px;border-bottom:1px solid var(--line);text-align:right;font-weight:500}
    #control-results th:first-child{width:30%;text-align:left;font-size:13px}
    #control-results thead th{font-size:13px;background:#1e1f25;color:var(--ink);vertical-align:top}
    #control-results tbody tr[data-control=recall]{background:#17181d}
    #control-results tbody tr[data-control=off]{background:#242118;color:var(--gold)}
    #control-results tbody tr:hover{background:#24252d}
    #control-results td{font:500 14px/1.4 var(--mono)}
    #control-results th small{margin-top:2px;font-weight:400}
    #control-results .control-ci{display:flex;justify-content:flex-end;flex-wrap:wrap;column-gap:4px;font:400 12px/1.45 var(--mono);margin-top:2px}
    #control-results .control-ci span{white-space:nowrap}
    #control-results .control-negative{font-family:var(--mono)}
    #control-results details{margin-top:12px;padding-top:10px;border-top:1px solid var(--line)}
    #control-results dl{display:grid;grid-template-columns:auto 1fr;gap:6px 14px;margin-top:10px}
    #control-results dt{color:var(--ink);font-weight:500;margin:0}
    #control-results dd{color:var(--muted);font-family:inherit;font-size:13px;font-weight:400}
    #controlAudit{margin-top:8px}
    @container(max-width:630px){
      #control-results th,#control-results td{padding:7px 6px}
      #control-results th:first-child{width:31%}
      #control-results th:first-child,#control-results thead th{font-size:12px}
      #control-results th small{font-size:11px}
      #control-results td{font-size:13px}
      #control-results .control-ci{font-size:11px}
    }
    @container(max-width:360px){
      #control-results th,#control-results td{padding:6px 4px}
      #control-results td{font-size:12px}
      #control-results .control-ci{font-size:10.5px}
    }
    details summary{font-weight:500}
    details ul{max-height:240px;overflow:auto;padding:8px 0 0 18px;color:var(--muted);font-size:13px}
    details li+li{margin-top:6px}
    @container(max-width:935px){
      .layout{grid-template-columns:minmax(305px,.87fr) minmax(0,1.3fr)}
      .metrics{grid-template-columns:repeat(2,minmax(0,1fr))}
      #metricRows button{grid-template-columns:1fr auto}
      #metricRows button span:last-child{grid-column:1/-1;text-align:left}
      #metricRows button span:last-child small{display:inline}
    }
    @container(max-width:740px){
      .shell{width:94%;padding:14px 0 24px}
      .layout{grid-template-columns:1fr}
      .panel{padding:14px}
      .source .row{flex:1 1 100%}
      .source button,.source select{flex:1}
      .stack,.layout{gap:12px}
      .metrics>div{padding:9px}
      .lane{grid-template-columns:66px 1fr}
      .design{padding:12px}
      #ci{font-size:14px}
      #metricRows button{padding:9px}
      label>input,label>textarea,label>select,input,select{font-size:16px}
    }
    @media(pointer:coarse),(max-width:640px){input,button,select{min-height:44px}}
  </style>
  <div class="page">
    <div class="shell stack">
      <header class="between">
        <div>
          <span class="kicker">Paired observer seeds</span>
          <h1>Batch comparison</h1>
          <p>Compare paired paths for each observer seed.</p>
        </div>
        <div class="row">
          <button id="loadManifest">Load manifest</button>
          <input id="manifestFile" type="file" accept=".json,application/json" hidden>
        </div>
      </header>
      <section class="panel source between" aria-label="Batch source">
        <div>
          <strong id="sourceName">Preparing source</strong>
          <small id="sourceMeta"></small>
          <small class="warn" id="sourceWarning" hidden></small>
        </div>
        <div class="row">
          <select id="sourceRun" aria-label="Meter run" hidden></select>
          <button id="current" hidden>Current Lab</button>
          <button id="demo">Synthetic demo</button>
          <button id="openSource">Open JSON</button>
          <input id="sourceFile" type="file" accept=".json,application/json" hidden>
        </div>
        <div id="lengthBox" class="row" hidden>
          <label for="length">Simulate steps</label>
          <input type="number" id="length" min="1" step="1" value="160">
          <button id="setLength">Apply length</button>
        </div>
      </section>
      <p id="error" role="alert"></p>
      <p id="status" role="status"></p>
      <div class="layout">
        <form id="setup" class="panel" autocomplete="off" novalidate>
          <h2>Batch settings</h2>
          <fieldset id="settings">
            <div class="group">
              <label>Observer seeds
                <select id="seedType">
                  <option value="range">Inclusive range</option>
                  <option value="list">Seed list</option>
                  <option value="master">Master seed and count</option>
                </select>
              </label>
              <div id="rangeFields" class="two">
                <label>First seed<input id="start" value="0" spellcheck="false"></label>
                <label>Last seed<input id="end" value="255" spellcheck="false"></label>
              </div>
              <label id="listFields" hidden>Seeds, separated by commas or spaces
                <textarea id="list" rows="3" spellcheck="false" placeholder="0, 1, 2, 0x51e1d"></textarea>
              </label>
              <div id="masterFields" class="two" hidden>
                <label>Master seed<input id="master" value="0" spellcheck="false"></label>
                <label>Count<input id="count" type="number" min="1" max="4096" value="256"></label>
              </div>
              <small id="seedHelp"></small>
              <button type="button" id="recorded" hidden>Use recorded seed</button>
            </div>
            <div class="group rule">
              <div class="two fork-fields">
                <label>Intervention
                  <select id="intervention" aria-describedby="controlSetup">
                    <option value="recall" id="recallChoice">Recall off + controls</option>
                    <option value="writes">Writes off</option>
                    <option value="input" id="forkChoice">Change input</option>
                  </select>
                </label>
                <label>After step k<input type="number" id="k" min="-1" step="1"></label>
              </div>
              <small id="controlSetup" hidden></small>
              <label id="modeField" hidden>Input mode
                <select id="mode">
                  <option value="basin">Basin</option>
                  <option value="quiet">Quiet</option>
                  <option value="align">Align</option>
                  <option value="disrupt">Disrupt</option>
                  <option value="periodic">Periodic</option>
                </select>
              </label>
              <div class="two">
                <label>Window start (a)<input type="number" id="a" min="0" step="1"></label>
                <label>Window end (b)<input type="number" id="b" min="0" step="1"></label>
              </div>
              <small id="paired"></small>
            </div>
            <div class="group rule">
              <label>Primary metric <span class="gold">(required)</span>
                <select id="primary" required>
                  <option value="">Choose before running</option>
                </select>
              </label>
              <small id="metricHelp" hidden></small>
              <label>Bootstrap seed<input id="bootstrapSeed" value="20261220" spellcheck="false"></label>
              <small>95% percentile interval from 10,000 resamples across seeds. Other metrics are exploratory.</small>
            </div>
          </fieldset>
          <div class="rule">
            <button class="main" type="submit" id="run" disabled>Run batch</button>
            <small id="runHint"></small>
          </div>
        </form>
        <div class="stack">
          <section class="panel" id="work" hidden>
            <div class="between">
              <div>
                <h2 id="stage">Running batch</h2>
                <small id="counts"></small>
              </div>
              <div class="row">
                <button id="cancel">Cancel</button>
                <button id="resume" class="main" hidden>Resume</button>
              </div>
            </div>
            <progress id="progress" aria-label="Batch progress" max="1" value="0"></progress>
          </section>
          <section class="panel stack" id="preview">
            <div>
              <span class="kicker">Study design</span>
              <h2 id="sampleSize">One pair per seed</h2>
              <p id="designText"></p>
            </div>
            <div class="design" id="lanes">
              <h3 id="designTitle"></h3>
              <div aria-hidden="true">
                <div class="lane">Baseline<div class="track"><i></i><b></b></div></div>
                <div class="lane">Intervention<div class="track"><i class="changes"></i><b></b></div></div>
              </div>
              <small id="windowNote"></small>
            </div>
            <div>
              <h3>How to read the result</h3>
              <p id="direction"></p>
              <p>Each seed contributes one value. Steps within a seed are autocorrelated.</p>
            </div>
          </section>
          <div class="stack" id="results" hidden>
            <section class="panel">
              <div class="between">
                <h2 id="resultTitle">Batch results</h2>
                <div class="row">
                  <button id="csv">Save CSV</button>
                  <button id="json">Save manifest</button>
                </div>
              </div>
              <p id="resultPlan"></p>
              <small id="verification"></small>
              <small id="matched" role="status"></small>
              <details class="rule" id="exclusions" hidden>
                <summary id="exclusionLabel"></summary>
                <ul id="reasons"></ul>
              </details>
            </section>
            <section class="panel" id="control-results" hidden aria-labelledby="controlTitle">
              <div class="between">
                <h2 id="controlTitle">Recall benchmark</h2>
                <span id="controlN" class="tag"></span>
              </div>
              <p id="controlScope"></p>
              <p>Each change is the arm minus Recall ON for the same seed. Intervals are 95% bootstrap CIs for the means.</p>
              <table aria-label="Eight recall arms compared with Recall ON">
                <thead>
                  <tr>
                    <th scope="col">Arm<small>Seeds with &Delta;&rho; &lt; 0</small></th>
                    <th scope="col">Mean &Delta;&rho;<small>Internal alignment</small></th>
                    <th scope="col">Mean &Delta; error<small>Input tracking</small></th>
                  </tr>
                </thead>
                <tbody id="controlRows"></tbody>
              </table>
              <small id="controlGuide"></small>
              <small id="controlAudit"></small>
              <details>
                <summary>How the controls choose a direction</summary>
                <p>The six controls use the same seed&rsquo;s Recall ON injection norm at each step after the cutoff. A zero injection stays zero.</p>
                <dl>
                  <dt>Running average</dt><dd>The arm&rsquo;s updated running average of its own state. No memory store is used after the cutoff.</dd>
                  <dt>State echo</dt><dd>The arm&rsquo;s entering state, without a memory store.</dd>
                  <dt>Random memory</dt><dd>A uniform seeded pick from the arm&rsquo;s own evolving store.</dd>
                  <dt>Least similar</dt><dd>The entry in the arm&rsquo;s own store least aligned with its entering state.</dd>
                  <dt>Fixed direction</dt><dd>One randomly seeded unit direction held fixed for the run.</dd>
                  <dt>Reversed memory</dt><dd>The exact opposite of the Recall ON vector.</dd>
                </dl>
              </details>
            </section>
            <section class="panel" id="distribution">
              <div class="between">
                <h2 id="metricName"></h2>
                <span id="metricRole" class="tag"></span>
              </div>
              <p id="interpretation"></p>
              <div id="numbers">
                <div class="between rule">
                  <div>
                    <small id="meanLabel">Mean &Delta;</small>
                    <output id="mean"></output>
                  </div>
                  <div>
                    <small>95% bootstrap CI</small>
                    <output id="ci"></output>
                  </div>
                </div>
                <figure>
                  <div id="chart" role="img"></div>
                  <figcaption class="row legend">
                    <span>Seeds per bin</span><span class="zero">Zero</span><span class="mean">Mean and 95% CI</span>
                  </figcaption>
                </figure>
                <dl id="stats" class="metrics" style="margin-top:14px"></dl>
                <small id="method" style="margin-top:10px"></small>
              </div>
              <p id="unavailable" hidden>No valid values for this metric.</p>
            </section>
            <section class="panel" id="allMetrics">
              <h2>Compare metrics</h2>
              <p>Select a metric to inspect its distribution and tests.</p>
              <div id="metricRows"></div>
            </section>
          </div>
          <small>Processing stays on this device. Open a session v1, v2 or Meter JSON. To rerun a private manifest, reselect the matching source first.</small>
        </div>
      </div>
    </div>
  </div>`

  const $ = id => root.getElementById(id)
  const set = (id, text) => { $(id).textContent = text }
  const node = (name, text, cls) => {
    const el = document.createElement(name)
    if (text != null) el.textContent = text
    if (cls) el.className = cls
    return el
  }
  const metricNames = {
    coherence:'Coherence (\u03c1) \u00b7 internal', prediction:'Input-tracking error (identity forecast)',
    confidence:'Smoothing confidence / P_Conf',
    update:'Update magnitude', drift:'Drift', entropy:'Entropy',
    events:'Projection / collapse rate', distance:'12D Euclidean distance'
  }
  const interventions = {recall:'Recall off',writes:'Writes off',input:'Change input'}
  const controlNames = {
    recall:'Recall ON',off:'Recall OFF',selfavg:'Running average',echo:'State echo',
    random:'Random memory',least:'Least similar',const:'Fixed direction',negate:'Reversed memory'
  }
  const metricHelp = {
    coherence:'Coherence (\u03c1) is an internal measure of state-input alignment and steering. Alone, it cannot establish memory utility or correctness.',
    prediction:'Input-tracking error (identity forecast) compares the entering state with the raw 12D input before noise, recall or updates. Lower means closer tracking. A smaller state can reduce this distance without learning anything useful. This score does not measure answer quality.'
  }
  const dash='\u2014', mid=' \u00b7 ', delta='\u0394'
  const label = (n,s) => n+' '+s+(n===1?'':'s')
  const steps = (a,b) => (b-a+1)+' paired steps (autocorrelated)'
  const windowText = (a,b) => '['+a+', '+b+']'
  const describe = plan => (plan.intervention==='input'?'Input '+plan.mode:interventions[plan.intervention])+
    (plan.k===-1?' from the start':' after step '+plan.k)
  const predictionHelp = () => $('intervention').value==='input'
    ? ' An input fork changes the target. Each arm is scored against its own raw input.'
    : ' The first intervention step still uses a shared forecast. The error can first change one step later.'
  const direction = key => key==='distance'
    ? 'Mean Euclidean distance between the two 12D states across the selected steps.'
    : delta+' = intervention minus baseline, averaged over the selected steps.'+
      (key==='events'?' Rates use events per step. The CSV includes counts.':'')
  const fmt = (v, digits=6) => !Number.isFinite(v) ? dash :
    v!==0 && Math.abs(v)<Math.pow(10,-digits) ? v.toExponential(3) : v.toFixed(digits)
  const pValue = p => p===0 ? 'Below precision' : fmt(p)
  const interval = ci => ci?.length===2 && ci.every(Number.isFinite) ? '['+fmt(ci[0])+', '+fmt(ci[1])+']' : dash
  const seedCount = seeds => seeds.type==='list'?seeds.values.length:seeds.type==='range'?seeds.end-seeds.start+1:seeds.count
  const whole = (id, min, max, name) => {
    const value=$(id).value.trim()
    if(!/^-?\d+$/.test(value) || +value<min || +value>max)
      throw Error(name+' must be an integer from '+min+' to '+max+'.')
    return +value
  }
  const uint = (id,name) => whole(id,0,0xffffffff,name)
  let source, sourceFile, busy=false, running=false, suspended=false, followingStart=true
  let report, activePlan, selectedMetric, lastChartWidth=0
  for(const [key,name] of Object.entries(metricNames)) {
    const opt=node('option',name)
    opt.value=key
    $('primary').append(opt)
  }
  $('current').hidden=!api.current

  function seedPlan() {
    const type=$('seedType').value
    let seeds
    if(type==='list') {
      const raw=$('list').value.trim()
      if(!raw)throw Error('Enter at least one observer seed.')
      const values=raw.split(/[\s,]+/).map(s=>{
        // The engine hashes seed names, including hex-looking names, as strings.
        if(/^0x[0-9a-f]+$/i.test(s))return s
        if(!/^\d+$/.test(s) || +s>0xffffffff)throw Error('Enter unsigned 32-bit seed numbers or 0x seed names.')
        return +s
      })
      if(new Set(values).size!==values.length)throw Error('Remove duplicate observer seeds.')
      seeds={type,values}
    } else if(type==='master') {
      seeds={type,master:uint('master','Master seed'),count:whole('count',1,4096,'Count')}
    } else {
      seeds={type,start:uint('start','First seed'),end:uint('end','Last seed')}
      if(seeds.start>seeds.end)throw Error('The last seed must be at least the first seed.')
    }
    if(seedCount(seeds)>4096)throw Error('Select up to 4,096 distinct seeds.')
    return seeds
  }
  function readWindow() {
    const last=source.steps-1
    const k=whole('k',-1,last-1,'Intervention step')
    const a=whole('a',0,last,'Window start')
    const b=whole('b',a,last,'Window end')
    return {k,a,b,intervention:$('intervention').value,mode:$('mode').value}
  }
  function readPlan() {
    if(!source)throw Error('Open a source to begin.')
    if(source.canSetLength && +$('length').value!==source.steps)
      throw Error('Apply the new length before running.')
    const plan={seeds:seedPlan(),...readWindow(),primary:$('primary').value,bootstrapSeed:uint('bootstrapSeed','Bootstrap seed')}
    if(!plan.primary)throw Error('Choose a primary metric to enable the run.')
    return plan
  }
  function preview() {
    const type=$('seedType').value
    for(const section of ['range','list','master'])$(section+'Fields').hidden=section!==type
    set('seedHelp',type==='list'?
      'Up to 4,096 distinct seeds. The engine treats 0x names as text. Decimal entries are numbers.':
      'Up to 4,096 distinct seeds. Use unsigned 32-bit decimal numbers.')
    $('modeField').hidden=$('intervention').value!=='input'
    const memoryOff=source?.config?.mechanisms?.memory===false || source?.config?.ablations?.memory===false
    set('recallChoice',memoryOff?'Recall off':'Recall off + controls')
    $('controlSetup').hidden=$('intervention').value!=='recall'
    set('controlSetup',memoryOff
      ? 'Memory is already off in this source. The paired run is available, but the six controls are unavailable.'
      : 'Eight arms run together. Recall OFF vs ON is the main comparison. Six exploratory controls match the Recall ON injection strength after step k.')
    const help=metricHelp[$('primary').value]
    $('metricHelp').hidden=!help
    set('metricHelp',help?help+($('primary').value==='prediction'?predictionHelp():''):'')
    set('direction',direction($('primary').value))
    try {
      const count=seedCount(seedPlan())
      set('sampleSize',label(count,'seed')+mid+label(count,'pair'))
    } catch {
      set('sampleSize','One pair per seed')
    }
    $('lanes').hidden=true
    set('designText','')
    set('paired','')
    if(source)try {
      const spec=readWindow()
      const {a,b,k}=spec
      $('lanes').hidden=false
      const css=$('lanes').style
      css.setProperty('--cut',100*(k+1)/source.steps+'%')
      css.setProperty('--left',100*a/source.steps+'%')
      css.setProperty('--span',100*(b-a+1)/source.steps+'%')
      set('designTitle',describe(spec))
      set('designText',k===-1?'The intervention begins at step 0.':
        'Both paths share steps 0 through '+k+'. The intervention begins at step '+(k+1)+'.')
      set('windowNote','Highlighted window '+windowText(a,b)+mid+steps(a,b)+' per seed.')
      set('paired',steps(a,b)+'. Both endpoints count. Use k = \u22121 to start at step 0.')
    } catch {
      set('paired','Choose an inclusive window within steps 0 through '+(source.steps-1)+'.')
    }
    let reason=''
    try{readPlan()}catch(e){reason=e.message}
    $('run').disabled=busy||!!reason
    set('runHint',reason||(suspended?'Resume to continue. Changing a setting starts a new batch.':
      'Each seed contributes one paired observation.'))
  }
  function resetResults() {
    suspended=false
    activePlan=report=selectedMetric=null
    $('results').hidden=$('work').hidden=true
    $('preview').hidden=false
    $('control-results').hidden=true
    for(const id of ['chart','metricRows','stats','reasons','error','status','matched','controlRows','controlAudit','controlN','controlScope'])$(id).replaceChildren()
  }
  function lock(value) {
    busy=value
    for(const id of ['settings','demo','current','loadManifest','openSource','sourceRun','length','setLength','resume','csv','json'])
      $(id).disabled=busy
    preview()
    api.onBusy?.(busy)
  }
  function useSource(info,handle) {
    resetResults()
    source=info
    sourceFile=source.source==='file'?handle:null
    const meter=source.kind==='meter'
    const names={v1:'R\u00b9\u00b2 session v1',v2:'State Dynamics session v2',meter:'AI Meter'}
    set('sourceName',source.source==='demo'?'AI Meter'+mid+'Synthetic demo':
      (source.source==='lab'?'Current Lab'+mid:'')+names[source.kind])
    set('sourceMeta',label(source.steps,'step')+mid+'Seed '+source.seed+
      (meter?mid+'Fixed inputs':mid+'Pulses preserved'))
    $('sourceWarning').hidden=!source.sourceHashError
    set('sourceWarning',source.sourceHashError?source.sourceHashError+' Recorded seed '+source.seed+' cannot be included.':'')
    for(const [id,name] of [['current','lab'],['demo','demo'],['openSource','file']])
      $(id).setAttribute('aria-pressed',String(name===source.source))
    $('sourceRun').hidden=!(source.runCount>1 && sourceFile)
    $('sourceRun').replaceChildren()
    if(!$('sourceRun').hidden) {
      for(let i=0;i<source.runCount;i++){
        const option=node('option','Meter run '+(i+1))
        option.value=i
        $('sourceRun').append(option)
      }
      $('sourceRun').value=source.runIndex
    }
    $('lengthBox').hidden=!source.canSetLength
    $('length').value=source.steps
    $('recorded').hidden=meter||source.canSetLength
    $('forkChoice').hidden=$('forkChoice').disabled=meter
    $('intervention').value='recall'
    $('mode').value='basin'
    const k=source.source==='demo'?118:Math.floor(source.steps/2)-1
    $('k').max=source.steps-2
    $('a').max=$('b').max=source.steps-1
    $('k').value=Math.min(k,source.steps-2)
    $('a').value=+$('k').value+1
    $('b').value=source.steps-1
    followingStart=true
    $('primary').value=''
  }
  function restore(plan) {
    const seeds=plan.seeds
    $('seedType').value=seeds.type
    if(seeds.type==='list')$('list').value=seeds.values.join(', ')
    if(seeds.type==='range'){ $('start').value=seeds.start; $('end').value=seeds.end }
    if(seeds.type==='master'){ $('master').value=seeds.master; $('count').value=seeds.count }
    for(const id of ['intervention','k','a','b','primary','bootstrapSeed'])$(id).value=plan[id]
    $('mode').value=plan.mode||'basin'
    followingStart=plan.a===plan.k+1
  }
  async function load(handle,length=160,index,manifest=false,refresh=false) {
    if(busy)return
    lock(true)
    set('error','')
    set('status',manifest?'Checking manifest...':'Preparing source...')
    try {
      if(manifest) {
        const restored=await api.reload(handle)
        useSource(restored.source,sourceFile)
        restore(restored.plan)
        set('status','Manifest loaded. Run the batch to compare results.')
      } else {
        const info=await api.prepare(handle,length,index,refresh)
        if(info)useSource(info,handle)
        else if(report)histogram()
        set('status','')
      }
    } catch(e) {
      set('status','')
      set('error',e.name==='SyntaxError'?'Could not parse this JSON file.':e.message)
      if(!source)set('sourceName','Select a source')
      if(source?.runCount>1)$('sourceRun').value=source.runIndex
      if(source?.canSetLength)$('length').value=source.steps
    } finally {lock(false)}
  }

  // Draw the sample itself. Histogram bins share a linear scale with the
  // reference at zero and the interval for the paired mean.
  function histogram() {
    const s=report?.summary?.[selectedMetric]
    if(!s?.n || $('distribution').hidden)return
    const values=report.rows.map(r=>r.delta[selectedMetric]).filter(Number.isFinite)
    const chart=$('chart')
    chart.replaceChildren()
    if(!values.length)return
    const width=lastChartWidth=chart.clientWidth||500, height=204
    const top=41, floor=172, left=42, right=width-23
    const lo=Math.min(0,s.min), hi=Math.max(0,s.max), span=hi-lo
    const count=Math.max(1,Math.min(40,Math.floor((right-left)/8),Math.ceil(Math.sqrt(values.length))))
    const binWidth=(right-left)/count
    const x=v=>span?left+(right-left)*(v-lo)/span:(left+right)/2
    const bins=Array(span?count:1).fill(0)
    for(const v of values) {
      const idx=span?Math.floor(count*(v-lo)/span):0
      bins[Math.min(bins.length-1,idx)]++
    }
    const peak=Math.max(...bins)
    const y=n=>floor-(floor-top)*n/peak
    const svg=(tag,attrs,parent,text)=>{
      const el=document.createElementNS('http://www.w3.org/2000/svg',tag)
      for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v)
      if(text!==undefined)el.textContent=text
      parent.append(el)
      return el
    }
    const plot=svg('svg',{viewBox:'0 0 '+width+' '+height,'aria-hidden':'true'},chart)
    const line=(x1,y1,x2,y2,stroke,w=1)=>svg('line',{x1,y1,x2,y2,stroke,'stroke-width':w},plot)
    const text=(value,a,b,anchor='middle')=>svg('text',{x:a,y:b,'text-anchor':anchor,
      fill:'#bfc1ca','font-size':11,'font-family':'ui-monospace, monospace'},plot,value)
    const short=v=>v===0?'0':fmt(v,3)
    for(const n of new Set([0,Math.floor(peak/2),peak])) {
      line(left,y(n),right,y(n),'#34363d')
      text(n,left-9,y(n)+4,'end')
    }
    bins.forEach((n,i)=>{
      if(!n)return
      const bar=svg('rect',{x:span?left+i*binWidth+1:x(0)-13,y:y(n),
        width:span?Math.max(1,binWidth-2):26,height:floor-y(n),rx:1.5,fill:'#d9c38a'},plot)
      const range=span ? fmt(lo+i*span/count)+' to '+fmt(lo+(i+1)*span/count) : '0'
      svg('title',{},bar,range+mid+label(n,'seed'))
    })
    line(x(0),top-8,x(0),floor+4,'#df9987',2)
    text('0',x(0),floor+20)
    if(lo<0 && x(0)-left>76)text(short(lo),left-4,floor+20,'start')
    if(hi>0 && right-x(0)>76)text(short(hi),right+4,floor+20,'end')
    if(s.ci?.every(Number.isFinite)) {
      const [a,b]=s.ci.map(x)
      line(a,17,b,17,'#ecece8',2)
      for(const p of [a,b])line(p,11,p,23,'#ecece8',1.5)
    }
    if(Number.isFinite(s.mean)) {
      line(x(s.mean),24,x(s.mean),floor,'#ecece8',1).setAttribute('stroke-dasharray','3 4')
      svg('circle',{cx:x(s.mean),cy:17,r:4,fill:'#ecece8'},plot)
    }
    chart.setAttribute('aria-label',metricNames[selectedMetric]+', '+label(values.length,'seed')+
      '. Range '+fmt(s.min)+' to '+fmt(s.max)+'. Mean '+fmt(s.mean)+'. 95% CI '+interval(s.ci)+'.')
  }
  function showMetric(key) {
    selectedMetric=key
    const s=report.summary?.[key]
    const distance=key==='distance'
    set('metricName',metricNames[key])
    set('metricRole',key===activePlan.primary?'Primary':'Exploratory')
    set('interpretation',direction(key)+(distance?
      ' Distance is nonnegative. Its sign tests have no directional interpretation.':metricHelp[key]?' '+metricHelp[key]+(key==='prediction'?predictionHelp():''):''))
    for(const button of $('metricRows').children)button.setAttribute('aria-pressed',String(button.value===key))
    $('numbers').hidden=!s?.n
    $('unavailable').hidden=!!s?.n
    if(!s?.n)return
    set('meanLabel',distance?'Mean distance':'Mean '+delta)
    set('mean',fmt(s.mean))
    set('ci',interval(s.ci))
    const metric=distance?'Distance':delta
    const w=s.wilcoxon
    const entries=[
      ['n seeds',s.n,'n'],[distance?'Median distance':'Median '+delta,fmt(s.median),'median'],['Sample SD',fmt(s.sd),'sd'],
      ['Minimum',fmt(s.min),'min'],['Maximum',fmt(s.max),'max'],['Cohen\u2019s d_z',fmt(s.dz),'dz'],
      [metric+' < 0',s.negative,'negative'],[metric+' = 0',s.zero,'zero'],[metric+' > 0',s.positive,'positive'],
      ['Wilcoxon signed-rank W',w?.statistic??dash,'wilcoxon'],
      ['Wilcoxon p',pValue(w?.p),'wilcoxonP'],['Exact sign test p',pValue(s.sign?.p),'signP']
    ]
    $('stats').replaceChildren(...entries.map(([caption,value,id])=>{
      const container=node('div')
      const dd=node('dd',value)
      dd.id=id
      container.append(node('dt',caption),dd)
      return container
    }))
    const rank=w?.method==='normal'?'normal approximation':w?.method
    set('method','95% percentile CI for the mean from 10,000 seed resamples. Bootstrap seed '+activePlan.bootstrapSeed+
      '. Two-sided tests omit zero differences. Wilcoxon method '+(rank||dash)+'. '+dash+' means unavailable.')
    histogram()
  }
  function showControls(excludedCount) {
    const {controls,controlAudit:audit}=report
    $('control-results').hidden=!controls
    if(!controls)return
    set('controlN','8 arms'+mid+label(report.rows.length,'seed')+(excludedCount?mid+excludedCount+' excluded':''))
    set('controlScope','Primary outcome for Recall OFF vs ON is '+metricNames[activePlan.primary]+
      '. All other outcomes and control contrasts are exploratory.')
    set('controlGuide',metricHelp.coherence+' '+metricHelp.prediction+predictionHelp())
    const value=v=>Number.isFinite(v)?v.toFixed(6):dash
    function measure(summary,cls) {
      const td=node('td')
      td.append(node('span',value(summary?.mean),cls))
      const bounds=node('small',null,'control-ci')
      const ci=summary?.ci
      if(ci?.length===2 && ci.every(Number.isFinite)) {
        // Keep each bound intact when the interval wraps on narrow screens.
        bounds.append(node('span','['+fmt(ci[0])+','),' ',node('span',fmt(ci[1])+']'))
      } else bounds.textContent=dash
      td.append(bounds)
      return td
    }
    const rows=Object.entries(controlNames).map(([mode,name])=>{
      const tr=node('tr')
      tr.setAttribute('data-control',mode)
      const arm=controls[mode]
      const heading=node('th',name)
      heading.scope='row'
      const count=node('small')
      count.append(node('span',arm?.coherence?.negative??dash,'control-negative'),
        ' of '+(arm?.coherence?.n??dash))
      heading.append(count)
      tr.append(heading,measure(arm?.coherence,'control-mean'),measure(arm?.prediction,'control-error'))
      return tr
    })
    $('controlRows').replaceChildren(...rows)
    $('controlAudit').className=audit?.active===0?'warn':''
    set('controlAudit',!audit?'':audit.active===0?
      'Recall ON had no nonzero injections after the cutoff. No directions were tested.':
      audit.matched+' norm matches across six controls'+mid+audit.active+' nonzero Recall ON steps across seeds'+mid+
      'Maximum norm error '+(Number.isFinite(audit.maxNormError)?audit.maxNormError.toExponential(2):dash)+'.')
  }
  function results() {
    const {summary,rows,excluded=[],verified=0,matched}=report
    const plan=activePlan
    $('results').hidden=false
    $('work').hidden=true
    const excludedCount=excluded.filter(item=>!item.sourceOnly).length
    set('resultTitle',label(rows.length,'seed')+' included'+mid+excludedCount+' excluded')
    set('resultPlan',describe(plan)+mid+windowText(plan.a,plan.b)+mid+steps(plan.a,plan.b)+' per seed.')
    set('verification',(rows.length?'Shared history checked for each included seed. ':'')+
      (verified?label(verified,'baseline')+' matched recorded hashes.':'No matching recorded seed hashes.')+
      (source.kind==='meter'?'':' Native state hashes cover selected fields with floating-point values rounded to six decimals.'))
    set('matched',matched===true?'Results match the manifest.':matched===false?'Results differ from the manifest.':'')
    $('matched').className=matched===false?'warn':'gold'
    $('exclusions').hidden=!excluded.length
    $('exclusions').open=excluded.length>0 && !rows.length
    set('exclusionLabel',excludedCount===excluded.length?'Excluded seeds ('+excludedCount+')':'Exclusions and source checks')
    $('reasons').replaceChildren(...excluded.map(item=>node('li','Seed '+item.seed+
      (item.sourceOnly?' (outside the selected seeds)':'')+mid+item.error)))
    showControls(excludedCount)
    $('distribution').hidden=$('allMetrics').hidden=!rows.length||!summary
    if($('distribution').hidden)return
    const keys=[plan.primary,...Object.keys(metricNames).filter(k=>k!==plan.primary)]
    $('metricRows').replaceChildren(...keys.map(key=>{
      const s=summary[key], btn=node('button')
      const name=node('span',metricNames[key])
      name.append(node('small',key===plan.primary?'Primary':'Exploratory'))
      const mean=node('span',fmt(s?.mean),'mono')
      mean.append(node('small',key==='distance'?'Mean':'Mean '+delta))
      const ci=node('span',interval(s?.ci),'mono')
      ci.append(node('small',' 95% CI'))
      btn.append(name,mean,ci)
      btn.value=key
      btn.onclick=()=>showMetric(key)
      return btn
    }))
    showMetric(plan.primary)
  }

  let execution=''
  function progress({fraction,done,total,stage,execution:where}) {
    if(!running)return
    if(where)execution=where
    const value=Number.isFinite(fraction)?Math.max(0,Math.min(1,fraction)):0
    $('progress').value=value
    set('stage',stage==='bootstrap'||stage==='Resampling paired seeds'?'Bootstrapping':'Running batch')
    set('counts',[Number.isFinite(done)&&Number.isFinite(total)?done+' / '+total:'',
      Math.floor(value*100)+'%',execution].filter(Boolean).join(mid))
  }
  async function run(resume) {
    if(busy)return
    if(!resume) {
      let plan
      try{plan=readPlan()}catch(e){set('error',e.message);return}
      resetResults()
      activePlan=plan
      execution=''
      $('progress').value=0
      set('counts','')
    }
    running=true
    suspended=false
    lock(true)
    $('preview').hidden=$('resume').hidden=true
    $('work').hidden=$('cancel').hidden=$('cancel').disabled=false
    set('stage',resume?'Resuming batch':'Running batch')
    set('status','')
    set('error','')
    try{
      const result=resume?await api.resume(progress):await api.start(activePlan,progress)
      if(result.cancelled) {
        suspended=true
        set('stage','Batch cancelled')
        $('cancel').hidden=true
        $('resume').hidden=false
      } else {
        report=result
        results()
        set('status','Batch complete'+(execution?mid+execution:''))
      }
    }catch(e){
      $('work').hidden=true
      $('preview').hidden=false
      set('error',e.message)
    }finally{
      running=false
      lock(false)
    }
  }
  function update(e) {
    if(busy)return
    if(e.target===$('a'))followingStart=+$('a').value===+$('k').value+1
    if(e.target===$('k') && followingStart && $('k').value!=='')$('a').value=+$('k').value+1
    if(report||suspended)resetResults()
    set('error','')
    set('status','')
    preview()
  }
  function save(format) {
    if(busy||!report)return
    try {api.save(format)}catch(e){set('error',e.message)}
  }
  function refresh() {
    if(source?.source==='lab'&&!busy)return load('lab',source.steps,undefined,false,true)
    if(report)histogram()
  }
  $('sourceRun').onchange=()=>load(sourceFile,160,+$('sourceRun').value)
  $('setLength').onclick=()=>load(sourceFile||'lab',+$('length').value)
  $('length').oninput=preview
  $('demo').onclick=()=>load('demo')
  $('current').onclick=()=>load('lab')
  $('openSource').onclick=()=>$('sourceFile').click()
  $('loadManifest').onclick=()=>$('manifestFile').click()
  for(const id of ['sourceFile','manifestFile'])$(id).onchange=()=>{
    const file=$(id).files?.[0]
    $(id).value=''
    if(file)load(file,160,undefined,id==='manifestFile')
  }
  $('recorded').onclick=()=>{
    $('seedType').value='list'
    $('list').value=source.seed
    update({target:$('list')})
  }
  $('setup').oninput=update
  $('setup').onchange=update
  $('setup').onsubmit=e=>{e.preventDefault();run(false)}
  $('cancel').onclick=()=>{
    if(!running)return
    $('cancel').disabled=true
    set('stage','Cancelling batch')
    api.cancel()
  }
  $('resume').onclick=()=>run(true)
  $('csv').onclick=()=>save('csv')
  $('json').onclick=()=>save('json')
  if(typeof ResizeObserver!=='undefined') {
    new ResizeObserver(()=>{
      if($('chart').clientWidth && $('chart').clientWidth!==lastChartWidth)histogram()
    }).observe($('chart'))
  }
  const ready=load(api.current?'lab':'demo')
  return {ready,refresh,get running(){return running}}
}
