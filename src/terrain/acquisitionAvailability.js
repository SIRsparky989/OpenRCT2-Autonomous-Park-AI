/* v0.33.0: scenario-specific activation, shared with the normal XYZ atlas.
 * Store observed sale flags separately from owned space. Unknown is not proof
 * of unavailability; no acquisition search starts until a real offer exists. */
function createAcquisitionAvailabilityMotor(engines,registerInitializer){
    "use strict";
    var state,generation=-1,width=-1,height=-1,offers={},land=0,rights=0,known=false;
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    function sync(){if(generation!==state.generation||width!==map.size.x||height!==map.size.y){generation=state.generation;width=map.size.x;height=map.size.y;offers={};land=rights=0;known=false;}}
    function observe(p,g){
        sync();if(!p||!engines.mapSurvey.inside(p.x,p.y))return;
        var key=engines.coordinates.key(p),before=offers[key]||0,
            value=(engines.rightsPolicy.offered(g,0)?1:0)|(engines.rightsPolicy.offered(g,1)?2:0);
        if(before===value)return;
        land+=(value&1?1:0)-(before&1?1:0);
        rights+=(value&2?1:0)-(before&2?1:0);
        if(value)offers[key]=value;else delete offers[key];
    }
    function sweepCompleted(){sync();known=true;}
    function available(setting){sync();return setting===0?land>0:setting===1?rights>0:land+rights>0;}
    function allowed(){return state.landExpansion&&available();}
    function status(){
        sync();return 'Acquisition: land '+(!state.landExpansion?'off':land?'standby ('+land+')':known?'inactive':'surveying')+
            ' | rights '+(!state.landExpansion?'off':rights?'standby ('+rights+')':known?'inactive':'surveying');
    }
    function summary(){sync();return {land:land,rights:rights,known:known};}
    function purchaseObserved(p){try{observe(p,engines.mapSurvey.surface(map.getTile(p.x,p.y).elements));}catch(e){/* next real atlas sweep rechecks */}}
    return Object.freeze({observe:observe,sweepCompleted:sweepCompleted,available:available,allowed:allowed,status:status,summary:summary,purchaseObserved:purchaseObserved});
}
