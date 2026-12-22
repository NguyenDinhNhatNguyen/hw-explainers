// npm test: parse every sample in site/samples, apply the rules, and check key facts.
const fs=require('fs'),path=require('path'),assert=require('assert');
const TPE=require('./load.js')(['common.js','parsers/vivado.js','parsers/quartus.js','parsers/cadence.js','parsers/sta.js','rules.js','rtl.js','netlist.js','i18n.js']);
const S=f=>fs.readFileSync(path.join(__dirname,'../site/samples',f),'utf8');
const order=['vivado','tempus','genus','quartus','sta'];
const go=f=>{const t=S(f);const id=order.find(p=>TPE.parsers[p].detect(t));const r=TPE.parsers[id].parse(t);r.paths.forEach(p=>p.hints=TPE.rules.hints(p));r.id=id;return r;};
const keys=p=>p.hints.map(h=>h[0]).join(',');
const checks={
 'vivado-demo.txt':r=>{assert.equal(r.id,'vivado');assert.equal(r.paths.length,5);assert.equal(keys(r.paths[0]),'carry,levels');},
 'quartus-demo.txt':r=>{assert.equal(r.id,'quartus');assert.equal(r.paths.length,6);const c=r.paths.find(p=>p.srcClk==='clk_uart');assert.equal(c.hints[0][0],'cdc');},
 'genus-demo.txt':r=>{assert.equal(r.id,'genus');assert.equal(r.paths[0].slack,-0.212);assert.ok(r.paths[0].hints.some(h=>h[0]==='ripple'));},
 'tempus-demo.txt':r=>{assert.equal(r.id,'tempus');assert.equal(r.paths[0].slack,-0.157);assert.ok(r.paths[0].hints.some(h=>h[0]==='bufs'));assert.equal(r.sum.drv.length,1);},
 'vivado-pass.txt':r=>{assert.equal(r.sum.wns,4.812);assert.ok(r.paths.every(p=>p.slack>=0));},
 'quartus-pass.txt':r=>{assert.equal(r.sum.wns,12.976);assert.ok(r.paths.every(p=>p.slack>=0));},
 'genus-pass.txt':r=>{assert.equal(r.paths[0].slack,3.864);assert.equal(r.paths[0].hints.length,0);},
 'tempus-pass.txt':r=>{assert.equal(r.paths[0].slack,2.676);assert.equal(r.paths[0].hints.length,0);},
 'opensta-pass.txt':r=>{assert.equal(r.paths[0].slack,8.18);},
 'opensta-demo.txt':r=>{assert.equal(r.id,'sta');assert.equal(r.paths[0].slack,-0.71);assert.ok(r.paths[1].srcPort);},
};
for(const [f,c] of Object.entries(checks)){const r=go(f);c(r);
 console.log('ok',f.padEnd(36),r.id.padEnd(8),String(r.paths.length).padStart(4),'paths |',r.paths.slice(0,3).map(p=>`${p.slack}:${keys(p)}`).join('  '));
 for(const p of r.paths)for(const h of p.hints)for(const l of ['vi','en']){const x=TPE.T[l].H[h[0]](...h.slice(1));assert.ok(x&&!/undefined|NaN/.test(x),h[0]+' '+x);assert.ok(TPE.T[l].L[h[0]],'label '+h[0]);}}
// RTL linking: every failing sample path with RTL maps its start and end
const R=f=>({name:f,text:fs.readFileSync(path.join(__dirname,'../site/samples/rtl',f),'utf8')});
for(const [rep,files,want] of [['vivado-demo.txt',['demo_top.v'],[['acc','sum'],['mult_a','prod'],['ctrl_en','buf_mem'],['cnt','sync_q']]],
  ['vivado-pass.txt',['demo_uart_top.v','uart.v'],[['baud_cnt','baud_tick']]],['quartus-demo.txt',['fir.v'],[['tap_q','acc_q']]],['genus-demo.txt',['mac.v'],[['a_q','acc_q']]]]){
  const idx=TPE.rtl.index(files.map(R)),r=go(rep);
  const got=r.paths.filter(p=>!p.min).map(p=>TPE.rtl.resolve(p,idx)).map(x=>[x.find(y=>y.role==='start'),x.find(y=>y.role==='end')].map(y=>y&&y.signal));
  for(const w of want)assert.ok(got.some(g=>g[0]===w[0]&&g[1]===w[1]),rep+' '+w+' got '+JSON.stringify(got));
  console.log('ok rtl',rep.padEnd(30),JSON.stringify(want));
}
// RTL mapping limits: generate blocks, renamed registers, VHDL
const T=f=>({name:f,text:fs.readFileSync(path.join(__dirname,'rtl',f),'utf8')});
const pp=(src,dst,tool)=>({src,dst,tool,steps:[]});
const sig=(idx,p)=>{const x=TPE.rtl.resolve(p,idx);return [x.find(y=>y.role==='start'),x.find(y=>y.role==='end')].map(y=>y&&y.module+'.'+y.signal).join(' -> ');};
const sv=TPE.rtl.index([T('gen_top.sv')]);
assert.equal(sig(sv,pp('gen_lane[1].u_lane/data_q_reg[3]/C','sum_reg[7]_fret/D','vivado')),'lane.data_q -> gen_top.sum');
assert.equal(sig(sv,pp('gen_lane[2].u_lane/data_q_reg[0]_rep__1/C','sum_reg[0]_bret/D','vivado')),'lane.data_q -> gen_top.sum');
const vh=TPE.rtl.index([T('top.vhd'),T('counter.vhd')]);
assert.equal(sig(vh,pp('u_cnt/cnt_q_reg[3]/C','leds_q_reg[3]/D','vivado')),'counter.cnt_q -> top.leds_q');
assert.equal(sig(vh,pp('counter:u_cnt|cnt_q[3]~DUPLICATE','leds_q[3]','quartus')),'counter.cnt_q -> top.leds_q');
console.log('ok rtl limits: generate, retimed/replicated, VHDL, Quartus ~DUPLICATE');
// netlists: every cell on the sample paths is found
const N=f=>({name:f,text:fs.readFileSync(path.join(__dirname,'../site/samples/netlist',f),'utf8')});
for(const [rep,file] of [['vivado-demo.txt','demo_top_funcsim.v'],['vivado-pass.txt','demo_uart_top_funcsim.v'],['genus-demo.txt','demo_mac_netlist.v']]){
  const ix=TPE.netlist.index([N(file)]),r=go(rep);
  assert.ok(TPE.netlist.looksLikeNetlist(file,N(file).text));
  for(const p of r.paths)for(const n of [p.src,...p.steps.filter(s=>s.k==='cell').map(s=>s.name),p.dst])
    assert.ok(TPE.netlist.find(ix,n,p.tool),rep+': '+n+' not in '+file);
  console.log('ok netlist',file.padEnd(28),ix.count,'cells');
}
assert.ok(!TPE.netlist.looksLikeNetlist('uart.v',fs.readFileSync(path.join(__dirname,'../site/samples/rtl/uart.v'),'utf8')));
// both languages have the same keys
const k=o=>Object.keys(o).sort().join();assert.equal(k(TPE.T.vi),k(TPE.T.en));assert.equal(k(TPE.T.vi.H),k(TPE.T.en.H));assert.equal(k(TPE.T.vi.L),k(TPE.T.en.L));
console.log('all tests passed');
