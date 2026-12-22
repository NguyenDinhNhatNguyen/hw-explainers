// Loads the browser parser files into a Node vm with a fake window.
const fs=require('fs'),vm=require('vm'),path=require('path');
module.exports=(files)=>{const ctx={window:{},console};ctx.window=ctx;vm.createContext(ctx);
for(const f of files)vm.runInContext(fs.readFileSync(path.join(__dirname,'../site/js',f),'utf8'),ctx,{filename:f});return ctx.TPE;};
