/* v0.28.1: ride-first, entrance-connected public access.
 * Read-only, resumable XYZ route search; native construction stays in expansionExecutor.
 * No maximum distance: plan a researched, affordable ride and protect its geometry BEFORE routing.
 */
function createNetworkExpansionMotor(engines,registerInitializer){
    "use strict";
    var state,generation=-1,gates={},job=null,ready=null,demand=null,history={},nextTick=0,attempt=0,note='Waiting for an eligible attraction',fallbackReady=null,focusKey='';
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    function reset(){
        generation=state.generation;gates={};job=null;ready=null;demand=null;history={};nextTick=0;attempt=0;note='Waiting for an eligible attraction';fallbackReady=null;focusKey='';
    }
    function sync(){if(generation!==state.generation)reset();}
    function cancel(reason){
        job=null;ready=null;demand=null;nextTick=0;fallbackReady=null;focusKey='';
        note=reason||'Waiting for researched construction project';
    }
    function focused(items,s){
        if(!engines.coasterMix.advice(s).due&&!engines.scenario.scenarioStrategy(s).valueUrgent)return [];
        return items.filter(function(it){return it.kind.cat==='rollercoaster'&&it.design;});
    }
    function focusId(items){
        var types={};items.forEach(function(it){types[it.kind.type+':'+it.object]=true;});return Object.keys(types).sort().join('|');
    }
    function prioritizeReady(){
        if(!ready||!demand||ready.project.item.kind.cat==='rollercoaster'||ready.project.item.priority>=5)return;
        var id=focusId(focused(demand.items,demand.snapshot));
        if(!id||id===focusKey)return;
        // Hold one already evaluated alternative while a newly available
        // coaster cohort gets a genuine connected-space search of its own.
        fallbackReady=ready;ready=null;nextTick=0;
        note='Coaster investment search | alternative ride retained';
    }
    function exhausted(j){
        job=null;attempt++;nextTick=date.ticksElapsed+64;
        if(j.focus&&fallbackReady){ready=fallbackReady;fallbackReady=null;note='Coaster search exhausted; retained alternative available';}
        else if(!j.focus)focusKey='';
    }
    function request(items,profile,budget,snapshot){
        sync();if(state.dry||!state.running||!engines.moduleSettings.autoBuild())return;
        if(!items.length){if(demand&&demand.style===state.profile&&demand.source===state.trackSource&&(job||ready))return;cancel('No researched affordable ride; no public extension');return;}
        var eligible=items.filter(function(it){return it&&it.kind&&(!it.kind.tracked||it.design)&&engines.buildVolume.growthEligible(it,budget);});
        if(!eligible.length){if(demand&&demand.style===state.profile&&demand.source===state.trackSource&&(job||ready))return;cancel('No concrete affordable layout; no public extension');return;}
        // Preserve the work already invested during a changing staged research pass.
        if(demand&&demand.style===state.profile&&demand.source===state.trackSource){
            var seen={},merged=[],refreshed={};
            eligible.forEach(function(it){refreshed[it.kind.type]=true;});
            // Staged catalog batches are a stream, not the complete inventory.
            eligible.concat(demand.items.filter(function(it){return !refreshed[it.kind.type];})).forEach(function(it){
                var id=it.kind.type+':'+it.object+':'+(it.design?it.design.signature:'flat');
                if(!seen[id]&&itemEligible(it,budget,snapshot)){seen[id]=true;merged.push(it);}
            });
            demand.items=merged;demand.profile=profile;demand.snapshot=snapshot;prioritizeReady();return;
        }
        cancel();demand={items:eligible,profile:profile,snapshot:snapshot,style:state.profile,source:state.trackSource};
        note='Searching for a buildable attraction before access';
    }
    function noteBuilt(kind){
        sync();
        // Direct construction can invalidate geometry but must not erase unrelated
        // progress. readyPlanLive revalidates the full route and ride before dispatch.
        if(ready&&ready.project.item.kind.type===kind.type){ready=null;nextTick=0;focusKey='';}
        if(fallbackReady&&fallbackReady.project.item.kind.type===kind.type)fallbackReady=null;
    }
    function previewFor(j){
        return j&&j.allowPurchase?{x:0,y:0,radius:Math.max(map.size.x,map.size.y)}:null;
    }
    function key(p,z){return p.x+','+p.y+':'+z;}
    function observe(p,es){
        sync();
        var id=engines.coordinates.key(p);
        if(es.some(function(e){return e.type==='entrance'&&e.sequence===0&&!e.isGhost&&(Number.isInteger(e.footpathSurfaceObject)||Number.isInteger(e.footpathObject));})){
            var g=engines.entranceSeed.parkGateAt(p);if(g)gates[id]=g;else delete gates[id];
        }else if(gates[id])delete gates[id];
    }
    function paths(p){
        return engines.mapSurvey.elements(p.x,p.y).filter(function(e){return e.type==='footpath'&&!e.isGhost&&!e.isQueue&&Number.isInteger(e.edges);});
    }
    function edgePath(p,d,z){
        return paths(p).filter(function(e){return !!(e.edges&(1<<d))&&engines.entranceSeed.edgeHeight(e,d)===z;})[0];
    }
    function addNode(j,p,e,parent,gate){
        var id=key(p,e.baseZ);if(j.seen[id])return;
        var n={p:p,z:e.baseZ,sd:e.slopeDirection,parent:parent,gate:gate};
        j.seen[id]=n;j.nodes.push(n);
        var k=engines.coordinates.key(p);(j.nodeTiles[k]||(j.nodeTiles[k]=[])).push(e.baseZ);
    }
    function start(budget){
        var a=engines.spaceAtlas.spaceAtlas;
        Object.keys(history).forEach(function(k){if(history[k]<=date.ticksElapsed)delete history[k];});
        if(!demand||!a||!a.order.length||!Object.keys(gates).length)return null;
        var j={allowPurchase:!demand.repair&&engines.acquisitionAvailability.allowed(),phase:'network',nodes:[],seen:{},nodeTiles:{},head:0,roots:[],sectors:a.order.slice(attempt%a.order.length).concat(a.order.slice(0,attempt%a.order.length)),sector:0,targets:[],budget:budget,rootSectors:{},rootLevels:{},expanded:0};
        Object.keys(gates).forEach(function(id){
            var g=gates[id];if(!engines.entranceSeed.sameGate(g))return;
            var p=engines.coordinates.add(g.p,g.d),e=edgePath(p,engines.coordinates.rev(g.d),g.z);
            if(e)addNode(j,p,e,null,g);
        });
        if(j.nodes.length&&!demand.repair){
            var group=focused(demand.items,demand.snapshot).filter(function(it){return itemEligible(it,budget,demand.snapshot);}),id=focusId(group);
            if(id&&id!==focusKey){j.focus=true;focusKey=id;}
        }
        return j.nodes.length?j:null;
    }
    function walk(j){
        var n=j.nodes[j.head++],e=paths(n.p).filter(function(e){return e.baseZ===n.z&&e.slopeDirection===n.sd;})[0];
        if(!e)return;
        var r=engines.growthMemory.growthRoot({x:n.p.x,y:n.p.y,z:n.z});
        if(r){
            var s=Math.floor(n.p.x/8)+','+Math.floor(n.p.y/8);
            if(!j.rootSectors[s])j.rootSectors[s]=n.p;
            if(r.edges!==15){r.node=n;j.roots.push(r);j.rootLevels[((r.z%16)+16)%16]=true;}
        }
        for(var d=0;d<4;d++){
            if(!(e.edges&(1<<d)))continue;
            var z=engines.entranceSeed.edgeHeight(e,d);if(z===null)continue;
            var p=engines.coordinates.add(n.p,d),t=edgePath(p,engines.coordinates.rev(d),z);
            if(t)addNode(j,p,t,n,n.gate);
        }
    }
    function nearPath(j,p,z){
        for(var dx=-2;dx<=2;dx++)for(var dy=-2;dy<=2;dy++){
            if(Math.abs(dx)+Math.abs(dy)>2)continue;
            var a=j.nodeTiles[(p.x+dx)+','+(p.y+dy)];
            if(a&&a.some(function(h){return Math.abs(h-z)<=16;}))return true;
        }
        return false;
    }
    function targetSupport(item,target){
        var k=item.kind,z=target.z;
        // A station/entrance is not on the target path itself. Test nearby
        // potential station ground, including land for sale via the preview.
        // Optimistic at this stage: full footprint and native validation follow.
        var remembered=target.support||(target.support={});
        if(remembered[k.type]!==undefined)return remembered[k.type];
        for(var d=0;d<4;d++)for(var step=1;step<=3;step++){
            var p=engines.coordinates.add(target.p,d,step),g=engines.mapSurvey.surface(engines.mapSurvey.elements(p.x,p.y));
            if(g&&g.hasOwnership&&engines.topLevel.supportAllowed(k,g,z,k.tracked?48:96))return remembered[k.type]=true;
        }
        // A longer queue or offset entrance can still reach a legal station.
        // Use this as a ranking signal, not a rejection of distant footprints.
        return remembered[k.type]=false;
    }
    function collect(j){
        var sector=j.sectors[j.sector++],b=engines.spaceAtlas.spaceAtlas.sectors[sector];if(!b)return;
        var roots=Object.keys(j.rootSectors).map(function(k){return j.rootSectors[k];});
        var cells=Object.keys(b.cells).map(function(k){return b.cells[k];});
        if(j.allowPurchase&&b.saleCells)Object.keys(b.saleCells).forEach(function(k){
            if(b.saleCells[k].landOffered)cells.push(b.saleCells[k]);
        });
        cells=cells.filter(function(c){return c&&c.owned;});
        var open=cells.filter(function(c){return engines.spatialAwareness.clear(c,c.top,32,true)||engines.constructionSpace.layers(c,c.top,32).length>0;});
        if(open.length<4)return;
        var candidates=[],stride=Math.max(1,Math.floor(open.length/12)),off=attempt%stride;
        for(var i=off;i<open.length;i+=stride){
            var c=open[i],d=Infinity;
            roots.forEach(function(r){d=Math.min(d,engines.coordinates.dist(c,r));});
            // Only choose NEW useful space. Distance is a cost, never an upper boundary.
            // XY closeness alone does not mean an elevated or underground layer is served.
            var neighbors=open.filter(function(a){return engines.coordinates.dist(a,c)<=4;});
            if(neighbors.length<4)continue;
            Object.keys(j.rootLevels).forEach(function(offset){
                var base=Math.ceil((c.top-Number(offset))/16)*16+Number(offset);
                var zs=engines.spatialOpportunity.layers(c,Number(offset));
                zs.forEach(function(z){
                    var id=key(c,z);
                    if(history[id]&&history[id]>date.ticksElapsed)return;
                    if(nearPath(j,c,z)&&!c.sale)return;
                    var nearby=neighbors.filter(function(a){return engines.constructionSpace.volume(a,z,32,true,undefined,false);}).length;
                    if(nearby<4)return;
                    var band=engines.spatialOpportunity.band(c,z);
                    candidates.push({p:{x:c.x,y:c.y},z:z,id:id,sector:sector,band:band,score:nearby*3-d*.35-Math.abs(z-base)/16,estimate:d});
                });
            });
        }
        j.targets=j.targets.concat(engines.spatialOpportunity.shortlist(candidates));
    }
    function itemEligible(item,budget,snapshot){
        var k=item.kind,inv=engines.inventory.researchedRides(true)||[],ss=snapshot||engines.parkAnalysis.analyse();
        return (!k.tracked||!!item.design)&&engines.rideDemand.catalogBuildable(k,budget,{allowed:true})&&
            engines.buildVolume.growthEligible(item,budget)&&inv.some(function(r){return r.rideType===k.type&&r.object===item.object;})&&
            engines.rideDemand.canAddRideType(k,ss,budget,map.rides)&&engines.rideDemand.repeatAllowed(k,ss,budget,map.rides,inv)&&
            (!item.design||!engines.importFailures.importTrackBlocked(k,item.design));
    }
    function protect(project){
        var site=project.site,blocked={};
        function mark(p){if(p)blocked[engines.coordinates.key(p)]=true;}
        (site.footprint||[]).forEach(mark);
        if(project.item.design)(project.item.design.steps||[]).forEach(function(t){
            (t.parts||[]).forEach(function(f){mark(engines.coordinates.translated(site.origin,engines.coordinates.rotate(f,site.dir)));});
        });
        (site.portals||(site.en?[site]:[])).forEach(function(p){mark(p.en);mark(p.ex);mark(p.queue);mark(p.exit);});
        (site.paths||[]).forEach(function(t){
            mark(t.p);
            // A public approach must not accidentally connect to the reserved queue,
            // exit branch or portal from a second direction.
            for(var d=0;d<4;d++)mark(engines.coordinates.add(t.p,d));
        });
        // The only allowed shared tile is the chosen public entrance junction.
        delete blocked[engines.coordinates.key(site.anchor)];
        return blocked;
    }
    function fakePath(t,m,next){
        return {type:'footpath',isGhost:false,isQueue:false,baseZ:t.z,clearanceZ:t.z+(t.sd===null?32:48),
            slopeDirection:t.sd,edges:(t.d===undefined?0:1<<engines.coordinates.rev(t.d))|(next?1<<next.d:0),
            surfaceObject:m.flags===0?m.object:null,railingsObject:m.railings,object:m.flags===2?m.object:null};
    }
    function withVirtual(route,m,fn){
        var saved={},oldDesign=engines.designCache.activeDesign,oldConnections=engines.rideAccess.connectionCache;
        try{
            route.forEach(function(t,i){
                var k=engines.coordinates.key(t.p);saved[k]=engines.mapSurvey.rawElements(t.p.x,t.p.y);
                engines.mapSurvey.tileCache[k]=saved[k].concat([fakePath(t,m,route[i+1])]);
            });
            engines.rideAccess.connectionCache={};
            return fn();
        }finally{
            Object.keys(saved).forEach(function(k){engines.mapSurvey.tileCache[k]=saved[k];});
            engines.designCache.activeDesign=oldDesign;engines.rideAccess.connectionCache=oldConnections;
        }
    }
    function projectCost(project){
        var k=project.item.kind,site=project.site;
        return Math.ceil(1.15*(engines.constructionCosts.estimate(k,project.item.design,site,project.z)+site.paths.length*120+(site.portals||(site.en?[site]:[])).length*400));
    }
    function siteValid(project,budget){
        var item=project.item,k=item.kind,site=project.site,z=project.z;
        if(engines.districtStrategy.conflict(k,site,z,item.object)||!k.tracked&&engines.buildVolume.projectSupportIssue(project))return false;
        if(k.tracked){
            if(!item.design||engines.importFailures.importSiteBlocked(k,item.design,site,z)||
                !engines.trackGeometry.designFits(item.design,site.origin,site.dir,z,k))return false;
        }else if(!(site.footprint||[]).every(function(p){return k.flat?engines.buildVolume.rideFootFree(p,z,k):engines.buildVolume.shopFootFree(p,z,k);}))return false;
        if(item.design&&(k.advanced||engines.rideDemand.flexibleTrack(k))){
            var match=engines.layoutOriginality.compareLayouts(k.type,item.design,engines.layoutOriginality.layoutMetrics(item.design));
            if(match.exact||match.globalRejected||k.cat!=='rollercoaster'&&(state.profile===2&&match.near||engines.designExperience.designStats(k.type,item.design).fail))return false;
        }
        if(engines.verification.portalConflict(site,z)||engines.verification.accessConflict(site,z)||!engines.verification.reusedExitsValid(site,z,true))return false;
        return engines.courseQuality.enforceCourse(k,item.design)&&engines.coasterEngineering.siteGate(k,item.design,site,z,budget,projectCost(project)).ok;
    }
    function selectSite(j){
        if(!demand||j.itemAt>=j.items.length){failed(j,'No buildable reserved attraction at target');return;}
        var item=j.items[j.itemAt],target=j.target,m=j.roots[0].m;
        if(!itemEligible(item,j.budget,demand.snapshot)||item.kind.flat&&!engines.nativeObjects.objects('station').some(function(o){return !!o;})){
            j.itemAt++;j.dirAt=0;j.siteWork=null;return;
        }
        if(!j.siteWork){j.siteWork=engines.workScheduler.startWork();j.siteSlices=0;}
        j.siteSlices++;
        var result=withVirtual([{p:target.p,z:target.z,sd:null}],m,function(){
            engines.designCache.activeDesign=item.design||null;
            return engines.workScheduler.resumeWork(j.siteWork,'Reserve attraction before routing',function(){
                var a=engines.pathGeometry.normal(target.p,target.z);
                if(!a)return null;
                var sites=engines.siteSearch.sites(item.kind,target.p,j.dirAt,a,demand.profile,target.p,[]);
                for(var i=0;i<sites.length;i++){
                    var project={item:item,site:sites[i],z:target.z,cashOnly:true,network:true};
                    // Full attraction geometry and all access planned on an isolated
                    // virtual junction, before even seeding a corridor search.
                    if(siteValid(project,j.budget)&&projectCost(project)<j.budget)return project;
                }
                return null;
            });
        });
        // The cooperative work function has a time budget; preserve its cursor
        // until it actually finishes instead of throwing away slow track checks.
        if(!result.done){
            if(j.siteSlices%64===0&&j.targets.length&&!(j.deferred&&j.deferred.length>=4)){
                (j.deferred||(j.deferred=[])).push({target:j.target,items:j.items,ordered:j.ordered,itemAt:j.itemAt,dirAt:j.dirAt,siteWork:j.siteWork,siteSlices:j.siteSlices});
                choose(j,true);
            }
            return;
        }
        j.siteWork=null;
        if(result.done&&result.value){
            j.project=result.value;j.protected=protect(j.project);j.rideReserve=projectCost(j.project);
            j.heap=[];j.best={};j.seed=0;j.expanded=0;j.phase='seed';
            note='Reserved '+item.kind.name+' | searching connected access';
            return;
        }
        j.dirAt++;
        if(j.dirAt>=4){j.itemAt++;j.dirAt=0;}
    }
    function push(h,n){
        var i=h.length;h.push(n);
        while(i){var p=(i-1)>>1;if(h[p].f<=n.f)break;h[i]=h[p];i=p;}h[i]=n;
    }
    function pop(h){
        var n=h[0],x=h.pop();if(h.length){var i=0;while(i*2+1<h.length){var a=i*2+1,b=a+1;if(b<h.length&&h[b].f<h[a].f)a=b;if(h[a].f>=x.f)break;h[i]=h[a];i=a;}h[i]=x;}return n;
    }
    function route(n){
        var steps=[];while(n&&n.step){steps.push(n.step);n=n.parent;}return steps.reverse();
    }
    function estimate(t){return engines.expansionProject.estimate(t);}
    function addStep(j,r,parent,t,planned){
        if(j.protected[engines.coordinates.key(t.p)]||j.project&&engines.districtStrategy.conflict(j.project.item.kind,{origin:t.p},t.z,j.project.item.object)||!engines.growthSearch.growthFits(t,planned))return;
        var gnd=engines.mapSurvey.surface(engines.mapSurvey.rawElements(t.p.x,t.p.y));
        var setting=engines.rightsPolicy.requirement(gnd,t.z,t.sd===null?32:48,!!t.terrain||!!(t.trees&&t.trees.length),j.allowPurchase);
        if(setting===-1)return;
        var price=setting>=0&&!park.getFlag('noMoney')?engines.landGeometry.landCosts(setting):0;
        if(!Number.isFinite(price)||price<0)return;
        var cost=(parent?parent.cost:0)+estimate(t)+price;
        if(cost+j.rideReserve>j.budget)return;
        var d=engines.coordinates.dist(t.p,j.target.p),dz=Math.abs(t.endZ-j.target.z)/16;
        // Modest elevation cost, not a ban or a last-resort flag.
        var g=(parent?parent.g:0)+estimate(t)/300+(t.sd===null?0:.15)+(t.terrain ? .45 : 0)+(t.trees?t.trees.length*.2:0)+(Number.isFinite(j.budget)?price/Math.max(1,j.budget)*8:0);
        var id=key(t.p,t.endZ)+':'+t.d+':'+t.sd,old=j.best[id];
        if(old!==undefined&&old<=g)return;
        j.best[id]=g;
        push(j.heap,{root:r,parent:parent,step:t,cost:cost,g:g,f:g+Math.max(d,dz)+d*.1,key:id});
    }
    function choose(j,preferFresh){
        var preferred=['surface','above','below'][(attempt+(j.goals||0))%3];
        j.targets.sort(function(a,b){return (b.score+(b.band===preferred?5:0))-(a.score+(a.band===preferred?5:0));});
        // Rotate failed goals; larger search allowances on a later pass.
        var target=null;
        if(!preferFresh&&j.deferred&&j.deferred.length){var pending=j.deferred.shift();Object.keys(pending).forEach(function(k){j[k]=pending[k];});j.project=null;j.phase='site';return true;}
        while(j.targets.length&&!target){
            var candidate=j.targets.shift();
            if(!history[candidate.id]||history[candidate.id]<=date.ticksElapsed)target=candidate;
        }
        if(!target&&j.deferred&&j.deferred.length){var pending=j.deferred.shift();Object.keys(pending).forEach(function(k){j[k]=pending[k];});j.project=null;j.phase='site';return true;}
        // Other surveyed districts and preserved site continuations get a
        // turn first. Local alternative layers are retained, not allowed to
        // monopolise the whole route search after one failed candidate.
        if(!target&&j.sector>=j.sectors.length&&j.heightFallbacks){
            j.heightFallbacks.sort(function(a,b){return b.score-a.score;});
            while(j.heightFallbacks.length&&!target){
                var alt=j.heightFallbacks.shift();
                if(!history[alt.id]||history[alt.id]<=date.ticksElapsed)target=alt;
            }
        }
        if(!target)return false;
        j.goals=(j.goals||0)+1;j.target=target;j.heap=[];j.best={};j.seed=0;j.expanded=0;j.project=null;j.siteWork=null;j.itemAt=0;j.dirAt=0;
        var ranked=demand.items.filter(function(it){return (!j.focus||it.kind.cat==='rollercoaster')&&itemEligible(it,j.budget,demand.snapshot);}).sort(function(a,b){
            return ((b.score||0)+(b.priority>=5?70:(b.priority||0)*7)+engines.districtStrategy.focusBonus(b.kind,demand.snapshot)+(targetSupport(b,target)?25:0))-((a.score||0)+(a.priority>=5?70:(a.priority||0)*7)+engines.districtStrategy.focusBonus(a.kind,demand.snapshot)+(targetSupport(a,target)?25:0));
        });
        var typed={},first=[],rest=[];
        ranked.forEach(function(it){if(!typed[it.kind.type]){typed[it.kind.type]=true;first.push(it);}else rest.push(it);});
        // Let unmet park demand rank attraction types, and rotate remaining
        // designs after every target. No fixed flat/track ownership preference.
        var off=rest.length?(attempt+(j.goals||0))%rest.length:0;
        j.items=first.concat(rest.slice(off).concat(rest.slice(0,off)));
        j.ordered=j.roots.slice().sort(function(a,b){
            return engines.coordinates.dist(a.p,target.p)+Math.abs(a.z-target.z)/16-engines.coordinates.dist(b.p,target.p)-Math.abs(b.z-target.z)/16;
        });
        j.phase='site';return true;
    }
    function seed(j){
        var r=j.ordered[j.seed++];
        for(var d=0;d<4;d++){
            var z=engines.growthMemory.growthStart(r,d);if(z===null)continue;
            for(var c=-1;c<=1;c++)addStep(j,r,null,engines.growthMemory.growthStep(r.p,d,z,c),[r.p]);
        }
    }
    function failed(j,why){
        if(demand&&demand.repair){
            // A bounded failed search is not proof of impossibility. Release
            // deliberately for general replanning; acquired land stays owned.
            var ep=demand.repair;cancel('Committed-route search deferred: '+why);
            engines.expansionProject.release(ep,'alternative route search: '+why);return;
        }
        history[j.target.id]=date.ticksElapsed+256+Math.min(4096,j.expanded);
        var alternatives=j.target.heightAlternatives||[];
        alternatives.forEach(function(a){
            var fallback=j.heightFallbacks||(j.heightFallbacks=[]);
            if((!history[a.id]||history[a.id]<=date.ticksElapsed)&&!fallback.some(function(t){return t.id===a.id;}))fallback.push(a);
        });
        note=why+(alternatives.length?'; alternate local Z layers retained':'; rotating district');
        if(!choose(j)){if(j.sector<j.sectors.length){j.phase='districts';j.target=null;return;}exhausted(j);}
    }
    function expand(j){
        if(!j.heap.length){failed(j,'No verified route in this search');return;}
        // This is a per-goal work slice allowance, NOT a permanent geometry rejection.
        if(j.expanded>=4000+Math.min(24000,attempt*2000)){failed(j,'Search allowance reached');return;}
        var n=pop(j.heap);if(j.best[n.key]!==n.g||n.cost+j.rideReserve>j.budget)return;
        j.expanded++;
        var t=n.step,rs=route(n),planned=[n.root.p].concat(rs.map(function(x){return x.p;}));
        if(t.sd===null&&t.endZ===j.target.z&&engines.coordinates.same(t.p,j.target.p)){
            if(withVirtual(rs,j.roots[0].m,function(){return siteValid(j.project,j.budget);})){
                var lots=engines.landGeometry.purchaseFootprint(j.project.item,j.project.site,j.project.z,'network-final',rs);
                if(!lots){failed(j,'Reserved project has unavailable parcels');return;}
                var plotCost=park.getFlag('noMoney')?0:lots.reduce(function(a,t){return a+engines.landGeometry.landCosts(t.setting);},0),
                    routeCost=rs.reduce(function(a,t){return a+estimate(t);},0);
                if(!Number.isFinite(plotCost)||plotCost<0||routeCost+j.rideReserve+plotCost>j.budget){failed(j,'Whole project exceeds budget');return;}
                ready={preview:previewFor(j),connectedNodes:j.seen,route:rs,root:n.root,materials:j.roots[0].m,project:j.project,cost:routeCost+plotCost,rideReserve:j.rideReserve,id:j.target.id,sector:j.target.sector,tick:date.ticksElapsed};
                job=null;fallbackReady=null;note='Ready: '+j.project.item.kind.name+' | '+rs.length+' access tiles';return;
            }
            failed(j,'Connected approach conflicts with reserved ride');return;
        }
        for(var d=0;d<4;d++){
            if(d===engines.coordinates.rev(t.d)||t.sd!==null&&d!==t.d)continue;
            for(var c=-1;c<=1;c++)addStep(j,n.root,n,engines.growthMemory.growthStep(t.p,d,t.endZ,c),planned);
        }
    }
    function pumpLive(budget){
        sync();if(state.dry||!engines.moduleSettings.autoBuild()||!state.running||context.paused||state.expansionProject&&(!demand||demand.repair!==state.expansionProject))return;
        if(!demand)return;
        var canBuy=!demand.repair&&engines.acquisitionAvailability.allowed();
        if(job&&job.allowPurchase!==canBuy){
            // Discovery of the first parcel need not discard the entrance graph.
            if(job.phase==='network'||job.phase==='districts')job.allowPurchase=canBuy;
            else {job=null;nextTick=0;}
        }
        if(ready&&ready.preview&&!state.landExpansion){ready=null;nextTick=0;}
        if(demand.style!==state.profile||demand.source!==state.trackSource){cancel('Settings changed; request another project');return;}
        if(ready&&ready.cost+ready.rideReserve>budget&&date.ticksElapsed-ready.tick>1024){history[ready.id]=date.ticksElapsed+256;ready=null;note='Budget changed; searching another district';}
        if(ready||date.ticksElapsed<nextTick||budget<engines.growthSearch.GROWTH_PATH_ESTIMATE*3)return;
        if(!job){job=start(budget);if(!job){note='Waiting for connected public entrance / survey';nextTick=date.ticksElapsed+32;return;}}
        var started=Date.now();
        // Keep all frontier state across ticks; no native queries/actions in this motor.
        for(var i=0;i<8&&job&&(i===0||Date.now()-started<2);i++){
            var j=job;j.budget=budget;
            engines.mapSurvey.landPreview=j.phase==='network'?null:previewFor(j);
            if(j.phase==='network'){
                if(j.head<j.nodes.length)walk(j);
                else if(j.roots.length&&demand.repair){
                    var ep=demand.repair;
                    j.target={p:ep.site.anchor,z:ep.z,id:key(ep.site.anchor,ep.z),sector:'repair',band:'reserved'};
                    j.project=ep;j.protected=protect(ep);j.rideReserve=projectCost(ep);
                    j.ordered=j.roots.slice().sort(function(a,b){return engines.coordinates.dist(a.p,j.target.p)+Math.abs(a.z-j.target.z)/16-engines.coordinates.dist(b.p,j.target.p)-Math.abs(b.z-j.target.z)/16;});
                    j.heap=[];j.best={};j.seed=0;j.expanded=0;j.phase='seed';
                    note='Repairing access to committed '+ep.item.kind.name;
                }else if(j.roots.length){
                    // Closest potentially useful sectors first, regardless of rights.
                    function dist(id){var v=id.split(',').map(Number),p={x:v[0]*8+3,y:v[1]*8+3};return j.roots.reduce(function(n,r){return Math.min(n,engines.coordinates.dist(r.p,p));},Infinity);}
                    j.sectors=j.sectors.map(function(id){return {id:id,d:dist(id)};}).sort(function(a,b){return a.d-b.d;}).map(function(v){return v.id;});
                    j.phase='districts';
                }
                else {job=null;nextTick=date.ticksElapsed+64;note='No connected growth edges yet';}
            }else if(j.phase==='districts'){
                if(j.sector<j.sectors.length){collect(j);if(j.targets.length>=12&&j.sector%6===0)choose(j);}
                else if(!choose(j)){note='No new useful district in surveyed tiles; resurveying';exhausted(j);}
            }else if(j.phase==='site'){selectSite(j);break;
            }else if(j.phase==='seed'){
                if(j.seed<j.ordered.length)seed(j);else j.phase='route';
            }else expand(j);
        }
    }
    function connected(n){
        // Recheck the entire stored reciprocal path chain to the verified gate.
        var e;
        while(n){
            e=paths(n.p).filter(function(a){return a.baseZ===n.z&&a.slopeDirection===n.sd;})[0];if(!e)return false;
            if(!n.parent){
                var g=n.gate;return engines.entranceSeed.sameGate(g)&&engines.coordinates.same(n.p,engines.coordinates.add(g.p,g.d))&&!!edgePath(n.p,engines.coordinates.rev(g.d),g.z);
            }
            var prev=n.parent,d=-1;
            for(var k=0;k<4;k++)if(engines.coordinates.same(engines.coordinates.add(n.p,k),prev.p))d=k;
            if(d<0||!(e.edges&(1<<d)))return false;
            var z=engines.entranceSeed.edgeHeight(e,d),p=edgePath(prev.p,engines.coordinates.rev(d),z);
            if(z===null||!p||p.baseZ!==prev.z||p.slopeDirection!==prev.sd)return false;
            n=prev;
        }
        return false;
    }
    // When a completed entrance-connected survey exists, don't mistake a
    // disconnected pavement at the destination for an independent direct site.
    // Unknown large components remain undecided rather than being blacklisted.
    function anchorConnected(p,z){
        sync();var knownNodes=ready&&ready.connectedNodes||job&&job.phase!=='network'&&job.seen;if(!p||!knownNodes)return null;
        var n=knownNodes[key(p,z)];if(n&&connected(n))return true;
        var e=paths(p).filter(function(a){return a.baseZ===z;})[0];if(!e)return false;
        var todo=[{p:p,e:e}],seen={};
        for(var i=0;i<todo.length&&i<128;i++){
            var t=todo[i],id=key(t.p,t.e.baseZ);if(seen[id])continue;seen[id]=true;
            var known=knownNodes[id];if(known&&connected(known))return true;
            for(var d=0;d<4;d++){
                if(!(t.e.edges&(1<<d)))continue;
                var h=engines.entranceSeed.edgeHeight(t.e,d),q=engines.coordinates.add(t.p,d),next=h!==null&&edgePath(q,engines.coordinates.rev(d),h);
                if(next&&!seen[key(q,next.baseZ)])todo.push({p:q,e:next});
            }
        }
        return i<todo.length?null:false;
    }
    function readyPlanLive(s,budget,blockedOnly){
        sync();if(!ready||!demand||!state.running||state.dry||!engines.moduleSettings.autoBuild()||state.expansionProject&&demand.repair!==state.expansionProject)return null;
        if(demand.style!==state.profile||demand.source!==state.trackSource){cancel('Settings changed; replan');return null;}
        if(blockedOnly&&!(state.noSiteRounds>0||state.spaceMisses>0||state.rideDryRounds>=2))return null;
        var r=ready,p=r.project;
        if(r.cost+r.rideReserve>budget){note='Project waiting for access AND full attraction budget';return null;}
        if(!itemEligible(p.item,budget,s)){cancel('Reserved attraction no longer eligible; replan');return null;}
        var live=engines.growthMemory.growthRoot({x:r.root.p.x,y:r.root.p.y,z:r.root.z}),checked=[],planned=[r.root.p],cost=0,bridge=0,tunnel=0,protectedTiles=protect(p);
        var valid=live&&engines.growthMemory.growthStart(live,r.route[0].d)===r.route[0].inZ&&connected(r.root.node);
        if(valid)engines.mapSurvey.landPreview=r.preview||null;
        if(valid)valid=r.route.every(function(x){
            var t=Object.assign({},x);
            if(protectedTiles[engines.coordinates.key(t.p)]||engines.districtStrategy.conflict(p.item.kind,{origin:t.p},t.z,p.item.object)||!engines.growthSearch.growthFits(t,planned))return false;
            cost+=estimate(t);checked.push(t);planned.push(t.p);
            var g=engines.mapSurvey.surface(engines.mapSurvey.elements(t.p.x,t.p.y));
            if(g&&t.z>=Math.max(g.baseZ+16,g.waterHeight||0))bridge++;
            if(g&&t.z+32<=g.baseZ)tunnel++;
            return true;
        });
        if(!valid||!withVirtual(checked,r.materials,function(){return siteValid(p,budget);})){ready=null;nextTick=date.ticksElapsed+16;note='Reserved ride/access changed; resurveying';return null;}
        var rideReserve=projectCost(p);
        if(cost+rideReserve>budget){note='Project waiting for revised total budget';return null;}
        var access={expansion:true,networkExpansion:true,project:p,rideReserve:rideReserve,route:checked,materials:r.materials,key:'network:'+key(live.p,live.z)+'>'+r.id,budget:budget-rideReserve,score:Math.max(245,p.item.score||0),priority:p.item.priority||0,label:'Access for '+p.item.kind.name+' | '+checked.length+' tiles (elevated '+bridge+', underground '+tunnel+')',networkId:r.id,rootProof:r.root.node};
        var lots=engines.landGeometry.purchaseFootprint(p.item,p.site,p.z,'network-live',checked);
        if(!lots){ready=null;nextTick=date.ticksElapsed+16;note='Required parcels unavailable';return null;}
        if(!lots.length){
            if(demand.repair){var chain={},n=r.root.node;while(n){chain[key(n.p,n.z)]=true;n=n.parent;}access.reusedPrefix=(p.route||[]).filter(function(t){return chain[key(t.p,t.z)];});}
            return access;
        }
        if(demand.repair){cancel('Alternative requires new parcels');engines.expansionProject.release(p,'alternative access requires other parcels; re-evaluate whole investment');return null;}
        if(!r.preview||!state.landExpansion||date.ticksElapsed<state.landRetryUntil)return null;
        var purchase=park.getFlag('noMoney')?0:lots.reduce(function(n,t){return n+engines.landGeometry.landCosts(t.setting);},0),build=rideReserve+cost;
        if(!Number.isFinite(purchase)||purchase<0||purchase+build>budget){note='Project waiting for complete land, access and ride budget';return null;}
        // Quote exact contiguous land / rights for the same project and same
        // route. After purchase the existing reserved corridor executor runs.
        var ep=Object.assign({},p,{profile:state.profile,cashOnly:true,route:[]});
        ep.accessPlan=Object.assign({},access,{networkExpansion:false,budget:cost});delete ep.accessPlan.project;
        return {landPurchase:true,backgroundLand:true,networkPurchase:true,networkId:r.id,networkRoot:r.root.node,preview:r.preview,steps:lots,buildCost:build,budget:budget,landLimit:Math.max(0,budget-build),month:s.month,priority:p.item.priority,score:Math.max(245,p.item.score||0),label:'Connected '+p.item.kind.name+' | '+lots.filter(function(t){return t.setting===0;}).length+' land + '+lots.filter(function(t){return t.setting===1;}).length+' rights | '+checked.length+' access tiles',project:ep};
    }
    function validatePurchase(plan,budget){
        if(!plan.networkPurchase)return true;
        if(!plan.networkRoot||!connected(plan.networkRoot))return false;
        var ep=plan.project,cache=engines.mapSurvey.tileCache;
        if(!cache)engines.mapSurvey.tileCache={};
        try{return !!(ep&&ep.accessPlan&&withVirtual(ep.accessPlan.route,ep.accessPlan.materials,function(){return siteValid(ep,budget);}));}finally{engines.mapSurvey.tileCache=cache;}
    }
    function consumePurchase(plan){
        if(ready&&plan.networkPurchase&&plan.networkId===ready.id){history[ready.id]=date.ticksElapsed+512;ready=null;fallbackReady=null;job=null;nextTick=0;focusKey='';}
    }
    function claim(plan){
        if(!ready||!plan||!plan.project||ready.project!==plan.project)return false;
        var id=ready.id;ready=null;fallbackReady=null;job=null;demand=null;focusKey='';history[id]=date.ticksElapsed+512;nextTick=0;
        note='Reserved '+plan.project.item.kind.name+' | building its access';return true;
    }
    function realMap(fn){
        var cache=engines.mapSurvey.tileCache,preview=engines.mapSurvey.landPreview,oldWork=engines.workScheduler.planningWork;
        engines.mapSurvey.tileCache={};engines.mapSurvey.landPreview=null;engines.workScheduler.planningWork=null;
        try{return fn();}finally{engines.mapSurvey.tileCache=cache;engines.mapSurvey.landPreview=preview;engines.workScheduler.planningWork=oldWork;}
    }
    function pump(budget){return realMap(function(){return pumpLive(budget);});}
    function readyPlan(s,budget,blockedOnly){return realMap(function(){return readyPlanLive(s,budget,blockedOnly);});}
    function repairPlan(ep,s,budget){
        if(state.dry||state.expansionProject!==ep||!ep.repair)return null;
        sync();
        // Re-use the existing entrance-connected search, but target the exact
        // reserved station and allow only already acquired land/rights.
        if(!demand||demand.repair!==ep){
            cancel();demand={items:[ep.item],style:state.profile,source:state.trackSource,snapshot:s,repair:ep};
            note='Replanning committed access';
        }
        if(!ready){state.trace.unshift('Committed '+ep.item.kind.name+' | alternate route search');return null;}
        var a=readyPlan(s,budget,false);if(!a||!a.expansion)return null;
        return a;
    }
    function hasReady(){sync();return !!ready;}
    function status(){
        sync();
        if(state.expansionProject&&state.expansionProject.committed&&!state.expansionProject.repair)return engines.expansionProject.status();
        if(state.expansionProject&&state.expansionProject.network&&!state.expansionProject.repair)return 'Network: reserved '+state.expansionProject.item.kind.name+'; finish attraction before further access';
        if(job)return 'Network: '+(job.focus?'coaster investment / ':'')+job.phase+' | '+job.nodes.length+' connected paths | '+job.sector+'/'+job.sectors.length+' sectors | '+job.expanded+' route states'+(job.target?' | target '+job.target.id+' ('+job.target.band+')':'')+(job.project?' | '+job.project.item.kind.name:'')+(job.phase==='site'?' | site work '+(job.siteSlices||0)+' slices, design '+(job.itemAt||0)+' / '+(job.items||[]).length:'');
        return 'Network: '+note;
    }
    return Object.freeze({connectedRoot:connected,repairPlan:repairPlan,reset:reset,observe:observe,pump:pump,readyPlan:readyPlan,hasReady:hasReady,status:status,request:request,cancel:cancel,claim:claim,anchorConnected:anchorConnected,noteBuilt:noteBuilt,validatePurchase:validatePurchase,consumePurchase:consumePurchase});
}
