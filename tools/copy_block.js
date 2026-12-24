/* mbm-copy:v1 BEGIN
   Source: tools/copy_block.js. Copied into each tool by
   tools/verify_storage_safety.py --write, and checked byte for byte on every
   pull request. Edit the source, never a copy.

   Download a copy / Open a copy. A tool keeps its work in this browser only,
   so a computer that wipes the browser loses it. A copy is a file the teacher
   keeps. Names are left out of the file unless a box is ticked. Opening a
   copy shows what is in it first, and nothing changes until the teacher
   agrees. A file that is damaged, too big or made by another tool is refused
   and nothing changes. Every value read from a file goes through the tool's
   own clean() before it is used. This block sends nothing anywhere. */
var mbmCopy=(function(){
var cfg=null,dlg=null,held=null,PEND="mbm.copy.pending",MAX=3000000;
function bad(){throw new Error("bad copy")}
function obj(v){if(!v||typeof v!=="object"||Array.isArray(v))bad();return v}
function arr(v,max){if(!Array.isArray(v)||v.length>max)bad();return v}
function str(v,max){if(v==null)return"";if(typeof v!=="string"||v.length>max)bad();return v}
function num(v,lo,hi,def){if(v==null)return def;if(typeof v!=="number"||!isFinite(v)||v<lo||v>hi)bad();return v}
function n(count,word){return count+" "+word+(count===1?"":"s")}
function css(){if(document.getElementById("mbmCopyCss"))return;var s=document.createElement("style");s.id="mbmCopyCss";s.textContent="#mbmCopyDlg{border:0;border-radius:14px;padding:0;max-width:min(520px,calc(100vw - 24px));width:100%;color:#14181f;background:#fff;box-shadow:0 18px 50px rgba(0,0,0,.35);font:400 16px/1.5 system-ui,-apple-system,'Segoe UI',sans-serif}#mbmCopyDlg::backdrop{background:rgba(15,20,40,.55)}#mbmCopyDlg .in{padding:18px 20px 16px;max-height:calc(100vh - 40px);overflow:auto}#mbmCopyDlg h2{font-size:20px;line-height:1.25;margin:0 0 6px}#mbmCopyDlg h3{font-size:17px;margin:14px 0 4px}#mbmCopyDlg p{margin:0 0 8px}#mbmCopyDlg .sm{font-size:16px;color:#3c4656}#mbmCopyDlg label{display:flex;gap:9px;align-items:flex-start;margin:6px 0 4px;font-weight:600}#mbmCopyDlg input[type=checkbox]{width:22px;height:22px;margin:1px 0 0;flex:none}#mbmCopyDlg button{font:700 16px/1.2 system-ui,-apple-system,'Segoe UI',sans-serif;min-height:44px;padding:9px 14px;border-radius:10px;border:2px solid #1b2140;background:#fff;color:#1b2140;cursor:pointer;margin:4px 8px 4px 0}#mbmCopyDlg button.go{background:#1b2140;color:#fff}#mbmCopyDlg button:focus-visible,#mbmCopyDlg input:focus-visible{outline:3px solid #b45309;outline-offset:2px}#mbmCopyDlg .box{border:2px solid #1b2140;border-radius:10px;padding:10px 12px;margin:8px 0;background:#f4f6fb}#mbmCopyDlg .box p{margin:0 0 5px}#mbmCopyMsg{font-weight:700;margin:8px 0 0}#mbmCopyMsg.err{color:#8a1c1c}#mbmCopyNote{position:fixed;left:50%;transform:translateX(-50%);top:12px;z-index:70;background:#1b2140;color:#fff;font:700 15px/1.3 system-ui,-apple-system,'Segoe UI',sans-serif;padding:9px 14px;border-radius:999px;max-width:calc(100vw - 24px);box-shadow:0 2px 10px rgba(0,0,0,.3)}@media print{#mbmCopyDlg,#mbmCopyNote,#mbmCopyB{display:none!important}}";document.head.appendChild(s)}
function mk(tag,text,cls){var e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e}
function note(text){css();var e=document.getElementById("mbmCopyNote");if(!e){e=mk("div");e.id="mbmCopyNote";e.setAttribute("role","status");document.body.appendChild(e)}e.textContent=text;e.hidden=false;setTimeout(function(){e.hidden=true},8000)}
function say(text,isErr){var m=document.getElementById("mbmCopyMsg");if(!m)return;m.className=isErr?"err":"";m.setAttribute("role",isErr?"alert":"status");m.textContent=text}
function snap(){return JSON.parse(JSON.stringify(cfg.get()))}
function cnt(d){try{return cfg.count(d)}catch(e){return"your work"}}
function when(iso){var d=new Date(typeof iso==="string"?iso:"");if(isNaN(d))return"";var M=["January","February","March","April","May","June","July","August","September","October","November","December"];return d.getDate()+" "+M[d.getMonth()]+" "+d.getFullYear()+" at "+("0"+d.getHours()).slice(-2)+":"+("0"+d.getMinutes()).slice(-2)}
function fileName(){var d=new Date(),z=function(x){return("0"+x).slice(-2)};return cfg.title.toLowerCase().replace(/&/g,"and").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")+"-copy-"+d.getFullYear()+"-"+z(d.getMonth()+1)+"-"+z(d.getDate())+".json"}
/* The file: a marker, the tool it belongs to, when, whether names are in it, the work. */
function pack(withNames){var d=snap(),has=!!cfg.names,inc=has?withNames===true:null;if(has&&!inc)d=cfg.names.strip(d);return{mbmCopy:1,tool:cfg.key,toolTitle:cfg.title,savedAt:new Date().toISOString(),names:inc,data:d}}
/* Reads the text of a file. Returns what would happen, or why it is refused. Changes nothing. */
function unpack(text){var o,data,cur,next,noNames;
if(typeof text!=="string"||text.length>MAX)return{ok:false,why:"That file is too big to be a copy from this tool."};
try{o=JSON.parse(text)}catch(e){return{ok:false,why:"That file is damaged, or it is not a copy from this tool."}}
if(!o||typeof o!=="object"||o.mbmCopy!==1||typeof o.tool!=="string"||!("data"in o))return{ok:false,why:"That file is not a copy made by one of these tools."};
if(o.tool!==cfg.key)return{ok:false,why:"That copy was made by a different tool"+(typeof o.toolTitle==="string"&&o.toolTitle?": "+o.toolTitle.slice(0,60):"")+". Open it there."};
try{data=cfg.clean(o.data);if(data==null)bad()}catch(e){return{ok:false,why:"That copy is damaged or incomplete."}}
noNames=!!cfg.names&&o.names!==true;if(noNames)data=cfg.names.strip(data);
cur=snap();
next=cfg.add?cfg.add(data,cur):(noNames?cfg.names.keep(data,cur):data);
return{ok:true,saved:when(o.savedAt),data:data,cur:cur,next:next,noNames:noNames}}
function download(){var inc=false,box=document.getElementById("mbmCopyNames");if(box)inc=box.checked;var file,text;
try{file=pack(inc);text=JSON.stringify(file)}catch(e){say("The copy could not be made. Nothing was changed.",true);return}
var name=fileName(),url=URL.createObjectURL(new Blob([text],{type:"application/json"})),a=document.createElement("a");a.href=url;a.download=name;a.style.display="none";document.body.appendChild(a);a.click();setTimeout(function(){a.remove();URL.revokeObjectURL(url)},1500);
say("Copy downloaded: "+name+"."+(file.names===true?" It has names in it, so keep it where you would keep a class list.":file.names===false?" It has no names in it.":" Keep it where you keep your own files."),false)}
function showPlan(r,fileLabel){var box=document.getElementById("mbmCopyPlan");box.textContent="";held=r;
box.appendChild(mk("p","The copy"+(fileLabel?" ("+fileLabel+")":"")+(r.saved?" was saved on "+r.saved+".":" has no date on it.")));
box.appendChild(mk("p","It holds: "+cnt(r.data)+"."));
if(cfg.names)box.appendChild(mk("p",r.noNames?"It has no names in it. "+cfg.names.kept:"It has names in it: "+n(cfg.names.count(r.data),cfg.names.unit||"name")+"."));
box.appendChild(mk("p","On this computer now: "+cnt(r.cur)+"."));
box.appendChild(mk("p",cfg.add?"Opening it adds to what you have. Nothing is removed.":"Opening it replaces what is in this tool on this computer."));
var yes=mk("button",cfg.add?"Add this copy":"Replace with this copy","go"),no=mk("button","Cancel");yes.type="button";no.type="button";yes.id="mbmCopyYes";no.id="mbmCopyNo";
yes.addEventListener("click",apply);no.addEventListener("click",function(){held=null;box.hidden=true;box.textContent="";say("Cancelled. Nothing was changed.",false);var b=document.getElementById("mbmCopyOpen");if(b)b.focus()});
box.appendChild(yes);box.appendChild(no);box.hidden=false;say("",false);no.focus()}
function apply(){if(!held)return;var text=JSON.stringify(held.next),line="Copy opened: "+cnt(held.next)+".";
try{localStorage.setItem(cfg.key,text)}catch(e){say("This browser would not store the copy. Nothing was changed.",true);return}
/* The page reloads so the tool reads the copy the way it reads its own saved work.
   The pending note lets the next load put the copy back if the closing page saved over it. */
try{sessionStorage.setItem(PEND,JSON.stringify({key:cfg.key,value:text,note:line}))}catch(e){}
held=null;location.reload()}
function picked(input){var f=input.files&&input.files[0];input.value="";if(!f)return;var plan=document.getElementById("mbmCopyPlan");plan.hidden=true;plan.textContent="";held=null;
if(f.size>MAX){say("That file is too big to be a copy from this tool. Nothing was changed.",true);return}
var rd=new FileReader();rd.onerror=function(){say("That file could not be read. Nothing was changed.",true)};
rd.onload=function(){var r=unpack(String(rd.result));if(!r.ok){say(r.why+" Nothing was changed.",true);return}showPlan(r,f.name.slice(0,80))};rd.readAsText(f)}
function build(){css();dlg=document.createElement("dialog");dlg.id="mbmCopyDlg";dlg.setAttribute("aria-labelledby","mbmCopyH");var w=mk("div",null,"in");dlg.appendChild(w);
var h=mk("h2","Keep a copy of your work");h.id="mbmCopyH";w.appendChild(h);
w.appendChild(mk("p","This tool keeps your work in this browser only. A copy is a file. Keep it, move it to another computer, or open it here later."));
w.appendChild(mk("h3","Download a copy"));var sum=mk("p",null,"sm");sum.id="mbmCopySum";w.appendChild(sum);
if(cfg.names){var lab=mk("label"),box=document.createElement("input");box.type="checkbox";box.id="mbmCopyNames";var t=mk("span");t.id="mbmCopyNamesT";lab.appendChild(box);lab.appendChild(t);w.appendChild(lab);w.appendChild(mk("p","Names are left out unless you tick the box.","sm"))}
else w.appendChild(mk("p","The copy holds everything typed into this tool.","sm"));
var dl=mk("button","Download a copy","go");dl.type="button";dl.id="mbmCopyGet";dl.addEventListener("click",download);w.appendChild(dl);
w.appendChild(mk("h3","Open a copy"));w.appendChild(mk("p","Choose a copy made by this tool. You are shown what is in it before anything changes.","sm"));
var op=mk("button","Open a copy\u2026");op.type="button";op.id="mbmCopyOpen";var inp=document.createElement("input");inp.type="file";inp.id="mbmCopyFile";inp.accept=".json,application/json";inp.hidden=true;inp.addEventListener("change",function(){picked(inp)});op.addEventListener("click",function(){inp.click()});w.appendChild(op);w.appendChild(inp);
var plan=mk("div",null,"box");plan.id="mbmCopyPlan";plan.hidden=true;w.appendChild(plan);
var msg=mk("p");msg.id="mbmCopyMsg";msg.setAttribute("role","status");w.appendChild(msg);
var cl=mk("button","Close");cl.type="button";cl.id="mbmCopyClose";cl.addEventListener("click",function(){dlg.close()});w.appendChild(cl);
dlg.addEventListener("close",function(){held=null;plan.hidden=true;plan.textContent="";say("",false);var b=document.getElementById("mbmCopyB");if(b)b.focus()});
document.body.appendChild(dlg)}
function open(){if(!dlg)build();var d=snap();
document.getElementById("mbmCopySum").textContent="In this tool now: "+cnt(d)+".";
if(cfg.names){var c=0;try{c=cfg.names.count(d)}catch(e){}document.getElementById("mbmCopyNamesT").textContent=cfg.names.label+" ("+n(c,cfg.names.unit||"name")+")";document.getElementById("mbmCopyNames").checked=false}
if(dlg.showModal)dlg.showModal();else dlg.setAttribute("open","")}
function button(){if(document.getElementById("mbmCopyB"))return;css();var b=mk("button","File");b.type="button";b.id="mbmCopyB";b.title="Download a copy of your work, or open one";b.setAttribute("aria-label","File: download a copy of your work, or open one");b.addEventListener("click",open);
var host=cfg.place?document.getElementById(cfg.place):null,help=document.getElementById("helpB"),top=document.getElementById("top");if(host)host.appendChild(b);else if(help&&help.parentNode)help.parentNode.insertBefore(b,help);else if(top)top.appendChild(b);else document.body.insertBefore(b,document.body.firstChild)}
function start(c){cfg=c;
var p=null,line="";try{p=JSON.parse(sessionStorage.getItem(PEND)||"null")}catch(e){p=null}
if(p&&p.key===c.key&&typeof p.value==="string"){try{sessionStorage.removeItem(PEND)}catch(e){}
try{localStorage.setItem(c.key,p.value);line=String(p.note||"Copy opened.")}catch(e){line="The copy did not open. This browser would not store it."}
if(document.body)note(line);else document.addEventListener("DOMContentLoaded",function(){note(line)})}
if(document.body)button();else document.addEventListener("DOMContentLoaded",button)}
return{start:start,pack:pack,unpack:unpack,obj:obj,arr:arr,str:str,num:num,n:n,bad:bad}
})();
/* mbm-copy:v1 END */
