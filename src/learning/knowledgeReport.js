/* Read-only diagnostics. Stored representative samples are not a count of all rides.
 * No design generation, native actions or writes from the report. */
function createKnowledgeReportMotor(engines,registerInitializer){
    "use strict";
    var state;
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    function read(){
        var v={layouts:{},motifs:{},observations:0,telemetry:{records:{}},local:[],renovations:[],builds:[],errors:[]};
        try{var s=engines.globalMemory.snapshot();v.layouts=s.layouts;v.motifs=s.motifs;v.observations=s.observations;if(s.telemetry)v.telemetry=s.telemetry;}catch(e){v.errors.push('Global memory: '+String(e));}
        try{v.local=engines.telemetryJournal.read();}catch(e){v.errors.push('Local journal: '+String(e));}
        try{var r=context.sharedStorage.get('autonomousParkAI.renovationLessons.v1');if(r&&Array.isArray(r.lessons))v.renovations=r.lessons.slice().reverse();}catch(e){v.errors.push('Renovations: '+String(e));}
        try{var t=context.sharedStorage.get('autonomousParkAI.learningTrace.v1');if(t&&Array.isArray(t.builds))v.builds=t.builds.slice().reverse();}catch(e){v.errors.push('Build trace: '+String(e));}
        v.intelligence=[
            {name:'Ride Stat Requirements',lines:engines.rideRequirements.report()},
            {name:'Proximity analysis',lines:engines.proximityAnalysis.report()},
            {name:'Park heatmap',lines:engines.parkHeatmap.report()},
            {name:'Ride & stall throughput',lines:engines.throughputAnalysis.report()},
            {name:'Path network analysis',lines:engines.pathNetworkAnalysis.report()},
            {name:'Guest statistics',lines:engines.guestStatistics.report()},
            {name:'Verified contextual learning',lines:engines.intelligenceEvidence.report()},
            {name:'Game Mechanics Intelligence',lines:engines.gameMechanics.report()}];
        try{v.catalogAudit=engines.catalogAudit.read();}catch(e){v.catalogAudit=[{name:'Type coverage unavailable',lines:[String(e)]}];}
        v.local.reverse();return v;
    }
    function kind(t){var k=engines.inventory.catalogKind(Number(t));return k?k.name:'Ride type '+t;}
    function known(x){return x===null||x===undefined?'not measured':String(x);}
    function seconds(t){return Number.isFinite(t)?(t/40).toFixed(2)+' s':'unknown';}
    function rating(r){return Array.isArray(r)?r.map(function(x){return (x/100).toFixed(2);}).join(' / '):'not available';}
    function yn(x){return x?'ON':'OFF';}
    function entries(v,view){
        if(view===0)return [0];
        if(view===1)return Object.keys(v.telemetry.records).sort();
        if(view===2)return v.local;
        if(view===3)return Object.keys(v.layouts).sort();
        if(view===4){var a=[];Object.keys(v.motifs).forEach(function(t){Object.keys(v.motifs[t]).forEach(function(k){a.push({type:t,row:v.motifs[t][k]});});});return a;}
        if(view===5)return v.renovations;
        if(view===7)return v.intelligence||[];
        if(view===8)return v.catalogAudit||[];
        return v.builds;
    }
    function measurement(r,key){
        if(!r)return ['No measurement available'];
        var lines=[r.complete?'COMPLETE native verified run':'CONFIRMED incomplete speed failure','Source: '+r.source+' | Mode '+r.mode,'Layout: '+key,'Excitement / intensity / nausea: '+rating(r.ratings),
            'Peak speed: '+known(r.maxSpeed)+' km/h','Average moving speed: '+known(r.avgSpeed)+' km/h','Approx. travel: '+known(r.metres)+' m','Duration: '+seconds(r.ticks)+' | moving '+seconds(r.moving),
            'Peak positive / negative / lateral G: '+known(r.positive)+' / '+known(r.negative)+' / '+known(r.lateral),'G sample time: '+seconds(r.gTicks),'Airtime signal: '+seconds(r.airTicks),
            'Lift: '+seconds(r.liftTicks)+' | block: '+seconds(r.blockTicks),'Reverse travel: '+seconds(r.reverseTicks),'Distinct measured pieces: '+r.distinct,'Measured adjacent track pairs: '+Object.keys(r.pairs||{}).length,
            'Game telemetry, not real-world engineering. High-G and airtime are heuristic signals; one layout alone does not establish a general pair rule.'];
        Object.keys(r.pairs||{}).forEach(function(k){var p=r.pairs[k];lines.push('Pair '+k+' | '+p.n+' G samples | '+p.high+' high-G | '+p.air+' air | '+p.speed+' km/h peak');});
        (r.sections||[]).forEach(function(s,i){lines.push('Section '+(i+1)+': '+s[0]+' '+seconds(s[1]));});
        return lines;
    }
    function detail(v,view,item){
        if(view===0){
            var keys=Object.keys(v.layouts),records=Object.keys(v.telemetry.records),completed=records.filter(function(k){return v.telemetry.records[k].complete;}).length,
                types={},sources={},hard=0;
            keys.forEach(function(k){var l=v.layouts[k],t=k.split(':')[0];types[t]=(types[t]||0)+1;hard+=l.hard>0&&!l.good?1:0;Object.keys(l.source||{}).forEach(function(s){sources[s]=(sources[s]||0)+l.source[s];});});
            return ['LEARNING & TELEMETRY','Stored layouts: '+keys.length+' | hard-rejected layouts: '+hard,'Rating / physics results: '+v.observations,
                'Stored track combinations: '+entries(v,4).length,'Retained live samples: '+records.length+' | '+completed+' complete | '+(records.length-completed)+' confirmed failure',
                'Named runs in this park: '+v.local.length+' (last 32 accepted)','Retained renovation comparisons: '+v.renovations.length+' (max 80)','Retained AI build traces: '+v.builds.length+' (max 120)',
                engines.liveRideObserver.summary(),'Global learning '+yn(state.globalLearning)+' | existing/player '+yn(state.observeTracks),
                'Collect telemetry '+yn(state.globalLearning&&state.liveTelemetry)+' | apply telemetry '+yn(state.globalLearning&&state.useTelemetry),
                'Renovation learning '+yn(state.globalLearning&&state.observeTracks&&state.renovationLearning),
                'Choose a view above. Older global measurements are anonymous; names are kept in this park only from this version onwards.',
                'Sources (recorded evidence): '+(Object.keys(sources).map(function(k){return k+': '+sources[k];}).join(' | ')||'none recorded')]
                .concat(Object.keys(types).map(function(t){return kind(t)+': '+types[t]+' layouts';})).concat(Object.keys(types).slice(0,40).map(function(t){return engines.coasterEngineering.summary(Number(t));})).concat(v.errors);
        }
        if(item===undefined)return ['No retained records in this view yet.'].concat(v.errors);
        if(view===7||view===8)return [item.name].concat(item.lines);
        if(view===1)return [kind(item.split(':')[0])].concat(measurement(v.telemetry.records[item],item));
        if(view===2)return [item.ride+' (#'+item.rideId+')',kind(item.type)+' | tick '+item.tick].concat(measurement(item.data,item.layout));
        if(view===3){
            var l=v.layouts[item];return [kind(item.split(':')[0]),'Layout: '+item,'Results: '+l.n+' | good: '+l.good+' | bad: '+l.bad,'Hard rejects: '+l.hard+' | physics failures: '+l.physics,
                'Mean evidence score: '+(l.n?(l.sum/l.n).toFixed(1):'unknown'),'Sources: '+JSON.stringify(l.source||{}),'Retained rating fingerprints (E / I / N):']
                .concat(Object.keys(l.fingerprints||{}).map(function(k){return /^\d+:\d+:\d+$/.test(k)?rating(k.split(':').map(Number)):k;}));
        }
        if(view===4){var m=item.row;return [kind(item.type),'Native track piece sequence: '+m.seq.join(' > '),'Evidence samples: '+m.n+' | bad: '+m.bad,'Mean evidence score: '+(m.n?(m.sum/m.n).toFixed(1):'unknown'),'Underground evidence: '+known(m.underground),'Observed correlation, not guaranteed rating improvement.'];}
        if(view===5){
            var b=item.before||{},a=item.after||{};return [a.ride||b.ride||'Unnamed renovation',kind(a.rideType),'Before E / I / N: '+rating(b.rating),'After E / I / N: '+rating(a.rating),'Delta E / I / N: '+rating(item.ratingDelta),
                'Fresh native ratings: '+known(item.verifiedFreshRatings),'Station changed: '+known(item.stationChanged),'Queue tile delta: '+known(item.queueDelta),'Brakes added: '+known(item.brakesAdded)+' | block brakes: '+known(item.blockBrakesAdded)+' | boosters: '+known(item.boostersAdded),
                'Operating mode: '+known(b.mode)+' > '+known(a.mode),'Source: '+known(item.source)+' | '+known(item.measurement)];
        }
        return [item.rideName||'Unnamed AI build',kind(item.type)+' | '+known(item.park),'Layout: '+known(item.layout),'Trace stage: '+known(item.stage),
            'Telemetry bias at capture: '+known(item.liveTelemetryBias),'Motif bias: '+known(item.rawMotifBias)+' | scaled '+known(item.scaledMotifBias),
            'Rating requirement bias: '+known(item.ratingRequirementBias),'Matching motifs: '+known(item.matchCount),'Generator macros: '+(item.selectedGeneratorMacros||[]).map(function(m){return m.seq;}).join(' | '),
            'Captured score is a recheck, not the original comparative planner score.']
            .concat((item.scoringMatches||[]).map(function(m){return 'Match '+m.seq+' | samples '+m.samples+' | bias '+m.bias+' | sources '+(m.knownSources||[]).join(',');}))
            .concat((item.results||[]).map(function(r){return 'Result: '+(r.physics?'physics failure':rating(r.ratings))+' | score '+r.score+' | hard '+r.hard;}));
    }
    return Object.freeze({read:read,entries:entries,detail:detail});
}
