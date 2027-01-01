/* v0.23.0: flexible ratio of successful AI attraction openings, never attempts.
 * Rolling history is park-local in the existing persisted coasterSlots object. */
function createCoasterMixMotor(engines, registerInitializer){
    "use strict";
    var state;
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    function history(){return Array.isArray(state.coasterSlots.opened)?state.coasterSlots.opened:[];}
    function record(kind,r,asset){
        if(!kind||!r||r.status!=='open'||r.classification!=='ride'||state.dry||asset&&asset.mixCounted)return false;
        var rows=history().slice(),key=[r.id,r.type,r.buildDate].join(':');
        if(rows.some(function(x){return x.key===key;}))return false;
        rows.push({key:key,coaster:kind.cat==='rollercoaster',month:date.monthsElapsed});
        state.coasterSlots.opened=rows.slice(-60);
        if(asset)asset.mixCounted=true;
        if(kind.cat==='rollercoaster'){state.coasterSearchRounds=0;state.lastCoasterMonth=date.monthsElapsed;}
        engines.parkStorage.persistPark();
        return true;
    }
    function advice(s){
        var n=[10,8,3][state.profile],window=history().slice(-Math.max(12,n*3)), source='AI openings', count=window.length, coasters=window.filter(function(x){return x.coaster;}).length;
        if(!count){
            // Existing park is a weak bootstrap signal only, not invented AI history.
            var rides=map.rides.filter(function(r){return r.classification==='ride'&&r.status==='open';});
            source='existing open park (bootstrap)';count=rides.length;
            coasters=rides.filter(function(r){var k=engines.rideCatalog.CATALOG.filter(function(it){return it.type===r.type;})[0];return k&&k.cat==='rollercoaster';}).length;
        }
        var debt=(count+1)/n-coasters;
        // Don't force stereotyped sequences. Existing scenario limits, financing,
        // native geometry, urgent services and course quality still decide eligibility.
        var profit=map.rides.some(function(r){var k=engines.rideCatalog.CATALOG.filter(function(it){return it.type===r.type;})[0];return r.status==='open'&&k&&k.cat==='rollercoaster'&&typeof r.profit==='number'&&r.profit>0;});
        var due=debt>=0.95||state.profile===2&&debt>=0.55;
        var boost=due?Math.min(3.2,0.9+Math.max(0,debt)*0.55+(state.profile===2?0.65:0)):Math.max(-1.6,debt*0.6);
        if(profit&&state.profile===2)boost=Math.min(3.2,boost+.35);
        if(engines.scenario.guestPreference().gentle)boost=Math.min(0,boost);
        return {n:n,count:count,coasters:coasters,debt:debt,due:due&&!engines.scenario.guestPreference().gentle,boost:boost,source:source};
    }
    return Object.freeze({record:record,advice:advice});
}
