/* v0.33.0: independent fast lane for a researched but absent basic facility.
 * Uses already surveyed public-path roots only. No standalone roads, no native
 * actions, no second map scan. Complex access remains with the ordinary planner. */
function createBasicFacilityPlannerMotor(engines,registerInitializer){
    "use strict";
    var state,generation=-1,sectorAt=0,anchorAt=0,sectorOffsets={};
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    function plan(s){
        if(!state.running||state.dry||!engines.moduleSettings.autoBuild()||state.expansionProject||!s.rides&&!s.guests)return null;
        if(generation!==state.generation){generation=state.generation;sectorAt=anchorAt=0;sectorOffsets={};}
        var needs=engines.researchIntelligence.basics().rows.filter(function(a){return a.buildMissing;});
        if(!needs.length)return null;
        var book=engines.inventory.researchedRides(true)||[],budget=engines.reserves.projectBudget(s),
            funding=engines.projectCredit.loanPlanning(s,budget),available=[];
        needs.forEach(function(a){
            var kind=engines.inventory.catalogKind(a.type),item=book.filter(function(it){return it.rideType===a.type;})[0];
            if(kind&&item&&engines.rideDemand.catalogBuildable(kind,funding.budget,{allowed:true}))available.push({kind:kind,item:item});
        });
        if(!available.length)return null;
        var roots=[],known=Object.keys(state.anchorCache),atlas=engines.spaceAtlas.spaceAtlas,
            cache=engines.mapSurvey.tileCache,preview=engines.mapSurvey.landPreview,active=engines.designCache.activeDesign,
            started=Date.now(),best=null,heat=engines.parkHeatmap.survey(),awareness=engines.guestAwareness.survey(s);
        // Rotate a small batch of previously discovered local roots plus one
        // surveyed sector. Work continues on another batch if none is viable.
        var sectorId=null,sectorRoots=[],localRoots=[],localAdvance=0,sectorAdvance=0;
        for(var i=0;i<Math.min(12,known.length);i++)localRoots.push({root:state.anchorCache[known[(anchorAt+i)%known.length]],local:true});
        if(atlas.order.length){
            sectorId=atlas.order[sectorAt++%atlas.order.length];
            var b=atlas.sectors[sectorId];
            if(b)Object.keys(b.cells).forEach(function(k){
                var c=b.cells[k];(c.occupied||[]).forEach(function(t){if(t.type==='footpath'&&!t.ghost)sectorRoots.push({root:{x:c.x,y:c.y,z:t.lo},local:false});});
            });
        }
        // Alternate cached local and sector-discovered roots. Only advance each
        // cursor by the actual work inspected, even on a slow mobile device.
        if(sectorRoots.length){
            var off=(sectorOffsets[sectorId]||0)%sectorRoots.length;
            sectorRoots=sectorRoots.slice(off).concat(sectorRoots.slice(0,off));
        }
        for(var i=0;i<Math.max(localRoots.length,sectorRoots.length);i++){
            if(sectorRoots[i])roots.push(sectorRoots[i]);if(localRoots[i])roots.push(localRoots[i]);
        }
        engines.mapSurvey.tileCache={};engines.mapSurvey.landPreview=null;engines.designCache.activeDesign=null;
        try{
            var seen={},profile=engines.config.accessProfile(state.profile,s.guests,state.spaceMisses,map.size);
            for(var i=0;i<roots.length&&(i===0||Date.now()-started<3);i++){
                var entry=roots[i],root=entry.root;if(entry.local)localAdvance++;else sectorAdvance++;
                var key=engines.coordinates.key(root)+':'+root.z;
                if(seen[key])continue;seen[key]=true;
                var m=engines.mapSurvey.flatPath(engines.mapSurvey.elements(root.x,root.y),true,root.z);
                if(!m||engines.networkExpansion.anchorConnected(root,root.z)===false)continue;
                for(var d=0;d<4;d++)available.forEach(function(a){
                    var k=a.kind,site=engines.siteSearch.sites(k,root,d,m,profile,root,[])[0];
                    if(!site)return;
                    var id=k.type+':'+engines.coordinates.key(site.origin)+','+site.dir+':Z'+root.z;
                    if(state.blocked[id]>state.cycles)return;
                    site.design=null;
                    var cost=engines.constructionCosts.estimate(k,null,site,root.z),f=engines.projectCredit.projectFunding(funding,cost);
                    if(!f)return;
                    var priority=k.type===30?7.2:7,
                        score=285+(k.type===30?5:0)+engines.parkHeatmap.siteBias(heat,k.type,site)+engines.guestAwareness.siteBias(awareness,k.type,site);
                    var item={kind:k,object:a.item.object,score:score,priority:priority};
                    var p={basicFacility:true,construction:true,action:'ridecreate',args:{rideType:k.type,rideObject:a.item.object,entranceObject:65535,colour1:0,colour2:0,inspectionInterval:2},
                        decisionItem:item,kind:k,site:site,z:root.z,key:id,estimatedCost:cost,budget:f.budget,finance:f.finance,fundingRank:f.rank,
                        priority:priority,score:score,label:'Build missing '+k.name+' ('+site.origin.x+', '+site.origin.y+', Z '+root.z+')',spread:0,spatialBonus:0,frontier:0,growth:0};
                    if(!best||p.score>best.score)best=p;
                });
            }
        }finally{
            if(known.length)anchorAt=(anchorAt+localAdvance)%known.length;
            if(sectorId&&sectorRoots.length)sectorOffsets[sectorId]=((sectorOffsets[sectorId]||0)+sectorAdvance)%sectorRoots.length;
            engines.mapSurvey.tileCache=cache;engines.mapSurvey.landPreview=preview;engines.designCache.activeDesign=active;
        }
        return best;
    }
    return Object.freeze({plan:plan});
}
