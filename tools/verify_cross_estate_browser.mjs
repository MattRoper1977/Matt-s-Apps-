/* mbm-cross-estate-unification-lessons-apps-2026-08-08
   Browser matrix for one Lessons or Apps hub. */
import { chromium } from 'playwright';
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';

const base=(process.env.MBM_BASE_URL||process.argv[2]||'http://127.0.0.1:4173/').replace(/\/?$/,'/');
const cacheBust=(process.env.MBM_CACHE_BUST||'').trim();
const navigationMode=process.env.MBM_NAVIGATION_MODE||'legacy';
if(!['legacy','education'].includes(navigationMode))throw new Error('Unknown navigation verification mode');
const educationNavigation=navigationMode==='education';
const baseUrl=new URL(base);
async function prepareContext(context){
  if(!cacheBust)return;
  await context.route('**/*',async route=>{
    const requestUrl=new URL(route.request().url());
    if(requestUrl.origin===baseUrl.origin&&requestUrl.pathname.startsWith(baseUrl.pathname)&&!requestUrl.searchParams.has('mbm')){
      requestUrl.searchParams.set('mbm',cacheBust);
      await route.continue({url:requestUrl.href});
      return;
    }
    await route.continue();
  });
}
const root=process.cwd();
const kind=fs.existsSync(path.join(root,'resources.json'))?'lessons':fs.existsSync(path.join(root,'apps.json'))?'apps':null;
if(!kind)throw new Error('Could not detect repository kind');
const widths=[320,360,390,430,768,1024,1280,1440];
const outDir=path.resolve(process.env.MBM_BROWSER_OUTPUT||path.join(root,'audit-output'));
fs.mkdirSync(outDir,{recursive:true});
const results={
  sentinel:'mbm-cross-estate-unification-lessons-apps-2026-08-08',
  kind,base,cacheBust,navigationMode,widths:[],standalone:[],reducedMotion:null,errors:[],fatal:null,
};

function check(condition,message){if(!condition)results.errors.push(message)}
/* The lead count is DERIVED from the served apps.json, never written down here.
   This line used to read  metrics.leadCount==='Thirty-one'  — a frozen constant
   wearing the label "manifest-derived". The third instance of that failure
   class in this gate family (the Python normaliser enumerated counts; the Apps
   manifest pin went stale; this one froze the word outright): the moment the
   manifest legitimately grew to thirty-four studios, the gate reported the
   page as wrong when the page was right. Worse, it was blind in the one
   direction that matters — a page stuck on 'Thirty-one' over a changed
   manifest read as green. numberWord mirrors the page's own implementation
   and the Python gate's number_word, so all three derive from the same file.
   Fetched from the served base, not the checkout: the served tree is what
   every other limb of this gate measures. */
function numberWord(n){
  const one=["Zero","One","Two","Three","Four","Five","Six","Seven","Eight","Nine","Ten","Eleven","Twelve","Thirteen","Fourteen","Fifteen","Sixteen","Seventeen","Eighteen","Nineteen"];
  const ten=["","","Twenty","Thirty","Forty","Fifty","Sixty","Seventy","Eighty","Ninety"];
  if(Number.isInteger(n)&&n>=0&&n<20)return one[n];
  if(Number.isInteger(n)&&n>=20&&n<100){const t=Math.floor(n/10),u=n%10;return ten[t]+(u?"-"+one[u].toLowerCase():"");}
  return String(n);
}
async function manifestLeadWord(){
  const res=await fetch(new URL('apps.json',base));
  if(!res.ok)throw new Error(`apps.json unfetchable from the served tree (HTTP ${res.status}) — the derivation has nothing to derive from`);
  const data=await res.json();
  const total=(data.spaces||[]).reduce((n,s)=>n+((s&&s.items&&s.items.length)||0),0);
  return numberWord(total);
}
function sameOrigin(url){try{return new URL(url).origin===new URL(base).origin}catch{return false}}
function errorText(error){return error?.stack||error?.message||String(error)}

