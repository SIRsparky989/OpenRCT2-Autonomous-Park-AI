/* Native Ride Type Coverage: in-memory, read-only view of exact type IDs.
 * Records the last actual ranking/probe; no actions, no mutation of research. */
function createCatalogAuditMotor(engines,registerInitializer){
    "use strict";
    var state,gen=-1,rows={};
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    function current(){
        if(gen!==state.generation){gen=state.generation;rows={};}
        return rows;
    }
    function rank(k,source,reason,count,ready){
        if(!k||k.cat!=='rollercoaster'||state.dry)return;
        var all=current(),r=all[k.type]||(all[k.type]={ranks:{},probes:{}});
        r.ranks[source||'mixed']={cycle:state.cycles,reason:reason,count:count,ready:ready};
    }
    function probe(k,source,reasons,viable){
        if(!k||k.cat!=='rollercoaster'||state.dry)return;
        var all=current(),r=all[k.type]||(all[k.type]={ranks:{},probes:{}}),p=r.probes[source];
        if(!p||p.cycle!==state.cycles)p=r.probes[source]={cycle:state.cycles,n:0,viable:0,reasons:{}};
        p.n++;if(viable)p.viable++;
        Object.keys(reasons||{}).forEach(function(reason){p.reasons[reason]=(p.reasons[reason]||0)+reasons[reason];});
    }
    function read(){
        var available=engines.inventory.researchedRides(false)||[],raw=engines.inventory.rawResearchRides(),idx=engines.inventory.rideObjectsIndex(),caps=engines.nativeDescriptors.NATIVE_CAPABILITIES.rides;
        var ids=Object.keys(caps).filter(function(t){return caps[t].c==='rollerCoaster';}).map(Number);
        available.forEach(function(r){var k=engines.inventory.catalogKind(r.rideType);if((!k||k.cat==='rollercoaster')&&ids.indexOf(r.rideType)<0)ids.push(r.rideType);});
        ids.sort(function(a,b){
            return Number(!available.some(function(r){return r.rideType===a;}))-Number(!available.some(function(r){return r.rideType===b;}))||a-b;
        });
        var db=engines.localTracks.localTracks,designs=db&&db.designs||[],evidence=current();
        var summary={name:'Native type coverage',lines:[
            'Native coaster type descriptors: '+ids.filter(function(t){return caps[t]&&caps[t].c==='rollerCoaster';}).length,
            'Researched object records: '+raw.length,
            'Unique researched objects: '+Object.keys(raw.reduce(function(o,r){o[r.object]=true;return o;},{})).length,
            'Research-compatible type/object pairs: '+available.length,
            'Derived technical variant pairs: '+available.filter(function(r){return r.derivedVariant;}).length,
            'Available coaster IDs: '+ids.filter(function(t){return available.some(function(r){return r.rideType===t;});}).join(', '),
            'Native imported designs: '+designs.length+' (not all replayable or legal)',
            'Next: individual IDs, compatible objects, track groups, import counts, last actual selection and site probes.',
            'No unresearched object is unlocked by this report. Native construction queries remain authoritative.'
        ]};
        return [summary].concat(ids.map(function(t){
            var k=engines.inventory.catalogKind(t),cap=engines.nativeCapabilities.nativeCapability(t),pairs=available.filter(function(r){return r.rideType===t;}),r=evidence[t],primary=designs.filter(function(d){return d.type===t;}).length,
                mapped=designs.filter(function(d){return d.type!==t&&Array.isArray(d.types)&&d.types.indexOf(t)>=0;}).length;
            var lines=['Exact ride type ID: '+t,'Research: '+(pairs.length?'AVAILABLE ('+pairs.length+' object pairs)':'not yet available'),
                'Explicit research records: '+raw.filter(function(x){return x.rideType===t;}).length+' | derived pairs: '+pairs.filter(function(x){return x.derivedVariant;}).length,
                'Catalog: '+(k?k.cat+(k.nativeMechanismPending?' | mechanism pending':' | recognised'):'UNKNOWN / unsupported'),
                'Native vocabulary: '+(cap?Object.keys(cap.groups).length+' groups | support '+cap.support+' | modes '+cap.modeList.join(','):'not in embedded descriptors'),
                'Native circuit: '+(cap&&cap.circuit?'yes':'no')+' | heartline: '+(cap&&cap.heartline?'yes':'no')+' | launch: '+(cap&&cap.launch.length?cap.launch.join(','):'none'),
                'Library records primary '+primary+' | explicitly mapped '+mapped,
                k&&pairs.length?engines.trackLibrary.indexReport(k):'Library indexing: not currently researched'];
            pairs.forEach(function(x){lines.push('Object #'+x.object+' '+(idx.slots[x.object]||'unknown identifier')+' | '+(x.derivedVariant?'derived from research type #'+x.researchRideType:'explicit research'));});
            if(r){
                Object.keys(r.ranks).forEach(function(s){var v=r.ranks[s];lines.push('Round '+v.cycle+' '+s+': '+v.reason+(v.count===null?'':' | '+v.count+' candidates, '+v.ready+' retained'));});
                Object.keys(r.probes).forEach(function(s){var p=r.probes[s];lines.push('Round '+p.cycle+' '+s+' site probes: '+p.n+' | '+p.viable+' footprint/access viable');Object.keys(p.reasons).sort(function(a,b){return p.reasons[b]-p.reasons[a];}).forEach(function(reason){lines.push('  '+reason+': '+p.reasons[reason]);});});
            }else lines.push('No ranking or ready-site probe recorded this session.');
            return {name:(k?k.name:cap?cap.raw.n:'Unknown native type')+' #'+t,lines:lines.concat(engines.learningDecisionAudit.lines(t))};
        }));
    }
    return Object.freeze({rank:rank,probe:probe,read:read});
}
