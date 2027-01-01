/*
 * Autonomous Park AI v0.22.0 – research/research
 * Owns research responsibilities.
 * Explicit dependencies: config, inventory, parkState, reserves, rideCatalog, runtimeJobs, scenario
 * Private variables and functions remain in this motor closure.
 */
function createResearchMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    var CATS;
    var FUND;
    var FUND_NAMES;

    function categoryCounts(){
        var out = {};
        var rr = engines.inventory.researchedRides(!engines.runtimeJobs.slicedRuntime) || [], types = {};
        rr.forEach(function(r){
            if (r.type === 'ride' && r.category)types[r.rideType] = r.category;
        });
        engines.rideCatalog.CATALOG.forEach(function(k){
            types[k.type] = k.cat;
        });
        map.rides.forEach(function(r){
            var cat = types[r.type];
            if (cat)out[cat] = (out[cat] || 0) + 1;
        });
        return out;
    }

    function fundingChoice(s){
        var r = park.research;
        if (!r || r.stage === 'finished_all')return 0;
        var pending = engines.inventory.pendingResearch();
        if (!pending || !pending.length)return 0;
        return engines.researchIntelligence.funding(s,FUND,pending);
    }

    function researchBias(c){return engines.scenario.scenarioBuildBias({cat:c});}

    function researchPlan(s){
        if (!state.autonomous || !state.research)return null;
        var r = park.research, pending = r&&r.stage!=='finished_all'&&Array.isArray(r.uninventedItems)?r.uninventedItems:engines.inventory.pendingResearch();
        if (!r || !pending || !Array.isArray(r.priorities) || typeof r.funding !== 'number'){
            state.researchNote = 'R&D API unavailable';
            return null;
        }
        var ranked=engines.researchIntelligence.ranks(CATS,pending,s),mask=engines.researchIntelligence.mask(ranked),current=0;
        var basics=engines.researchIntelligence.basics(pending);
        if(basics.priority)mask=1<<CATS.indexOf('shop');
        state.trace.push('Basic facilities: '+basics.summary);
        CATS.forEach(function(c,i){if(r.priorities.indexOf(c)>=0)current|=1<<i;});
        ranked.forEach(function(x){state.trace.push('R&D '+x.cat+' factors: '+x.reason);});
        var f = (pending.length && r.stage !== 'finished_all') ? fundingChoice(s):0;
        state.trace.push('R&D funding: ' + (!pending.length || r.stage === 'finished_all' ? 'research finished':s.noMoney ? 'no-money park': 'adaptive funding from available cash, operating costs and research demand'));
        // If a research item is in flight, it is not cancelled; only future priorities change.
        state.researchNote = (state.research ? 'R&D target ':'R&D suggestion ') + FUND_NAMES[f] + ' ' + (s.noMoney ? 'no-money':engines.config.money(FUND[f]) + '/month') + ' | ' + (ranked.length ? ranked.filter(function(x){
            return mask & x.bit;
        }).map(function(x){
            return x.cat;
        }).join('+'):'complete');
        if(basics.priority)state.researchNote+=' | Basic facilities first';
        state.trace.push('Current funding: ' + FUND_NAMES[r.funding] + ' ' + engines.config.money(FUND[r.funding]) + '/month');
        state.trace.push(state.researchNote);
        ranked.forEach(function(x){
            state.trace.push('R&D ' + x.cat + ': ' + x.score + ' | ' + x.n + ' pending, ' + x.supported + ' supported');
        });
        if (r.expectedItem){
            var it = r.expectedItem, entry = engines.rideCatalog.CATALOG.filter(function(k){
                return k.type === it.rideType;
            })[0];
            state.trace.push('Current research: ' + (entry ? entry.name:it.category + (typeof it.rideType === 'number' ? ' #' + it.rideType:'')));
        }
        if (!state.research || (!pending.length && r.funding === 0) || (f === r.funding && (!ranked.length || mask === current)))return null;
        if (!ranked.length)mask = current;
        return {action:'parksetresearchfunding', args:{priorities:mask, fundingAmount:f}, basicResearch:basics.priority, score:basics.priority?275:f<r.funding?265:210+Math.min(49,Math.max(0,(ranked[0]?ranked[0].score:0)/3))+(r.funding===0&&f>0?10:0), label:state.researchNote};
    }

    // Research engine: only normal funding/priority actions, never unlocks objects directly.
    registerInitializer(206, function () {
        CATS = ['transport','gentle','rollercoaster','thrill','water','shop','scenery'];
    });

    registerInitializer(207, function () {
        FUND = [0,1000,2000,4000];
    });

    registerInitializer(208, function () {
        FUND_NAMES = ['None','Minimum','Normal','Maximum'];
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        categoryCounts: categoryCounts,
        get FUND() { return FUND; },
        get FUND_NAMES() { return FUND_NAMES; },
        fundingChoice: fundingChoice,
        researchPlan: researchPlan
    });
}
