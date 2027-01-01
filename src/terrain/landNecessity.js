/* Live owned-space veto. A bounded positive witness is sufficient to defer
 * external purchases; a negative sample is not proof that the park is full.
 * Use real owned station/access space, not theoretical air above foreign land. */
function createLandNecessityMotor(engines,registerInitializer){
    "use strict";
    var state;
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    function patch(p){
        var free=0,hs=[];
        for(var dx=-1;dx<=1;dx++)for(var dy=-1;dy<=1;dy++){
            var q={x:p.x+dx,y:p.y+dy},es=engines.mapSurvey.inside(q.x,q.y)?engines.mapSurvey.rawElements(q.x,q.y):[],g=engines.mapSurvey.surface(es);
            if(!g||!g.hasOwnership)return false;
            var c=engines.spatialAwareness.observe(q,es);
            // Surface station potential with legal height; dry underground,
            // over-water and elevated track volumes remain separate evidence.
            if(!c)return false;
            var z=Math.ceil(c.top/8)*8;
            if(engines.constructionSpace.volume(c,z,32,true,undefined,false)){free++;hs.push(z);}
            if(!free&&dx===-1&&dy===0)return false;
        }
        // A genuine cluster, not just isolated air over existing rides.
        return free>=8&&Math.max.apply(null,hs)-Math.min.apply(null,hs)<=64;
    }
    function witness(roots){
        var candidates=[],seen={},n=0;
        function add(p){if(!p||!engines.mapSurvey.inside(p.x,p.y))return;var k=engines.coordinates.key(p);if(!seen[k]){seen[k]=true;candidates.push(p);}}
        // Spread across live path roots and previously observed owned districts.
        (roots||[]).slice(0,8).forEach(function(r){
            for(var d=0;d<4;d++)[3,6,10,16].forEach(function(distance){add(engines.coordinates.add(r,d,distance));});
        });
        var a=engines.spaceAtlas.spaceAtlas, ids=a&&a.order||[];
        // Sample at most 32 sectors, rotating with construction pass. Cached
        // cells merely nominate a centre; patch() always re-reads native tiles.
        for(var j=0;j<Math.min(32,ids.length);j++){
            var b=a.sectors[ids[(j+state.placementPass*7)%ids.length]],cells=Object.keys(b.cells);
            if(!cells.length)continue;
            var v=ids[(j+state.placementPass*7)%ids.length].split(',').map(Number);
            add({x:v[0]*8+3,y:v[1]*8+3});add({x:v[0]*8+5,y:v[1]*8+5});
        }
        // Early/partial atlas: include a coarse map-wide sample independently.
        var sx=Math.max(3,Math.floor(map.size.x/8)),sy=Math.max(3,Math.floor(map.size.y/8));
        for(var x=2;x<map.size.x-1;x+=sx)for(var y=2;y<map.size.y-1;y+=sy)add({x:x,y:y});
        for(var i=0;i<candidates.length;i++){
            n++;
            if(patch(candidates[i]))return {p:candidates[i],checked:n};
        }
        return null;
    }
    function held(roots){
        var p=witness(roots);
        if(p)state.trace.unshift('Land purchase held: live owned 3x3 volume near '+engines.coordinates.key(p.p)+'; extend access / adapt layout before buying (sample, not proven corridor)');
        return !!p;
    }
    // Retained API for earlier callers: a coaster is a concrete eligible
    // target, never a count-gated permission to search for land.
    function coasterShortage(item,budget,s){
        return !!(item&&item.kind.cat==='rollercoaster'&&engines.investmentDecision.eligible(item,budget));
    }
    function heldFor(plan,roots,budget,s){
        if(plan&&plan.strategicInvestment&&engines.districtAcquisition.approved(plan,s))return false;
        if(!plan||!plan.project)return held(roots); // legacy unassigned proposals cannot execute
        if(!plan.project.item||!plan.project.site||!plan.project.site.origin)return true;
        return false; // concrete projects compete in the central decision, never an ownership veto
    }
    return Object.freeze({patch:patch,witness:witness,held:held,coasterShortage:coasterShortage,heldFor:heldFor});
}