const browser=await chromium.launch({headless:true});
try{
  for(const width of widths){
    const context=await browser.newContext({viewport:{width,height:900},deviceScaleFactor:1});
    await prepareContext(context);
    const page=await context.newPage();
    page.setDefaultTimeout(10000);
    const pageErrors=[];const consoleErrors=[];const failed=[];const badResponses=[];
    page.on('pageerror',error=>pageErrors.push(String(error)));
    page.on('console',message=>{if(message.type()==='error')consoleErrors.push(message.text())});
    page.on('requestfailed',request=>{if(sameOrigin(request.url()))failed.push({url:request.url(),failure:request.failure()})});
    page.on('response',response=>{if(sameOrigin(response.url())&&!response.ok())badResponses.push({url:response.url(),status:response.status()})});
    const record={width,pageErrors,consoleErrors,failed,badResponses};
    results.widths.push(record);
    try{
      const response=await page.goto(base,{waitUntil:'domcontentloaded',timeout:60000});
      record.httpStatus=response?.status()||0;
      check(response&&response.ok(),`${kind} ${width}: hub HTTP response was not successful (${record.httpStatus})`);
      await page.waitForTimeout(1200);
      const metrics=await page.evaluate(({kind,educationNavigation})=>{
        const q=selector=>document.querySelector(selector);
        const box=element=>{
          if(!element)return {width:0,height:0,visible:false,missing:true};
          const rect=element.getBoundingClientRect();
          return {width:rect.width,height:rect.height,visible:!!(rect.width&&rect.height),missing:false};
        };
        return {
          title:document.title,
          count:q('#count')?.textContent?.trim()||'',
          leadCount:q('#leadCount')?.textContent?.trim()||'',
          cards:document.querySelectorAll('.card').length,
          overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,
          headerCount:document.querySelectorAll('[data-mbm-navigation="education"]').length,
          active:educationNavigation
            ?[...document.querySelectorAll('#mbm-navigation-panel a[aria-current]')].map(anchor=>[anchor.getAttribute('href'),anchor.getAttribute('aria-current')])
            :[...document.querySelectorAll('.mbm-primary-links a[aria-current="page"]')].map(anchor=>anchor.getAttribute('href')),
          menu:box(q(educationNavigation?'.mbm-unified-menu>summary':'#menu')),
          nav:box(q(educationNavigation?'#mbm-navigation-panel':'#nav')),
          desktop:box(q('.mbm-unified-nav')),
          desktopActive:[...document.querySelectorAll('.mbm-unified-nav a[aria-current]')].map(a=>[a.getAttribute('href'),a.getAttribute('aria-current')]),
          quick:box(q('.mbm-unified-quick')),
          quickActive:[...document.querySelectorAll('.mbm-unified-quick a[aria-current]')].map(anchor=>[anchor.getAttribute('href'),anchor.getAttribute('aria-current')]),
          themeButtons:document.querySelectorAll('[data-mbm-theme-slot] .mbm-sw').length,
          bodyClass:document.body.className,
          readyState:document.readyState,
          kind,
        };
      },{kind,educationNavigation});
      Object.assign(record,metrics);
      check(!/^Loading/.test(metrics.count),`${kind} ${width}: catalogue remained in its loading state`);
      check(!/^Couldn't load/.test(metrics.count),`${kind} ${width}: catalogue reported '${metrics.count}'`);
      check(metrics.overflow<=1,`${kind} ${width}: horizontal page overflow ${metrics.overflow}px`);
      check(metrics.cards>0,`${kind} ${width}: no catalogue cards rendered`);
      // Site #525 (D4, merge 5b92a600, 31 Oct 2026): the published Education menu has one Tools hub at /tools/ and the Apps
      // catalogue is one of its shelves, so on the published Apps hub exactly one link is current: Tools, marked as the
      // section (aria-current="true", Site #888), never as the page. The Apps page's own navigation (local mode) still marks itself.
      const expectedActive=educationNavigation?[kind==='lessons'?['/Lessons/','page']:['/tools/','true']]:[kind==='lessons'?'/Lessons/':'/Matt-s-Apps-/'];
      check(JSON.stringify(metrics.active)===JSON.stringify(expectedActive),`${kind} ${width}: incorrect active navigation ${JSON.stringify(metrics.active)}`);
      check(pageErrors.length===0,`${kind} ${width}: page errors ${pageErrors.join(' | ')}`);
      check(consoleErrors.length===0,`${kind} ${width}: console errors ${consoleErrors.join(' | ')}`);
      check(failed.length===0,`${kind} ${width}: failed first-party requests ${JSON.stringify(failed)}`);
      check(badResponses.length===0,`${kind} ${width}: non-success first-party responses ${JSON.stringify(badResponses)}`);

      if(educationNavigation){
        check(metrics.headerCount===1,`${kind} ${width}: expected exactly one published Education header`);
        check(metrics.menu.visible&&metrics.menu.width>=44&&metrics.menu.height>=44,`${kind} ${width}: published menu target below 44px`);
        check(!metrics.nav.visible,`${kind} ${width}: published menu should begin closed`);
        check(!metrics.desktop.missing&&metrics.desktop.visible===(width>=960),`${kind} ${width}: published desktop navigation visibility`);
        check(JSON.stringify(metrics.desktopActive)===JSON.stringify(expectedActive),`${kind} ${width}: incorrect desktop navigation ${JSON.stringify(metrics.desktopActive)}`);
        if(!metrics.quick.missing){
          check(metrics.quick.visible===(width>1000),`${kind} ${width}: published quick navigation visibility`);
          check(JSON.stringify(metrics.quickActive)===JSON.stringify(expectedActive),`${kind} ${width}: incorrect published quick navigation ${JSON.stringify(metrics.quickActive)}`);
        }
        const summary=page.locator('.mbm-unified-menu>summary');
        await summary.click();
        check(await page.locator('.mbm-unified-menu').evaluate(element=>element.open),`${kind} ${width}: native menu did not open`);
        check(await page.locator('#mbm-navigation-panel').isVisible(),`${kind} ${width}: published menu panel is not visible`);
        const targets=await page.locator('#mbm-navigation-panel a:visible, #mbm-navigation-panel summary:visible, #mbm-navigation-panel button:visible').evaluateAll(elements=>elements.map(element=>({text:element.textContent.trim(),height:element.getBoundingClientRect().height})));
        check(targets.length>0,`${kind} ${width}: published menu has no targets`);
        for(const target of targets)check(target.height>=44,`${kind} ${width}: published navigation target '${target.text}' is ${target.height}px tall`);
        await page.keyboard.press('Escape');
        check(!(await page.locator('#mbm-navigation-panel').isVisible()),`${kind} ${width}: Escape did not close published navigation`);
        check(await summary.evaluate(element=>document.activeElement===element),`${kind} ${width}: Escape did not focus published Menu`);
      }else if(width<=900){
        check(metrics.menu.visible&&metrics.menu.width>=44&&metrics.menu.height>=44,`${kind} ${width}: mobile menu target below 44px`);
        check(!metrics.nav.visible,`${kind} ${width}: mobile navigation should begin closed`);
        if(!metrics.menu.missing){
          await page.locator('#menu').click();
          check(await page.locator('#nav').isVisible(),`${kind} ${width}: menu did not open`);
          check(await page.locator('body').evaluate(element=>element.classList.contains('mbm-nav-open')),`${kind} ${width}: scroll lock class missing`);
          const targets=await page.locator('#nav a:visible, #nav summary:visible').evaluateAll(elements=>elements.map(element=>{const rect=element.getBoundingClientRect();return {text:element.textContent.trim(),w:rect.width,h:rect.height}}));
          for(const target of targets)check(target.h>=44,`${kind} ${width}: navigation target '${target.text}' is ${target.h}px tall`);
          await page.keyboard.press('Escape');
          check(!(await page.locator('#nav').isVisible()),`${kind} ${width}: Escape did not close navigation`);
          check(await page.locator('#menu').evaluate(element=>document.activeElement===element),`${kind} ${width}: Escape did not return focus to Menu`);
        }
      }else{
        check(!metrics.menu.visible,`${kind} ${width}: desktop Menu should be hidden`);
        check(metrics.nav.visible,`${kind} ${width}: desktop navigation should be visible`);
      }

      if(width===390&&(educationNavigation||metrics.themeButtons>0)){
        if(educationNavigation){
          // The pre-deploy matrix also opens the currently published hub.
          // Only its exact previous bytes can use nested Display. Live proof always requires Aa.
          const previous=!cacheBust&&crypto.createHash('sha256').update(await response.body()).digest('hex')===
            '68d110f0d37aaec8d877220a9f3be0ac123547cb5998dca53a9c65cf7259b5ca';
          if(previous){
            await page.locator('.mbm-unified-menu>summary').click();
            await page.locator('.mbm-menu-display>summary').click();
            check(await page.locator('.mbm-menu-display').evaluate(element=>element.open),`${kind}: published Display disclosure did not open`);
          }else{
            const aa=page.locator('.mbm-unified-display>summary[aria-label="Display options"]');
            const panel=page.locator('#mbm-display-panel');
            const target=await aa.boundingBox();
            check(target&&target.width>=44&&target.height>=44,`${kind}: published Aa target below 44px`);
            check(!(await panel.isVisible()),`${kind}: Display should begin closed`);
            await aa.click();
            check(await panel.isVisible(),`${kind}: Aa did not open Display`);
            await page.keyboard.press('Escape');
            check(!(await panel.isVisible())&&await aa.evaluate(el=>el===document.activeElement),`${kind}: Escape must close Display and focus Aa`);
            await page.locator('.mbm-unified-menu>summary').click();
            await page.locator('#mbm-navigation-panel .mbm-menu-display-open').click();
            check(!(await page.locator('#mbm-navigation-panel').isVisible()),`${kind}: Display must close Menu`);
            check(await panel.isVisible()&&await aa.evaluate(el=>el.parentElement.open&&el===document.activeElement),`${kind}: Menu must open Display and focus Aa`);
          }
          const themes=await page.locator('[data-mbm-theme-slot] .mbm-sw:visible').evaluateAll(buttons=>buttons.map(b=>b.dataset.t).sort());
          check(themes.join(',')==='blue,cream,dark,highlumen,light,pink',`${kind}: expected all six visible reading themes, got ${themes}`);
        }else{
        await page.locator('#menu').click();
        await page.locator('.mbm-nav-more>summary').click();
        check(await page.locator('.mbm-nav-more').evaluate(element=>element.open),`${kind}: More disclosure did not open`);
        await page.locator('.mbm-theme-menu>summary').click();
        await page.waitForFunction(()=>!document.querySelector('.mbm-nav-more')?.open&&document.querySelector('.mbm-theme-menu')?.open);
        check(!(await page.locator('.mbm-nav-more').evaluate(element=>element.open)),`${kind}: opening Display did not close More`);
        check(await page.locator('.mbm-theme-menu').evaluate(element=>element.open),`${kind}: Display disclosure did not open`);
        }
        await page.locator('.mbm-sw[data-t="pink"]').click();
        check(await page.evaluate(()=>document.documentElement.getAttribute('data-theme')==='pink'&&document.body.getAttribute('data-theme')==='pink'),`${kind}: pink reading background was not applied`);
        check(await page.evaluate(()=>localStorage.getItem('mbm_reading_theme')==='pink'),`${kind}: shared reading-theme key was not persisted`);
        await page.reload({waitUntil:'domcontentloaded'});
        await page.waitForTimeout(500);
        check(await page.evaluate(()=>document.documentElement.getAttribute('data-theme')==='pink'),`${kind}: reading background did not survive reload`);
        await page.evaluate(()=>localStorage.setItem('mbm_reading_theme','cream'));
      }

      if(width===430&&metrics.cards>0){
        if(kind==='lessons'){
          await page.locator('#search').fill('bonding');
          await page.waitForTimeout(150);
          check((await page.locator('#status').innerText()).includes('Showing'),`lessons: filtered result announcement missing`);
          await page.locator('[data-clear-filters]').click();
          check((await page.locator('#search').inputValue())==='',`lessons: clear filters did not reset search`);
        }else{
          // A PR proves the still-published rollback separately from its mounted candidate.
          // After merge (push/live run), only the new hub is accepted.
          const newHub=await page.locator('main[data-sw2-apps-hub]').count()===1;
          if(!newHub){
            check(educationNavigation&&process.env.GITHUB_EVENT_NAME==='pull_request','SW2 A candidate/production run requires the new hub');
            const digest=crypto.createHash('sha256').update(await response.body()).digest('hex');
            check(digest==='0dee121f685c7fe7e61d95870da1ce9d12c3968bd3a6920ecacc0b2a0d175b19','Pre-merge production must equal the exact reviewed rollback');
          }
          // SW2 A: census every manifest-owned card, never a frozen count.
          const manifest=await (await page.request.get(new URL('apps.json',base).href)).json();
          const expected=manifest.spaces.flatMap(s=>s.items.map(it=>({href:new URL(it.f,base).href,title:it.n,description:it.d||'',action:newHub?'Open '+it.n+' →':'LAUNCH STUDIO →'}))).sort((a,b)=>a.href.localeCompare(b.href));
          const census=()=>page.locator('#groups .card').evaluateAll(es=>es.map(e=>({href:e.querySelector('a.open').href,title:e.querySelector('h3').textContent,description:e.querySelector('p').textContent,action:e.querySelector('a.open').textContent})).sort((a,b)=>a.href.localeCompare(b.href)));
          check(JSON.stringify(await census())===JSON.stringify(expected),'SW2 A: every tool href, title and description must equal its manifest');
          if(newHub){
          check(await page.locator('h1').innerText()==='Apps & tools','SW2 A heading');
          check(await page.locator('#search').getAttribute('placeholder')==='Find a tool','SW2 A search placeholder');
          check(JSON.stringify(await page.locator('#chips button').allTextContents())===JSON.stringify(['All',...manifest.spaces.map(s=>s.cat)]),'SW2 A categories come from the manifest');
          check(await page.getByRole('link',{name:'Teacher homepage →',exact:true}).getAttribute('href')==='/for/teachers/','SW2 A teacher return');
          check(await page.locator('#groups .card p').evaluateAll(es=>es.filter(e=>e.getClientRects().length).every(e=>{const s=getComputedStyle(e),h=e.getBoundingClientRect().height,line=parseFloat(s.lineHeight);return h>=line-1&&h<=line+1&&s.visibility==='visible'&&Number(s.opacity)>0})),'SW2 A descriptions stay on one visual line with full manifest text retained');
          }
          const original=await page.locator('#groups .card a.open').first().getAttribute('href');
          await page.locator('#groups .card a.open').first().evaluate(e=>e.setAttribute('href','missing-sw2-tool.html'));
          check(JSON.stringify(await census())!==JSON.stringify(expected),'SW2 A href defect must be rejected');
          await page.locator('#groups .card a.open').first().evaluate((e,href)=>e.setAttribute('href',href),original);
          check(JSON.stringify(await census())===JSON.stringify(expected),'SW2 A restored tool census');
          const expectedLead=await manifestLeadWord();
          check(metrics.leadCount===expectedLead,`apps: manifest-derived lead count was '${metrics.leadCount}', apps.json derives '${expectedLead}'`);
          await page.locator('.seg[data-aud="t"]').click();
          check((await page.locator('#status').innerText()).includes('Showing'),`apps: filtered result announcement missing`);
          await page.locator('[data-clear-filters]').click();
          check(await page.locator('.seg[data-aud=""]').getAttribute('aria-pressed')==='true',`apps: clear filters did not restore All audience`);
        }
      }

      await page.screenshot({path:path.join(outDir,`${kind}-${width}.png`),fullPage:true});
    }catch(error){
      record.harnessError=errorText(error);
      results.errors.push(`${kind} ${width}: browser harness error: ${error?.message||String(error)}`);
      try{await page.screenshot({path:path.join(outDir,`${kind}-${width}-failure.png`),fullPage:true})}catch{}
    }finally{
      await context.close();
    }
  }

  const reduced=await browser.newContext({viewport:{width:430,height:900},reducedMotion:'reduce'});
  await prepareContext(reduced);
  try{
    const page=await reduced.newPage();
    const response=await page.goto(base,{waitUntil:'domcontentloaded',timeout:60000});
    await page.waitForTimeout(500);
    const hidden=await page.locator('.mbm-reveal').evaluateAll(elements=>elements.filter(element=>getComputedStyle(element).opacity==='0').length);
    results.reducedMotion={status:response?.status()||0,hidden};
    check(response&&response.ok(),`${kind}: reduced-motion hub response failed`);
    check(hidden===0,`${kind}: reduced-motion mode left ${hidden} revealed sections hidden`);
  }catch(error){
    results.reducedMotion={error:errorText(error)};
    results.errors.push(`${kind}: reduced-motion harness error: ${error?.message||String(error)}`);
  }finally{
    await reduced.close();
  }

  const samples=kind==='lessons'?
    ['Build/Slideshows/BUILD_HUM_W1_Human_Timeline.html','Grow/Slideshows/GROW_HUM_W1_Time_Detectives.html','Launch/Slideshows/LAUNCH_HUM_W1_Source_Investigation.html','chemistry/Lesson1_Indicators-1.html']:
    ['Animation_Studio.html','Data_Manager_Studio.html','Regulation_Station.html','Whiteboard.html'];
  for(const rel of samples){
    const context=await browser.newContext({viewport:{width:390,height:844}});
    await prepareContext(context);
    const page=await context.newPage();
    page.setDefaultTimeout(10000);
    const pageErrors=[];const consoleErrors=[];const failed=[];const badResponses=[];
    page.on('pageerror',error=>pageErrors.push(String(error)));
    page.on('console',message=>{if(message.type()==='error')consoleErrors.push(message.text())});
    page.on('requestfailed',request=>{if(sameOrigin(request.url()))failed.push({url:request.url(),failure:request.failure()})});
    page.on('response',response=>{if(sameOrigin(response.url())&&!response.ok())badResponses.push({url:response.url(),status:response.status()})});
    const record={path:rel,pageErrors,consoleErrors,failed,badResponses};
    results.standalone.push(record);
    try{
      const response=await page.goto(new URL(rel,base).href,{waitUntil:'domcontentloaded',timeout:60000});
      await page.waitForTimeout(350);
      const observation=await page.evaluate(()=>({title:document.title,bodyText:(document.body?.innerText||'').trim().slice(0,160),interactive:document.querySelectorAll('button,a,input,select,textarea,canvas,[tabindex]').length}));
      Object.assign(record,{status:response?.status()||0,...observation});
      check(response&&response.ok(),`${kind} standalone ${rel}: HTTP response failed`);
      check(observation.bodyText.length>0,`${kind} standalone ${rel}: empty body`);
      check(observation.interactive>0,`${kind} standalone ${rel}: no interactive or navigation surface found`);
      check(pageErrors.length===0,`${kind} standalone ${rel}: page errors ${pageErrors.join(' | ')}`);
      check(consoleErrors.length===0,`${kind} standalone ${rel}: console errors ${consoleErrors.join(' | ')}`);
      check(failed.length===0,`${kind} standalone ${rel}: failed first-party requests ${JSON.stringify(failed)}`);
      check(badResponses.length===0,`${kind} standalone ${rel}: non-success first-party responses ${JSON.stringify(badResponses)}`);
    }catch(error){
      record.harnessError=errorText(error);
      results.errors.push(`${kind} standalone ${rel}: harness error: ${error?.message||String(error)}`);
    }finally{
      await context.close();
    }
  }
}catch(error){
  results.fatal=errorText(error);
  results.errors.push(`${kind}: browser harness fatal error: ${error?.message||String(error)}`);
}finally{
  await browser.close();
  fs.writeFileSync(path.join(outDir,'browser-results.json'),JSON.stringify(results,null,2)+'\n');
}

if(results.errors.length){
  for(const error of results.errors)console.error('[FAIL]',error);
  process.exit(1);
}
console.log(`[PASS] ${kind} browser matrix: ${widths.length} widths, ${results.standalone.length} unchanged standalone samples`);
