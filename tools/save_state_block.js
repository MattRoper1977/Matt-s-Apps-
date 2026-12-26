/* mbm-save-state:v1 BEGIN
   Source: tools/save_state_block.js. Copied into each tool by
   tools/verify_storage_safety.py --write, and checked byte for byte on every
   pull request. Edit the source, never a copy.

   A save must never fail in silence. Each time a save works, a small chip says
   where the work is kept, in plain words: in this browser only. It goes again
   after a few seconds, so nothing new sits on a board that pupils are looking
   at. When a save fails, or the browser will not keep anything at all, a card
   says so and stays until a save works again. It can be hidden; the chip then
   keeps saying "Not saved" and brings the card back when pressed. Both sit
   above the page controls along the bottom edge (back, quick find, teacher
   panel). This block stores nothing. Its probe key is removed in the same step.

   ok(true) is the quiet form for pages that save many times a minute on a
   board pupils are watching: it clears a failure when a save works again and
   otherwise shows nothing. pref() is for a setting, such as a calm or dark
   mode, that the browser would not keep: a short plain line and no alarm,
   because no work is at risk. */
var mbmSave=(function(){
var chip=null,bar=null,retry=null,bad=false,hid=false,last="",timer=0,SHOW_MS=6000;
var ADVICE=" Keep this page open, and copy or print what you need before you close it.";
var BLOCKED="This browser is not letting this page keep anything. Work here will be lost when the page closes.";
function css(){if(document.getElementById("mbmSaveCss"))return;var s=document.createElement("style");s.id="mbmSaveCss";s.textContent="#mbmSaveChip{position:fixed;right:12px;bottom:var(--mbm-save-chip-bottom,64px);z-index:60;background:#1b2140;color:#fff;font:700 14px/1.2 system-ui,-apple-system,'Segoe UI',sans-serif;padding:7px 11px;border-radius:999px;pointer-events:none;opacity:.94;max-width:calc(100vw - 24px);box-sizing:border-box}#mbmSaveChip.bad{background:#7a1f1f;pointer-events:auto;cursor:pointer;opacity:1;min-height:44px;padding:7px 14px;display:flex;align-items:center}#mbmSaveBar{position:fixed;left:12px;right:12px;bottom:var(--mbm-save-chip-bottom,64px);z-index:95;max-width:760px;margin:0 auto;box-sizing:border-box;background:#7a1f1f;color:#fff;font:700 16px/1.4 system-ui,-apple-system,'Segoe UI',sans-serif;padding:12px 14px;border-radius:14px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;box-shadow:0 8px 28px rgba(0,0,0,.4)}#mbmSaveBar[hidden],#mbmSaveChip[hidden]{display:none}#mbmSaveBar span{flex:1 1 260px}#mbmSaveBar button{font:inherit;background:#fff;color:#5c1414;border:0;border-radius:10px;padding:9px 14px;min-height:44px;cursor:pointer}#mbmSaveBar button:focus-visible,#mbmSaveChip:focus-visible{outline:3px solid #ffd166;outline-offset:2px}@media print{#mbmSaveChip,#mbmSaveBar{display:none!important}}";document.head.appendChild(s)}
function hhmm(){var d=new Date();return("0"+d.getHours()).slice(-2)+":"+("0"+d.getMinutes()).slice(-2)}
/* "ok" the browser keeps things; "full" it holds things but has no room for more;
   "blocked" it keeps nothing (private window, locked-down setting, storage off). */
function state(){var n=0;try{n=localStorage.length}catch(e){return"blocked"}try{localStorage.setItem("mbm.save.probe","1");localStorage.removeItem("mbm.save.probe");return"ok"}catch(e){return n>0?"full":"blocked"}}
function reopen(){if(!bad)return;hid=false;if(bar){bar.hidden=false;var b=bar.querySelector("button");if(b)b.focus()}if(chip)chip.hidden=true}
function setChip(text,isBad){css();if(!chip){chip=document.createElement("div");chip.id="mbmSaveChip";chip.addEventListener("click",reopen);chip.addEventListener("keydown",function(e){if(e.key==="Enter"||e.key===" "){e.preventDefault();reopen()}});document.body.appendChild(chip)}if(chip.textContent!==text)chip.textContent=text;chip.className=isBad?"bad":"";if(isBad){chip.setAttribute("role","button");chip.tabIndex=0}else{chip.removeAttribute("role");chip.removeAttribute("tabindex")}chip.hidden=false}
function setBar(text){css();if(!bar){bar=document.createElement("div");bar.id="mbmSaveBar";bar.setAttribute("role","alert");var s=document.createElement("span"),again=document.createElement("button"),hide=document.createElement("button");again.type="button";again.textContent="Try again";again.addEventListener("click",function(){if(retry)retry()});hide.type="button";hide.textContent="Hide";hide.addEventListener("click",function(){hid=true;bar.hidden=true;setChip("Not saved",true);chip.focus()});bar.appendChild(s);bar.appendChild(again);bar.appendChild(hide);document.body.appendChild(bar)}if(last!==text){last=text;bar.firstChild.textContent=text}if(hid)setChip("Not saved",true);else{bar.hidden=false;if(chip)chip.hidden=true}}
function ok(quiet){if(quiet===true&&!bad)return;if(bad){bad=false;hid=false;last="";if(bar)bar.hidden=true}setChip("Saved in this browser only · "+hhmm(),false);clearTimeout(timer);timer=setTimeout(function(){if(!bad&&chip)chip.hidden=true},SHOW_MS)}
function fail(again){bad=true;clearTimeout(timer);if(again===true)hid=false;setBar((again===true?"Still not saved. ":"Not saved. ")+(state()==="blocked"?BLOCKED:"There is not enough room left in this browser's storage for this site.")+ADVICE)}
function pref(){if(bad)return;setChip("This browser will not remember that setting",false);chip.setAttribute("role","status");clearTimeout(timer);timer=setTimeout(function(){if(!bad&&chip)chip.hidden=true},SHOW_MS)}
function start(save){retry=function(){try{save(true)}catch(e){fail(true)}};if(state()==="blocked"){bad=true;var go=function(){setBar(BLOCKED+ADVICE)};if(document.body)go();else document.addEventListener("DOMContentLoaded",go)}}
return{ok:ok,fail:fail,start:start,state:state,pref:pref}
})();
/* mbm-save-state:v1 END */
