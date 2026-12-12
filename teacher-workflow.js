/* Made by Matt — additive teacher workflow layer v1.0.0
   Draft context and hand-offs only. No uploads and no automatic awarding-body decisions.
*/
(function(){
"use strict";
if(window.MBMTeacher&&window.MBMTeacher.version)return;
var VERSION="1.0.0",CONTEXT_KEY="mbm.teacher.v1.context",OUTBOX_KEY="mbm.teacher.v1.outbox",ROSTERS_KEY="mbm.teacher.v1.rosters",LEGACY_ROSTER_KEY="ps_coldcall_roster",ENABLED_KEY="mbm.teacher.v1.enabled",MAX_OUTBOX=100,MAX_TEXT=12000;
var script=document.currentScript,app=(script&&script.dataset&&script.dataset.mbmApp)||document.title.replace(/\s*[—|-].*$/g,"").trim()||"Unknown app";
/* mbm-launcher-gating:v2 (estate decision R-TW01)
   Default-on only for the apps the Creator Hub AUDMAP classifies as teacher
   admin ("t"). The pack's default also enabled Whiteboard, Graph & Data, PDF
   Studio, Writing Frames and Flashcards & Quiz, which AUDMAP classifies as
   pupil/anyone audiences -- opening the dialog there exposes the shared roster
   and teacher context on whatever device a pupil is holding. Those apps still
   load the bridge and keep their hand-off buttons; the launcher now appears
   there only via ?teacher=1 or MBMTeacher.enable(). Reverting is this one
   regex. */
var staffApps=/Evidence Binder|Rubric|Exit Ticket|Classroom Toolkit|Seating|Sightline|Data Manager/i;
var excluded=/Feelings Check|Regulation Station/i;
/* mbm-wellbeing-firewall:v2 — belt and braces.
   The name check above tests an app name derived from document.title, and
   "Feelings Check-in" only survives it because the derivation regex happens to
   cut the title at the hyphen. That is an accident, not a guarantee: retitle
   the page and the sole runtime guard silently stops matching. The pathname is
   checked alongside it, and the whole layer bails out before defining any
   state, launcher, adapter or window.MBMTeacher API.
   Neither wellbeing app loads this script -- they are excluded at source and
   the verifier's negative control enforces that. This is the runtime backstop
   for the day one of them accidentally does. */
var excludedPath=/(?:^|\/)(?:Feelings_Checkin|Regulation_Station)\.html$/i;
function isExcluded(){var p="";try{p=String(location.pathname||"")}catch(_){}return excluded.test(app)||excludedPath.test(p)}
if(isExcluded())return;
function parse(raw,fallback){try{return JSON.parse(raw)}catch(_){return fallback}}
function read(key,fallback){try{var v=localStorage.getItem(key);return v==null?fallback:parse(v,fallback)}catch(_){return fallback}}
function write(key,value){try{localStorage.setItem(key,JSON.stringify(value));return true}catch(_){return false}}
function now(){return new Date().toISOString()}
function uid(prefix){try{if(crypto&&crypto.randomUUID)return(prefix||"id")+"_"+crypto.randomUUID()}catch(_){}return(prefix||"id")+"_"+Date.now().toString(36)+"_"+Math.random().toString(36).slice(2,10)}
function clean(value,max){return String(value==null?"":value).replace(/\u0000/g,"").trim().slice(0,max||MAX_TEXT)}
function html(value){return String(value==null?"":value).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function defaults(){return{schemaVersion:1,school:"",teacher:"",cohortId:"",cohortName:"",learnerId:"",learnerName:"",programmeId:"",programmeName:"",unitId:"",unitCode:"",unitTitle:"",criterionCodes:[],lessonId:"",lessonTitle:"",lessonPath:"",pathway:"",tier:"",updatedAt:now()}}
function getContext(){var c=read(CONTEXT_KEY,{});return Object.assign(defaults(),c&&typeof c==="object"?c:{})}
function setContext(next){var c=Object.assign(getContext(),next||{},{schemaVersion:1,updatedAt:now()});if(!write(CONTEXT_KEY,c))throw Error("Context could not be saved. Check device storage.");window.dispatchEvent(new CustomEvent("mbm:teacher-context",{detail:c}));return c}
/* Shared input contract. Strict JSON arrays and one code or name per line. */
function classroomList(input){
 var data=input;
 if(typeof data==="string"){
  data=data.trim();
  if(data.length>64000)return [];
  if(/^[\[\{"]/.test(data)){try{data=JSON.parse(data);}catch(_){return [];}}
  else data=data.split(/\r\n?|\n/).filter(function(x){return x.trim();});
 }
 if(!Array.isArray(data)||data.length>500)return [];
 var list=[],seen=new Set();
 for(var i=0;i<data.length;i++){
  var item=data[i],name=typeof item==="string"?item:item&&item.displayName;
  if(typeof name!=="string")return [];
  name=name.trim();
  if(!name||name.length>120||/[\u0000-\u001f\u007f]/.test(name)||seen.has(name.toLowerCase()))return [];
  seen.add(name.toLowerCase());list.push(name);
 }
 return list;
}
function getLegacyRoster(){
 try{return classroomList(localStorage.getItem(LEGACY_ROSTER_KEY)||"");}catch(_){return [];}
}
function getRosters(){var r=read(ROSTERS_KEY,{schemaVersion:1,cohorts:[]});return r&&Array.isArray(r.cohorts)?r:{schemaVersion:1,cohorts:[]}}
function activeRoster(){
 var c=getContext(),sets=getRosters().cohorts;
 if(c.cohortId||c.cohortName){
  var matches=sets.filter(function(x){return x && (c.cohortId?x.id===c.cohortId:x.name===c.cohortName);});
  if(matches.length!==1 || (c.cohortName && matches[0].name!==c.cohortName))return [];
  return classroomList(matches[0].learners);
 }
 return sets.length?[]:getLegacyRoster();
}
function getOutbox(){var o=read(OUTBOX_KEY,{schemaVersion:1,records:[]});return o&&Array.isArray(o.records)?o:{schemaVersion:1,records:[]}}
function writableOutbox(){
 var raw,box;
 try{
  raw=localStorage.getItem(OUTBOX_KEY);
  if(raw===null)return{schemaVersion:1,records:[]};
  box=JSON.parse(raw);
 }catch(_){}
 if(!box||!Array.isArray(box.records))throw new Error("The existing draft queue could not be read. Nothing was changed.");
 return box;
}
function enqueue(input){input=input||{};var c=getContext(),type=input.recordType||"lesson-artifact",learnerIds=Array.isArray(input.learnerIds)?input.learnerIds.slice():[];if(!Array.isArray(input.learnerNames)&&!learnerIds.length&&c.learnerId&&type!=="class-check")learnerIds=[c.learnerId];var rec={schemaVersion:2,id:uid("handoff"),recordType:type,status:"draft",createdAt:now(),updatedAt:now(),school:{name:clean(c.school,180)},cohort:{id:clean(c.cohortId,120),name:clean(c.cohortName,180)},learnerIds:learnerIds,learnerNames:Array.isArray(input.learnerNames)?input.learnerNames.map(function(x){return clean(x,180)}):(!Array.isArray(input.learnerIds)&&c.learnerName&&type!=="class-check"?[c.learnerName]:[]),programme:{id:clean(c.programmeId,120),qualification:clean(c.programmeName,240)},unit:{id:clean(c.unitId,120),code:clean(c.unitCode,80),title:clean(c.unitTitle,240)},criteria:(Array.isArray(input.criteria)?input.criteria:(c.criterionCodes||[]).map(function(code){return{code:code,text:""}})).slice(0,100),lesson:{lessonId:clean(c.lessonId,120),title:clean(c.lessonTitle,240),path:clean(c.lessonPath,500),pathway:clean(c.pathway,80),tier:clean(c.tier,80)},source:{app:app,appVersion:VERSION,handoffId:uid("source")},evidence:{title:clean(input.title||document.title,300),note:clean(input.note,MAX_TEXT),type:input.evidenceType||"digital-work",capturedAt:now(),independence:input.independence||"not-recorded",supportProvided:clean(input.supportProvided,1000),attachmentIds:[]},assessment:input.assessment||{assessor:clean(c.teacher,180),decision:"not-assessed",rationale:""},privacy:{classification:input.classification||"school-confidential",containsPersonalData:type!=="class-check"},audit:[{at:now(),by:clean(c.teacher,180),action:"created hand-off",detail:"Queued by "+app+"; requires staff review in Data Manager Studio."}]};if(input.payload&&typeof input.payload==="object")rec.sourcePayload=input.payload;var box=writableOutbox();
 if(box.records.length>=MAX_OUTBOX)throw new Error("Draft queue full. Review waiting drafts in Data Manager, then try again. No drafts were removed.");
 box.records.push(rec);box.updatedAt=now();if(!write(OUTBOX_KEY,box))throw new Error("The hand-off could not be stored on this device.");window.dispatchEvent(new CustomEvent("mbm:evidence-handoff",{detail:rec}));return rec}
function clearOutbox(ids){
 var set=new Set(ids||[]),box=writableOutbox();
 box.records=box.records.filter(function(r){return!set.has(r.id)});
 box.updatedAt=now();
 if(!write(OUTBOX_KEY,box))throw new Error("Could not update the draft queue.");
 return box;
}
function announce(message){var el=document.getElementById("mbm-teacher-status");if(el)el.textContent=message}
function applyRosterToApp(){
 var names=activeRoster(),context=getContext();
 if(!names.length)throw new Error("Choose and publish a class with distinct names or codes in Data Manager Studio first.");
 var changed=false;
 if(/Classroom Toolkit|Seating|Whiteboard/i.test(app)){
  if(typeof window.mbmReplaceRoster!=="function")throw new Error("Reopen the updated app to replace the list safely.");
  if(!window.mbmReplaceRoster(names.slice(),context.cohortName))throw new Error("No change made.");
  changed=true;
 }
 else if(/Rubric/i.test(app)&&typeof window.cur==="function"){try{var r=window.cur();if(r){r.pupils=r.pupils||[];var existing={};r.pupils.forEach(function(p){existing[String(p.name).toLowerCase()]=1});names.forEach(function(n){if(!existing[n.toLowerCase()])r.pupils.push({name:n,marks:(r.criteria||[]).map(function(){return-1}),fb:{www:"",ebi:"",next:""}})});if(typeof window.persist==="function")window.persist();if(typeof window.renderPupilSel==="function")window.renderPupilSel();changed=true}}catch(_){}}if(!changed)throw new Error("This app has no safe automatic roster adapter yet. The roster remains available to copy from the context panel.");return names.length}
function addHandoffButton(container,label,factory){if(!container||container.querySelector("[data-mbm-handoff]"))return null;var b=document.createElement("button");b.type="button";b.className="mbm-tw-handoff";b.dataset.mbmHandoff="1";b.textContent=label||"🍎 Send draft to Data Manager";b.addEventListener("click",function(){try{var rec=enqueue(typeof factory==="function"?factory():{});announce("Waiting for review on this device · "+rec.evidence.title);b.textContent="✓ Waiting for review on this device";setTimeout(function(){b.textContent=label||"🍎 Send draft to Data Manager"},2500)}catch(e){var message=e&&e.message?e.message:"The draft could not be queued.";announce(message);alert(message)}});container.appendChild(b);return b}
function installAdapters(){if(isExcluded())return;try{if(/Writing Frames/i.test(app)){var preview=document.querySelector("#previewBox"),host=preview&&preview.parentElement&&preview.parentElement.querySelector(".acts");addHandoffButton(host,"🍎 Send writing draft to evidence",function(){var f=typeof window.frameById==="function"?window.frameById(window.curFrame):null,piece=typeof window.stitch==="function"?window.stitch((window.texts&&window.texts[window.curFrame])||[]):preview.textContent;if(!piece||/will appear here/i.test(piece))throw new Error("Write something before creating an evidence draft.");return{recordType:"learner-evidence",title:(f?f.title:"Writing")+" — draft",note:piece,evidenceType:"digital-work",payload:{frameId:window.curFrame||"",wordCount:piece.trim().split(/\s+/).filter(Boolean).length}}})}if(/Rubric/i.test(app)){var copy=document.querySelector("#copyFbB");addHandoffButton(copy&&copy.parentElement,"🍎 Send assessment draft to Data Manager",function(){var r=typeof window.cur==="function"?window.cur():null,p=typeof window.pupil==="function"?window.pupil():null;if(!r||!p)throw new Error("Open a pupil's marked rubric first.");var lines=(r.criteria||[]).map(function(c,i){var m=p.marks&&p.marks[i];return(c.name||"Criterion")+": "+(m>=0&&r.levelNames?r.levelNames[m]:"not marked")});return{recordType:"assessment-decision",title:r.name+" — "+p.name,note:lines.join("\n"),evidenceType:"assessment-record",learnerNames:[p.name],assessment:{assessor:getContext().teacher,decision:"not-assessed",rationale:"Imported from a rubric as a draft. Review against current official criterion wording."}}})}if(/Exit Ticket/i.test(app)){var png=document.querySelector("#pngB");addHandoffButton(png&&png.parentElement,"🍎 Log teaching decision",function(){var q=(document.getElementById("qDisplay2")||{}).textContent||"Class check",stat=(document.getElementById("bigStat")||{}).innerText||"",bars=(document.getElementById("resultBars")||{}).innerText||"";return{recordType:"class-check",title:q,note:[stat,bars].filter(Boolean).join("\n"),evidenceType:"class-summary",classification:"staff-only",payload:{anonymous:true,counts:typeof window.counts==="object"?window.counts:{},mode:window.mode||""}}})}if(/Flashcards|Quiz/i.test(app)){var again=document.querySelector("#againB");addHandoffButton(again&&again.parentElement,"🍎 Send quiz result draft",function(){var score=(document.getElementById("scoreBig")||{}).textContent||"",msg=(document.getElementById("scoreMsg")||{}).textContent||"";if(!score)throw new Error("Finish a quiz before creating a draft.");return{recordType:"lesson-artifact",title:"Quiz result — "+score,note:msg,evidenceType:"assessment-record",assessment:{assessor:getContext().teacher,decision:"not-assessed",rationale:"Diagnostic quiz result only. Staff review is required."}}})}}catch(_){}}
function field(label,id,value,extra){return'<div class="mbm-tw-field'+((extra||"").indexOf('class="wide"')>=0?' wide':'')+'"><label for="'+id+'">'+html(label)+'</label><input id="'+id+'" value="'+html(value||"")+'"'+(extra||"").replace(' class="wide"','')+'></div>'}
function buildDialog(){if(document.getElementById("mbm-teacher-dialog"))return;var c=getContext(),roster=activeRoster(),d=document.createElement("dialog");d.id="mbm-teacher-dialog";d.className="mbm-tw-dialog";d.setAttribute("aria-labelledby","mbm-teacher-title");d.innerHTML='<div class="mbm-tw-head"><div><strong id="mbm-teacher-title">Teacher context</strong><br><span>MADE BY MATT · '+html(app)+'</span></div><div class="mbm-tw-spacer"></div><button type="button" class="mbm-tw-close" aria-label="Close">×</button></div><form method="dialog" class="mbm-tw-body" id="mbm-teacher-form"><div class="mbm-tw-grid">'+field("School","mbm-school",c.school)+field("Teacher / assessor","mbm-teacher",c.teacher)+field("Cohort","mbm-cohort",c.cohortName)+field("Learner","mbm-learner",c.learnerName,' list="mbm-roster-list"')+field("Programme / qualification","mbm-programme",c.programmeName)+field("Unit code","mbm-unit-code",c.unitCode)+field("Unit title","mbm-unit-title",c.unitTitle)+field("Criterion codes (comma separated)","mbm-criteria",(c.criterionCodes||[]).join(", "))+field("Lesson ID","mbm-lesson-id",c.lessonId)+field("Lesson title","mbm-lesson-title",c.lessonTitle)+field("Lesson path / URL","mbm-lesson-path",c.lessonPath,' class="wide"')+field("Pathway","mbm-pathway",c.pathway)+field("Tier","mbm-tier",c.tier)+'</div><datalist id="mbm-roster-list">'+roster.map(function(n){return'<option value="'+html(n)+'"></option>'}).join("")+'</datalist><p class="mbm-tw-note"><b>Drafts only.</b>A hand-off records context and text; it does not make an awarding-body decision and does not upload anything. It is saved in this device\'s browser storage, so it appears in Data Manager Studio on <b>this device only</b> — a draft queued on a pupil\'s device never reaches your Data Manager by itself.</p><div class="mbm-tw-actions"><button type="button" id="mbm-save-context" class="primary">Save context</button><button type="button" id="mbm-use-roster">Use shared roster in this app</button><button type="button" id="mbm-open-manager" class="amber">Open Data Manager</button><button type="button" id="mbm-copy-roster">Copy roster</button></div><div class="mbm-tw-status" id="mbm-teacher-status" role="status" aria-live="polite"></div></form>';document.body.appendChild(d);d.querySelector(".mbm-tw-close").addEventListener("click",function(){d.close()});d.querySelector("#mbm-save-context").addEventListener("click",function(){var learner=d.querySelector("#mbm-learner").value.trim(),prior=getContext(),cohort=d.querySelector("#mbm-cohort").value.trim(),programme=d.querySelector("#mbm-programme").value.trim(),unit=d.querySelector("#mbm-unit-code").value.trim();
 var sameClass=cohort===prior.cohortName,sameProgramme=sameClass&&programme===prior.programmeName;
 if(!sameClass){
  ["mbm-learner","mbm-programme","mbm-unit-code","mbm-unit-title","mbm-criteria","mbm-lesson-id","mbm-lesson-title","mbm-lesson-path","mbm-pathway","mbm-tier"].forEach(function(id){d.querySelector("#"+id).value="";});
 }
 try{setContext({cohortId:sameClass?prior.cohortId:"",programmeId:sameProgramme?prior.programmeId:"",unitId:sameProgramme&&unit===prior.unitCode?prior.unitId:"",school:d.querySelector("#mbm-school").value.trim(),teacher:d.querySelector("#mbm-teacher").value.trim(),cohortName:d.querySelector("#mbm-cohort").value.trim(),learnerName:sameClass?learner:"",learnerId:sameClass&&learner===prior.learnerName?prior.learnerId:"",programmeName:d.querySelector("#mbm-programme").value.trim(),unitCode:d.querySelector("#mbm-unit-code").value.trim(),unitTitle:d.querySelector("#mbm-unit-title").value.trim(),criterionCodes:d.querySelector("#mbm-criteria").value.split(",").map(function(x){return x.trim()}).filter(Boolean),lessonId:d.querySelector("#mbm-lesson-id").value.trim(),lessonTitle:d.querySelector("#mbm-lesson-title").value.trim(),lessonPath:d.querySelector("#mbm-lesson-path").value.trim(),pathway:d.querySelector("#mbm-pathway").value.trim(),tier:d.querySelector("#mbm-tier").value.trim()});}catch(err){announce(err.message);return;}
 if(!sameClass){
  d.querySelector("#mbm-learner").value="";
  var list=d.querySelector("#mbm-roster-list");
  list.replaceChildren();
  activeRoster().forEach(function(name){var option=document.createElement("option");option.value=name;list.appendChild(option);});
 }
 announce("Context saved on this device.")});d.querySelector("#mbm-use-roster").addEventListener("click",function(){try{
 var ctx=getContext();
 if(d.querySelector("#mbm-cohort").value.trim()!==ctx.cohortName)throw Error("The class has changed. Check and save the class before using its list.");
 announce(applyRosterToApp()+" entries applied. Review before sharing.");
}catch(e){announce(e.message)}});d.querySelector("#mbm-open-manager").addEventListener("click",function(){window.open("Data_Manager_Studio.html","_blank","noopener")});d.querySelector("#mbm-copy-roster").addEventListener("click",function(){if(d.querySelector("#mbm-cohort").value.trim()!==getContext().cohortName){announce("Check and save the class before copying its list.");return;}var text=activeRoster().join("\n");if(!text){announce("No shared roster is available.");return}if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(text).then(function(){announce("Roster copied.")},function(){announce("Copy failed.")});else announce("Clipboard access is unavailable in this browser.")})}
function installLauncher(){if(isExcluded()||document.getElementById("mbm-teacher-launcher"))return;var enabled=read(ENABLED_KEY,false)===true||staffApps.test(app)||/[?&]teacher=1(?:&|$)/.test(location.search);if(!enabled)return;var b=document.createElement("button");b.id="mbm-teacher-launcher";b.type="button";b.textContent="🍎 Teacher context";b.setAttribute("aria-haspopup","dialog");b.addEventListener("click",function(){buildDialog();var d=document.getElementById("mbm-teacher-dialog");
 if(d&&typeof d.showModal==="function"){d.addEventListener("close",function(){d.remove();},{once:true});d.showModal();}});document.body.appendChild(b)}
window.MBMTeacher={version:VERSION,app:app,getContext:getContext,setContext:setContext,getRosters:getRosters,getRoster:activeRoster,parseRoster:classroomList,getOutbox:getOutbox,enqueue:enqueue,clearOutbox:clearOutbox,addHandoffButton:addHandoffButton,enable:function(on){write(ENABLED_KEY,on!==false);if(on!==false)installLauncher()}};
function init(){installLauncher();installAdapters()}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
})();
