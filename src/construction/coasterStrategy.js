/* Custom-first source policy; source ratings are reference evidence, not native test results.
 * Explicit user-selected Prebuilt only / Procedural only remain strict. */
function createCoasterStrategyMotor(engines, registerInitializer){
    "use strict";
    var state;
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    function adaptive(){return state.trackSource===0||state.trackSource===2;}
    function source(d){return d&&d.library?(d.adapted?'adaptive':'prebuilt'):'custom';}
    function restricted(){
        var o=engines.scenario.scenarioObjective(),p=engines.scenario.guestPreference();
        return !!(park.getFlag('forbidHighConstruction')||p.gentle||engines.scenario.objectiveCoaster(o));
    }
    function reference(d){
        var a=d&&d.referenceRatings;
        return Array.isArray(a)&&a.length===3&&a.every(function(v){return Number.isFinite(v)&&v>=0&&v<=2550;})?a:null;
    }
    function referenceEligible(kind,d){
        if(!kind||kind.cat!=='rollercoaster'||!d||!d.library||!d.nativeImport||d.adapted)return false;
        var rv=reference(d),pref=engines.scenario.guestPreference(),goal=engines.scenario.scenarioObjective();
        if(!rv)return false;
        var min=pref.gentle?250:engines.courseQuality.compactCoasterType(kind.type)?400:450;
        if(engines.scenario.objectiveCoaster(goal)&&goal.excitement>0)min=Math.max(min,goal.excitement);
        return rv[0]>=min&&rv[1]>=(pref.gentle?0:150)&&rv[1]<=(pref.gentle?pref.limit:950)&&rv[2]<=(pref.gentle?400:700);
    }
    function referenceScore(d,evidence){
        var rv=reference(d);
        if(!rv)return 0;
        var p=engines.scenario.guestPreference(),goal=engines.scenario.scenarioObjective();
        var e=rv[0],i=rv[1],n=rv[2],min=engines.scenario.objectiveCoaster(goal)&&goal.excitement>0?goal.excitement:450;
        var v=Math.max(-48,Math.min(65,(e-min)/7))-Math.max(0,i-(p.gentle?p.limit:900))/8-Math.max(0,n-600)/12;
        if((rv[1]>1300||rv[2]>1300))v-=50;
        // Exact measured local/global experience takes precedence over TD metadata.
        return Math.round(v*(d.adapted ? .25 : evidence&&evidence.samples>0 ? .4 : 1));
    }
    function designBias(kind,d,evidence){
        if(!d)return 0;
        if(kind.cat!=='rollercoaster')return d.library?(state.trackSource===1?150:35):0;
        if(state.trackSource===1)return d.library?150+referenceScore(d,evidence):0;
        if(state.trackSource===3)return 0;
        var limit=restricted(), noMoney=park.getFlag('noMoney');
        if(!d.library)return (state.trackSource===2?15:24)+(limit?32:0)+(noMoney?-10:0)+(d.terrainCreative?12:0);
        return (d.adapted?12:0)+referenceScore(d,evidence)+(limit?(d.adapted?-10:-38):0)+(noMoney?12:0);
    }
    // Local geometry, not scenario names. Sample the neighbouring terrain from
    // the final station, and use actual route clearance/height evidence.
    function siteBias(kind,d,site,z,usage){
        if(kind.cat!=='rollercoaster'||!d||!adaptive())return {score:0,source:source(d),pressure:0,room:0,sampled:0};
        var room=0,pressure=0,owned=0,hs=[],base=site.origin;
        for(var x=-6;x<=6;x+=3)for(var y=-6;y<=6;y+=3){
            var c=engines.spatialAwareness.live({x:base.x+x,y:base.y+y});
            if(!c||!c.owned){pressure++;continue;}
            owned++;hs.push(c.ground);
            if(!c.wet&&Math.abs(c.ground-z)<=32&&engines.constructionSpace.volume(c,z,48,true,undefined,false))room++;
            else pressure++;
        }
        var relief=hs.length?Math.max.apply(null,hs)-Math.min.apply(null,hs):0;
        var tight=pressure>=12||relief>=64, roomy=room>=17&&relief<64;
        var score=0,limited=restricted(),nm=park.getFlag('noMoney'),rv=reference(d);
        if(!d.library)score=(tight?36:roomy?5:17)+(d.terrainCreative?18:0)+(limited?25:0);
        else if(d.adapted)score=(tight?15:8)+(limited?5:0);
        else score=(tight?-32:roomy?18:0)+(limited?-18:0);
        if(d.library&&roomy&&rv&&rv[0]>=600&&rv[1]<950&&rv[2]<700)score+=25;
        if(nm&&d.library&&roomy&&!limited)score+=18;
        if(usage&&usage.sampled&&usage.crossing+usage.sunken+usage.water>=Math.max(2,usage.sampled/6)&&(!d.library||d.adapted))score+=10;
        return {score:score,source:source(d),pressure:pressure,room:room,owned:owned,relief:relief,sampled:25,restricted:limited,unlimited:nm};
    }
    // A ready prebuilt is never an excuse to skip the bounded custom terrain pass.
    function needsCustomComparison(kind,d){return adaptive()&&kind&&kind.cat==='rollercoaster'&&d&&d.library&&!d.adapted;}
    return Object.freeze({adaptive:adaptive,source:source,restricted:restricted,reference:reference,referenceEligible:referenceEligible,referenceScore:referenceScore,designBias:designBias,siteBias:siteBias,needsCustomComparison:needsCustomComparison});
}
