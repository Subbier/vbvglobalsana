const fs=require("fs");
const html=fs.readFileSync("C:/Users/sr/vbv-dev/protected/app.html","utf8");
const vm=require("vm");
let i=0,ok=true;
html.replace(/<script>([\s\S]*?)<\/script>/g,(m,js)=>{
  i++;
  try{ new vm.Script(js,{filename:"inline-"+i}); console.log("Script "+i+": ok ("+js.length+" Zeichen)"); }
  catch(e){ ok=false; console.log("Script "+i+": SYNTAXFEHLER: "+e.message); }
  return m;
});
process.exit(ok?0:1);
