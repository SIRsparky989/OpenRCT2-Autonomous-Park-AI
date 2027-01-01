/* Design quality policy; soft scores only. Native construction & physics checks
 * remain authoritative. Uses empirical correlations, not causal rating claims.
 */
function createTrackCreativityMotor(engines, registerInitializer) {
    "use strict";
    var state, cache={}, lastRevision=-1,lastTelemetry=null;
    registerInitializer(7.5,function(){state=engines.parkState.state;});

    function score(kind, d, m){
        if(!state.trackCreativity||!kind||kind.cat!=='rollercoaster'||!d||!d.steps||engines.scenario.guestPreference().gentle)return 0;
        m=m||engines.layoutOriginality.layoutMetrics(d);
        var c=m.course||engines.courseQuality.courseStats(d.steps), p=state.profile;
        var gain=Math.min(8,m.switches||0)*6+Math.min(5,c.substantial||0)*12+
            Math.min(5,c.gravityRises||0)*8+Math.min(5,m.crossings||0)*12+
            Math.min(12,m.diagonal||0)*4+Math.min(10,m.banked||0)*3;
        gain+=m.left&&m.right?28:0;
        gain-=m.oval?95:0;
        gain-=Math.max(0,(c.longestFlat||0)-10)*2;
        gain-=Math.max(0,(c.liftGroups||0)-1)*15;
        if(d.terrainCreative)gain+=25;
        gain+=engines.globalMemory.motifBias(kind.type,d.steps);
        return gain*[.18,.55,1][p];
    }

    function observedMacros(pr){
        if(!state.trackCreativity||!state.globalLearning)return [];
        if(lastRevision!==engines.globalMemory.revision||lastTelemetry!==state.useTelemetry){cache={};lastRevision=engines.globalMemory.revision;lastTelemetry=state.useTelemetry;}
        if(cache[pr.type])return cache[pr.type];
        var out=[];
        engines.globalMemory.motifs(pr.type).forEach(function(t){
            var seq=t.seq;if(seq.some(engines.trackControls.control))return;var d=seq.map(engines.trackGeometry.descriptor),a=d[0],b=d[d.length-1];
            if(!a||!b||d.some(function(x){return !x;})||(a.beginDirection&4)||(b.endDirection&4)||
                a.beginBank||a.beginSlope||b.endBank||b.endSlope||(!pr.inversions&&seq.some(engines.trackGeometry.inversionPiece)))return;
            for(var i=1;i<d.length;i++){
                if((d[i-1].endDirection&4)!==(d[i].beginDirection&4)||
                    (d[i-1].endBank||0)!==(d[i].beginBank||0)||(d[i-1].endSlope||0)!==(d[i].beginSlope||0))return;
            }
            // The measured pair signal can lower (or gently raise) the preference
            // of an already valid learned motif. No native constraints are relaxed.
            var measured=engines.globalMemory.telemetryScore(pr.type,{steps:seq.map(function(type){return {type:type,lift:false};}),openTrack:true,operatingMode:1});
            out.push({macro:engines.trackGeometry.macro(seq.slice(),[],'observed course '+seq.join('-'),Math.max(5,Math.min(24,Math.round(t.sum/t.n/5+measured*.2)))),rank:-out.length+measured*.25});

        });
        return cache[pr.type]=out.sort(function(a,b){return b.rank-a.rank;}).slice(0,8).map(function(x){return x.macro;});
    }

    function terrainBonus(kind,site,z){
        if(!state.trackCreativity||!state.terrainWork||!site.design||kind.cat!=='rollercoaster'||engines.scenario.guestPreference().gentle)return 0;
        var steps=site.design.steps, under=0, above=0, transitions=0, previous=null, checked=0;
        // A bounded sample of actual world-space track, not just a negative Z.
        var stride=Math.max(1,Math.floor(steps.length/32));
        for(var i=0;i<steps.length;i+=stride){
            var t=steps[i], p=engines.coordinates.translated(site.origin,engines.coordinates.rotate(t,site.dir));
            var g=engines.mapSurvey.surface(engines.mapSurvey.elements(p.x,p.y));
            if(!g||g.waterHeight)continue;
            var inside=z+t.z+48<=g.baseZ;
            if(inside)under++;else above++;
            if(previous!==null&&inside!==previous)transitions++;
            previous=inside;checked++;
        }
        return under&&above?Math.min(60,under*3+transitions*6)*(state.profile===2?1:.5):0;
    }
    return Object.freeze({score:score,observedMacros:observedMacros,terrainBonus:terrainBonus});
}
