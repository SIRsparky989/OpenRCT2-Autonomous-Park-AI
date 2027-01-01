/*
 * Autonomous Park AI v0.22.0 – construction/designCache
 * Owns design cache responsibilities.
 * Explicit dependencies: parkState, proceduralDesign, roundMonitor, runtimeJobs, terrainDesign
 * Private variables and functions remain in this motor closure.
 */
function createDesignCacheMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    var activeDesign;
    var designCache;
    var freeDesignCache;
    var designQuota;
    var designTarget;
    var nativeDesignCooldown;
    var designJob, queuedDesigns=[];
    var renovationJobs={}, renovationGeneration=-1;

    function cacheDesign(entry, d){
        if (d && !entry.items.some(function(x){
            return x.signature === d.signature;
        })){
            entry.items.push(d);
            if (entry.items.length > 8)entry.items.shift();
        }
    }

    function pending(entry){return !!(designJob&&designJob.entry===entry||queuedDesigns.some(function(q){return q.entry===entry;}));}
    function enqueue(job,entry,kind,repair){
        if(!job)return;
        var q={job:job,entry:entry,profile:state.profile,generation:state.generation,type:kind.type,name:kind.name||String(kind.type),repair:!!repair};
        if(!designJob)designJob=q;else if(repair)queuedDesigns.unshift(q);else queuedDesigns.push(q);
    }
    function advanceQueue(){designJob=queuedDesigns.shift()||null;}
    function pumpDesign(){
        if (!designJob)return;
        var q=designJob;
        if(q.generation!==state.generation||q.profile!==state.profile){advanceQueue();return;}
        try{
            if(q.job.advance(4,3)){
                cacheDesign(q.entry,q.job.result());q.entry.round=state.cycles;advanceQueue();return;
            }
            var progress=q.job.progress();
            if(progress===q.progress)q.stalled=(q.stalled||0)+1;else{q.progress=progress;q.stalled=0;}
            if(q.stalled>=400){
                q.entry.round=state.cycles;advanceQueue();
                engines.roundMonitor.log('Design watchdog: '+q.name+' no progress in 400 own slices; next seed');
                return;
            }
        }catch(e){q.entry.round=state.cycles;advanceQueue();engines.roundMonitor.log('Design search error '+q.name+': '+String(e));return;}
        if(queuedDesigns.length){
            queuedDesigns.push(q);
            // Give at least every second design slice to a pending repair.
            var repairIndex=queuedDesigns.findIndex(function(v){return v.repair;});
            if(!q.repair&&repairIndex>=0)designJob=queuedDesigns.splice(repairIndex,1)[0];else advanceQueue();
        }
    }
    function status(kind){
        var k=kind.type+':'+state.profile,e=freeDesignCache[k];
        if(!e)return 'not started';
        return (pending(e)?'queued/running':e.next?'evaluated':'not started')+' | seeds '+e.next+' | ready '+e.items.length;
    }
    function queueStatus(){
        return [designJob].concat(queuedDesigns).filter(function(q){return q;}).map(function(q){return q.name+(q.repair?' (repair)':'');}).join(', ');
    }

    function freeDesigns(kind){
        if (!kind.advanced || typeof context.getTrackSegment !== 'function')return [];
        var k = kind.type + ':' + state.profile, entry = freeDesignCache[k] || (freeDesignCache[k] = {next:0, round: - 1000, items:[]});
        var limit = state.profile === 2 ? 4:2;
        if (designQuota === null && !engines.runtimeJobs.slicedRuntime){
            while (entry.next < limit){
                var d = engines.terrainDesign.buildFreeDesign(kind, entry.next++);
                if (d)entry.items.push(d);
            }
        }
        else if (designQuota > 0 && (designTarget === null || designTarget === kind.type) && (entry.next < limit || state.cycles - entry.round >= ((state.physicsFeedback[kind.type] || {}).stalls || state.designGoals[kind.type] ? 4:12))){
            if (!engines.runtimeJobs.slicedRuntime){
                designQuota--;
                cacheDesign(entry, engines.terrainDesign.buildFreeDesign(kind, entry.next++));
                entry.round = state.cycles;
            }else if (!pending(entry)&&queuedDesigns.length<5){
                designQuota--;
                var job = engines.proceduralDesign.createDesignJob(kind, entry.next++);
                entry.round = state.cycles;
                enqueue(job,entry,kind,false);
            }
        }
        return entry.items;
    }

    // Bounded station-anchored redesign runs through the existing background
    // scheduler. Never block a game tick to generate an entire coaster.
    function repairDesigns(kind,station,id,signature){
        if(renovationGeneration!==state.generation){renovationGeneration=state.generation;renovationJobs={};}
        var key=id+':'+signature+':'+state.profile,e=renovationJobs[key];
        if(!e){e=renovationJobs[key]={next:0,round:-1000,items:[]};if(Object.keys(renovationJobs).length>12)delete renovationJobs[Object.keys(renovationJobs)[0]];
            // Short, independently generated station-anchored experiments.
            // A repair must not depend solely on the long beam search.
            for(var seed=0;seed<6;seed++){
                var ambition=engines.courseComposer.ambitions(kind,seed);ambition.station=station;
                cacheDesign(e,engines.courseComposer.compose(kind,seed,0,ambition));
            }
        }
        if(!state.dry&&state.running&&!pending(e)&&e.next<6&&typeof context.getTrackSegment==='function'){
            var task=engines.proceduralDesign.createDesignJob(kind,e.next++,station);
            enqueue(task,e,kind,true);
        }
        return e;
    }

    function repairStatus(id,signature){
        var e=renovationJobs[id+':'+signature+':'+state.profile];if(!e)return 'no compatible automatic redesign route';
        if(pending(e))return 'redesign search '+e.next+'/6 running';
        if(e.next>=6)return 'redesign search exhausted (6 seeds, '+e.items.length+' generated); no legal improving route';
        return 'redesign search '+e.next+'/6 queued ('+e.items.length+' generated)';
    }
    // Generic fixed-base geometry. Coordinates are tiles relative to the engine's sequence-0 origin.
    // Procedural flat and lifted circuits, built from ordinary game actions. No TD file import.
    registerInitializer(234, function () {
        activeDesign = null;
    });

    registerInitializer(236, function () {
        designCache = {};
    });

    // Free-form designer. Flat-to-flat macros are generated from native descriptors, not fixed layouts.
    // Search a seeded frontier with backtracking via alternative beam branches; always close at station XY/Z/direction.
    registerInitializer(238, function () {
        freeDesignCache = {};
    });

    registerInitializer(240, function () {
        designQuota = null;
    });

    registerInitializer(241, function () {
        designTarget = null;
    });

    registerInitializer(244, function () {
        nativeDesignCooldown = {};
    });

    registerInitializer(333, function () {
        designJob = null;
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        get activeDesign() { return activeDesign; },
        set activeDesign(value) { activeDesign = value; },
        get designCache() { return designCache; },
        get designJob() { return designJob; },
        set designJob(value) { designJob = value; if(!value)queuedDesigns=[]; },
        get designQuota() { return designQuota; },
        set designQuota(value) { designQuota = value; },
        get designTarget() { return designTarget; },
        set designTarget(value) { designTarget = value; },
        get freeDesignCache() { return freeDesignCache; },
        set freeDesignCache(value) { freeDesignCache = value; },
        freeDesigns: freeDesigns,
        repairDesigns:repairDesigns,
        repairStatus:repairStatus,
        get nativeDesignCooldown() { return nativeDesignCooldown; },
        set nativeDesignCooldown(value) { nativeDesignCooldown = value; },
        pumpDesign: pumpDesign,
        status:status,
        queueStatus:queueStatus
    });
}
