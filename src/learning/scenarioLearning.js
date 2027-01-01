/* Scenario-level experience. Stores aggregate strategy/outcome, never a saved layout.
 * Independent of ride learning. Native scenario result is the only success/failure label. */
function createScenarioLearningMotor(engines,registerInitializer){
    'use strict';
    var state,mode=0,policy=2,loaded=false,historyWritable=true,history={schema:1,serial:0,runs:[]},attempt=null,loadedPark=false,cheats=false,lastTick=-1,notice='',cache=null,window=null,identityMemo=null,countMemo=null,lastUI=-99999;
    var MODES=['Autonomous','Player training','Observe only'], POLICIES=['Off','Learn only','Learn & apply','Apply only'];
    var KEY='autonomousParkAI.scenario.v1', PREF='autonomousParkAI.scenarioPrefs.v1', PARK='autonomousParkAI.scenarioAttempt.v1';
    var cats=['rollercoaster','thrill','gentle','water','transport','shop','other'];
    var ruleFlags=['noMoney','freeParkEntry','preferLessIntenseRides','preferMoreIntenseRides','forbidLandscapeChanges','forbidTreeRemoval','forbidHighConstruction','forbidMarketingCampaigns','difficultGuestGeneration','difficultParkRating'];
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    function flag(k){try{return !!park.getFlag(k);}catch(e){return false;}}
    function read(){if(loaded)return;loaded=true;try{
        var v=context.sharedStorage.get(PREF),h=context.sharedStorage.get(KEY);
        if(v){if(v.mode>=0&&v.mode<3&&Math.floor(v.mode)===v.mode)mode=v.mode;if(v.policy>=0&&v.policy<4&&Math.floor(v.policy)===v.policy)policy=v.policy;}
        if(h&&!(h.schema===1&&Array.isArray(h.runs))){historyWritable=false;notice='Unknown history schema: not overwritten.';}
        if(h&&h.schema===1&&Array.isArray(h.runs))history={schema:1,serial:Math.max(0,Number(h.serial)||0),runs:h.runs.filter(function(r){return r&&r.id&&r.identity&&r.baseline&&r.final&&r.profile;}).slice(-100)};
    }catch(e){historyWritable=false;notice='Scenario memory could not be read: '+String(e);}}
    function persistPrefs(){try{context.sharedStorage.set(PREF,{mode:mode,policy:policy});}catch(e){notice='Preferences not saved: '+String(e);}}
    function saveHistory(){if(!historyWritable)return false;try{context.sharedStorage.set(KEY,history);cache=null;return true;}catch(e){notice='Scenario history not saved: '+String(e);return false;}}
    function saveAttempt(){if(!attempt)return;try{context.getParkStorage('Autonomous Park AI').set(PARK,attempt);}catch(e){notice='Scenario checkpoint not saved: '+String(e);}}
    function operation(){return mode;}
    function learningPolicy(){return policy;}
    function autonomous(){return mode===0;}
    function learns(){return policy===1||policy===2;}
    function applies(){return mode===0&&(policy===2||policy===3)&&state.scenarioAware&&!state.dry;}
    function change(next,isMode){
        if(!Number.isInteger(next)||next<0||next>=(isMode?3:4)||next===(isMode?mode:policy))return;
        if(engines.trainingAcademy.active()){notice='Finish/cancel ride teaching first.';engines.mainWindow.refresh();refresh();return;}
        // Do not change the mode while a native operation/rollback is active.
        if(state.busy&&!engines.progressWatchdog.planningOwned()){notice='Wait for native action to finish, then change mode.';engines.roundMonitor.log(notice);engines.mainWindow.refresh();refresh();return;}
        if(state.running){sample(true);engines.lifecycle.stop('Scenario settings changed; press Start automation.');}
        if(isMode)mode=next;else policy=next;
        cache=null;persistPrefs();notice='Selected '+(isMode?MODES[mode]:POLICIES[policy])+'; Start automation to continue.';
        engines.mainWindow.refresh();refresh();
    }
    function setMode(i){change(i,true);}
    function setPolicy(i){change(i,false);}
    function identity(){
        var tick=date.ticksElapsed;
        if(identityMemo&&identityMemo.tick===tick&&identityMemo.gen===state.generation)return identityMemo.value;
        var o=typeof scenario!=='undefined'&&scenario.objective||{}, name='';
        try{name=String(scenario.name||park.name||'').trim();}catch(e){}
        var details=[String(o.type||'none'),Number(o.year)||0,Number(o.guests)||0,Number(o.parkValue)||0,Number(o.monthlyIncome)||0,Number(o.excitement)||0,Number(o.length)||0];
        var rules=ruleFlags.map(function(k){return flag(k)?1:0;}).join('');
        var size=map.size.x+'x'+map.size.y, n=name.toLowerCase();
        var value={key:JSON.stringify([n,size,details,rules]),name:name||'Unnamed scenario',named:!!n,goal:details[0],target:details,rules:rules,size:size};
        identityMemo={tick:tick,gen:state.generation,value:value};return value;
    }
    function now(){return engines.scenario.gameMonth();}
    function num(n){return Number.isFinite(n)?n:0;}
    function counts(){
        var tick=date.ticksElapsed;
        if(countMemo&&countMemo.tick===tick&&countMemo.gen===state.generation)return countMemo.value;
        var c={};cats.forEach(function(k){c[k]=0;});
        map.rides.forEach(function(r){
            if(r.status!=='open')return;
            var k=engines.inventory.catalogKind(r.type),cat=r.classification==='stall'||r.classification==='facility'?'shop':k&&k.cat;
            if(r.classification!=='ride'&&cat!=='shop')return;
            c[cats.indexOf(cat)>=0?cat:'other']++;
        });countMemo={tick:tick,gen:state.generation,value:c};return c;
    }
    // Native open-ride snapshots measure net delivered capacity, not create/preview actions.
    // v2 counters store only successful paid-tile quantities from the native result.
    function netOpen(a,b){
        return cats.reduce(function(total,k){return total+Math.max(0,num(b[k])-num(a[k]));},0);
    }
    function point(){
        var c=counts(),valid=!attempt||attempt.counterVersion===2&&attempt.acquisitionVerified===true;
        return {month:now(),guests:num(park.guests),rating:num(park.rating),value:num(park.value),cash:num(park.cash),loan:num(park.bankLoan),counts:c,
            counterVersion:2,acquisitionVerified:valid,landActivity:!!(attempt&&(attempt.landActivity||attempt.land>0||attempt.rights>0)),
            land:valid?(attempt?attempt.land:0):null,rights:valid?(attempt?attempt.rights:0):null,created:attempt?netOpen(attempt.baseline.counts,c):0};
    }
    function profile(a,b){
        var c={};cats.forEach(function(k){c[k]=Math.max(0,num(b.counts[k])-num(a.counts[k]));});
        var verified=a.counterVersion===2&&b.counterVersion===2&&a.acquisitionVerified===true&&b.acquisitionVerified===true&&
            [a.land,b.land,a.rights,b.rights].every(function(n){return Number.isFinite(n)&&n>=0;})&&b.land>=a.land&&b.rights>=a.rights;
        // A legacy selection total proves activity only, not a single purchased tile.
        // Leave the original persisted records intact rather than fabricate an exact history.
        return {months:Math.max(.125,b.month-a.month),counts:c,acquisitionVerified:verified,
            land:verified?b.land-a.land:null,rights:verified?b.rights-a.rights:null,
            landActivity:!!(b.landActivity||num(b.land)>num(a.land)||num(b.rights)>num(a.rights)),
            created:netOpen(a.counts,b.counts),value:b.value-a.value,guests:b.guests-a.guests};
    }
    function purchaseText(p){
        return p.acquisitionVerified?'land '+p.land+' / rights '+p.rights:
            'land / rights: unverified'+(p.landActivity?' (purchase activity)':'');
    }
    function boughtNow(){
        return !attempt?0:attempt.counterVersion===2&&attempt.acquisitionVerified===true?attempt.land+attempt.rights:null;
    }
    function nativeResult(){try{return scenario.status;}catch(e){return 'unknown';}}
    function terminal(r){return r==='completed'||r==='failed';}
    function restore(){
        if(loadedPark)return;loadedPark=true;
        try{var a=context.getParkStorage('Autonomous Park AI').get(PARK);if(a&&a.schema===1&&a.identity&&a.baseline&&Array.isArray(a.points)&&a.id)attempt=a;}catch(e){notice='Scenario checkpoint unreadable: '+String(e);}
    }
    function start(){
        if(!engines.lifecycle.supported()||state.dry)return;
        read();
        // Non-learning modes neither open nor modify a scenario-attempt record.
        if(!learns()){if(attempt&&!attempt.result)attempt.partial=true;return;}
        restore();
        var i=identity();
        if(attempt&&attempt.identity.key!==i.key){attempt.partial=true;attempt=null;}
        var p=point();
        if(attempt&&attempt.result)return;
        if(!attempt){
            if(terminal(nativeResult()))return;
            // Allocate an ID independently of the current save and game tick.
            var serial=++history.serial, id=String(Date.now())+'-'+serial+'-'+Math.floor(Math.random()*1e8);
            attempt={schema:1,id:id,identity:i,mode:mode,style:state.profile,startMonth:p.month,baseline:p,points:[p],final:p,land:0,rights:0,counterVersion:2,acquisitionVerified:true,landActivity:false,partial:p.month>=.25,assisted:cheats,mixed:false,version:engines.config.VERSION};
            saveHistory();saveAttempt();
        }else{
            if(attempt.mode!==mode||attempt.style!==state.profile||attempt.version!==engines.config.VERSION)attempt.mixed=true;
            if(p.month-attempt.final.month>.25)attempt.partial=true;
            if(cheats)attempt.assisted=true;
        }
        cache=null;
    }
    function sample(force){
        if(!engines.lifecycle.supported()||state.dry)return;
        if(!learns())return;
        if(!attempt){if(!state.running)return;start();}
        if(!attempt||attempt.result)return;
        var result=nativeResult(),tick=date.ticksElapsed;
        if(!force&&(!terminal(result)&&!state.running||lastTick>=0&&tick>=lastTick&&tick-lastTick<128&&(!terminal(result)||attempt.retryResult)))return;
        lastTick=tick;
        if(attempt.mode!==mode||attempt.style!==state.profile)attempt.mixed=true;
        if(identity().key!==attempt.identity.key){attempt.assisted=true;attempt.partial=true;}
        if(cheats)attempt.assisted=true;
        var previous=attempt.final,p=point();
        if(p.month+0.01<previous.month){attempt.partial=true;return;}
        if(!state.running&&p.month-previous.month>.125)attempt.partial=true;
        attempt.final=p;
        var last=attempt.points[attempt.points.length-1], milestone=Math.floor(p.month)>Math.floor(last.month);
        if(milestone||terminal(result)){
            attempt.points.push(p);
            // Bound history size. Keep baseline and the most recent monthly story.
            if(attempt.points.length>65)attempt.points.splice(1,1);
        }
        if(terminal(result)){
            attempt.result=result;
            var row={id:attempt.id,identity:attempt.identity,mode:attempt.mode,style:attempt.style,baseline:attempt.baseline,final:p,points:attempt.points.slice(),profile:profile(attempt.baseline,p),result:result,partial:!!attempt.partial,mixed:!!attempt.mixed,assisted:!!attempt.assisted,version:attempt.version};
            if(!history.runs.some(function(r){return r.id===row.id;})){
                history.runs.push(row);if(history.runs.length>100)history.runs.shift();
            }
            if(saveHistory()){notice='Recorded native scenario '+result+' | '+attempt.identity.name;engines.roundMonitor.log(notice);}
            else {attempt.result=null;attempt.retryResult=true;} // retry at next observation, same ID prevents a duplicate
            saveAttempt();refresh();
        }else if(milestone||force){saveAttempt();cache=null;}
    }
    function observeAction(e){
        if(!e||!e.result||!engines.actionGateway.validResult(e.result)||!engines.lifecycle.supported())return;
        if(e.action==='cheatset'){cheats=true;if(attempt&&!attempt.result)attempt.assisted=true;}
        if(!attempt||attempt.result||!learns()||!state.running||state.dry)return;
        if(/^(ridecreate|ridesetstatus|ridedemolish)$/.test(e.action))countMemo=null;
        if(e.action==='landbuyrights'){
            // OpenRCT2 LandBuyRightsAction sums the price ONLY for newly
            // purchased tiles; already-owned and unavailable tiles add zero.
            // The execute hook receives that native result before finance payment.
            var a=e.args||{},cost=e.result.cost,price=a.setting===0?park.landPrice:a.setting===1?park.constructionRightsPrice:null;
            var bounds=[a.x1,a.y1,a.x2,a.y2];
            var limit=bounds.every(Number.isFinite)?Math.min(map.size.x*map.size.y,
                (Math.abs(Math.floor(a.x2/32)-Math.floor(a.x1/32))+1)*(Math.abs(Math.floor(a.y2/32)-Math.floor(a.y1/32))+1)):0;
            var tiles=Number.isFinite(price)&&price>0&&Number.isFinite(cost)&&cost>=0?cost/price:NaN;
            if(!e.isGhost){
                if(!Number.isInteger(tiles)||tiles<0||!limit||tiles>limit){
                    attempt.acquisitionVerified=false;
                    attempt.landActivity=true;
                }else if(tiles>0){
                    attempt.landActivity=true;
                    if(attempt.counterVersion===2&&attempt.acquisitionVerified){
                        if(a.setting===0)attempt.land+=tiles;else attempt.rights+=tiles;
                    }
                }
            }
        }
        // Direct rights changes have no per-tile purchase receipt.
        if(e.action==='landsetrights'){attempt.acquisitionVerified=false;attempt.landActivity=true;}
        // Outside a native AI transaction, an autonomous run was visibly assisted
        // by construction. Do not mix it with an unassisted benchmark.
        if(mode===0&&(!state.busy||engines.progressWatchdog.planningOwned())&&/^(ridecreate|trackplace|trackremove|landbuyrights|footpathplace|landsetheight|ridedemolish)$/.test(e.action))attempt.mixed=true;
    }
    function reset(){
        // map.change may already refer to the NEXT map. Never sample or write
        // old attempt data into the new save; only native terminal runs are global.
        attempt=null;loadedPark=false;cheats=false;lastTick=-1;cache=null;identityMemo=null;countMemo=null;close();
    }
    function matches(i,r){
        // Keep old benchmark results visible, but do not infer that a strategy
        // is wrong from an autonomous failure under the v0.40.0–0.40.5 spatial/handoff regressions.
        var obsolete=r.mode===0&&r.result==='failed'&&(r.version==='0.40.0'||r.version==='0.40.1'||r.version==='0.40.2'||r.version==='0.40.3'||r.version==='0.40.4'||r.version==='0.40.5');
        return !obsolete&&!r.partial&&!r.mixed&&!r.assisted&&r.identity.rules===i.rules&&r.identity.goal===i.goal&&r.result;
    }
    function evidence(){
        if(!applies())return null;
        read();var i=identity(),m=Math.floor(now()),key=i.key+':'+m+':'+state.profile+':'+history.runs.length;
        if(cache&&cache.key===key)return cache.value;
        var rows=history.runs.filter(function(r){return matches(i,r);}), exact=rows.filter(function(r){return i.named&&r.identity.key===i.key;});
        // Prefer same scenario; otherwise successful comparable objectives only.
        // Transfer has lower confidence, and never treats another park's failure as ours.
        var candidates=exact.length?exact:rows.filter(function(r){return r.result==='completed'&&JSON.stringify(r.identity.target)===JSON.stringify(i.target);});
        var successes=candidates.filter(function(r){return r.result==='completed';}),failures=exact.filter(function(r){return r.result==='failed';});
        var phase=cats.reduce(function(a,k){a[k]=0;return a;},{}),weight=0,exp=0,acquisitionWeight=0,legacyActivity=0,playerSuccess=0,goal=i.goal;
        successes.forEach(function(r){
            var p=r.points&&r.points.filter(function(p){return p.month<=m+1;}).slice(-1)[0]||r.final, pr=profile(r.baseline,p);
            // Do not look ahead to the end of a run for early-month advice.
            if(r.mode===1)playerSuccess++;
            var w=(r.mode!==0?1.2:1)*(r.style===state.profile||r.mode!==0?1:.7);
            cats.forEach(function(k){phase[k]+=w*pr.counts[k]/Math.max(1,pr.months);});
            if(pr.acquisitionVerified){exp+=w*(pr.land+pr.rights)/Math.max(1,pr.months);acquisitionWeight+=w;}
            else if(pr.landActivity)legacyActivity+=w;
            weight+=w;
        });
        if(weight)cats.forEach(function(k){phase[k]/=weight;});
        if(acquisitionWeight)exp/=acquisitionWeight;
        var recent=failures[failures.length-1],valueGoal=goal==='parkValueBy'||goal==='repayLoanAndParkValue'||goal==='10Rollercoasters'||goal==='10RollercoastersLength';
        var result=candidates.length?{exact:!!exact.length,success:successes.length,failed:failures.length,phase:phase,expansion:exp,acquisitionWeight:acquisitionWeight,legacyActivity:legacyActivity,playerSuccess:playerSuccess,weight:weight,recent:recent&&profile(recent.baseline,recent.final),goal:goal,valueGoal:valueGoal,transfer:exact.length?1:.3}:null;
        cache={key:key,value:result};return result;
    }
    function bias(kind){
        if(!kind||!kind.flat)return 0;var e=evidence();if(!e)return 0;
        var k=kind.cat,score=0, current=counts();
        if(e.weight){
            var baseline=attempt&&attempt.baseline.counts||{},built=Math.max(0,(current[k]||0)-(baseline[k]||0));
            var expected=(e.phase[k]||0)*Math.max(1,now()+.5);
            // Bounded soft steering based on progress relative to successful pace.
            score+=Math.max(-18,Math.min(50,(expected-built)*14));
        }
        if(e.recent&&!e.success){
            var c=e.recent.counts,non=(c.gentle||0)+(c.thrill||0)+(c.water||0)+(c.transport||0);
            if(e.valueGoal&&(c.rollercoaster||0)<Math.max(1,non/3)){
                if(k==='rollercoaster')score+=Math.min(55,20+non*4+e.failed*5);
                else if(non>0&&k==='gentle')score-=Math.min(20,non*3);
            }
            if((e.goal==='guestsBy'||e.goal==='guestsAndRating')&&non+c.rollercoaster>0){
                // If capacity growth did not reach the guest goal, steer toward a
                // different mix; don't infer that any specific type caused failure.
                var total=non+c.rollercoaster;
                score+=Math.round(Math.max(-12,Math.min(22,(.25-(c[k]||0)/total)*40)));
            }
            if(e.goal==='monthlyFoodIncome'&&k==='shop')score+=25;
            if(e.valueGoal&&c.rollercoaster>=Math.max(1,non/3)&&k!=='rollercoaster')score+=Math.round(Math.max(0,12-(c[k]||0)*3));
            // Lack of growth is evidence to try more executable projects, not
            // evidence that a specific coaster family or every flat is bad.
        }
        return Math.round(Math.max(-30,Math.min(65,score))*e.transfer);
    }
    function projectBias(p,development){
        var e=evidence();if(!e||!p)return 0;
        var acquisition=!!(p.landPurchase||p.networkExpansion||p.expansion||p.strategicAccess);
        var score=acquisition&&e.acquisitionWeight?Math.min(35,Math.sqrt(Math.max(0,e.expansion))*7):0;
        // Old evidence can suggest that an expansion was attempted, never its size.
        if(acquisition&&e.legacyActivity&&!e.acquisitionWeight&&!(attempt&&attempt.landActivity))score+=8;
        if(e.recent&&e.valueGoal&&!e.success){
            var used=e.recent.counts.rollercoaster+e.recent.counts.thrill+e.recent.counts.gentle+e.recent.counts.water+e.recent.counts.transport;
            var land=e.recent.acquisitionVerified?e.recent.land+e.recent.rights:null;
            if(acquisition&&land!==null&&land<1)score+=20;
            if(land>0){
                // Failed investment without productive capacity is different
                // evidence from never acquiring land. Prioritize a verified use
                // of existing development before another speculative district.
                var wasted=Math.min(35,Math.sqrt(land/(1+used))*8);
                if(development>0&&p.construction)score+=wasted;
                if(p.strategicInvestment||p.strategicAccess&&p.strategicAccess.strategicInvestment)score-=wasted*.5;
            }
        }
        return Math.round(score*e.transfer);
    }
    function researchBias(cat){
        // Native R&D remains demand driven; experience is a modest category
        // signal, never a rule to lock research onto a single ride family.
        if(cats.indexOf(cat)<0)return 0;
        return Math.round(bias({flat:true,cat:cat})*.45);
    }
    function expansionSignal(s){
        var e=evidence();if(!e||!s||!state.landExpansion||!s.openRides)return false;
        // An early independent search, not an instruction to purchase. Native
        // supply, access, cost and objective utility still decide the investment.
        var elapsed=Math.max(1,now()), bought=boughtNow();
        return !!(e.acquisitionWeight&&bought!==null&&e.expansion*elapsed>bought+1||
            !e.acquisitionWeight&&e.legacyActivity&&!(attempt&&attempt.landActivity)||
            e.recent&&!e.success&&e.valueGoal&&e.recent.acquisitionVerified&&e.recent.land+e.recent.rights<1&&engines.scenario.scenarioGrowthNeeded(s));
    }
    function summary(){
        var e=evidence(),i=identity(),n=history.runs.filter(function(r){return r.identity.key===i.key;}).length;
        return 'Scenario memory: '+POLICIES[policy]+' | '+n+' native outcomes'+(e?' | '+(e.exact?'same park':'similar goal')+' '+e.success+' won / '+e.failed+' failed'+(e.playerSuccess?' | '+e.playerSuccess+' player demo applied':''):' | no applicable evidence');
    }
    function allowed(p){
        if(mode===0)return true;
        if(mode===2||!p)return false;
        return ['ridesetprice','parksetentrancefee','parkmarketing','parksetloan','parksetresearchfunding','parksetparameter','staffhire','stafffire','staffsetpatrolarea'].indexOf(p.action)>=0&&
            !p.construction&&!p.expansion&&!p.landPurchase&&!p.preparation&&!p.maintenance&&!p.recovery&&!p.queueResize&&!p.preventive;
    }
    function manage(s,manual){
        state.trace=[MODES[mode],summary(),'Player owns construction; native safety and module preferences retained.'];
        if(mode===2)return null;
        var proposals=[state.autonomous&&state.staffing?engines.staffing.staffingPlan(s):null,
            engines.moduleSettings.autoLoans()&&state.finance?engines.loanRepayment.financePlan(s):null,
            state.autonomous&&state.research?engines.research.researchPlan(s):null,
            engines.moduleSettings.pricingEnabled()?engines.pricing.pricePlan(s):null,
            state.marketing?engines.marketing.marketingPlan(s):null,
            state.autonomous&&state.parkControl?engines.parkControl.parkPlan(s):null];
        var rank=[210,280,215,175,190,270], entries=[];
        proposals.forEach(function(p,j){if(allowed(p))entries.push({p:p,s:p.basicResearch?285:Math.max(rank[j],p.score||0)});});
        entries.sort(function(a,b){return b.s-a.s;});
        return entries.length?entries[0].p:null;
    }
    function lines(){
        if(!engines.lifecycle.supported())return ['Open a single-player scenario.'];
        var i=identity(),e=evidence(),rows=history.runs.filter(function(r){return r.identity.key===i.key;}),out=[i.name+' | '+i.goal,engines.scenario.missionStatus(),MODES[mode]+' | '+POLICIES[policy],summary(),notice||'Start a fresh scenario to collect a full benchmark.'];
        if(attempt){var pr=profile(attempt.baseline,attempt.final);out.push('Attempt '+attempt.id+' | '+(attempt.result||'in progress')+' | month '+(attempt.final.month+1).toFixed(1));out.push('New open coasters '+pr.counts.rollercoaster+' | '+purchaseText(pr)+' | net new open rides & shops '+pr.created+(attempt.partial?' | partial':'')+(attempt.mixed?' | mixed':'')+(attempt.assisted?' | assisted':''));}
        if(e&&e.legacyActivity)out.push('Legacy purchase totals ignored; activity only.');
        if(e)out.push('Strategy: '+(e.success?'match successful pace per ride category':e.valueGoal?'explore value-producing alternatives and earlier feasible expansion':'compare other feasible projects')+'; no layout copying.');
        out.push('Recent outcomes (latest first)');
        rows.slice().reverse().forEach(function(r){
            var pr=profile(r.baseline,r.final),c=pr.counts;
            out.push(r.result.toUpperCase()+' | '+MODES[r.mode]+' | '+engines.config.PROFILES[r.style].name+' | month '+(r.final.month+1).toFixed(1)+(r.partial||r.mixed||r.assisted?' | excluded from advice':''));
            out.push('New open coasters '+c.rollercoaster+', gentle '+c.gentle+', thrill '+c.thrill+', other '+(c.water+c.transport+c.other)+', shops '+c.shop+' | '+purchaseText(pr));
            out.push('Guests '+r.final.guests+' | park value '+engines.config.money(r.final.value)+' | rating '+r.final.rating);
        });
        if(!rows.length)out.push('No completed benchmark for this exact scenario yet.');
        return out;
    }
    function refresh(){
        if(!window)return;
        if(date.ticksElapsed>=lastUI&&date.ticksElapsed-lastUI<32)return;lastUI=date.ticksElapsed;
        try{engines.panelFramework.updateList(window,'scenarioHistory',engines.panelFramework.wrapText(lines(),window.width||320));}catch(e){notice='History display: '+String(e);}
    }
    function open(){
        read();if(window){engines.panelFramework.showExisting(window);refresh();return;}
        var fit=engines.panelFramework.fitPanel(350),list=engines.panelFramework.listView('scenarioHistory',48,fit.height-56,fit);
        delete engines.panelFramework.panelInfo.scenarioHistoryList;
        window=ui.openWindow({classification:'autonomous-park-ai-scenario',title:'Scenario Intelligence',width:fit.width,height:fit.height,x:fit.x,y:fit.y,widgets:[
            engines.panelFramework.scalePanelWidget({type:'button',name:'refresh',x:8,y:20,width:304,height:24,text:'Refresh goals & history',onClick:function(){lastUI=-99999;refresh();}},fit),
            engines.panelFramework.scalePanelWidget(list,fit)],onClose:function(){window=null;}});
        lastUI=-99999;refresh();
    }
    function close(){if(window)window.close();window=null;}
    return Object.freeze({read:read,operation:operation,learningPolicy:learningPolicy,autonomous:autonomous,setMode:setMode,setPolicy:setPolicy,start:start,sample:sample,observeAction:observeAction,reset:reset,bias:bias,projectBias:projectBias,researchBias:researchBias,expansionSignal:expansionSignal,summary:summary,allowed:allowed,manage:manage,open:open,refresh:refresh,close:close,evidence:evidence,identity:identity,lines:lines,MODES:MODES,POLICIES:POLICIES});
}
