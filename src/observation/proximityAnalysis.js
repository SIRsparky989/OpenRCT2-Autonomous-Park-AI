/* Independent bounded environmental sampling; not the native excitement formula. */
function createProximityAnalysisMotor(engines,registerInitializer){
    "use strict";
    var state,last=null;registerInitializer(7.5,function(){state=engines.parkState.state;});
    function measure(steps,own){
        if(!state.proximityAnalysis||!steps||!steps.length)return null;
        var result={samples:0,water:0,path:0,scenery:0,track:0},n=Math.min(8,steps.length);
        for(var i=0;i<n;i++){
            var p=steps[Math.floor(i*steps.length/n)],seen={};
            if(!Number.isFinite(p.x)||!Number.isFinite(p.y)||!Number.isFinite(p.z))continue;
            try{
                [[0,0],[-1,0],[1,0],[0,-1],[0,1]].forEach(function(o){
                    engines.mapSurvey.elements(p.x+o[0],p.y+o[1]).forEach(function(e){
                        if(e.isGhost)return;
                        if(e.type==='surface'&&o[0]===0&&o[1]===0&&e.waterHeight>0&&Math.abs(p.z-e.waterHeight)<=48)seen.water=true;
                        if(!Number.isFinite(e.baseZ)||Math.abs(e.baseZ-p.z)>48)return;
                        if(e.type==='footpath')seen.path=true;
                        if(e.type==='track'&&(own===undefined||e.ride!==own&&e.rideId!==own))seen.track=true;
                        if(['small_scenery','large_scenery','wall','smallScenery','largeScenery'].indexOf(e.type)>=0)seen.scenery=true;
                    });
                });result.samples++;
                Object.keys(seen).forEach(function(k){result[k]++;});
            }catch(e){}
        }
        return result.samples?result:null;
    }
    function score(kind,site,z){
        if(!state.proximityAnalysis||!site||!site.design||!site.design.steps)return 0;
        var steps=site.design.steps,n=steps.length,points=[];
        for(var i=0;i<Math.min(n,8);i++){var t=steps[Math.floor(i*n/Math.min(n,8))],q=engines.coordinates.rotate(t,site.dir);points.push({x:site.origin.x+q.x,y:site.origin.y+q.y,z:z+t.z});}
        var m=measure(points);if(!m)return 0;
        return Math.min(24,(m.water*6+m.scenery*4+m.track*6+m.path*2)/m.samples);
    }
    function observe(steps,id){if(state.proximityAnalysis)last=measure(steps,id);return last;}
    function report(){return !state.proximityAnalysis?['OFF']:['ON | max 8 pieces per survey','Proximity is a soft building preference, not a native rating calculation.',last?'Last measured track: '+last.samples+' samples | water '+last.water+' | other track '+last.track+' | scenery '+last.scenery+' | path '+last.path:'Awaiting verified track geometry.'];}
    return Object.freeze({measure:measure,score:score,observe:observe,report:report});
}
