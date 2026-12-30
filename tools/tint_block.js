/* mbm-tint:v1 BEGIN
   Source: tools/tint_block.js. Copied into each tool named under "tints" in
   tools/storage_safety_baseline.json by tools/verify_storage_safety.py --write,
   and checked byte for byte on every pull request. Edit the source, never a copy.

   Reading background. The main site lets a reader pick a background colour
   (Warm, Pink, Blue, Light, Dark, High lumen) and keeps the choice in this
   browser under mbm_reading_theme. This block gives a tool the same choice by
   re-pointing the tool's own colour variables. It only reads that key and
   never writes it, so a tool cannot change the site's setting. With no choice
   made, or a value it does not know, the tool keeps its own colours. It
   follows a change made in another tab, and it does nothing on paper.

   Dark is left out on purpose. These tools paint their top bar with the text
   colour and carry some fixed light panels, so a dark set measured dozens of
   unreadable labels in each tool. With Dark chosen the tool keeps its own
   colours until it has a dark design of its own. */
(function(){
var K="mbm_reading_theme";
var T={
cream:"--stage:#F6F1E4;--panel:#FFFDF7;--line:#D9D0B8;--ink:#1B2140;--mut:#4A5170",
pink:"--stage:#F9E8EC;--panel:#FFF9FA;--line:#E3C6CE;--ink:#1B2140;--mut:#4A5170",
blue:"--stage:#E7EEF7;--panel:#F8FBFF;--line:#C6D4E4;--ink:#1B2140;--mut:#4A5170",
light:"--stage:#F7F7F4;--panel:#FFFFFF;--line:#D8DDE6;--ink:#1B2140;--mut:#4A5170",
highlumen:"--stage:#FFFFFF;--panel:#FFFFFF;--line:#5A5A5A;--ink:#000000;--mut:#3A3A3A"
};
function read(){try{var v=localStorage.getItem(K);return v&&T.hasOwnProperty(v)?v:""}catch(e){return""}}
function apply(){var v=read(),r=document.documentElement,s=document.getElementById("mbmTintCss");
if(!v){r.removeAttribute("data-mbm-tint");if(s)s.textContent="";return}
if(!s){s=document.createElement("style");s.id="mbmTintCss";(document.head||r).appendChild(s)}
s.textContent="@media screen{:root[data-mbm-tint]{"+T[v]+"}}";
r.setAttribute("data-mbm-tint",v)}
apply();
try{window.addEventListener("storage",function(e){if(!e.key||e.key===K)apply()})}catch(e){}
})();
/* mbm-tint:v1 END */
