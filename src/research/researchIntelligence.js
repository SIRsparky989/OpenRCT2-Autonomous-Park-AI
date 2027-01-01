/* v0.32.0: native R&D category policy independent of play style.
 * Live category inventory, demand, scenario, and observed completion history. */
function createResearchIntelligenceMotor(engines,registerInitializer){
    "use strict";
    var state,generation=-1,seen={},last={},serial=0;
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    function key(it){return String(it.type)+':'+String(it.category)+':'+String(it.rideType)+':'+String(it.object);}
    function observe(invented){
        if(state.dry)return;
        if(generation!==state.generation){generation=state.generation;seen={};last={};serial=0;invented.forEach(function(it){if(it)seen[key(it)]=true;});return;}
        invented.forEach(function(it){if(!it||seen[key(it)])return;seen[key(it)]=true;last[it.category]=++serial;});
    }
    // Distinguish the three native facility types, including multi-type objects.
    // A missing facility which this scenario cannot research must never lock R&D.
    function basics(pending){
        var r=park.research||{}, invented=Array.isArray(r.inventedItems)?r.inventedItems:[],
            future=r.stage==='finished_all'?[]:Array.isArray(r.uninventedItems)?r.uninventedItems:(pending||[]),
            types=engines.inventory.rideObjectsIndex().types;
        function matches(it,type){
            if(!it||it.type!=='ride')return false;
            var supported=types[it.object];
            return supported&&supported.length?supported.indexOf(type)>=0:it.rideType===type;
        }
        var rows=[{type:28,name:'Food'},{type:30,name:'Drinks'},{type:36,name:'WC'}];
        rows.forEach(function(a){
            a.researched=invented.some(function(it){return matches(it,a.type);});
            var rides=map.rides.filter(function(ride){return ride.type===a.type;});
            a.total=rides.length;a.open=rides.filter(function(ride){return ride.status==='open';}).length;
            a.pending=future.some(function(it){return matches(it,a.type);});
            a.inFlight=r.stage!=='finished_all'&&matches(r.expectedItem,a.type);
            a.missing=!a.researched&&!a.total;
            a.actionable=a.missing&&a.pending;
            a.buildMissing=a.researched&&!a.total;
        });
        return {rows:rows,priority:rows.some(function(a){return a.actionable;}),summary:rows.map(function(a){
            return a.name+': '+(a.open?a.open+' open':a.total?a.total+' placed, not open':a.researched?'researched, build needed':a.inFlight?'research in progress':a.pending?'research pending':'not available in scenario');
        }).join(' | ')};
    }
    function funding(s,tiers,pending){
        if(!pending||!pending.length)return 0;
        if(s.noMoney)return tiers.length-1;
        var profit=engines.reserves.operatingProfit(s.month),
            free=Math.max(0,s.cash-engines.reserves.cashReserve(s)-Math.max(0,-(profit||0)));
        // No profile-specific research spending quota; operating reserve remains.
        for(var f=tiers.length-1;f>0;f--)if(tiers[f]<=free)return f;
        return 0;
    }
    function ranks(cats,pending,s){
        var r=park.research,invented=Array.isArray(r.inventedItems)?r.inventedItems:[],stats={},types={},typeCats={},active=0,
            objective=engines.scenario.scenarioObjective(),
            mission=engines.scenario.objectiveCoaster(objective)||objective.type==='monthlyFoodIncome'?engines.scenario.scenarioStrategy(s):null;
        cats.forEach(function(c,i){stats[c]={cat:c,n:0,supported:0,unlocked:0,novel:0,open:0,queue:0,profit:0,mechanics:0,bit:1<<i};});
        invented.forEach(function(it){if(!it||!stats[it.category])return;var k=it.category+':'+(it.rideType===undefined?it.object:it.rideType);if(!types[k]){types[k]=true;stats[it.category].unlocked++;}if(it.rideType!==undefined)typeCats[it.rideType]=it.category;});
        pending.forEach(function(it){var row=it&&stats[it.category];if(!row)return;row.n++;row.mechanics+=engines.gameMechanics.researchBias(it,s)+engines.scenario.researchContribution(it,mission);if(engines.inventory.catalogByType[it.rideType])row.supported++;if(!types[it.category+':'+(it.rideType===undefined?it.object:it.rideType)])row.novel++;});
        map.rides.forEach(function(ride){
            if(ride.status!=='open')return;
            var kind=engines.inventory.catalogKind(ride.type),cat=kind?kind.cat:typeCats[ride.type],row=stats[cat];if(!row)return;
            if(cat!=='shop'&&cat!=='scenery')active++;
            row.open++;row.queue+=Math.max.apply(null,[0].concat((ride.stations||[]).map(function(t){return Number.isFinite(t.queueTime)?Math.max(0,t.queueTime):0;})));
            if(Number.isFinite(ride.profit))row.profit+=ride.profit;
        });
        observe(invented);
        var out=[];
        cats.forEach(function(c){
            var a=stats[c];if(!a.n)return;
            // Relative lack of researched options, pressure on existing rides,
            // actual shop coverage, and time since observed research completion.
            var scarcity=30/(1+a.unlocked)+20/(1+a.open),
                novelty=20*a.novel/Math.max(1,a.n),
                queue=24*Math.log(1+a.queue/Math.max(1,a.open))/Math.log(31),
                earnings= a.profit>0?8*Math.log(1+a.profit/Math.max(1,s.cash/Math.max(1,active+1))):0,
                coverage=c==='shop'?28*Math.log(1+Math.max(0,s.guests||0)/(100*(a.open+1))):0,
                wait=12*(serial-(last[c]||0)),
                scenario=engines.scenario.scenarioBuildBias({cat:c});
            var mechanics=a.mechanics/Math.max(1,a.n), learned=engines.scenarioLearning.researchBias(c);
            a.score=scarcity+novelty+queue+earnings+coverage+wait+scenario+mechanics+learned;
            a.reason='variety '+scarcity.toFixed(1)+' | new options '+novelty.toFixed(1)+' | guest/queue '+(queue+coverage).toFixed(1)+' | earnings '+earnings.toFixed(1)+' | wait '+wait+' | scenario '+scenario+' | game mechanics '+mechanics.toFixed(1)+(learned?' | scenario learning '+learned:'');
            out.push(a);
        });
        out.sort(function(a,b){return b.score-a.score||a.bit-b.bit;});return out;
    }
    function mask(rows){
        if(!rows.length)return 0;
        // All categories near the live opportunity average participate. Aging
        // is driven by actual native unlocks, not planning calls or profiles.
        var avg=rows.reduce(function(n,r){return n+r.score;},0)/rows.length;
        return rows.reduce(function(m,r){return r.score>=avg?m|r.bit:m;},rows[0].bit);
    }
    return Object.freeze({basics:basics,funding:funding,ranks:ranks,mask:mask});
}
